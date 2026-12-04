/**
 * @file js/scene/stage.js
 * @description 沿用 blocky-villager-v1.0 的明亮草地石板广场 + 方块村落小屋 + 树木 + 远景丘陵场景，
 *              增强相机控制（支持左键/中键/单指旋转、右键平移、滚轮/双指缩放与多种预览视角）。
 */
window.Stage = (function () {
  'use strict';

  function Stage(canvas) {
    this.canvas = canvas;
    var isMobile = window.innerWidth < 800;

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: !isMobile,
      powerPreference: 'high-performance'
    });
    this.maxDPR = isMobile ? 1.75 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDPR));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0xdfe9e2);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xd6e4dc, 66, 220);

    this.camera = new THREE.PerspectiveCamera(isMobile ? 46 : 40, 1, 0.1, 500);

    this.target = new THREE.Vector3(0, 1.0, 0);
    this.goal = { theta: 0.36, phi: 1.28, radius: 4.5, targetX: 0, targetY: 1.0, targetZ: 0 };
    this.cam  = { theta: 0.36, phi: 1.28, radius: 4.5, targetX: 0, targetY: 1.0, targetZ: 0 };
    this.autoRotate = 0;

    this._buildSky();
    this._buildLights();
    this._buildGround();
    this._buildProps();
    this._bindInput();
    this.resize();
  }

  Stage.prototype._buildSky = function () {
    var geo = new THREE.SphereGeometry(300, 32, 20);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color('#6d9dbd') },
        mid: { value: new THREE.Color('#b8d2dc') },
        bottom: { value: new THREE.Color('#e6eee6') }
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vP;',
        'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;',
        'void main(){',
        '  float h = clamp(normalize(vP).y, -1.0, 1.0);',
        '  vec3 c = h > 0.18 ? mix(mid, top, clamp((h - 0.18) / 0.62, 0.0, 1.0))',
        '                    : mix(bottom, mid, clamp((h + 0.35) / 0.53, 0.0, 1.0));',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n')
    });
    this.scene.add(new THREE.Mesh(geo, mat));
  };

  Stage.prototype._buildLights = function () {
    var hemi = new THREE.HemisphereLight(0xdff0ff, 0x63704b, 0.84);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    var dir = new THREE.DirectionalLight(0xfff1d6, 0.98);
    dir.position.set(26, 40, 22);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 130;
    dir.shadow.camera.left = -18;
    dir.shadow.camera.right = 18;
    dir.shadow.camera.top = 18;
    dir.shadow.camera.bottom = -18;
    dir.shadow.bias = -0.0009;
    dir.shadow.normalBias = 0.02;
    this.scene.add(dir);
    this.light = dir;

    var fill = new THREE.DirectionalLight(0xbdd6ff, 0.28);
    fill.position.set(-24, 18, -20);
    this.scene.add(fill);
  };

  Stage.prototype._buildGround = function () {
    var grassTex = Pixel.grass();
    grassTex.repeat.set(90, 90);
    var ground = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshLambertMaterial({ map: grassTex, color: 0xffffff })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    var stoneTex = Pixel.stone();
    stoneTex.repeat.set(26, 26);
    var plaza = new THREE.Mesh(
      new THREE.CircleGeometry(25.5, 72),
      new THREE.MeshLambertMaterial({ map: stoneTex })
    );
    this.plaza = plaza;
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    var curb = new THREE.Mesh(
      new THREE.TorusGeometry(25.5, 0.18, 6, 96),
      new THREE.MeshLambertMaterial({ color: 0x9d988c })
    );
    curb.rotation.x = -Math.PI / 2;
    curb.position.y = 0.12;
    curb.receiveShadow = true;
    this.scene.add(curb);
    this.curb = curb;
  };

  function pushBox(list, w, h, d, x, y, z, color, rotY) {
    var g = Geom.box(w, h, d, 0, 0, 0, color);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    list.push(g);
  }
  function pushRotBox(list, w, h, d, x, y, z, color, rotY, rotX) {
    var g = Geom.box(w, h, d, 0, 0, 0, color);
    if (rotX) g.rotateX(rotX);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    list.push(g);
  }

  Stage.prototype._buildProps = function () {
    var geos = [];
    var rnd = (function (s) {
      return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    })(20261203);

    // 26 棵方块树
    for (var i = 0; i < 26; i++) {
      var ang = (i / 26) * Math.PI * 2 + rnd() * 0.16;
      var rad = 30 + rnd() * 16;
      var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      var H = 1.0 + rnd() * 0.5;
      geos.push(Geom.box(0.52, 2.3 * H, 0.52, x, 1.15 * H, z, '#6b4f34'));
      geos.push(Geom.box(2.5, 2.0, 2.5, x, 2.9 * H, z, rnd() > 0.5 ? '#4f7a3c' : '#59883f'));
      geos.push(Geom.box(1.7, 1.5, 1.7, x, 4.1 * H, z, '#5d8c42'));
      geos.push(Geom.box(0.95, 0.9, 0.95, x, 4.95 * H, z, '#67954a'));
    }

    // 9 座方块村落小屋
    for (var h = 0; h < 9; h++) {
      var a2 = (h / 9) * Math.PI * 2 + 0.42 + rnd() * 0.12;
      var r2 = 37 + rnd() * 9;
      var hx = Math.cos(a2) * r2, hz = Math.sin(a2) * r2;
      var rot = -a2 + Math.PI / 2;
      var w = 4.2 + rnd() * 1.6, d = 4.0 + rnd() * 1.2, hh = 2.9 + rnd() * 0.8;
      var wall = ['#bda98a', '#b6a181', '#c4b092', '#b09d80'][h % 4];
      var roof = ['#8a5b45', '#7d4f3c', '#94654c'][h % 3];
      pushBox(geos, w, hh, d, hx, hh / 2, hz, wall, rot);
      var pitch = 0.66, slopeLen = (d / 2) / Math.cos(pitch);
      var ridgeY = hh + (d / 2) * Math.tan(pitch);
      pushRotBox(geos, w + 0.9, 0.26, slopeLen, hx, (hh + ridgeY) / 2, hz + d / 4, roof, rot, pitch);
      pushRotBox(geos, w + 0.9, 0.26, slopeLen, hx, (hh + ridgeY) / 2, hz - d / 4, roof, rot, -pitch);
      pushBox(geos, w + 1.0, 0.2, 0.5, hx, ridgeY + 0.12, hz, roof, rot);
      pushBox(geos, 1.0, 1.7, 0.2, hx + Math.sin(rot) * (d / 2 + 0.05), 0.85, hz + Math.cos(rot) * (d / 2 + 0.05), '#5a4530', rot);
    }

    // 22 座远景方块丘陵
    for (var m = 0; m < 22; m++) {
      var am = (m / 22) * Math.PI * 2 + rnd() * 0.2;
      var rm = 100 + rnd() * 52;
      var mh = 6 + rnd() * 13, mw = 26 + rnd() * 40, md = 22 + rnd() * 34;
      pushBox(geos, mw, mh, md, Math.cos(am) * rm, mh / 2 - 1.5, Math.sin(am) * rm, m % 2 ? '#7f9a68' : '#759161', rnd() * 1.2);
      pushBox(geos, mw * 0.55, mh * 0.55, md * 0.55, Math.cos(am) * rm + 3, mh * 0.75, Math.sin(am) * rm - 2, '#86a06f', rnd());
    }

    var mesh = new THREE.Mesh(Geom.merge(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  };

  Stage.prototype._bindInput = function () {
    var self = this;
    var pointers = new Map();
    var lastPinch = 0;
    var panButton = false;

    this.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function pinchDist() {
      var arr = Array.from(pointers.values());
      if (arr.length < 2) return 0;
      return Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
    }

    this.canvas.addEventListener('pointerdown', function (e) {
      if (e.button === 2) panButton = true;
      else panButton = false;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { self.canvas.setPointerCapture(e.pointerId); } catch (_) {}
      lastPinch = pinchDist();
    });

    this.canvas.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      var prev = pointers.get(e.pointerId);
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 1) {
        if (panButton) {
          var s = self.goal.radius * 0.0014;
          var rx = Math.cos(self.goal.theta), rz = -Math.sin(self.goal.theta);
          self.goal.targetX -= dx * s * rx;
          self.goal.targetZ -= dx * s * rz;
          self.goal.targetY = Math.max(0.2, Math.min(10, self.goal.targetY + dy * s));
        } else {
          self.goal.theta -= dx * 0.0055;
          self.goal.phi = Math.max(0.20, Math.min(1.48, self.goal.phi - dy * 0.0045));
        }
      } else {
        var d = pinchDist();
        if (lastPinch > 0 && d > 0) {
          self.goal.radius = Math.max(2.0, Math.min(96, self.goal.radius * (lastPinch / d)));
        }
        lastPinch = d;
      }
    });

    function up(e) {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) panButton = false;
      lastPinch = pinchDist();
    }
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener('pointerleave', up);

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.goal.radius = Math.max(2.0, Math.min(96, self.goal.radius * Math.exp(e.deltaY * 0.0011)));
    }, { passive: false });
  };

  Stage.prototype.setCameraMode = function (mode, count, instant) {
    var portrait = window.innerWidth < window.innerHeight;
    var m = portrait ? 1.2 : 1.0;
    this.autoRotate = 0;

    if (mode === 'single') {
      this.goal.theta = 0.36;
      this.goal.phi = 1.28;
      this.goal.radius = 4.35 * m;
      this.goal.targetX = 0; this.goal.targetY = 0.96; this.goal.targetZ = 0;
    } else if (mode === 'lineup') {
      this.goal.theta = portrait ? 0.05 : 0.24;
      this.goal.phi = 1.04;
      // 按方阵实际尺寸 + 当前画幅算距离：竖屏手机不再把两侧裁掉
      var nCols = Math.ceil(Math.sqrt(Math.max(1, count) * 1.4));
      var nRows = Math.ceil(Math.max(1, count) / nCols);
      var halfW = (nCols - 1) * 0.81 + 1.0;
      var halfH = (nRows - 1) * 0.86 + 1.0;
      var vTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      var asp = this.camera.aspect > 0.05 ? this.camera.aspect : (window.innerWidth / Math.max(1, window.innerHeight));
      var hTan = vTan * Math.max(0.35, asp);
      this.goal.radius = Math.max(halfW / hTan, halfH / vTan) * (portrait ? 1.10 : 1.18) + (portrait ? 1.2 : 1.5);
      this.goal.targetX = 0; this.goal.targetY = 0.95; this.goal.targetZ = 0;
    } else {
      // 城镇自由移动俯瞰
      this.goal.theta = 0.62;
      this.goal.phi = 0.96;
      this.goal.radius = (portrait ? 48 : 38) * Math.max(1, Math.sqrt(count / 800));
      this.goal.radius = Math.min(82, this.goal.radius);
      this.goal.targetX = 0; this.goal.targetY = 1.1; this.goal.targetZ = 0;
      this.autoRotate = 0.006;
    }

    if (instant) {
      this.cam.theta = this.goal.theta;
      this.cam.phi = this.goal.phi;
      this.cam.radius = this.goal.radius;
      this.cam.targetX = this.goal.targetX;
      this.cam.targetY = this.goal.targetY;
      this.cam.targetZ = this.goal.targetZ;
    }
  };

  Stage.prototype.setAnglePreset = function (name) {
    if (name === 'front') { this.goal.theta = 0; this.goal.phi = 1.32; }
    else if (name === 'threeQuarter') { this.goal.theta = 0.42; this.goal.phi = 1.26; }
    else if (name === 'side') { this.goal.theta = Math.PI * 0.5; this.goal.phi = 1.32; }
    else if (name === 'back') { this.goal.theta = Math.PI; this.goal.phi = 1.28; }
    else if (name === 'top') { this.goal.phi = 0.45; }
  };

  Stage.prototype.resize = function () {
    var w = this.canvas.clientWidth || window.innerWidth;
    var h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  Stage.prototype.update = function (dt) {
    if (this.autoRotate) this.goal.theta += dt * this.autoRotate;
    var k = 1 - Math.pow(0.0016, dt);
    this.cam.theta += (this.goal.theta - this.cam.theta) * k;
    this.cam.phi += (this.goal.phi - this.cam.phi) * k;
    this.cam.radius += (this.goal.radius - this.cam.radius) * k;
    this.cam.targetX += (this.goal.targetX - this.cam.targetX) * k;
    this.cam.targetY += (this.goal.targetY - this.cam.targetY) * k;
    this.cam.targetZ += (this.goal.targetZ - this.cam.targetZ) * k;

    this.target.set(this.cam.targetX, this.cam.targetY, this.cam.targetZ);
    var sinPhi = Math.sin(this.cam.phi);
    this.camera.position.set(
      this.target.x + sinPhi * Math.sin(this.cam.theta) * this.cam.radius,
      this.target.y + Math.cos(this.cam.phi) * this.cam.radius,
      this.target.z + sinPhi * Math.cos(this.cam.theta) * this.cam.radius
    );
    this.camera.lookAt(this.target);
  };

  Stage.prototype.render = function () {
    this.renderer.render(this.scene, this.camera);
  };

  Stage.prototype.setPlazaRadius = function (r) {
    if (!this.plaza) return;
    var k = Math.max(1, Math.min(1.85, (r + 2.5) / 25.5));
    this.plaza.scale.set(k, k, 1);
    this.curb.scale.set(k, k, 1);
  };

  Stage.prototype.setShadow = function (on) {
    this.light.castShadow = on;
  };

  return Stage;
})();
