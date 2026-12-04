// 应用主入口：Three.js r128 场景初始化（Unity 柔彩哑光光照校准）与主循环
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;
  const PAL = CFG.PALETTE;

  function boot() {
    if (typeof THREE === 'undefined') {
      document.body.innerHTML =
        '<div style="padding:24px;color:#fff;background:#1a222b;font-family:sans-serif;">' +
        '<h3>Three.js 引擎加载失败</h3><p>请检查网络连接后刷新页面重试。</p></div>';
      return;
    }

    const container = document.getElementById('canvas-container');
    const scene = new THREE.Scene();
    scene.background = window.SteamRail.linColor(PAL.skyBg);
    scene.fog = null; // 关闭指数雾，避免远景灰蒙蒙破坏颜色真值

    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 1, 1200);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // 与 Unity BuildV7Palette 对齐的 ACESFilmic 曝光与柔和光照
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(window.SteamRail.linColor(0xfaf8f2), window.SteamRail.linColor(0x8fa878), 0.58);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(window.SteamRail.linColor(0xfff6e5), 0.82);
    sun.position.set(140, 210, 110);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 560;
    const d = 210;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // 核心子系统装配
    const app = { simSpeed: 1 };
    app.terrain = new window.SteamRail.WorldTerrain(scene);
    app.railNet = new window.SteamRail.RailNetwork(scene, app.terrain);
    app.stationMgr = new window.SteamRail.StationManager(scene, app.terrain, app.railNet);
    app.portMgr = new window.SteamRail.CargoPortManager(scene, app.terrain, app.stationMgr);
    app.airportMgr = new window.SteamRail.CargoAirportManager(scene, app.terrain, app.stationMgr);
    app.trainMgr = new window.SteamRail.TrainManager(scene, app.railNet, app.stationMgr);
    app.trainMgr.portMgr = app.portMgr;

    // 先创建 UI 壳，再绑定 Builder 与 CameraController
    app.ui = new window.SteamRail.UIController(app);
    app.builder = new window.SteamRail.TrackBuilder(scene, camera, app.terrain, app.railNet, {
      showTelemetry: (t, k) => app.ui.showTelemetry(t, k),
      hideTelemetry: () => app.ui.hideTelemetry(),
      setMobileConfirmVisible: (v) => app.ui.setMobileConfirmVisible(v),
      toast: (m) => app.ui.toast(m),
      refreshStats: () => app.ui.refreshDrawer()
    });
    app.builder.isMobileMode = app.ui.isMobile;
    app.camCtrl = new window.SteamRail.CameraController(camera, renderer.domElement, app.builder, app.trainMgr);

    app.ui.refreshDrawer();
    app.camCtrl.focusOn(0, 178, 125);
    app.ui.toast('⚓ 货运港口与港铁联运已就绪！可查看卸货船、搬运小人、火车与远航货轮');

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    let lastTime = performance.now();
    let elapsed = 0;

    function animate(now) {
      requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const simDt = rawDt * app.simSpeed;
      elapsed += simDt;

      app.terrain.update(simDt, elapsed);
      app.railNet.update(simDt, elapsed);
      app.stationMgr.update(simDt);
      app.portMgr.update(simDt, elapsed);
      app.airportMgr.update(simDt, elapsed);
      app.trainMgr.update(simDt);
      app.camCtrl.update(rawDt);
      app.ui.update(rawDt);

      renderer.render(scene, camera);
    }

    requestAnimationFrame(animate);
    window.__STEAM_RAIL_APP__ = app;
  }

  window.addEventListener('DOMContentLoaded', boot);
})();
