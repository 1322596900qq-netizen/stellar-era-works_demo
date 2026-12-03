/* 场景：渲染器 / 相机 / 光照 / 地面与村落道具 / 简易轨道控制 */
window.Stage = (function () {
  'use strict';

  function Stage(canvas, layout) {
    this.canvas = canvas;
    this.layout = layout || 'pc';

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: layout !== 'mobile',
      powerPreference: 'high-performance'
    });
    this.maxDPR = layout === 'mobile' ? 1.7 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDPR));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0xdfe9e2);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xd6e4dc, 62, 210);

    this.camera = new THREE.PerspectiveCamera(layout === 'mobile' ? 46 : 40, 1, 0.1, 500);

    this.target = new THREE.Vector3(0, 1.0, 0);
    this.goal = { theta: 0.1, phi: 1.31, radius: 8.2, targetX: 0, targetY: 1.0, targetZ: 0 };
    this.cam = { theta: 0.1, phi: 1.31, radius: 8.2, targetX: 0, targetY: 1.0, targetZ: 0 };
    this.autoRotate = 0.02;
    this.autoFit = true;
    this.fitHalfWidth = layout === 'mobile' ? 1.98 : 5.9;

    this._buildSky();
    this._buildLights();
    this._buildGround();
    this._buildProps();

    this._bindInput();
    this.resize();
    this.setView('stage', true);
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
    var hemi = new THREE.HemisphereLight(0xdff0ff, 0x63704b, 0.82);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    var dir = new THREE.DirectionalLight(0xfff1d6, 0.98);
    dir.position.set(26, 40, 22);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 120;
    dir.shadow.camera.left = -14;
    dir.shadow.camera.right = 14;
    dir.shadow.camera.top = 14;
    dir.shadow.camera.bottom = -14;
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

  Stage.prototype._buildProps = function () {
    var geos = [];
    var rnd = (function (s) {
      return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    })(20261203);

    // 树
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

    // 小屋（远景，做出村落轮廓）
    for (var h = 0; h < 9; h++) {
      var a2 = (h / 9) * Math.PI * 2 + 0.42 + rnd() * 0.12;
      var r2 = 37 + rnd() * 9;
      var hx = Math.cos(a2) * r2, hz = Math.sin(a2) * r2;
      var rot = -a2 + Math.PI / 2;
      var w = 4.2 + rnd() * 1.6, d = 4.0 + rnd() * 1.2, hh = 2.9 + rnd() * 0.8;
      var wall = ['#bda98a', '#b6a181', '#c4b092', '#b09d80'][h % 4];
      var roof = ['#8a5b45', '#7d4f3c', '#94654c'][h % 3];
      pushBox(geos, w, hh, d, hx, hh / 2, hz, wall, rot);
      // 双坡屋顶：坡度 38°，两块坡板在屋脊处交会
      var pitch = 0.66, slopeLen = (d / 2) / Math.cos(pitch);
      var ridgeY = hh + (d / 2) * Math.tan(pitch);
      pushRotBox(geos, w + 0.9, 0.26, slopeLen, hx, (hh + ridgeY) / 2, hz + d / 4, roof, rot, pitch, 0);
      pushRotBox(geos, w + 0.9, 0.26, slopeLen, hx, (hh + ridgeY) / 2, hz - d / 4, roof, rot, -pitch, 0);
      pushBox(geos, w + 1.0, 0.2, 0.5, hx, ridgeY + 0.12, hz, roof, rot);
      pushBox(geos, 1.0, 1.7, 0.2, hx + Math.sin(rot) * (d / 2 + 0.05), 0.85, hz + Math.cos(rot) * (d / 2 + 0.05), '#5a4530', rot);
    }

    // 远景丘陵（方块化，雾里压成剪影，避免地平线一刀切）
    for (var m = 0; m < 22; m++) {
      var am = (m / 22) * Math.PI * 2 + rnd() * 0.2;
      var rm = 100 + rnd() * 52;
      var mh = 6 + rnd() * 13;
      var mw = 26 + rnd() * 40;
      var md = 22 + rnd() * 34;
      pushBox(geos, mw, mh, md, Math.cos(am) * rm, mh / 2 - 1.5, Math.sin(am) * rm, m % 2 ? '#7f9a68' : '#759161', rnd() * 1.2);
      pushBox(geos, mw * 0.55, mh * 0.55, md * 0.55, Math.cos(am) * rm + 3, mh * 0.75, Math.sin(am) * rm - 2, '#86a06f', rnd());
    }

    var mesh = new THREE.Mesh(Geom.merge(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  };

  function pushBox(list, w, h, d, x, y, z, color, rotY) {
    var g = Geom.box(w, h, d, 0, 0, 0, color);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    list.push(g);
  }

  function pushRotBox(list, w, h, d, x, y, z, color, rotY, rotX, _unused) {
    var g = Geom.box(w, h, d, 0, 0, 0, color);
    if (rotX) g.rotateX(rotX);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    list.push(g);
  }

  /* --------- 交互 --------- */
  Stage.prototype._bindInput = function () {
    var self = this;
    var pointers = new Map();
    var lastPinch = 0;

    function pinchDist() {
      var arr = Array.from(pointers.values());
      if (arr.length < 2) return 0;
      var dx = arr[0].x - arr[1].x, dy = arr[0].y - arr[1].y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    this.canvas.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      self.canvas.setPointerCapture(e.pointerId);
      lastPinch = pinchDist();
    });

    this.canvas.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      var prev = pointers.get(e.pointerId);
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 1) {
        self.goal.theta -= dx * 0.0052;
        self.goal.phi -= dy * 0.0042;
        self.goal.phi = Math.max(0.22, Math.min(1.47, self.goal.phi));
      } else {
        var d = pinchDist();
        if (lastPinch > 0 && d > 0) {
          self.goal.radius *= lastPinch / d;
          self.goal.radius = Math.max(2.4, Math.min(96, self.goal.radius));
        }
        lastPinch = d;
      }
    });

    function up(e) {
      pointers.delete(e.pointerId);
      lastPinch = pinchDist();
    }
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener('pointerleave', up);

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.goal.radius *= Math.exp(e.deltaY * 0.0011);
      self.goal.radius = Math.max(2.4, Math.min(96, self.goal.radius));
    }, { passive: false });
  };

  Stage.prototype._fitRadius = function () {
    var tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    var aspect = Math.max(this.camera.aspect, 0.4);
    return this.fitHalfWidth / (tan * aspect);
  };

  Stage.prototype.setView = function (name, instant) {
    this.viewName = name;
    if (name === 'stage') {
      this.goal.theta = 0.06;
      this.goal.phi = this.layout === 'mobile' ? 1.27 : 1.32;
      this.goal.radius = Math.max(5.6, Math.min(34, this._fitRadius()));
      // PC 左侧有参数栏，把整排往右让一点
      this.goal.targetX = this.layout === 'mobile' ? -0.34 : -1.15;
      this.goal.targetY = this.layout === 'mobile' ? 1.22 : 1.02;
      this.goal.targetZ = 0;
      this.autoRotate = 0;   // 展示台不自动绕，靠角色自转看背面
    } else {
      this.goal.theta = 0.62;
      this.goal.phi = 0.96;
      this.goal.radius = this.layout === 'mobile' ? 56 : 46;
      this.goal.targetX = 0;
      this.goal.targetY = 1.3;
      this.goal.targetZ = 0;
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

  Stage.prototype.focus = function (x, radius, z) {
    // PC 左侧有面板，把主体往右边让一点
    this.goal.targetX = x - (this.layout === 'mobile' ? 0 : 0.55);
    this.goal.targetZ = z || 0;
    this.goal.radius = radius;
    this.goal.theta = 0.26;   // 从正面 3/4 角看过去
    this.goal.phi = 1.30;
    this.goal.targetY = 1.06;
    this.autoRotate = 0.09;   // 慢慢转，方便看侧面和背面
  };

  Stage.prototype.resize = function () {
    var w = this.canvas.clientWidth || window.innerWidth;
    var h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.viewName && this.autoFit) {
      if (this.viewName === 'stage') {
        this.goal.radius = Math.max(5.6, Math.min(34, this._fitRadius()));
      }
    }
  };

  Stage.prototype.update = function (dt) {
    if (this.autoRotate) this.goal.theta += dt * this.autoRotate;

    var k = 1 - Math.pow(0.0016, dt); // 平滑跟随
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

  /** 人多时把石板广场一起铺开，别让人站到草地上去 */
  Stage.prototype.setPlazaRadius = function (r) {
    if (!this.plaza) return;
    var k = Math.max(1, Math.min(1.8, (r + 2.5) / 25.5));
    this.plaza.scale.set(k, k, 1);
    this.curb.scale.set(k, k, 1);
  };

  Stage.prototype.setShadow = function (on) {
    this.light.castShadow = on;
  };

  return Stage;
})();
