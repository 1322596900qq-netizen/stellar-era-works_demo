/**
 * @file rendering3d/scene_core.js
 * @description 《星纪工厂》Gemini03 3D 主渲染器协调核心：
 *   - 统一 WebGLRenderer（sRGB 色彩校准 + 软阴影 + 移动端 DPR 钳制）
 *   - 串联 TerrainSystem / RoadSystem / BuildingSystem / Traffic3DSystem / CameraController
 *   - 严格只读仿真状态，提供 3D / 2D 一键无缝切换与地面点击拾取
 */
(function () {
  window.City3D = window.City3D || {};

  class City3DRenderer {
    constructor(containerEl, field, sim, opts = {}) {
      this.container = containerEl;
      this.field = field;
      this.sim = sim;
      this.onGroundClick = opts.onGroundClick || null;
      this.active = false;

      // 1. WebGLRenderer（sRGB 色彩校准，消除 Three.js 发白偏色）
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.domElement.id = 'city3dCanvas';
      this.renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:none;z-index:1;touch-action:none;';
      this.container.appendChild(this.renderer.domElement);

      // 2. 场景与大气雾
      this.scene = new THREE.Scene();
      const skyColor = new THREE.Color(0xb8d4e8).convertSRGBToLinear();
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.000085);

      // 3. 相机
      this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / Math.max(1, window.innerHeight), 6, 26000);

      // 4. 光照系统（半球天光 + 动态焦点跟随太阳方向光）
      const hemi = new THREE.HemisphereLight(
        new THREE.Color(0xdbeeff).convertSRGBToLinear(),
        new THREE.Color(0x6b604f).convertSRGBToLinear(),
        0.72
      );
      this.scene.add(hemi);

      this.sunLight = new THREE.DirectionalLight(
        new THREE.Color(0xfff4dc).convertSRGBToLinear(),
        1.12
      );
      this.sunLight.castShadow = true;
      const isMobile = window.innerWidth < 768;
      this.sunLight.shadow.mapSize.width = isMobile ? 1024 : 2048;
      this.sunLight.shadow.mapSize.height = isMobile ? 1024 : 2048;
      this.sunLight.shadow.camera.near = 100;
      this.sunLight.shadow.camera.far = 7500;
      this.sunLight.shadow.bias = -0.0004;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // 5. 四大 3D 子系统
      this.terrain = new window.City3D.TerrainSystem(this.scene, this.field);
      this.roads = new window.City3D.RoadSystem(this.scene, this.field, this.sim, this.terrain);
      this.buildings = new window.City3D.BuildingSystem(this.scene, this.field, this.sim, this.terrain);
      this.traffic = new window.City3D.Traffic3DSystem(this.scene, this.field, this.sim, this.terrain);
      this.camCtrl = new window.City3D.CameraController(
        this.camera,
        this.renderer.domElement,
        this.terrain,
        (wx, wz, wy, ev) => {
          if (this.onGroundClick) this.onGroundClick(wx, wz, wy, ev);
        }
      );

      this._onResize = () => this.resize();
      window.addEventListener('resize', this._onResize);

      // 帧率统计
      this._fpsFrames = 0;
      this._fpsLast = performance.now();
      this.fps = 60;
    }

    activate() {
      this.active = true;
      this.renderer.domElement.style.display = 'block';
      this.camCtrl.enabled = true;
      this.resize();
      this.syncAll(true);
      this.renderFrame(0.016, true, 1);
    }

    deactivate() {
      this.active = false;
      this.camCtrl.enabled = false;
      this.renderer.domElement.style.display = 'none';
    }

    resize() {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      const aspect = w / h;
      this.camera.aspect = aspect;
      // 手机竖屏自动放大垂直 FOV（44° -> 58°），避免水平视野过窄只看到一小块草地
      this.camera.fov = aspect < 0.78 ? 58 : (aspect < 1.0 ? 50 : 44);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    setCameraPreset(name) {
      this.camCtrl.setPreset(name);
    }

    focusMainCity(dist = 1550) {
      const mh = (this.field && this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const isPortrait = window.innerWidth < window.innerHeight;
      const adjDist = isPortrait ? Math.max(dist, 2450) : dist;
      this.camCtrl.focusWorld(mh.x, mh.y, adjDist);
    }

    setShowBlueprints(flag) {
      this.roads.showBlueprints = Boolean(flag);
      this.roads.syncIfNeeded(true);
    }

    syncAll(force = false) {
      const terrainChanged = this.terrain.syncIfNeeded();
      this.roads.syncIfNeeded(force || terrainChanged);
      this.buildings.syncIfNeeded(force || terrainChanged);
    }

    _updateSunShadowBox() {
      const t = this.camCtrl.target;
      const span = Math.max(550, Math.min(2600, this.camCtrl.distance * 0.95));
      this.sunLight.position.set(t.x + 1400, t.y + 2200, t.z + 1100);
      this.sunLight.target.position.set(t.x, t.y, t.z);
      const sc = this.sunLight.shadow.camera;
      if (Math.abs(sc.right - span) > 60) {
        sc.left = -span;
        sc.right = span;
        sc.top = span;
        sc.bottom = -span;
        sc.updateProjectionMatrix();
      }
    }

    renderFrame(dt, paused, speedMul) {
      if (!this.active) return;

      this.syncAll(false);
      this.camCtrl.update(dt);
      this.terrain.update(dt);

      const camDist = this.camCtrl.distance;
      this.roads.updateLOD(camDist);
      this.buildings.updateLOD(camDist);
      this.traffic.update(dt, paused, speedMul || 1, camDist);

      this._updateSunShadowBox();
      this.renderer.render(this.scene, this.camera);

      // 统计 FPS
      this._fpsFrames++;
      const now = performance.now();
      if (now - this._fpsLast >= 500) {
        this.fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsLast));
        this._fpsFrames = 0;
        this._fpsLast = now;
      }
    }

    getStats() {
      const info = this.renderer.info.render;
      return {
        fps: this.fps,
        calls: info.calls,
        tris: info.triangles,
        buildings: this.buildings.totalInstances,
        vehicles: this.traffic.getActiveCount(),
        camDist: Math.round(this.camCtrl.distance),
      };
    }

    dispose() {
      window.removeEventListener('resize', this._onResize);
      this.camCtrl.dispose();
      this.terrain.dispose();
      this.roads.dispose();
      this.buildings.dispose();
      this.traffic.dispose();
      this.renderer.dispose();
    }
  }

  window.City3D.City3DRenderer = City3DRenderer;
})();
