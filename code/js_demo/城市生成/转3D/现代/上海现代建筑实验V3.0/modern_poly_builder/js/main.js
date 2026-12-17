/**
 * main.js — 任意多边形 → 现代建筑 3D 实时生成器主控
 * 修复：Android Chrome 手机端 3D 视口单指旋转 / 双指缩放（passive: false + preventDefault + touch-action: none）
 * 及手机端左右面板互斥手风琴折叠，彻底释放 3D 交互空间。
 */
(function () {
  'use strict';

  const isStatic = new URLSearchParams(location.search).get('static') === '1';
  const isMobile = () => window.innerWidth <= 860;

  // 1. 渲染器与场景
  const container = document.getElementById('viewport');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdbe3da);
  scene.fog = new THREE.Fog(0xdbe3da, 90, 260);

  const camera = new THREE.PerspectiveCamera(isMobile() ? 46 : 38, window.innerWidth / window.innerHeight, 0.2, 600);

  const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x9aa396, 0.78);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff6e5, 1.18);
  sun.position.set(36, 56, 32);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 180;
  const sd = 42;
  sun.shadow.camera.left = -sd; sun.shadow.camera.right = sd;
  sun.shadow.camera.top = sd; sun.shadow.camera.bottom = -sd;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xcde2f7, 0.36);
  fill.position.set(-30, 22, -26);
  scene.add(fill);

  const groundGroup = new THREE.Group();
  const groundDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(36, 38, 0.8, 56),
    new THREE.MeshStandardMaterial({ color: 0xd5ded1, roughness: 0.94, metalness: 0.02 })
  );
  groundDisk.position.y = -0.4;
  groundDisk.receiveShadow = true;
  groundGroup.add(groundDisk);

  const grid = new THREE.GridHelper(60, 30, 0x8ea092, 0xbec9bf);
  grid.position.y = 0.02;
  groundGroup.add(grid);
  scene.add(groundGroup);

  const buildingGroup = new THREE.Group();
  scene.add(buildingGroup);
  let outlineLine = null;

  // 2. 应用状态
  const state = {
    type: 'commercial',
    density: 'medium',
    highMode: 'podium_tower',
    lod: 'lod0',
    slopeDeg: 0,
    seed: 108,
    showOutline: true,
    showWire: false,
    autoSpin: false,
    geminiSampleIdx: 0,
    points: window.PolyGen.Math.PRESETS.bent125.pts.map(p => ({ ...p })),
  };

  const camState = { yaw: 0.72, pitch: 0.46, dist: 56, target: new THREE.Vector3(0, 8, 0) };

  function updateCamera() {
    const cp = Math.cos(camState.pitch), sp = Math.sin(camState.pitch);
    camera.position.set(
      camState.target.x + camState.dist * cp * Math.sin(camState.yaw),
      camState.target.y + camState.dist * sp,
      camState.target.z + camState.dist * cp * Math.cos(camState.yaw)
    );
    camera.lookAt(camState.target);
  }

  function renderNow() {
    renderer.render(scene, camera);
  }

  function applyWireframe(obj, wire) {
    obj.traverse(ch => {
      if (ch.isMesh && ch.material) {
        if (Array.isArray(ch.material)) ch.material.forEach(m => { m.wireframe = wire; });
        else ch.material.wireframe = wire;
      }
    });
  }

  // 3. 左侧 2D 多边形编辑器
  const editor = new window.PolyGen.PolyEditor(
    document.getElementById('poly-canvas'),
    (pts, invalid) => {
      state.points = pts.map(p => ({ ...p }));
      if (!invalid) rebuild3D(false);
    }
  );

  // 4. 实时重建 3D 建筑
  let lastStats = null;
  function rebuild3D(refitCamera = false) {
    if (window.PolyGen.Math.isSelfIntersecting(state.points)) return;

    while (buildingGroup.children.length) buildingGroup.remove(buildingGroup.children[0]);
    if (outlineLine) { scene.remove(outlineLine); outlineLine = null; }

    groundGroup.rotation.z = -(state.slopeDeg * Math.PI) / 180;

    const { group, summary, mir } = window.PolyGen.generateBuilding(state.points, {
      type: state.type,
      density: state.density,
      lod: state.lod,
      highMode: state.highMode,
      slopeDeg: state.slopeDeg,
      seed: state.seed,
    });

    applyWireframe(group, state.showWire);
    buildingGroup.add(group);
    editor.setMIR(mir);

    if (state.showOutline) {
      const pts3 = state.points.map(p => new THREE.Vector3(p.x, 0.12, -p.y));
      pts3.push(pts3[0].clone());
      const geo = new THREE.BufferGeometry().setFromPoints(pts3);
      outlineLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x0ea5e9 }));
      scene.add(outlineLine);
    }

    if (refitCamera) {
      const box = new THREE.Box3().setFromObject(group);
      const sz = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(sz);
      box.getCenter(center);
      // 手机端建筑稍微往上抬一点，避免被底部抽屉挡住
      camState.target.set(center.x, Math.max(3, sz.y * (isMobile() ? 0.30 : 0.44)), center.z);
      camState.dist = Math.max(26, Math.max(sz.x, sz.y, sz.z) * (isMobile() ? 2.25 : 1.75));
    }

    const typeNames = { residential: '住宅', commercial: '商业/CBD', industrial: '工业厂房', civic: '公共设施' };
    const densNames = { low: '低密度', medium: '中密度', high: '高密度' };
    document.getElementById('hud-stats').innerHTML =
      `类型: <b>${typeNames[state.type]}</b> · 密度: <b>${densNames[state.density]}</b> (${summary.floors}F, ${summary.height.toFixed(1)}m) · <b>${state.lod.toUpperCase()}</b><br/>` +
      `占地: <b>${summary.area}㎡</b> (${summary.verts}顶点, OBB ${summary.obbW.toFixed(1)}×${summary.obbD.toFixed(1)}m) · 三角面: <b>${summary.tris.toLocaleString()}</b>`;

    document.getElementById('strategy-info').innerHTML =
      `<div><b>${summary.strategy}</b></div>` +
      `<div class="meta">坡度: ${state.slopeDeg}°${state.slopeDeg > 0 ? ' (已自动延展地下挡土裙座)' : ''} · 种子: #${state.seed}</div>`;

    lastStats = {
      type: state.type, density: state.density, lod: state.lod,
      highMode: state.highMode, slopeDeg: state.slopeDeg,
      ...summary,
    };

    updateCamera();
    renderNow();
  }

  // 5. 绑定 UI 控件
  function syncActiveButtons() {
    document.querySelectorAll('[data-type]').forEach(b => b.classList.toggle('active', b.dataset.type === state.type));
    document.querySelectorAll('[data-density]').forEach(b => b.classList.toggle('active', b.dataset.density === state.density));
    document.querySelectorAll('[data-highmode]').forEach(b => b.classList.toggle('active', b.dataset.highmode === state.highMode));
    document.querySelectorAll('[data-lod]').forEach(b => b.classList.toggle('active', b.dataset.lod === state.lod));
    document.getElementById('highmode-box').style.display = state.density === 'high' ? 'block' : 'none';
  }

  document.querySelectorAll('[data-type]').forEach(btn => {
    btn.onclick = () => { state.type = btn.dataset.type; syncActiveButtons(); rebuild3D(false); };
  });
  document.querySelectorAll('[data-density]').forEach(btn => {
    btn.onclick = () => { state.density = btn.dataset.density; syncActiveButtons(); rebuild3D(true); };
  });
  document.querySelectorAll('[data-highmode]').forEach(btn => {
    btn.onclick = () => { state.highMode = btn.dataset.highmode; syncActiveButtons(); rebuild3D(false); };
  });
  document.querySelectorAll('[data-lod]').forEach(btn => {
    btn.onclick = () => { state.lod = btn.dataset.lod; syncActiveButtons(); rebuild3D(false); };
  });

  document.querySelectorAll('[data-preset]').forEach(btn => {
    btn.onclick = () => {
      const p = window.PolyGen.Math.PRESETS[btn.dataset.preset];
      if (!p) return;
      state.points = p.pts.map(pt => ({ ...pt }));
      editor.setPoints(state.points, false);
      rebuild3D(true);
    };
  });

  document.getElementById('btn-g06-sample').onclick = () => {
    const samples = window.PolyGen.Math.GEMINI06_SAMPLES;
    const s = samples[state.geminiSampleIdx % samples.length];
    state.geminiSampleIdx++;
    state.points = s.pts.map(pt => ({ ...pt }));
    state.type = s.type;
    state.density = s.density;
    document.getElementById('g06-sample-label').textContent = `当前抽样: ${s.label}`;
    editor.setPoints(state.points, false);
    syncActiveButtons();
    rebuild3D(true);
  };

  const slSlope = document.getElementById('sl-slope');
  const valSlope = document.getElementById('val-slope');
  slSlope.oninput = () => {
    state.slopeDeg = parseInt(slSlope.value, 10);
    valSlope.textContent = `${state.slopeDeg}°`;
    rebuild3D(false);
  };

  document.getElementById('btn-seed').onclick = () => {
    state.seed = (state.seed * 1664525 + 1013904223) % 9999;
    rebuild3D(false);
  };

  const btnOutline = document.getElementById('btn-outline');
  const btnWire = document.getElementById('btn-wire');
  const btnSpin = document.getElementById('btn-spin');
  btnOutline.onclick = () => { state.showOutline = !state.showOutline; btnOutline.classList.toggle('active', state.showOutline); rebuild3D(false); };
  btnWire.onclick = () => { state.showWire = !state.showWire; btnWire.classList.toggle('active', state.showWire); applyWireframe(buildingGroup, state.showWire); renderNow(); };
  btnSpin.onclick = () => { state.autoSpin = !state.autoSpin; btnSpin.classList.toggle('active', state.autoSpin); };

  // 一键隐藏全部 UI + 左右面板折叠（手机端互斥展开防互遮）
  const uiToggleBtn = document.getElementById('ui-toggle-btn');
  function setUiHidden(hidden) {
    document.body.classList.toggle('ui-hidden', !!hidden);
    uiToggleBtn.textContent = hidden ? '显示UI' : '隐藏UI';
    if (isStatic) renderNow();
  }
  uiToggleBtn.onclick = () => setUiHidden(!document.body.classList.contains('ui-hidden'));

  const leftPanel = document.getElementById('left-panel');
  const rightPanel = document.getElementById('right-panel');
  const leftBtn = document.getElementById('left-collapse-btn');
  const rightBtn = document.getElementById('right-collapse-btn');

  function setPanelCollapsed(panel, btn, collapsed) {
    panel.classList.toggle('collapsed', collapsed);
    btn.textContent = collapsed ? '展开 ▸' : '收起 ▾';
  }

  leftBtn.onclick = () => {
    const nextCollapsed = !leftPanel.classList.contains('collapsed');
    setPanelCollapsed(leftPanel, leftBtn, nextCollapsed);
    if (!nextCollapsed && isMobile()) setPanelCollapsed(rightPanel, rightBtn, true);
    if (!nextCollapsed) setTimeout(() => editor._resize(), 60);
  };
  rightBtn.onclick = () => {
    const nextCollapsed = !rightPanel.classList.contains('collapsed');
    setPanelCollapsed(rightPanel, rightBtn, nextCollapsed);
    if (!nextCollapsed && isMobile()) setPanelCollapsed(leftPanel, leftBtn, true);
  };

  if (isMobile()) {
    setPanelCollapsed(rightPanel, rightBtn, true);
  }

  // 6. 3D 视口交互（PC 鼠标 + Android/iOS 流畅单指旋转 & 双指缩放）
  const dom = renderer.domElement;
  let drag = null;
  dom.addEventListener('contextmenu', e => e.preventDefault());
  dom.addEventListener('mousedown', e => { drag = { btn: e.button, x: e.clientX, y: e.clientY }; });
  window.addEventListener('mousemove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.btn === 2) {
      const s = camState.dist * 0.0018;
      camState.target.y = Math.max(0, Math.min(45, camState.target.y + dy * s));
    } else {
      camState.yaw -= dx * 0.007;
      camState.pitch = Math.max(0.08, Math.min(1.42, camState.pitch + dy * 0.006));
    }
    updateCamera();
    if (isStatic) renderNow();
  });
  window.addEventListener('mouseup', () => { drag = null; });
  dom.addEventListener('wheel', e => {
    e.preventDefault();
    camState.dist = Math.max(12, Math.min(150, camState.dist * (1 + e.deltaY * 0.001)));
    updateCamera();
    if (isStatic) renderNow();
  }, { passive: false });

  // 关键修复：在 renderer.domElement 上用 passive: false + preventDefault 彻底接管手机触控旋转与双指缩放
  let touch = null;
  dom.addEventListener('touchstart', e => {
    e.preventDefault();
    if (e.touches.length === 1) {
      touch = { mode: 'rot', x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      const a = e.touches[0], b = e.touches[1];
      touch = { mode: 'pinch', dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
    }
  }, { passive: false });

  dom.addEventListener('touchmove', e => {
    if (!touch) return;
    e.preventDefault();
    if (e.touches.length === 1 && touch.mode === 'rot') {
      const dx = e.touches[0].clientX - touch.x, dy = e.touches[0].clientY - touch.y;
      touch.x = e.touches[0].clientX; touch.y = e.touches[0].clientY;
      camState.yaw -= dx * 0.009;
      camState.pitch = Math.max(0.08, Math.min(1.42, camState.pitch + dy * 0.007));
      updateCamera();
      if (isStatic) renderNow();
    } else if (e.touches.length === 2) {
      const a = e.touches[0], b = e.touches[1];
      const nd = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (touch.mode !== 'pinch') {
        touch = { mode: 'pinch', dist: nd };
      } else if (nd > 10) {
        camState.dist = Math.max(12, Math.min(150, camState.dist * (touch.dist / nd)));
        touch.dist = nd;
        updateCamera();
        if (isStatic) renderNow();
      }
    }
  }, { passive: false });

  dom.addEventListener('touchend', e => {
    if (e.touches.length === 0) touch = null;
    else if (e.touches.length === 1) {
      touch = { mode: 'rot', x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  });
  dom.addEventListener('touchcancel', () => { touch = null; });

  window.addEventListener('resize', () => {
    camera.fov = isMobile() ? 46 : 38;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderNow();
  });

  // 7. 自动化测试接口
  window.__SET_STATE__ = (patch) => {
    if (patch.preset && window.PolyGen.Math.PRESETS[patch.preset]) {
      state.points = window.PolyGen.Math.PRESETS[patch.preset].pts.map(p => ({ ...p }));
    }
    if (patch.points) state.points = patch.points.map(p => ({ ...p }));
    if (patch.type) state.type = patch.type;
    if (patch.density) state.density = patch.density;
    if (patch.highMode) state.highMode = patch.highMode;
    if (patch.lod) state.lod = patch.lod;
    if (patch.slopeDeg !== undefined) {
      state.slopeDeg = patch.slopeDeg;
      slSlope.value = String(state.slopeDeg);
      valSlope.textContent = `${state.slopeDeg}°`;
    }
    if (patch.seed !== undefined) state.seed = patch.seed;
    editor.setPoints(state.points, false);
    syncActiveButtons();
    rebuild3D(true);
    return lastStats;
  };
  window.__SET_UI_HIDDEN__ = setUiHidden;
  window.__GET_STATS__ = () => lastStats;
  window.__GET_CAM_YAW__ = () => camState.yaw;

  // 启动
  editor.setPoints(state.points, false);
  syncActiveButtons();
  rebuild3D(true);

  if (!isStatic) {
    let lastT = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - lastT) * 0.001);
      lastT = now;
      if (state.autoSpin) {
        camState.yaw += dt * 0.42;
        updateCamera();
      }
      renderer.render(scene, camera);
    })(performance.now());
  }
})();
