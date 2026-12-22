// ============================================================================
// TAB 3: INDEPENDENT 3D RAIL / PORT / AIRPORT WORLD (reuses js/rail_v23/*)
// Calibrated daylight lighting (toneMappingExposure = 0.86, matte envMap <= 0.35)
// ============================================================================
'use strict';

window.RailWorldTab = (function () {
  let ready = false;
  let active = false;
  let renderer = null, scene = null, camera = null;
  let clock = null;
  let camSph = { radius: 220, theta: 0.78, phi: 1.02 };
  let camTarget = null;
  let isOrbit = false, isPan = false, lastPt = { x: 0, y: 0 };
  let simSpeed = 1.0;

  function updateCam() {
    if (!camera || !camTarget) return;
    camSph.phi = Math.max(0.14, Math.min(1.48, camSph.phi));
    camSph.radius = Math.max(40, Math.min(580, camSph.radius));
    camera.position.set(
      camTarget.x + camSph.radius * Math.sin(camSph.phi) * Math.cos(camSph.theta),
      camTarget.y + camSph.radius * Math.cos(camSph.phi),
      camTarget.z + camSph.radius * Math.sin(camSph.phi) * Math.sin(camSph.theta)
    );
    camera.lookAt(camTarget);
  }

  function buildCalibratedEnv(rend) {
    if (!THREE.PMREMGenerator) return null;
    const pmrem = new THREE.PMREMGenerator(rend);
    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(200, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x7ea2c4, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));
    const gnd = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshBasicMaterial({ color: 0x4b5c43, side: THREE.DoubleSide })
    );
    gnd.rotation.x = -Math.PI / 2;
    gnd.position.y = -40;
    envScene.add(gnd);
    const sunCard = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshBasicMaterial({ color: 0xfff0d4 })
    );
    sunCard.position.set(80, 110, 60);
    sunCard.lookAt(0, 0, 0);
    envScene.add(sunCard);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function init() {
    if (ready) return;
    ready = true;
    const container = document.getElementById('railWorldContainer');
    if (!container || typeof THREE === 'undefined') return;

    clock = new THREE.Clock();
    camTarget = new THREE.Vector3(0, 12, 0);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9cb8d4);
    scene.fog = new THREE.Fog(0xa8c2dc, 360, 1200);

    camera = new THREE.PerspectiveCamera(45, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 1, 1800);
    updateCam();

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    container.appendChild(renderer.domElement);

    const envTex = buildCalibratedEnv(renderer);
    if (envTex) scene.environment = envTex;

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x4b5d47, 0.56);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5e0, 0.88);
    sun.position.set(160, 220, 130);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    const d = 260;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 20; sun.shadow.camera.far = 700;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // Mount reused js/rail_v23/* world modules safely
    try {
      if (typeof window.initTerrain === 'function') window.initTerrain(scene);
      if (typeof window.initRailNetwork === 'function') window.initRailNetwork(scene);
      if (typeof window.initStations === 'function') window.initStations(scene);
      if (typeof window.initPort === 'function') window.initPort(scene);
      if (typeof window.initAirport === 'function') window.initAirport(scene);
      if (typeof window.initTrains === 'function') window.initTrains(scene);
    } catch (e) {
      console.warn('RailWorldTab module init warning:', e);
    }

    // Clamp matte envMapIntensity <= 0.35 to prevent washed-out white glare
    scene.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && m.isMeshStandardMaterial) {
            if (m.roughness >= 0.55) m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.32);
            else m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.65);
          }
        });
      }
    });

    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('contextmenu', e => e.preventDefault());
    dom.addEventListener('mousedown', (e) => {
      if (e.button === 2) isPan = true; else isOrbit = true;
      lastPt = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mousemove', (e) => {
      if (!active || (!isOrbit && !isPan)) return;
      const dx = e.clientX - lastPt.x, dy = e.clientY - lastPt.y;
      lastPt = { x: e.clientX, y: e.clientY };
      if (isOrbit) {
        camSph.theta += dx * 0.007;
        camSph.phi -= dy * 0.007;
        updateCam();
      } else {
        const right = new THREE.Vector3(-Math.sin(camSph.theta), 0, Math.cos(camSph.theta));
        const fwd = new THREE.Vector3(-Math.cos(camSph.theta), 0, -Math.sin(camSph.theta));
        const sp = camSph.radius * 0.0014;
        camTarget.addScaledVector(right, -dx * sp);
        camTarget.addScaledVector(fwd, dy * sp);
        updateCam();
      }
    });
    window.addEventListener('mouseup', () => { isOrbit = false; isPan = false; });
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      camSph.radius += e.deltaY * 0.18;
      updateCam();
    }, { passive: false });

    document.querySelectorAll('.rw-cam-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.rwcam;
        if (p === 'overview') { camTarget.set(0, 12, 0); camSph = { radius: 240, theta: 0.78, phi: 1.00 }; }
        else if (p === 'port') { camTarget.set(-85, 8, 70); camSph = { radius: 135, theta: 0.42, phi: 1.06 }; }
        else if (p === 'airport') { camTarget.set(85, 10, -75); camSph = { radius: 145, theta: -0.65, phi: 1.02 }; }
        else if (p === 'station') { camTarget.set(0, 12, 10); camSph = { radius: 115, theta: 0.92, phi: 1.10 }; }
        updateCam();
      });
    });

    animate();
  }

  function animate() {
    requestAnimationFrame(animate);
    if (!active || !renderer || !scene || !camera) return;
    const dt = Math.min(0.05, clock.getDelta()) * simSpeed;
    try {
      if (typeof window.updateTrains === 'function') window.updateTrains(dt);
      if (typeof window.updatePort === 'function') window.updatePort(dt);
      if (typeof window.updateAirport === 'function') window.updateAirport(dt);
    } catch (_) {}
    renderer.render(scene, camera);
  }

  function resize() {
    if (!ready || !renderer || !camera) return;
    const c = document.getElementById('railWorldContainer');
    if (!c) return;
    const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function setActive(v) {
    active = v;
    if (v) { init(); resize(); }
  }

  return { setActive, resize };
})();
