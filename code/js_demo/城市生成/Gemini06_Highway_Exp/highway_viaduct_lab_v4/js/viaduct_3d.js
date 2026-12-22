'use strict';

// ============================================================================
// TOPIC 2: MULTI-WAY VIADUCT & ARBITRARY-ANGLE BENDING 3D LAB (THREE.JS)
// Upgraded with Huangjuewan-style Dynamic Multi-Layer Directional Viaduct
// (3~6 ways, zero dead-circle roundabout, automatic through-pair detection,
//  braided semi-directional flyovers, acute-angle local teardrop loops,
//  automatic 2D-crossing -> 3D-layer conflict solver, collision-free T-piers,
//  and cyan directional flow guide arrows).
// ============================================================================
const HUANGJUEWAN_6_ANGLES = [
  (264 * Math.PI) / 180, // 1: 北偏西（与5对向直通，与4聚成北子枢纽）
  (354 * Math.PI) / 180, // 2: 东偏北（与6对向核心高架主线）
  (38 * Math.PI) / 180,  // 3: 东南斜向（与5聚成南子枢纽）
  (223 * Math.PI) / 180, // 4: 西北斜向（与1聚成北子枢纽）
  (71 * Math.PI) / 180,  // 5: 南偏东（与1对向直通，与3聚成南子枢纽）
  (168 * Math.PI) / 180, // 6: 西偏南（与2对向核心高架主线）
];

const vState = {
  mode: 'huangjuewan_dynamic', // 'huangjuewan_dynamic' | 'tokyo_csur' | 'godot_ngon' | 'roadcreator'
  interchangeStyle: 'layered_through_v5', // 'double_teardrop' | 'dynamic_5layer' | 'auto' | 'compact_stack' | 'turbine' | 'pinavia' | 'directional_tree'
  connectivityMode: 'off', // 'off' | 'node' | 'axis0' | 'axis1' | 'axis2'
  selectedPort: 4,
  selectedDestPort: -1, // -1 = show all outgoing routes from selectedPort; >=0 = isolate single destination
  numArms: 6,
  angles: HUANGJUEWAN_6_ANGLES.slice(),
  armLen: 112,
  radius: 38,
  pierGap: 24,
  showPiers: true,
  layerColor: false,
  showTraffic: true,
  showFlowGuide: false,
  dragIdx: -1,
  hwElevOffset: 0,      // 高速高架整体抬升 (0~16m)
  railElev: 16,         // 火车铁路高架标高 (0~28m)
  railZ: 62,            // 铁路高架相对高速中心 Z 位置 (-80~80m)
  railRampEnds: true,   // 铁路两端自动落地引桥
  showRail3D: true,     // 显示 3D 蒸汽火车与铁路高架
  showSlopeLab: true,   // 显示右侧 15° 大坡度 & 横切盘山演示区
  slopeDeg: 15,         // 坡度角 (2°~20°，默认 15° = 26.8%)
  slopeMode: 'direct',  // 'direct' (直爬15°) | 'switchback' (横切盘山)
};
const ARM_COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#f472b6', '#a78bfa', '#fb7185', '#2dd4bf', '#facc15'];
const LAYER_PALETTE = [0x64748b, 0x0ea5e9, 0x22d3ee, 0xf59e0b, 0xa78bfa, 0xf472b6];
const CONN_ROUTE_COLORS = [
  { hex: 0x10b981, css: '#10b981' }, // emerald
  { hex: 0x38bdf8, css: '#38bdf8' }, // sky
  { hex: 0xf59e0b, css: '#f59e0b' }, // amber
  { hex: 0xf43f5e, css: '#f43f5e' }, // rose
  { hex: 0xa855f7, css: '#a855f7' }, // purple
  { hex: 0xec4899, css: '#ec4899' }, // pink
  { hex: 0x14b8a6, css: '#14b8a6' }, // teal
  { hex: 0xeab308, css: '#eab308' }, // yellow
];
function getCompassLabel(rad) {
  let deg = ((rad * 180 / Math.PI) % 360 + 360) % 360;
  // In Three.js XZ: 0=东(+X), 90=南(+Z), 180=西(-X), 270=北(-Z)
  const dirs = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'];
  return dirs[Math.round(deg / 45) % 8];
}
let portBadgeSprites = [];

const anglePad = document.getElementById('anglePad');
const padCtx = anglePad ? anglePad.getContext('2d') : null;

function resetArmAngles(n) {
  vState.numArms = n;
  vState.angles = [];
  for (let i = 0; i < n; i++) vState.angles.push((i / n) * Math.PI * 2);
}

function applyHuangjuewanPreset() {
  vState.numArms = 6;
  vState.angles = HUANGJUEWAN_6_ANGLES.slice();
  vState.armLen = 112;
  vState.radius = 38;
  const slR = document.getElementById('slVRadius');
  const valR = document.getElementById('valVRadius');
  if (slR) slR.value = String(vState.radius);
  if (valR) valR.textContent = vState.radius + 'm';
}

function drawAnglePad() {
  if (!anglePad || !padCtx) return;
  const W = anglePad.width, H = anglePad.height;
  const cx = W * 0.5, cy = H * 0.5, R = Math.min(W, H) * 0.39;
  padCtx.clearRect(0, 0, W, H);

  // Subtle polar grid
  padCtx.strokeStyle = '#1e293b';
  padCtx.lineWidth = 1;
  padCtx.beginPath(); padCtx.arc(cx, cy, R, 0, Math.PI * 2); padCtx.stroke();
  padCtx.beginPath(); padCtx.arc(cx, cy, R * 0.5, 0, Math.PI * 2); padCtx.stroke();

  // Draw arms + draggable handles
  for (let i = 0; i < vState.angles.length; i++) {
    const a = vState.angles[i];
    const hx = cx + Math.cos(a) * R;
    const hy = cy + Math.sin(a) * R;

    padCtx.strokeStyle = ARM_COLORS[i % ARM_COLORS.length];
    padCtx.lineWidth = 3;
    padCtx.beginPath(); padCtx.moveTo(cx, cy); padCtx.lineTo(hx, hy); padCtx.stroke();

    padCtx.beginPath();
    padCtx.arc(hx, hy, vState.dragIdx === i ? 10 : 8, 0, Math.PI * 2);
    padCtx.fillStyle = ARM_COLORS[i % ARM_COLORS.length];
    padCtx.fill();
    padCtx.strokeStyle = '#0f172a';
    padCtx.lineWidth = 2;
    padCtx.stroke();

    padCtx.fillStyle = '#0f172a';
    padCtx.font = 'bold 10px Inter, sans-serif';
    padCtx.textAlign = 'center';
    padCtx.textBaseline = 'middle';
    padCtx.fillText(String(i + 1), hx, hy);
  }

  // Center hub dot
  padCtx.beginPath(); padCtx.arc(cx, cy, 5, 0, Math.PI * 2);
  padCtx.fillStyle = '#e2e8f0'; padCtx.fill();
}

function getPadPointer(e) {
  const rect = anglePad.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left) * (anglePad.width / rect.width),
    y: (clientY - rect.top) * (anglePad.height / rect.height),
  };
}

function onPadDown(e) {
  if (!anglePad) return;
  const p = getPadPointer(e);
  const cx = anglePad.width * 0.5, cy = anglePad.height * 0.5, R = Math.min(anglePad.width, anglePad.height) * 0.39;
  let best = -1, bestD = 22;
  for (let i = 0; i < vState.angles.length; i++) {
    const hx = cx + Math.cos(vState.angles[i]) * R;
    const hy = cy + Math.sin(vState.angles[i]) * R;
    const d = Math.hypot(p.x - hx, p.y - hy);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best >= 0) {
    vState.dragIdx = best;
    e.preventDefault();
    drawAnglePad();
  }
}
function onPadMove(e) {
  if (vState.dragIdx < 0 || !anglePad) return;
  e.preventDefault();
  const p = getPadPointer(e);
  const cx = anglePad.width * 0.5, cy = anglePad.height * 0.5;
  let ang = Math.atan2(p.y - cy, p.x - cx);
  if (ang < 0) ang += Math.PI * 2;
  vState.angles[vState.dragIdx] = ang;
  drawAnglePad();
  rebuildViaduct3D();
}
function onPadUp() {
  if (vState.dragIdx >= 0) { vState.dragIdx = -1; drawAnglePad(); }
}
if (anglePad) {
  anglePad.addEventListener('mousedown', onPadDown);
  window.addEventListener('mousemove', onPadMove);
  window.addEventListener('mouseup', onPadUp);
  anglePad.addEventListener('touchstart', onPadDown, { passive: false });
  window.addEventListener('touchmove', onPadMove, { passive: false });
  window.addEventListener('touchend', onPadUp);
}

// Three.js Scene Setup
let threeReady = false;
let scene, camera, renderer, viaductGroup, trafficGroup;
let camTarget = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 10, 0) : { x: 0, y: 10, z: 0 };
let camSph = { radius: 310, theta: 0.72, phi: 0.94 };
let isOrbit = false, isPan = false, lastMouse = { x: 0, y: 0 };
let trafficPaths = [];
let trafficCars = [];
let trainAnimState = { trains: [], slopeCars: [] };
let lastThreeTime = typeof performance !== 'undefined' ? performance.now() : 0;

function updateCamera() {
  if (!camera) return;
  camSph.phi = clamp(camSph.phi, 0.12, 1.48);
  camSph.radius = clamp(camSph.radius, 55, 1400);
  camera.position.set(
    camTarget.x + camSph.radius * Math.sin(camSph.phi) * Math.cos(camSph.theta),
    camTarget.y + camSph.radius * Math.cos(camSph.phi),
    camTarget.z + camSph.radius * Math.sin(camSph.phi) * Math.sin(camSph.theta)
  );
  camera.lookAt(camTarget);
}

function ensureThreeInit() {
  if (threeReady) return;
  threeReady = true;
  const container = document.getElementById('threeContainer');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fbcd6);
  scene.fog = new THREE.Fog(0xaec6dc, 1050, 2800);

  camera = new THREE.PerspectiveCamera(44, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 1, 3600);
  updateCamera();

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);

  // Daylight Cities: Skylines / Transport Fever 2 Lighting
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x4b5d47, 0.58);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff7e6, 0.82);
  sun.position.set(240, 340, 200);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 1200;
  const d = 460;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  const fillLight = new THREE.DirectionalLight(0xc7dcf5, 0.22);
  fillLight.position.set(-110, 95, -90);
  scene.add(fillLight);

  // Sunlit meadow-olive ground + subtle engineering grid (Cities: Skylines / Transport Fever 2 style)
  const groundGeo = new THREE.PlaneGeometry(3400, 3400);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x5c7550, roughness: 0.96, metalness: 0.01 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(1100, 55, 0x4e6543, 0x556c4a);
  grid.position.y = 0.05;
  scene.add(grid);

  viaductGroup = new THREE.Group();
  trafficGroup = new THREE.Group();
  scene.add(viaductGroup);
  scene.add(trafficGroup);

  // Mouse / Touch Orbit + Pan + Zoom
  const dom = renderer.domElement;
  dom.addEventListener('contextmenu', e => e.preventDefault());
  let downPos = { x: 0, y: 0 };
  const tryPickPortBadge = (clientX, clientY) => {
    if (!portBadgeSprites.length || !camera || !renderer) return false;
    const rect = dom.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const hits = ray.intersectObjects(portBadgeSprites, false);
    if (hits.length > 0 && hits[0].object.userData && hits[0].object.userData.portIdx !== undefined) {
      const pIdx = hits[0].object.userData.portIdx;
      if (vState.connectivityMode === 'node' && vState.selectedPort === pIdx) {
        vState.connectivityMode = 'off';
        vState.selectedDestPort = -1;
      } else {
        vState.connectivityMode = 'node';
        vState.selectedPort = pIdx;
        vState.selectedDestPort = -1;
      }
      if (typeof window.syncAllConnectivityUI === 'function') window.syncAllConnectivityUI();
      rebuildViaduct3D();
      return true;
    }
    return false;
  };
  dom.addEventListener('mousedown', (e) => {
    if (e.button === 2) isPan = true; else isOrbit = true;
    lastMouse = { x: e.clientX, y: e.clientY };
    downPos = { x: e.clientX, y: e.clientY };
  });
  dom.addEventListener('click', (e) => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 6) {
      tryPickPortBadge(e.clientX, e.clientY);
    }
  });
  window.addEventListener('mousemove', (e) => {
    if (!isOrbit && !isPan) return;
    const dx = e.clientX - lastMouse.x, dy = e.clientY - lastMouse.y;
    lastMouse = { x: e.clientX, y: e.clientY };
    if (isOrbit) {
      camSph.theta += dx * 0.007;
      camSph.phi -= dy * 0.007;
      updateCamera();
    } else if (isPan) {
      const right = new THREE.Vector3(-Math.sin(camSph.theta), 0, Math.cos(camSph.theta));
      const fwd = new THREE.Vector3(-Math.cos(camSph.theta), 0, -Math.sin(camSph.theta));
      const sp = camSph.radius * 0.0014;
      camTarget.addScaledVector(right, -dx * sp);
      camTarget.addScaledVector(fwd, dy * sp);
      updateCamera();
    }
  });
  window.addEventListener('mouseup', () => { isOrbit = false; isPan = false; });
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    camSph.radius += e.deltaY * 0.14;
    updateCamera();
  }, { passive: false });

  // Mobile Touch Controls: 1-finger Orbit Rotate, 2-finger Pinch Zoom & Pan
  dom.style.touchAction = 'none';
  let touchMode = 'none';
  let lastTouch1 = { x: 0, y: 0 };
  let lastPinchDist = 0;
  let lastPinchMid = { x: 0, y: 0 };
  dom.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      touchMode = 'orbit';
      lastTouch1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      touchMode = 'pinch';
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      lastPinchDist = Math.hypot(dx, dy) || 1;
      lastPinchMid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
        y: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
      };
    }
  }, { passive: false });
  dom.addEventListener('touchmove', (e) => {
    if (touchMode === 'none') return;
    e.preventDefault();
    if (e.touches.length === 1 && touchMode === 'orbit') {
      const dx = e.touches[0].clientX - lastTouch1.x;
      const dy = e.touches[0].clientY - lastTouch1.y;
      lastTouch1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      camSph.theta += dx * 0.0085;
      camSph.phi -= dy * 0.0085;
      updateCamera();
    } else if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const dist = Math.hypot(dx, dy) || 1;
      const mid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
        y: (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
      };
      if (touchMode === 'pinch') {
        const scaleDiff = lastPinchDist - dist;
        camSph.radius += scaleDiff * 0.55;
        const mdx = mid.x - lastPinchMid.x;
        const mdy = mid.y - lastPinchMid.y;
        const right = new THREE.Vector3(-Math.sin(camSph.theta), 0, Math.cos(camSph.theta));
        const fwd = new THREE.Vector3(-Math.cos(camSph.theta), 0, -Math.sin(camSph.theta));
        const sp = camSph.radius * 0.0016;
        camTarget.addScaledVector(right, -mdx * sp);
        camTarget.addScaledVector(fwd, mdy * sp);
        updateCamera();
      }
      touchMode = 'pinch';
      lastPinchDist = dist;
      lastPinchMid = mid;
    }
  }, { passive: false });
  dom.addEventListener('touchend', (e) => {
    if (e.touches.length === 0) touchMode = 'none';
    else if (e.touches.length === 1) {
      touchMode = 'orbit';
      lastTouch1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  });

  rebuildViaduct3D();
  animateThree();
}

function resizeThree() {
  if (!threeReady || !renderer) return;
  const c = document.getElementById('threeContainer');
  const w = Math.max(100, c.clientWidth), h = Math.max(100, c.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

// ============================================================================
// GEOMETRY HELPERS FOR MULTI-LAYER DYNAMIC VIADUCT (ZERO DEAD CIRCLE)
// ============================================================================
function normAngleRad(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function angleDiffRad(a, b) {
  return Math.abs(normAngleRad(a - b));
}

function segIntersectXZ(a, b, c, d) {
  const dx1 = b.x - a.x, dz1 = b.z - a.z;
  const dx2 = d.x - c.x, dz2 = d.z - c.z;
  const denom = dx1 * dz2 - dz1 * dx2;
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((c.x - a.x) * dz2 - (c.z - a.z) * dx2) / denom;
  const u = ((c.x - a.x) * dz1 - (c.z - a.z) * dx1) / denom;
  if (t > 0.04 && t < 0.96 && u > 0.04 && u < 0.96) {
    return { x: a.x + t * dx1, z: a.z + t * dz1, t, u };
  }
  return null;
}

function ptSegDistXZ(px, pz, a, b) {
  const vx = b.x - a.x, vz = b.z - a.z;
  const l2 = vx * vx + vz * vz || 1e-6;
  const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / l2));
  return Math.hypot(px - (a.x + t * vx), pz - (a.z + t * vz));
}

function cubicBezier3D(p0, p1, p2, p3, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push(new THREE.Vector3(
      u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
      u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z
    ));
  }
  return out;
}

/**
 * Pure geometric solver for Huangjuewan-style Multi-Layer Dynamic Viaduct (no Three.js rendering coupling).
 * Returns structured deck descriptors: { mainlines[], ramps[], throughPairs[], layerCount, clearanceM, maxRampGrade }.
 */
function resamplePolyline3D(pts, count) {
  if (pts.length < 2) return pts;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  const total = cum[cum.length - 1] || 1;
  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const d = cum[seg + 1] - cum[seg] || 1e-6;
    const u = Math.max(0, Math.min(1, (target - cum[seg]) / d));
    out.push(new THREE.Vector3(
      pts[seg].x + (pts[seg + 1].x - pts[seg].x) * u,
      pts[seg].y + (pts[seg + 1].y - pts[seg].y) * u,
      pts[seg].z + (pts[seg + 1].z - pts[seg].z) * u
    ));
  }
  return out;
}

function circularMeanAngle(angles) {
  let sx = 0, sz = 0;
  for (const a of angles) { sx += Math.cos(a); sz += Math.sin(a); }
  let res = Math.atan2(sz, sx);
  if (res < 0) res += Math.PI * 2;
  return res;
}

/**
 * Two-Stage Hierarchical Multi-Way Directional Viaduct Solver (Huangjuewan Architecture):
 *  Stage 1: Macro-Cluster Reduction -> merges tightest acute-angle arm pairs (e.g. 1+4 North, 3+5 South)
 *           into compact local counter-clockwise Collector-Distributor (C-D) Sub-Hubs so N=5..6 reduces to M=4 macro legs.
 *  Stage 2: Central M-Way (3 or 4) Full-Connectivity Directional Stack -> continuous opposite through-mainlines
 *           + outer right-turn tangent slips + inner sweeping braided left-turn flyovers (ZERO dead giant outer circle).
 *  Stage 3: Iterative 2D-crossing -> 3D-elevation conflict resolver (Layers 0..4) + Directed-Graph BFS Connectivity Proof.
 */
function analyzeArmGeometry(sorted) {
  const N = sorted.length;
  const sectors = [];
  for (let i = 0; i < N; i++) {
    let diff = sorted[(i + 1) % N].a - sorted[i].a;
    if (diff <= 0) diff += Math.PI * 2;
    sectors.push(diff);
  }
  const sectorDegs = sectors.map(s => (s * 180) / Math.PI);
  const minSepDeg = Math.min(...sectorDegs);
  const maxSepDeg = Math.max(...sectorDegs);
  const meanDeg = 360 / N;
  const variance = sectorDegs.reduce((acc, d) => acc + (d - meanDeg) * (d - meanDeg), 0) / N;
  const stdSepDeg = Math.sqrt(variance);

  const acutePairs = [];
  const wideGaps = [];
  for (let i = 0; i < N; i++) {
    if (sectorDegs[i] < 48) acutePairs.push({ i, j: (i + 1) % N, deg: sectorDegs[i] });
    if (sectorDegs[i] > Math.max(105, meanDeg * 1.45)) wideGaps.push({ i, j: (i + 1) % N, deg: sectorDegs[i] });
  }

  const throughCands = [];
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const err = Math.abs(angleDiffRad(sorted[i].a, sorted[j].a) - Math.PI);
      if (err < 0.49) throughCands.push({ i, j, err });
    }
  }
  return { sectors, sectorDegs, minSepDeg, maxSepDeg, stdSepDeg, acutePairs, wideGaps, throughCands };
}

function pickAutoInterchangeStyle(geo, N) {
  if (N <= 4) return { style: 'compact_stack', reason: `${N}路零环极紧凑叠层` };
  if (geo.acutePairs.length >= 1 && geo.throughCands.length >= 1) {
    return { style: 'compact_stack', reason: '锐角支路+主干直通→走廊编织叠层' };
  }
  if (N >= 5 && geo.maxSepDeg >= 122 && geo.wideGaps.length >= 1) {
    return { style: 'chained_hubs', reason: '大开口扇区→串联子枢纽' };
  }
  return { style: 'compact_stack', reason: `${N}路零环最小占地叠层` };
}

function catmullRom3D(ctrlPts, segSteps = 10) {
  if (ctrlPts.length < 2) return ctrlPts;
  const out = [];
  const n = ctrlPts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrlPts[Math.max(0, i - 1)];
    const p1 = ctrlPts[i];
    const p2 = ctrlPts[i + 1];
    const p3 = ctrlPts[Math.min(n - 1, i + 2)];
    for (let s = 0; s < segSteps; s++) {
      const t = s / segSteps;
      const t2 = t * t, t3 = t2 * t;
      out.push(new THREE.Vector3(
        0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
      ));
    }
  }
  out.push(ctrlPts[n - 1].clone());
  return out;
}

/**
 * Unified Angle-Adaptive Multi-Style Interchange Solver (3~8 ways, arbitrary 360° angles, ZERO dead roundabout):
 *  - 'auto':             Geometry-driven auto selection based on sector angles, acute clusters & through-pairs
 *  - 'turbine':          Outer-Sweeping Turbine (open center, CCW sweeping outer blades + Y-diverges, acute Y-fusion)
 *  - 'pinavia':          Pinavia Outer-Sweeping Layered Arcs (open central void, alternating braided outer petals)
 *  - 'directional_tree': Huangjuewan-style Directional Diverge Tree (through-mainlines + 3-way Dir-Y + outer-sweeping flyovers)
 *  - 'chained_hubs':     Dynamic Split-Axis Chained Sub-Interchanges (splits N>=5 along widest gaps into 2 linked hubs)
 */
function solveHuangjuewanViaductLayout(angles, armLen, R, requestedStyle = 'auto') {
  if (requestedStyle === 'layered_through_v5' && typeof solveLayeredThroughInterchange === 'function') {
    return solveLayeredThroughInterchange(angles, armLen, R);
  }
  if ((requestedStyle === 'double_teardrop' || requestedStyle === 'dynamic_5layer') && typeof solveCollectorInterchangeLayout === 'function') {
    return solveCollectorInterchangeLayout(angles, armLen, R, requestedStyle);
  }
  const LAYER_STEP = 5.4;
  const MIN_CLEAR = 4.9;
  const BASE_Y = 0.6;

  // Normalize all angles to [0, 2*PI) and sort clockwise in XZ plane
  const sorted = angles
    .map((a, idx) => {
      let na = a % (Math.PI * 2);
      if (na < 0) na += Math.PI * 2;
      return { a: na, origIdx: idx, dx: Math.cos(na), dz: Math.sin(na) };
    })
    .sort((x, y) => x.a - y.a);
  const N = sorted.length;
  const geo = analyzeArmGeometry(sorted);

  let activeStyle = requestedStyle || 'auto';
  let autoReason = '';
  if (activeStyle === 'auto') {
    const picked = pickAutoInterchangeStyle(geo, N);
    activeStyle = picked.style;
    autoReason = picked.reason;
  }
  if (activeStyle === 'chained_hubs' && N <= 4) {
    activeStyle = 'directional_tree';
    autoReason = autoReason || '≤4路直接单枢纽';
  }

  const decks = [];
  const mainlines = [];
  const ramps = [];
  const subHubs = [];
  const throughPairs = [];
  const armLayer = new Array(N).fill(0);

  // Directed connectivity graph for 100% mathematical reachability verification
  const graphAdj = new Map();
  const addEdge = (u, v) => {
    if (!graphAdj.has(u)) graphAdj.set(u, new Set());
    graphAdj.get(u).add(v);
  };

  const armYAt = (sIdx, dist) => {
    const targetY = BASE_Y + armLayer[sIdx] * LAYER_STEP;
    const outerY = BASE_Y + (armLayer[sIdx] > 0 ? 2.4 : 0.0);
    const t = Math.max(0, Math.min(1, 1 - (dist - R * 0.65) / Math.max(25, armLen - R * 0.65)));
    const sm = t * t * (3 - 2 * t);
    return outerY + (targetY - outerY) * sm;
  };

  // Right-hand offset along an arm (inward: right = (+dz, -dx))
  const armRightOffset = (sIdx, dist, side) => {
    const A = sorted[sIdx];
    const rx = A.dz, rz = -A.dx;
    return new THREE.Vector3(
      A.dx * dist + rx * side,
      armYAt(sIdx, dist),
      A.dz * dist + rz * side
    );
  };

  const applyVerticalProfile = (pts, startY, endY, peakY) => {
    for (let k = 0; k < pts.length; k++) {
      const t = k / (pts.length - 1);
      const smT = t * t * (3 - 2 * t);
      const base = startY + (endY - startY) * smT;
      const lift = peakY - base;
      const bell = Math.pow(Math.sin(Math.PI * t), 1.45);
      pts[k].y = Math.max(BASE_Y, base + lift * bell);
    }
  };

  // Iterative 2D-crossing -> 3D-elevation conflict resolver (guarantees >= MIN_CLEAR at all crossings)
  const resolveRampVerticalConflicts = (pts, startY, endY, minLayer, ignoreIds = [], maxLayerCap = 5) => {
    const crossingConstraints = [];
    for (let di = 0; di < decks.length; di++) {
      const ex = decks[di];
      const isIgnored = ignoreIds.includes(ex);
      for (let a = 2; a < pts.length - 3; a++) {
        const tA = a / (pts.length - 1);
        if (isIgnored && (tA < 0.18 || tA > 0.82)) continue;
        for (let b = 1; b < ex.pts.length - 2; b++) {
          if (segIntersectXZ(pts[a], pts[a + 1], ex.pts[b], ex.pts[b + 1])) {
            const exY = (ex.pts[b].y + ex.pts[b + 1].y) * 0.5;
            crossingConstraints.push({ k: a, exY, exLayer: ex.layer });
          }
        }
      }
    }

    let bestPtsY = null;
    let bestScore = Infinity;
    let bestLay = minLayer;
    const startLay = Math.max(0, Math.min(minLayer, 2));
    const maxCandLay = Math.max(startLay, Math.min(maxLayerCap, N >= 7 ? 5 : 4));
    for (let candLay = startLay; candLay <= maxCandLay; candLay++) {
      const peakY = BASE_Y + candLay * LAYER_STEP;
      const testPts = pts.map(p => p.clone());
      applyVerticalProfile(testPts, startY, endY, peakY);

      for (let iter = 0; iter < 5; iter++) {
        let adjusted = false;
        for (const cc of crossingConstraints) {
          const curY = testPts[cc.k].y;
          const diff = curY - cc.exY;
          if (Math.abs(diff) < MIN_CLEAR + 0.35) {
            adjusted = true;
            const goUnder = (candLay < cc.exLayer && cc.exY >= BASE_Y + MIN_CLEAR + 1.0 && curY < cc.exY);
            const targetY = goUnder ? (cc.exY - MIN_CLEAR - 0.35) : (cc.exY + MIN_CLEAR + 0.35);
            const delta = targetY - curY;
            const sigma = Math.max(4.0, testPts.length * 0.22);
            for (let k = 1; k < testPts.length - 1; k++) {
              const w = Math.exp(-0.5 * Math.pow((k - cc.k) / sigma, 2));
              const endFade = Math.sin(Math.PI * (k / (testPts.length - 1)));
              testPts[k].y = Math.max(BASE_Y, testPts[k].y + delta * w * Math.min(1, endFade * 2.4));
            }
          }
        }
        if (!adjusted) break;
      }

      for (let pass = 0; pass < 4; pass++) {
        const copy = testPts.map(p => p.y);
        for (let k = 1; k < testPts.length - 1; k++) {
          testPts[k].y = copy[k - 1] * 0.22 + copy[k] * 0.56 + copy[k + 1] * 0.22;
        }
      }
      // Enforce exact 14% Lipschitz vertical slope envelope anchored at both ends (no endpoint cliffs!)
      for (let iter = 0; iter < 6; iter++) {
        for (let k = 1; k < testPts.length - 1; k++) {
          const hdL = Math.hypot(testPts[k].x - testPts[k - 1].x, testPts[k].z - testPts[k - 1].z) || 1;
          const maxDyL = hdL * 0.14;
          if (testPts[k].y > testPts[k - 1].y + maxDyL) testPts[k].y = testPts[k - 1].y + maxDyL;
        }
        for (let k = testPts.length - 2; k >= 1; k--) {
          const hdR = Math.hypot(testPts[k + 1].x - testPts[k].x, testPts[k + 1].z - testPts[k].z) || 1;
          const maxDyR = hdR * 0.14;
          if (testPts[k].y > testPts[k + 1].y + maxDyR) testPts[k].y = testPts[k + 1].y + maxDyR;
        }
      }

      let minClear = 999;
      for (const cc of crossingConstraints) {
        const dy = Math.abs(testPts[cc.k].y - cc.exY);
        if (dy < minClear) minClear = dy;
      }
      let maxGr = 0;
      for (let k = 1; k < testPts.length; k++) {
        const hd = Math.hypot(testPts[k].x - testPts[k - 1].x, testPts[k].z - testPts[k - 1].z) || 1;
        const gr = (Math.abs(testPts[k].y - testPts[k - 1].y) / hd) * 100;
        if (gr > maxGr) maxGr = gr;
      }
      const clearPenalty = (crossingConstraints.length && minClear < MIN_CLEAR) ? (MIN_CLEAR - minClear) * 600 : 0;
      const score = clearPenalty + maxGr + candLay * 1.4;
      if (score < bestScore) {
        bestScore = score;
        bestPtsY = testPts.map(p => p.y);
        bestLay = candLay;
      }
    }

    for (let k = 0; k < pts.length; k++) pts[k].y = bestPtsY[k];
    const maxY = Math.max(...pts.map(p => p.y));
    return Math.min(maxCandLay, Math.max(bestLay, Math.round((maxY - BASE_Y) / LAYER_STEP)));
  };

  // Helper: build an acute-angle 3-way Directional-Y sub-hub for a merged cluster of 2..3 arms
  const buildDirectionalYCluster = (C, ci, goreDist, dArmGore) => {
    const cNode = `cluster_${ci}`;
    const latSep = Math.max(9.0, R * 0.25);
    const hubLayer = 1;
    const hubY = BASE_Y + hubLayer * LAYER_STEP;
    const rx = C.dz, rz = -C.dx;

    C.outPos = new THREE.Vector3(C.dx * goreDist + rx * latSep, hubY, C.dz * goreDist + rz * latSep);
    C.outDir = new THREE.Vector3(-C.dx, 0, -C.dz);
    C.inPos  = new THREE.Vector3(C.dx * goreDist - rx * latSep, hubY, C.dz * goreDist - rz * latSep);
    C.inDir  = new THREE.Vector3(C.dx, 0, C.dz);
    C.parentDeck = null;

    const armPorts = C.arms.map(arm => ({
      arm,
      pIn:  armRightOffset(arm.sIdx, dArmGore, 4.4),
      pOut: armRightOffset(arm.sIdx, dArmGore, -4.4),
      inDir:  new THREE.Vector3(-arm.dx, 0, -arm.dz),
      outDir: new THREE.Vector3(arm.dx, 0, arm.dz),
    }));

    for (const ap of armPorts) {
      const chord = ap.pIn.distanceTo(C.outPos);
      const pull = Math.max(13, chord * 0.42);
      const pts = resamplePolyline3D(cubicBezier3D(
        ap.pIn,
        ap.pIn.clone().add(ap.inDir.clone().multiplyScalar(pull)),
        C.outPos.clone().add(C.outDir.clone().multiplyScalar(-pull * 0.85)),
        C.outPos,
        18
      ), 17);
      const lay = resolveRampVerticalConflicts(pts, ap.pIn.y, C.outPos.y, hubLayer, []);
      const d = { kind: 'y_merge', layer: lay, width: 5.0, pts, clusterIdx: ci };
      ramps.push(d); decks.push(d);
      addEdge(`arm_in_${ap.arm.sIdx}`, cNode);
    }

    for (const ap of armPorts) {
      const chord = C.inPos.distanceTo(ap.pOut);
      const pull = Math.max(13, chord * 0.42);
      const pts = resamplePolyline3D(cubicBezier3D(
        C.inPos,
        C.inPos.clone().add(C.inDir.clone().multiplyScalar(pull * 0.85)),
        ap.pOut.clone().add(ap.outDir.clone().multiplyScalar(-pull)),
        ap.pOut,
        18
      ), 17);
      const lay = resolveRampVerticalConflicts(pts, C.inPos.y, ap.pOut.y, hubLayer, []);
      const d = { kind: 'y_diverge', layer: lay, width: 5.0, pts, clusterIdx: ci };
      ramps.push(d); decks.push(d);
      addEdge(cNode, `arm_out_${ap.arm.sIdx}`);
    }

    for (let k = 0; k < armPorts.length; k++) {
      for (let m = 0; m < armPorts.length; m++) {
        if (k === m) continue;
        const srcP = armPorts[k], dstP = armPorts[m];
        const isOuterRight = (k > m);
        const chord = srcP.pIn.distanceTo(dstP.pOut);
        const pull = Math.max(16, chord * (isOuterRight ? 0.44 : 0.56));
        const pts = resamplePolyline3D(cubicBezier3D(
          srcP.pIn,
          srcP.pIn.clone().add(srcP.inDir.clone().multiplyScalar(pull)),
          dstP.pOut.clone().add(dstP.outDir.clone().multiplyScalar(-pull)),
          dstP.pOut,
          20
        ), 19);
        const lay = resolveRampVerticalConflicts(pts, srcP.pIn.y, dstP.pOut.y, isOuterRight ? 1 : 2, []);
        const d = { kind: isOuterRight ? 'y_outer_slip' : 'y_overpass', layer: lay, width: 4.8, pts, clusterIdx: ci };
        ramps.push(d); decks.push(d);
        addEdge(`arm_in_${srcP.arm.sIdx}`, `arm_out_${dstP.arm.sIdx}`);
      }
    }
    subHubs.push({ ci, cx: C.dx * goreDist, cz: C.dz * goreDist, midAngle: C.midAngle, type: 'directional_y' });
  };

  // Helper: build outer-sweeping CCW arc from srcP -> dstP orbiting strictly outside R_eye
  const buildOuterSweepCurve = (p0, dir0, p3, dir3, angStart, angEnd, sweepR, steps = 28) => {
    // Travel CCW (decreasing angle in XZ clockwise coords) from angStart to angEnd
    let ccwSpan = angStart - angEnd;
    while (ccwSpan <= 0) ccwSpan += Math.PI * 2;
    const ctrl = [p0.clone()];
    const p1 = p0.clone().add(dir0.clone().multiplyScalar(Math.min(26, sweepR * 0.38)));
    ctrl.push(p1);
    const arcPtsCount = Math.max(2, Math.min(5, Math.ceil(ccwSpan / 0.72)));
    for (let s = 1; s <= arcPtsCount; s++) {
      const f = s / (arcPtsCount + 1);
      const ang = angStart - ccwSpan * f;
      const rLocal = sweepR * (1.0 + 0.06 * Math.sin(Math.PI * f));
      ctrl.push(new THREE.Vector3(Math.cos(ang) * rLocal, (p0.y + p3.y) * 0.5, Math.sin(ang) * rLocal));
    }
    const p2 = p3.clone().add(dir3.clone().multiplyScalar(-Math.min(26, sweepR * 0.38)));
    ctrl.push(p2);
    ctrl.push(p3.clone());
    return resamplePolyline3D(catmullRom3D(ctrl, 8), steps);
  };

  let clusters = sorted.map((arm, sIdx) => ({
    arms: [{ ...arm, sIdx }],
    midAngle: arm.a,
    dx: arm.dx,
    dz: arm.dz,
    isSubHub: false,
  }));

  // ==========================================================================
  // STYLE A (CENTER-EXPRESSWAY TURBINE) & STYLE B (HOLLOW-CENTER PINAVIA)
  // ==========================================================================
  if (activeStyle === 'turbine' || activeStyle === 'pinavia') {
    const isPinavia = (activeStyle === 'pinavia');

    // Angle-adaptive acute-angle fusion: merge any adjacent arms < 44° into a 3-way Directional-Y leg!
    const ACUTE_MERGE_RAD = (44 * Math.PI) / 180;
    while (clusters.length > 3) {
      let bestI = -1, bestSep = Infinity;
      for (let i = 0; i < clusters.length; i++) {
        const j = (i + 1) % clusters.length;
        if (clusters[i].arms.length + clusters[j].arms.length > 3) continue;
        let sep = clusters[j].midAngle - clusters[i].midAngle;
        if (sep <= 0) sep += Math.PI * 2;
        if (sep < ACUTE_MERGE_RAD && sep < bestSep) { bestSep = sep; bestI = i; }
      }
      if (bestI < 0) break;
      const j = (bestI + 1) % clusters.length;
      const mergedArms = clusters[bestI].arms.concat(clusters[j].arms);
      const midA = circularMeanAngle(mergedArms.map(x => x.a));
      const merged = { arms: mergedArms, midAngle: midA, dx: Math.cos(midA), dz: Math.sin(midA), isSubHub: true };
      if (j === 0) { clusters[bestI] = merged; clusters.shift(); }
      else { clusters.splice(bestI, 2, merged); }
    }
    clusters.sort((a, b) => a.midAngle - b.midAngle);
    const K = clusters.length;

    // Helper: pick an upstream tangential tap point on a sweeping spine that is >= 26m away from dstP
    const pickUpstreamTap = (spinePts, dstPos) => {
      let bestK = Math.floor(spinePts.length * 0.45);
      let bestScore = Infinity;
      for (let k = 3; k < spinePts.length - 4; k++) {
        const p = spinePts[k];
        const dist = Math.hypot(dstPos.x - p.x, dstPos.z - p.z);
        if (dist < 26) continue;
        const tx = spinePts[k + 1].x - spinePts[k - 1].x;
        const tz = spinePts[k + 1].z - spinePts[k - 1].z;
        const tl = Math.hypot(tx, tz) || 1;
        const vx = (dstPos.x - p.x) / dist, vz = (dstPos.z - p.z) / dist;
        const dot = (tx / tl) * vx + (tz / tl) * vz;
        if (dot < 0.15) continue;
        const score = Math.abs(dist - 44) - dot * 22;
        if (score < bestScore) { bestScore = score; bestK = k; }
      }
      return bestK;
    };

    const usedArms = new Set();
    const clusterThroughPartner = new Array(K).fill(-1);

    if (!isPinavia) {
      // --- STYLE A (REAL CENTER-EXPRESSWAY TURBINE): UTILIZE CENTER FOR THROUGH-MAINLINES! ---
      // Detect near-collinear opposite cluster pairs (|Δθ - 180°| < 26°) and run them STRAIGHT THROUGH (0,0)!
      const pairCands = [];
      for (let ci = 0; ci < K; ci++) {
        for (let cj = ci + 1; cj < K; cj++) {
          const err = Math.abs(angleDiffRad(clusters[ci].midAngle, clusters[cj].midAngle) - Math.PI);
          if (err < 0.46) {
            const singleScore = (!clusters[ci].isSubHub && !clusters[cj].isSubHub) ? 0 : 1;
            pairCands.push({ ci, cj, err, singleScore });
          }
        }
      }
      pairCands.sort((a, b) => (a.singleScore - b.singleScore) || (a.err - b.err));
      const usedClusters = new Set();
      let throughCount = 0;
      for (const pc of pairCands) {
        if (usedClusters.has(pc.ci) || usedClusters.has(pc.cj)) continue;
        // Cap stacked straight center bridges at 3 layers (Layers 0, 1, 2) so center stays sleek
        if (throughCount >= 3) break;
        usedClusters.add(pc.ci);
        usedClusters.add(pc.cj);
        clusterThroughPartner[pc.ci] = pc.cj;
        clusterThroughPartner[pc.cj] = pc.ci;

        const cA = clusters[pc.ci], cB = clusters[pc.cj];
        const lay = throughCount; // 0, 1, 2
        throughCount++;

        if (!cA.isSubHub && !cB.isSubHub) {
          const aIdx = cA.arms[0].sIdx, bIdx = cB.arms[0].sIdx;
          usedArms.add(aIdx); usedArms.add(bIdx);
          armLayer[aIdx] = lay; armLayer[bIdx] = lay;
          throughPairs.push({ i: aIdx, j: bIdx, layer: lay, isPrimary: lay === 0 });

          const A = sorted[aIdx], B = sorted[bIdx];
          const yPeak = BASE_Y + lay * LAYER_STEP;
          const p0 = new THREE.Vector3(A.dx * armLen, armYAt(aIdx, armLen), A.dz * armLen);
          const p3 = new THREE.Vector3(B.dx * armLen, armYAt(bIdx, armLen), B.dz * armLen);
          const p1 = new THREE.Vector3(A.dx * (armLen * 0.34), yPeak, A.dz * (armLen * 0.34));
          const p2 = new THREE.Vector3(B.dx * (armLen * 0.34), yPeak, B.dz * (armLen * 0.34));
          const pts = resamplePolyline3D(cubicBezier3D(p0, p1, p2, p3, 36), 33);
          for (let k = 0; k < pts.length; k++) {
            const distC = Math.hypot(pts[k].x, pts[k].z);
            const t = Math.max(0, Math.min(1, 1 - (distC - R * 0.65) / Math.max(25, armLen - R * 0.65)));
            const sm = t * t * (3 - 2 * t);
            const outerY = BASE_Y + (lay > 0 ? 2.0 : 0.0);
            pts[k].y = outerY + (yPeak - outerY) * sm;
          }
          const item = { kind: 'mainline', isPrimary: (lay === 0), layer: lay, width: lay === 0 ? 11.4 : 9.8, pts, aIdx, bIdx };
          mainlines.push(item); decks.push(item);
          addEdge(`arm_in_${aIdx}`, `arm_out_${bIdx}`);
          addEdge(`arm_in_${bIdx}`, `arm_out_${aIdx}`);
          addEdge(`cluster_${pc.ci}`, `cluster_${pc.cj}`);
          addEdge(`cluster_${pc.cj}`, `cluster_${pc.ci}`);
        }
      }
    }

    // Approach mainlines for any arm not already part of a straight center through-expressway
    const eyeStopDist = isPinavia ? R * 0.90 : R * 0.56;
    const dGoreSingle = Math.min(armLen - 10, R * (isPinavia ? 1.72 : 1.88));
    for (let i = 0; i < N; i++) {
      if (usedArms.has(i)) continue;
      armLayer[i] = 0;
      const A = sorted[i];
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const dist = armLen * (1 - k / 14) + eyeStopDist * (k / 14);
        pts.push(new THREE.Vector3(A.dx * dist, BASE_Y, A.dz * dist));
      }
      const item = { kind: 'mainline', isPrimary: (i % 2 === 0), layer: 0, width: 9.8, pts, aIdx: i, bIdx: -1 };
      mainlines.push(item); decks.push(item);
    }

    // Build ports (single arm or acute Directional-Y)
    for (let ci = 0; ci < K; ci++) {
      const C = clusters[ci];
      const cNode = `cluster_${ci}`;
      if (C.isSubHub) {
        buildDirectionalYCluster(C, ci, Math.min(armLen * 0.48, R * 1.38), Math.min(armLen - 8, R * 2.15));
      } else {
        const arm = C.arms[0];
        C.outPos = armRightOffset(arm.sIdx, dGoreSingle, 4.8);
        C.outDir = new THREE.Vector3(-arm.dx, 0, -arm.dz);
        C.inPos  = armRightOffset(arm.sIdx, dGoreSingle, -4.8);
        C.inDir  = new THREE.Vector3(arm.dx, 0, arm.dz);
        C.parentDeck = mainlines.find(m => m.aIdx === arm.sIdx || m.bIdx === arm.sIdx) || null;
        addEdge(`arm_in_${arm.sIdx}`, cNode);
        addEdge(cNode, `arm_out_${arm.sIdx}`);
      }
    }

    // 1. Outer Right-Turn Tangent Slips (ci -> rightIdx)
    for (let ci = 0; ci < K; ci++) {
      const srcC = clusters[ci];
      const rightIdx = (ci - 1 + K) % K;
      const dstC = clusters[rightIdx];
      const p0 = srcC.outPos.clone(), p3 = dstC.inPos.clone();
      const chord = Math.hypot(p3.x - p0.x, p3.z - p0.z);
      const pull = Math.min(R * 1.25, Math.max(20, chord * 0.42));
      const pts = resamplePolyline3D(cubicBezier3D(
        p0,
        p0.clone().add(srcC.outDir.clone().multiplyScalar(pull)),
        p3.clone().add(dstC.inDir.clone().multiplyScalar(-pull)),
        p3,
        22
      ), 21);
      const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 0, [srcC.parentDeck, dstC.parentDeck], 3);
      const item = { kind: 'direct_slip', layer: lay, width: 5.2, pts, fromCluster: ci, toCluster: rightIdx };
      ramps.push(item); decks.push(item);
      addEdge(`cluster_${ci}`, `cluster_${rightIdx}`);
    }

    // 2. STYLE B (PINAVIA: HOLLOW-CENTER BRAIDED LOTUS) vs STYLE A (CENTER-EXPRESSWAY TURBINE)
    if (isPinavia) {
      const petalR = R * (1.28 + 0.05 * Math.max(0, K - 4));
      const voidR  = R * (0.68 + 0.04 * Math.max(0, K - 4));
      for (let ci = 0; ci < K; ci++) {
        const srcC = clusters[ci];
        const leftIdx = (ci + 1) % K;
        const dstL = clusters[leftIdx];

        let cwGap = dstL.midAngle - srcC.midAngle;
        while (cwGap <= 0) cwGap += Math.PI * 2;
        const midAngL = srcC.midAngle + cwGap * 0.5;
        const apexL = new THREE.Vector3(Math.cos(midAngL) * petalR, (srcC.outPos.y + dstL.inPos.y) * 0.5, Math.sin(midAngL) * petalR);
        const p1L = srcC.outPos.clone().add(srcC.outDir.clone().multiplyScalar(Math.min(28, R * 0.65)));
        const p2L = dstL.inPos.clone().add(dstL.inDir.clone().multiplyScalar(-Math.min(28, R * 0.65)));
        const petalPts = resamplePolyline3D(catmullRom3D([srcC.outPos, p1L, apexL, p2L, dstL.inPos], 8), 26);
        const prefLayL = (ci % 2 === 0) ? 1 : 2;
        const petalLay = resolveRampVerticalConflicts(petalPts, srcC.outPos.y, dstL.inPos.y, prefLayL, [srcC.parentDeck, dstL.parentDeck], 3);
        const petalDeck = { kind: 'pinavia_petal', layer: petalLay, width: 5.4, pts: petalPts, fromCluster: ci, toCluster: leftIdx };
        ramps.push(petalDeck); decks.push(petalDeck);
        addEdge(`cluster_${ci}`, `cluster_${leftIdx}`);

        const farTargets = [];
        for (let step = 2; step < K - 1; step++) {
          farTargets.push((ci - step + K) % K);
        }
        if (farTargets.length > 0) {
          const endFar = farTargets[farTargets.length - 1];
          const dstFar = clusters[endFar];
          const bowPts = buildOuterSweepCurve(
            srcC.outPos, srcC.outDir,
            dstFar.inPos, dstFar.inDir,
            srcC.midAngle, dstFar.midAngle,
            voidR + (ci % 2) * 5.0, 28
          );
          const bowLay = resolveRampVerticalConflicts(bowPts, srcC.outPos.y, dstFar.inPos.y, (ci % 2 === 0) ? 1 : 2, [srcC.parentDeck, dstFar.parentDeck], 3);
          const bowDeck = { kind: 'pinavia_bow', layer: bowLay, width: 5.2, pts: bowPts, fromCluster: ci, toCluster: endFar };
          ramps.push(bowDeck); decks.push(bowDeck);
          addEdge(`cluster_${ci}`, `cluster_${endFar}`);

          for (let ti = 0; ti < farTargets.length - 1; ti++) {
            const tIdx = farTargets[ti];
            const dstT = clusters[tIdx];
            const tapK = pickUpstreamTap(bowPts, dstT.inPos);
            const tapP = bowPts[tapK].clone();
            const tapDir = bowPts[tapK + 1].clone().sub(bowPts[tapK - 1]).setY(0).normalize();
            const chord = tapP.distanceTo(dstT.inPos);
            const pull = Math.max(14, Math.min(R * 0.85, chord * 0.42));
            const bPts = resamplePolyline3D(cubicBezier3D(
              tapP,
              tapP.clone().add(tapDir.clone().multiplyScalar(pull)),
              dstT.inPos.clone().add(dstT.inDir.clone().multiplyScalar(-pull)),
              dstT.inPos,
              18
            ), 17);
            const bLay = resolveRampVerticalConflicts(bPts, tapP.y, dstT.inPos.y, Math.max(1, bowLay), [bowDeck, dstT.parentDeck], 3);
            const bDeck = { kind: 'pinavia_diverge', layer: bLay, width: 4.8, pts: bPts, fromCluster: ci, toCluster: tIdx };
            ramps.push(bDeck); decks.push(bDeck);
            addEdge(`cluster_${ci}`, `cluster_${tIdx}`);
          }
        }
      }
    } else {
      // --- STYLE A (REAL CENTER-EXPRESSWAY TURBINE) ---
      // 2A. Interior Center-Crossing Express Chords:
      //     - If clusterThroughPartner[ci] is a subHub pair (not already linked by a straight single-arm mainline),
      //       run a direct center-crossing express trunk straight through (0,0)!
      //     - If clusterThroughPartner[ci] === -1 (e.g. odd 5-way / 7-way!), route the farthest-diagonal target
      //       (step = Math.floor(K/2)) as a high-speed INNER CHORD sweeping gracefully through the center (0.28R)
      //       so interior space is actively utilized and far-diagonal distance is cut nearly in half!
      const centerHandled = Array.from({ length: K }, () => new Set());
      for (let ci = 0; ci < K; ci++) {
        const srcC = clusters[ci];
        const tp = clusterThroughPartner[ci];
        if (tp >= 0) {
          centerHandled[ci].add(tp);
          // If either side is a subHub (e.g. Huangjuewan North/South), build explicit center-crossing C-D trunk!
          if (srcC.isSubHub || clusters[tp].isSubHub) {
            const dstC = clusters[tp];
            const p0 = srcC.outPos.clone(), p3 = dstC.inPos.clone();
            const chord = p0.distanceTo(p3);
            const pull = Math.min(R * 1.05, chord * 0.36);
            const pts = resamplePolyline3D(cubicBezier3D(
              p0,
              p0.clone().add(srcC.outDir.clone().multiplyScalar(pull)),
              p3.clone().add(dstC.inDir.clone().multiplyScalar(-pull)),
              p3,
              28
            ), 25);
            const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 1, [srcC.parentDeck, dstC.parentDeck], 4);
            const item = { kind: 'center_express', layer: lay, width: 5.4, pts, fromCluster: ci, toCluster: tp };
            ramps.push(item); decks.push(item);
            addEdge(`cluster_${ci}`, `cluster_${tp}`);
          }
        } else if (K >= 5) {
          // Odd / non-collinear leg: shoot far-diagonal express chord straight across the interior (0.26R)!
          const farIdx = (ci - Math.floor(K / 2) + K) % K;
          const dstF = clusters[farIdx];
          const p0 = srcC.outPos.clone(), p3 = dstF.inPos.clone();
          const midAng = circularMeanAngle([srcC.midAngle, dstF.midAngle]);
          // Pass through interior at radius 0.24R (actively using the interior space!)
          const innerMid = new THREE.Vector3(Math.cos(midAng) * (R * 0.24), (p0.y + p3.y) * 0.5, Math.sin(midAng) * (R * 0.24));
          const p1 = p0.clone().add(srcC.outDir.clone().multiplyScalar(Math.min(R * 0.85, 32)));
          const p2 = p3.clone().add(dstF.inDir.clone().multiplyScalar(-Math.min(R * 0.85, 32)));
          const pts = resamplePolyline3D(catmullRom3D([p0, p1, innerMid, p2, p3], 8), 27);
          const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 1, [srcC.parentDeck, dstF.parentDeck], 4);
          const item = { kind: 'center_express', layer: lay, width: 5.2, pts, fromCluster: ci, toCluster: farIdx };
          ramps.push(item); decks.push(item);
          addEdge(`cluster_${ci}`, `cluster_${farIdx}`);
          centerHandled[ci].add(farIdx);
        }
      }

      // 2B. Outer-Sweeping CCW Turbine Blades ONLY for Left-Turns & Remaining Non-Through Turns!
      // Sweeps gracefully around the outside of the central expressways (Jacksonville Turbine geometry!)
      const bladeBaseR = R * (1.16 + 0.05 * Math.max(0, K - 4));
      for (let ci = 0; ci < K; ci++) {
        const srcC = clusters[ci];
        const rightIdx = (ci - 1 + K) % K;
        const targets = [];
        for (let step = 2; step < K; step++) {
          const tIdx = (ci - step + K) % K;
          if (tIdx === rightIdx || centerHandled[ci].has(tIdx)) continue;
          targets.push(tIdx);
        }
        if (targets.length === 0) continue;

        const endIdx = targets[targets.length - 1]; // leftIdx (outer CCW left-turn blade!)
        const dstEnd = clusters[endIdx];
        const bladeR = bladeBaseR + (ci % 2) * 5.5;
        const bladePts = buildOuterSweepCurve(
          srcC.outPos, srcC.outDir,
          dstEnd.inPos, dstEnd.inDir,
          srcC.midAngle, dstEnd.midAngle,
          bladeR, 32
        );
        const prefLay = (ci % 2 === 0) ? 1 : 2;
        const bladeLay = resolveRampVerticalConflicts(bladePts, srcC.outPos.y, dstEnd.inPos.y, prefLay, [srcC.parentDeck, dstEnd.parentDeck], 4);
        const bladeDeck = { kind: 'turbine_blade', layer: bladeLay, width: 5.4, pts: bladePts, fromCluster: ci, toCluster: endIdx };
        ramps.push(bladeDeck); decks.push(bladeDeck);
        addEdge(`cluster_${ci}`, `cluster_${endIdx}`);

        // Same-direction tangential Y-diverge offshoots for any remaining oblique non-through targets
        for (let ti = 0; ti < targets.length - 1; ti++) {
          const tIdx = targets[ti];
          const dstT = clusters[tIdx];
          const tapK = pickUpstreamTap(bladePts, dstT.inPos);
          const tapP = bladePts[tapK].clone();
          const tapDir = bladePts[tapK + 1].clone().sub(bladePts[tapK - 1]).setY(0).normalize();
          const chord = tapP.distanceTo(dstT.inPos);
          const pull = Math.max(14, Math.min(R * 0.88, chord * 0.42));
          const bPts = resamplePolyline3D(cubicBezier3D(
            tapP,
            tapP.clone().add(tapDir.clone().multiplyScalar(pull)),
            dstT.inPos.clone().add(dstT.inDir.clone().multiplyScalar(-pull)),
            dstT.inPos,
            18
          ), 17);
          const bLay = resolveRampVerticalConflicts(bPts, tapP.y, dstT.inPos.y, Math.max(1, bladeLay), [bladeDeck, dstT.parentDeck], 4);
          const bDeck = { kind: 'turbine_diverge', layer: bLay, width: 4.8, pts: bPts, fromCluster: ci, toCluster: tIdx };
          ramps.push(bDeck); decks.push(bDeck);
          addEdge(`cluster_${ci}`, `cluster_${tIdx}`);
        }
      }
    }
  }
  // ==========================================================================
  // STYLE D: CHAINED SUB-INTERCHANGES (DYNAMIC SPLIT-AXIS 2-HUB ARCHITECTURE)
  // ==========================================================================
  else if (activeStyle === 'chained_hubs') {
    // Find the best split into two balanced groups A (size nA) and B (size nB) maximizing the two boundary gaps!
    const targetA = Math.floor(N / 2);
    let bestStart = 0, bestGapScore = -1;
    for (let s = 0; s < N; s++) {
      const gap1 = geo.sectors[(s - 1 + N) % N];
      const gap2 = geo.sectors[(s + targetA - 1) % N];
      const score = gap1 + gap2 + Math.min(gap1, gap2) * 0.5;
      if (score > bestGapScore) { bestGapScore = score; bestStart = s; }
    }
    const groupA = [], groupB = [];
    for (let k = 0; k < N; k++) {
      const sIdx = (bestStart + k) % N;
      if (k < targetA) groupA.push({ ...sorted[sIdx], sIdx });
      else groupB.push({ ...sorted[sIdx], sIdx });
    }

    const midA = circularMeanAngle(groupA.map(x => x.a));
    const midB = circularMeanAngle(groupB.map(x => x.a));
    // Spine unit vector from Hub A -> Hub B
    const rawDx = Math.cos(midB) - Math.cos(midA);
    const rawDz = Math.sin(midB) - Math.sin(midA);
    const rawLen = Math.hypot(rawDx, rawDz) || 1;
    const spDx = rawDx / rawLen, spDz = rawDz / rawLen;
    const spRx = spDz, spRz = -spDx; // right-hand side of A->B

    const spineHalf = Math.max(24, R * 0.78);
    const hubA = new THREE.Vector3(-spDx * spineHalf, BASE_Y + LAYER_STEP, -spDz * spineHalf);
    const hubB = new THREE.Vector3( spDx * spineHalf, BASE_Y + LAYER_STEP,  spDz * spineHalf);
    subHubs.push({ ci: 0, cx: hubA.x, cz: hubA.z, midAngle: midA, type: 'chained_hub' });
    subHubs.push({ ci: 1, cx: hubB.x, cz: hubB.z, midAngle: midB, type: 'chained_hub' });

    // Dual-direction express spine between Hub A and Hub B (Layer 1)
    const latSep = 7.5;
    const aOut = new THREE.Vector3(hubA.x + spRx * latSep, hubA.y, hubA.z + spRz * latSep);
    const bIn  = new THREE.Vector3(hubB.x + spRx * latSep, hubB.y, hubB.z + spRz * latSep);
    const bOut = new THREE.Vector3(hubB.x - spRx * latSep, hubB.y, hubB.z - spRz * latSep);
    const aIn  = new THREE.Vector3(hubA.x - spRx * latSep, hubA.y, hubA.z - spRz * latSep);
    const dirAB = new THREE.Vector3(spDx, 0, spDz);
    const dirBA = new THREE.Vector3(-spDx, 0, -spDz);

    const buildSpineDeck = (p0, p1) => {
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14;
        pts.push(new THREE.Vector3(lerp(p0.x, p1.x, t), p0.y, lerp(p0.z, p1.z, t)));
      }
      const d = { kind: 'mainline', isPrimary: true, layer: 1, width: 7.4, pts, aIdx: -1, bIdx: -1 };
      mainlines.push(d); decks.push(d);
      return d;
    };
    const spineAB = buildSpineDeck(aOut, bIn);
    const spineBA = buildSpineDeck(bOut, aIn);
    addEdge('hubA_spine_out', 'hubB_spine_in');
    addEdge('hubB_spine_out', 'hubA_spine_in');

    // Approach mainlines for all arms (stopping cleanly near their local hub)
    const dGore = Math.min(armLen - 10, R * 1.78);
    for (let i = 0; i < N; i++) {
      armLayer[i] = 0;
      const A = sorted[i];
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const dist = armLen * (1 - k / 12) + (dGore * 0.72) * (k / 12);
        pts.push(new THREE.Vector3(A.dx * dist, BASE_Y, A.dz * dist));
      }
      const d = { kind: 'mainline', isPrimary: false, layer: 0, width: 9.6, pts, aIdx: i, bIdx: -1 };
      mainlines.push(d); decks.push(d);
    }

    // Helper: wire one sub-hub (arms <-> spine + intra-hub outer slips & directional flyovers)
    const wireChainedHub = (grp, hubId, spOutPos, spOutDir, spInPos, spInDir, spOutDeck, spInDeck) => {
      const ports = grp.map(arm => ({
        arm,
        pIn:  armRightOffset(arm.sIdx, dGore, 4.4),
        pOut: armRightOffset(arm.sIdx, dGore, -4.4),
        inDir:  new THREE.Vector3(-arm.dx, 0, -arm.dz),
        outDir: new THREE.Vector3(arm.dx, 0, arm.dz),
        deck: mainlines.find(m => m.aIdx === arm.sIdx),
      }));

      // 1. Arm -> Spine Out (same-direction merge into express spine)
      for (const ap of ports) {
        const chord = ap.pIn.distanceTo(spOutPos);
        const pull = Math.max(14, chord * 0.42);
        const pts = resamplePolyline3D(cubicBezier3D(
          ap.pIn,
          ap.pIn.clone().add(ap.inDir.clone().multiplyScalar(pull)),
          spOutPos.clone().add(spOutDir.clone().multiplyScalar(-pull)),
          spOutPos,
          20
        ), 19);
        const lay = resolveRampVerticalConflicts(pts, ap.pIn.y, spOutPos.y, 1, [ap.deck, spOutDeck], 4);
        const d = { kind: 'hub_merge', layer: lay, width: 5.0, pts };
        ramps.push(d); decks.push(d);
        addEdge(`arm_in_${ap.arm.sIdx}`, `${hubId}_spine_out`);
      }

      // 2. Spine In -> Arm (same-direction diverge from express spine)
      for (const ap of ports) {
        const chord = spInPos.distanceTo(ap.pOut);
        const pull = Math.max(14, chord * 0.42);
        const pts = resamplePolyline3D(cubicBezier3D(
          spInPos,
          spInPos.clone().add(spInDir.clone().multiplyScalar(pull)),
          ap.pOut.clone().add(ap.outDir.clone().multiplyScalar(-pull)),
          ap.pOut,
          20
        ), 19);
        const lay = resolveRampVerticalConflicts(pts, spInPos.y, ap.pOut.y, 1, [spInDeck, ap.deck], 4);
        const d = { kind: 'hub_diverge', layer: lay, width: 5.0, pts };
        ramps.push(d); decks.push(d);
        addEdge(`${hubId}_spine_in`, `arm_out_${ap.arm.sIdx}`);
      }

      // 3. Intra-Hub connections (outer right-turn slip + grade-separated directional ramp)
      for (let k = 0; k < ports.length; k++) {
        for (let m = 0; m < ports.length; m++) {
          if (k === m) continue;
          const src = ports[k], dst = ports[m];
          const isOuterRight = (k > m);
          const chord = src.pIn.distanceTo(dst.pOut);
          const pull = Math.max(16, chord * (isOuterRight ? 0.40 : 0.50));
          const pts = resamplePolyline3D(cubicBezier3D(
            src.pIn,
            src.pIn.clone().add(src.inDir.clone().multiplyScalar(pull)),
            dst.pOut.clone().add(dst.outDir.clone().multiplyScalar(-pull)),
            dst.pOut,
            20
          ), 19);
          const lay = resolveRampVerticalConflicts(pts, src.pIn.y, dst.pOut.y, isOuterRight ? 0 : 2, [src.deck, dst.deck], 4);
          const d = { kind: isOuterRight ? 'direct_slip' : 'flyover', layer: lay, width: 4.8, pts };
          ramps.push(d); decks.push(d);
          addEdge(`arm_in_${src.arm.sIdx}`, `arm_out_${dst.arm.sIdx}`);
        }
      }
    };

    wireChainedHub(groupA, 'hubA', aOut, dirAB, aIn, dirBA, spineAB, spineBA);
    wireChainedHub(groupB, 'hubB', bOut, dirBA, bIn, dirAB, spineBA, spineAB);
  }
  // ==========================================================================
  // STYLE E: CORRIDOR-HUGGING BRAIDED STACK (ZERO RING, ULTRA-CLEAN 8~16 RAMPS)
  // Matches real-world Shanghai Yan'an & Huangjuewan (1000129286.png) topology:
  //  1) Select up to 4 Core Corridor Legs (preferring 2 near-opposite through-pairs)
  //  2) Build ONE sleek, compact central braided 4-way stack (only 8 ramps: 4 shallow-tangent
  //     corridor-hugging right-turn slips + 4 tight cat's-eye braided inner left-turn flyovers)
  //  3) Every extra arm (5th..8th) smoothly Y-merges into & Y-diverges from its nearest Core
  //     Corridor upstream of the stack (just 2 sleek ramps per extra arm — ZERO detached rings
  //     or cluttered 6-ramp sub-hubs! Total: 4w=8, 5w=10, 6w=12, 7w=14, 8w=16 ramps, 100% full conn!)
  // ==========================================================================
  else if (activeStyle === 'compact_stack') {
    // 1. Identify up to 2 best opposite through-pairs for the Core Cross
    const coreSet = new Set();
    const pairCands = [];
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const err = Math.abs(angleDiffRad(sorted[i].a, sorted[j].a) - Math.PI);
        if (err < 0.48) pairCands.push({ i, j, err });
      }
    }
    pairCands.sort((a, b) => a.err - b.err);

    const usedArms = new Set();
    for (const pc of pairCands) {
      if (usedArms.has(pc.i) || usedArms.has(pc.j)) continue;
      if (throughPairs.length >= 2) break;
      // Ensure 2nd pair is reasonably orthogonal to 1st pair (>= 50° away)
      if (throughPairs.length === 1) {
        const refA = sorted[throughPairs[0].i].a;
        const d1 = Math.min(angleDiffRad(sorted[pc.i].a, refA), angleDiffRad(sorted[pc.j].a, refA));
        if (d1 < 0.82) continue;
      }
      usedArms.add(pc.i); usedArms.add(pc.j);
      coreSet.add(pc.i); coreSet.add(pc.j);
      const lay = throughPairs.length === 0 ? 1 : 0; // Primary elevated on L1, cross on L0
      throughPairs.push({ i: pc.i, j: pc.j, layer: lay, isPrimary: throughPairs.length === 0 });
      armLayer[pc.i] = lay; armLayer[pc.j] = lay;
    }

    // Fill coreSet up to min(4, N) with the most angularly separated remaining arms
    const targetCore = Math.min(4, N);
    while (coreSet.size < targetCore) {
      let bestI = -1, bestMinSep = -1;
      for (let i = 0; i < N; i++) {
        if (coreSet.has(i)) continue;
        let minSep = Math.PI * 2;
        if (coreSet.size === 0) {
          minSep = 1;
        } else {
          for (const c of coreSet) {
            minSep = Math.min(minSep, angleDiffRad(sorted[i].a, sorted[c].a));
          }
        }
        if (minSep > bestMinSep) { bestMinSep = minSep; bestI = i; }
      }
      if (bestI < 0) break;
      coreSet.add(bestI);
      armLayer[bestI] = 0;
    }

    const coreIdxs = Array.from(coreSet).sort((a, b) => sorted[a].a - sorted[b].a);
    const M = coreIdxs.length;

    // Assign every extra (non-core) arm to its angularly nearest core corridor arm
    const extraByCore = new Map();
    for (const c of coreIdxs) extraByCore.set(c, []);
    for (let i = 0; i < N; i++) {
      if (coreSet.has(i)) continue;
      let bestC = coreIdxs[0], bestD = Infinity;
      for (const c of coreIdxs) {
        const d = angleDiffRad(sorted[i].a, sorted[c].a);
        if (d < bestD) { bestD = d; bestC = c; }
      }
      extraByCore.get(bestC).push(i);
      armLayer[i] = 0;
    }

    // Also detect any remaining opposite pair among extra arms (e.g. 4<->3 diagonal arterial in Huangjuewan!)
    for (const pc of pairCands) {
      if (usedArms.has(pc.i) || usedArms.has(pc.j)) continue;
      usedArms.add(pc.i); usedArms.add(pc.j);
      throughPairs.push({ i: pc.i, j: pc.j, layer: 0, isPrimary: false });
      armLayer[pc.i] = 0; armLayer[pc.j] = 0;
    }

    // 2. Build Continuous Through-Mainlines (6<->2 elevated L1, 1<->5 & 4<->3 ground L0!)
    for (const tp of throughPairs) {
      const A = sorted[tp.i], B = sorted[tp.j];
      const yPeak = BASE_Y + tp.layer * LAYER_STEP;
      const p0 = new THREE.Vector3(A.dx * armLen, armYAt(tp.i, armLen), A.dz * armLen);
      const p3 = new THREE.Vector3(B.dx * armLen, armYAt(tp.j, armLen), B.dz * armLen);
      const p1 = new THREE.Vector3(A.dx * (armLen * 0.34), yPeak, A.dz * (armLen * 0.34));
      const p2 = new THREE.Vector3(B.dx * (armLen * 0.34), yPeak, B.dz * (armLen * 0.34));
      const pts = resamplePolyline3D(cubicBezier3D(p0, p1, p2, p3, 36), 33);
      for (let k = 0; k < pts.length; k++) {
        const distC = Math.hypot(pts[k].x, pts[k].z);
        const t = Math.max(0, Math.min(1, 1 - (distC - R * 0.55) / Math.max(24, armLen - R * 0.55)));
        const sm = t * t * (3 - 2 * t);
        const outerY = BASE_Y + (tp.layer > 0 ? 1.8 : 0.0);
        pts[k].y = outerY + (yPeak - outerY) * sm;
      }
      const item = { kind: 'mainline', isPrimary: tp.isPrimary, layer: tp.layer, width: tp.isPrimary ? 11.4 : 9.4, pts, aIdx: tp.i, bIdx: tp.j };
      mainlines.push(item); decks.push(item);
      addEdge(`arm_in_${tp.i}`, `arm_out_${tp.j}`);
      addEdge(`arm_in_${tp.j}`, `arm_out_${tp.i}`);
    }

    // Approach mainlines for any unpaired arms (e.g. 5-way / 7-way)
    for (let i = 0; i < N; i++) {
      if (usedArms.has(i)) continue;
      const A = sorted[i];
      const stopD = coreSet.has(i) ? R * 0.32 : R * 1.15;
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const dist = armLen * (1 - k / 14) + stopD * (k / 14);
        pts.push(new THREE.Vector3(A.dx * dist, armYAt(i, dist), A.dz * dist));
      }
      const item = { kind: 'mainline', isPrimary: false, layer: armLayer[i], width: 9.4, pts, aIdx: i, bIdx: -1 };
      mainlines.push(item); decks.push(item);
    }

    // 3. Build Sleek Central Braided M-Way Stack (ONLY 8 ramps for M=4 — tight cat's-eye core, shallow 15° corridor exits!)
    // Place core gores smoothly along each core corridor (dCoreGore ≈ 1.48R)
    const corePorts = coreIdxs.map((sIdx, ci) => {
      const arm = sorted[sIdx];
      const hasExtras = extraByCore.get(sIdx).length > 0;
      const dCoreGore = Math.min(armLen - 16, R * (hasExtras ? 1.38 : 1.56));
      const parentDeck = mainlines.find(m => m.aIdx === sIdx || m.bIdx === sIdx) || null;
      addEdge(`arm_in_${sIdx}`, `core_in_${ci}`);
      addEdge(`core_out_${ci}`, `arm_out_${sIdx}`);
      return {
        ci, sIdx, arm, dCoreGore, parentDeck,
        outPos: armRightOffset(sIdx, dCoreGore, 4.6),
        outDir: new THREE.Vector3(-arm.dx, 0, -arm.dz),
        inPos:  armRightOffset(sIdx, dCoreGore, -4.6),
        inDir:  new THREE.Vector3(arm.dx, 0, arm.dz),
      };
    });

    for (let ci = 0; ci < M; ci++) {
      const src = corePorts[ci];
      const rightIdx = (ci - 1 + M) % M;
      const leftIdx  = (ci + 1) % M;
      const oppIdx   = (M === 4) ? (ci + 2) % M : -1;

      // 3A. Shallow-Tangent Corridor-Hugging Right-Turn Slip (src -> rightIdx)
      {
        const dst = corePorts[rightIdx];
        const p0 = src.outPos.clone(), p3 = dst.inPos.clone();
        const chord = p0.distanceTo(p3);
        const pull = Math.min(R * 0.96, Math.max(18, chord * 0.42));
        const pts = resamplePolyline3D(cubicBezier3D(
          p0,
          p0.clone().add(src.outDir.clone().multiplyScalar(pull)),
          p3.clone().add(dst.inDir.clone().multiplyScalar(-pull)),
          p3,
          22
        ), 21);
        const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 1, [src.parentDeck, dst.parentDeck], 4);
        const d = { kind: 'direct_slip', layer: lay, width: 5.0, pts, fromCluster: ci, toCluster: rightIdx };
        ramps.push(d); decks.push(d);
        addEdge(`core_in_${ci}`, `core_out_${rightIdx}`);
      }

      // 3B. Sleek Braided Inner Left-Turn Flyover (src -> leftIdx) — forms the signature tight cat's-eye braid over center!
      {
        const dst = corePorts[leftIdx];
        const p0 = src.outPos.clone(), p3 = dst.inPos.clone();
        const chord = p0.distanceTo(p3);
        // Gentle inward semi-directional sweep passing right over the central crossing (~0.32R)
        const midAng = circularMeanAngle([src.arm.a, dst.arm.a]);
        const midPt = new THREE.Vector3(Math.cos(midAng) * (R * 0.34), (p0.y + p3.y) * 0.5, Math.sin(midAng) * (R * 0.34));
        const p1 = p0.clone().add(src.outDir.clone().multiplyScalar(Math.min(R * 0.78, chord * 0.36)));
        const p2 = p3.clone().add(dst.inDir.clone().multiplyScalar(-Math.min(R * 0.78, chord * 0.36)));
        const pts = resamplePolyline3D(catmullRom3D([p0, p1, midPt, p2, p3], 8), 25);
        const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, (ci % 2 === 0) ? 2 : 3, [src.parentDeck, dst.parentDeck], 5);
        const d = { kind: 'compact_flyover', layer: lay, width: 5.2, pts, fromCluster: ci, toCluster: leftIdx };
        ramps.push(d); decks.push(d);
        addEdge(`core_in_${ci}`, `core_out_${leftIdx}`);
      }

      // 3C. Opposite Core-to-Core link (already connected by straight mainline if paired; else add 1 clean straight core bridge)
      if (oppIdx >= 0) {
        const dst = corePorts[oppIdx];
        const alreadyThrough = throughPairs.some(tp =>
          (tp.i === src.sIdx && tp.j === dst.sIdx) || (tp.i === dst.sIdx && tp.j === src.sIdx)
        );
        if (alreadyThrough) {
          addEdge(`core_in_${ci}`, `core_out_${oppIdx}`);
        } else {
          const p0 = src.outPos.clone(), p3 = dst.inPos.clone();
          const chord = p0.distanceTo(p3);
          const pull = Math.min(R * 0.82, chord * 0.32);
          const pts = resamplePolyline3D(cubicBezier3D(
            p0,
            p0.clone().add(src.outDir.clone().multiplyScalar(pull)),
            p3.clone().add(dst.inDir.clone().multiplyScalar(-pull)),
            p3,
            22
          ), 21);
          const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 1, [src.parentDeck, dst.parentDeck], 4);
          const d = { kind: 'cd_trunk', layer: lay, width: 5.0, pts, fromCluster: ci, toCluster: oppIdx };
          ramps.push(d); decks.push(d);
          addEdge(`core_in_${ci}`, `core_out_${oppIdx}`);
        }
      }
    }

    // 4. Attach Every Extra Arm (5th..8th) via ONLY 2 Sleek Corridor-Hugging Y-Ramps into its Nearest Core Leg!
    //    (Matches 1000129286.png North 4->1 & South 3->5 sleek Y-connectors — ZERO detached loops, ZERO bloat!)
    for (const cp of corePorts) {
      const extras = extraByCore.get(cp.sIdx) || [];
      if (!extras.length) continue;
      for (let ei = 0; ei < extras.length; ei++) {
        const eIdx = extras[ei];
        const eArm = sorted[eIdx];
        const eDeck = mainlines.find(m => m.aIdx === eIdx || m.bIdx === eIdx) || null;
        const dExtraGore = Math.min(armLen - 10, R * (2.15 + ei * 0.20));
        const dCoreJoin  = Math.min(armLen - 14, cp.dCoreGore + R * 0.30);

        const eInPos  = armRightOffset(eIdx, dExtraGore, 4.4);
        const eOutPos = armRightOffset(eIdx, dExtraGore, -4.4);
        const eInDir  = new THREE.Vector3(-eArm.dx, 0, -eArm.dz);
        const eOutDir = new THREE.Vector3(eArm.dx, 0, eArm.dz);

        const cJoinIn  = armRightOffset(cp.sIdx, dCoreJoin, 4.6);  // joins core arm INWARD flow upstream of stack
        const cJoinOut = armRightOffset(cp.sIdx, dCoreJoin, -4.6); // peels off core arm OUTWARD flow downstream of stack

        // 4A. Smooth Y-Merge: Extra Arm -> Core Corridor Inward (feeds cleanly into the central 4-way stack!)
        {
          const chord = eInPos.distanceTo(cJoinIn);
          const pull = Math.max(16, chord * 0.44);
          const pts = resamplePolyline3D(cubicBezier3D(
            eInPos,
            eInPos.clone().add(eInDir.clone().multiplyScalar(pull)),
            cJoinIn.clone().add(cp.outDir.clone().multiplyScalar(-pull * 0.85)),
            cJoinIn,
            20
          ), 19);
          const lay = resolveRampVerticalConflicts(pts, eInPos.y, cJoinIn.y, 1, [eDeck, cp.parentDeck], 4);
          const d = { kind: 'y_merge', layer: lay, width: 4.8, pts };
          ramps.push(d); decks.push(d);
          addEdge(`arm_in_${eIdx}`, `core_in_${cp.ci}`);
          // Also allow direct turn from extra arm to its paired core arm outward (via smooth Y-branch)
          addEdge(`arm_in_${eIdx}`, `arm_out_${cp.sIdx}`);
        }

        // 4B. Smooth Y-Diverge: Core Corridor Outward -> Extra Arm (exits cleanly from the central 4-way stack!)
        {
          const chord = cJoinOut.distanceTo(eOutPos);
          const pull = Math.max(16, chord * 0.44);
          const pts = resamplePolyline3D(cubicBezier3D(
            cJoinOut,
            cJoinOut.clone().add(cp.inDir.clone().multiplyScalar(pull * 0.85)),
            eOutPos.clone().add(eOutDir.clone().multiplyScalar(-pull)),
            eOutPos,
            20
          ), 19);
          const lay = resolveRampVerticalConflicts(pts, cJoinOut.y, eOutPos.y, 2, [eDeck, cp.parentDeck], 4);
          const d = { kind: 'y_diverge', layer: lay, width: 4.8, pts };
          ramps.push(d); decks.push(d);
          addEdge(`core_out_${cp.ci}`, `arm_out_${eIdx}`);
          addEdge(`arm_in_${cp.sIdx}`, `arm_out_${eIdx}`);
        }

        subHubs.push({ ci: cp.ci, cx: cJoinIn.x, cz: cJoinIn.z, midAngle: cp.arm.a, type: 'corridor_y' });
      }
      // If 2 extras attach to the same core corridor (rare 7/8w), connect them cleanly via the corridor
      for (let a = 0; a < extras.length; a++) {
        for (let b = 0; b < extras.length; b++) {
          if (a !== b) addEdge(`arm_in_${extras[a]}`, `arm_out_${extras[b]}`);
        }
      }
    }
  }
  // ==========================================================================
  // STYLE C: DIRECTIONAL DIVERGE TREE (HUANGJUEWAN + OUTER-SWEEPING FLYOVERS)
  // ==========================================================================
  else {
    // Stage 1: Macro-Cluster Reduction (reduce N=5..8 -> M=4 macro legs by merging tightest acute wedges)
    while (clusters.length > 4) {
      let bestI = 0, bestSep = Infinity;
      for (let i = 0; i < clusters.length; i++) {
        const j = (i + 1) % clusters.length;
        if (clusters[i].arms.length + clusters[j].arms.length > 3) continue;
        let sep = clusters[j].midAngle - clusters[i].midAngle;
        if (sep <= 0) sep += Math.PI * 2;
        const sizePen = (clusters[i].arms.length + clusters[j].arms.length > 2) ? 2.5 : 0;
        if (sep + sizePen < bestSep) { bestSep = sep + sizePen; bestI = i; }
      }
      const j = (bestI + 1) % clusters.length;
      const mergedArms = clusters[bestI].arms.concat(clusters[j].arms);
      const midA = circularMeanAngle(mergedArms.map(x => x.a));
      const merged = { arms: mergedArms, midAngle: midA, dx: Math.cos(midA), dz: Math.sin(midA), isSubHub: true };
      if (j === 0) { clusters[bestI] = merged; clusters.shift(); }
      else { clusters.splice(bestI, 2, merged); }
    }
    clusters.sort((a, b) => a.midAngle - b.midAngle);
    const M = clusters.length;

    // Opposite Through-Pair Mainlines (dynamic: demotes to stub if dragged > 28° off collinearity!)
    const usedArms = new Set();
    const oppCands = [];
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const err = Math.abs(angleDiffRad(sorted[i].a, sorted[j].a) - Math.PI);
        if (err < 0.49) {
          const cI = clusters.findIndex(c => c.arms.some(x => x.sIdx === i));
          const cJ = clusters.findIndex(c => c.arms.some(x => x.sIdx === j));
          const bothSingle = (!clusters[cI].isSubHub && !clusters[cJ].isSubHub) ? 0 : 1;
          oppCands.push({ i, j, err, bothSingle });
        }
      }
    }
    oppCands.sort((a, b) => (a.bothSingle - b.bothSingle) || (a.err - b.err));

    for (const cp of oppCands) {
      if (usedArms.has(cp.i) || usedArms.has(cp.j)) continue;
      usedArms.add(cp.i); usedArms.add(cp.j);
      const layer = (throughPairs.length === 0) ? 1 : 0;
      throughPairs.push({ i: cp.i, j: cp.j, layer, isPrimary: throughPairs.length === 0 });
      armLayer[cp.i] = layer; armLayer[cp.j] = layer;
    }

    for (const tp of throughPairs) {
      const A = sorted[tp.i], B = sorted[tp.j];
      const yPeak = BASE_Y + tp.layer * LAYER_STEP;
      const p0 = new THREE.Vector3(A.dx * armLen, armYAt(tp.i, armLen), A.dz * armLen);
      const p3 = new THREE.Vector3(B.dx * armLen, armYAt(tp.j, armLen), B.dz * armLen);
      const p1 = new THREE.Vector3(A.dx * (armLen * 0.35), yPeak, A.dz * (armLen * 0.35));
      const p2 = new THREE.Vector3(B.dx * (armLen * 0.35), yPeak, B.dz * (armLen * 0.35));
      const pts = resamplePolyline3D(cubicBezier3D(p0, p1, p2, p3, 36), 33);
      for (let k = 0; k < pts.length; k++) {
        const distC = Math.hypot(pts[k].x, pts[k].z);
        const t = Math.max(0, Math.min(1, 1 - (distC - R * 0.65) / Math.max(25, armLen - R * 0.65)));
        const sm = t * t * (3 - 2 * t);
        const outerY = BASE_Y + (tp.layer > 0 ? 2.4 : 0.0);
        pts[k].y = outerY + (yPeak - outerY) * sm;
      }
      const item = { kind: 'mainline', isPrimary: tp.isPrimary, layer: tp.layer, width: tp.isPrimary ? 11.6 : 9.6, pts, aIdx: tp.i, bIdx: tp.j };
      mainlines.push(item); decks.push(item);
      addEdge(`arm_in_${tp.i}`, `arm_out_${tp.j}`);
      addEdge(`arm_in_${tp.j}`, `arm_out_${tp.i}`);
    }

    for (let i = 0; i < N; i++) {
      if (usedArms.has(i)) continue;
      const A = sorted[i];
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const dist = armLen * (1 - k / 16) + R * 0.48 * (k / 16);
        pts.push(new THREE.Vector3(A.dx * dist, armYAt(i, dist), A.dz * dist));
      }
      const item = { kind: 'mainline', isPrimary: false, layer: armLayer[i], width: 9.8, pts, aIdx: i, bIdx: -1 };
      mainlines.push(item); decks.push(item);
    }

    // Stage 2: Directional-Y Sub-Hubs for multi-arm clusters
    for (let ci = 0; ci < M; ci++) {
      const C = clusters[ci];
      const cNode = `cluster_${ci}`;
      if (C.isSubHub) {
        buildDirectionalYCluster(C, ci, Math.min(armLen * 0.50, R * 1.42), Math.min(armLen - 8, R * 2.22));
      } else {
        const arm = C.arms[0];
        const dGore = Math.min(armLen - 10, R * 1.95);
        C.outPos = armRightOffset(arm.sIdx, dGore, 4.8);
        C.outDir = new THREE.Vector3(-arm.dx, 0, -arm.dz);
        C.inPos  = armRightOffset(arm.sIdx, dGore, -4.8);
        C.inDir  = new THREE.Vector3(arm.dx, 0, arm.dz);
        C.parentDeck = mainlines.find(m => m.aIdx === arm.sIdx || m.bIdx === arm.sIdx) || null;
        addEdge(`arm_in_${arm.sIdx}`, cNode);
        addEdge(cNode, `arm_out_${arm.sIdx}`);
      }
    }

    // Stage 3: Central M-Way Stack with Outer-Sweeping Semi-Directional Left-Turns (eliminates center pile-up!)
    for (let ci = 0; ci < M; ci++) {
      const srcC = clusters[ci];
      const rightIdx = (ci - 1 + M) % M;
      const leftIdx = (ci + 1) % M;
      const oppIdx = (M === 4) ? (ci + 2) % M : -1;

      // 3A. Outer Right-Turn Tangent Slip
      {
        const dstC = clusters[rightIdx];
        const p0 = srcC.outPos.clone(), p3 = dstC.inPos.clone();
        const chord = Math.hypot(p3.x - p0.x, p3.z - p0.z);
        const pull = Math.min(R * 1.25, Math.max(22, chord * 0.42));
        const pts = resamplePolyline3D(cubicBezier3D(
          p0,
          p0.clone().add(srcC.outDir.clone().multiplyScalar(pull)),
          p3.clone().add(dstC.inDir.clone().multiplyScalar(-pull)),
          p3,
          24
        ), 23);
        const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 1, [srcC.parentDeck, dstC.parentDeck]);
        const item = { kind: 'direct_slip', layer: lay, width: 5.4, pts, fromCluster: ci, toCluster: rightIdx };
        ramps.push(item); decks.push(item);
        addEdge(`cluster_${ci}`, `cluster_${rightIdx}`);
      }

      // 3B. Semi-Directional Outer-Sweeping Left-Turn Flyover (bows outward away from origin!)
      {
        const dstC = clusters[leftIdx];
        const p0 = srcC.outPos.clone(), p3 = dstC.inPos.clone();
        const midAng = circularMeanAngle([srcC.midAngle, dstC.midAngle]);
        const bulgeR = R * 0.62;
        const midPt = new THREE.Vector3(Math.cos(midAng) * bulgeR, (p0.y + p3.y) * 0.5, Math.sin(midAng) * bulgeR);
        const p1 = p0.clone().add(srcC.outDir.clone().multiplyScalar(Math.min(R * 0.85, 30)));
        const p2 = p3.clone().add(dstC.inDir.clone().multiplyScalar(-Math.min(R * 0.85, 30)));
        const pts = resamplePolyline3D(catmullRom3D([p0, p1, midPt, p2, p3], 8), 27);
        const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 2, [srcC.parentDeck, dstC.parentDeck]);
        const item = { kind: 'flyover', layer: lay, width: 5.6, pts, fromCluster: ci, toCluster: leftIdx };
        ramps.push(item); decks.push(item);
        addEdge(`cluster_${ci}`, `cluster_${leftIdx}`);
      }

      // 3C. Opposite Through-Trunk between Sub-Hub clusters
      if (oppIdx >= 0 && (srcC.isSubHub || clusters[oppIdx].isSubHub)) {
        const dstC = clusters[oppIdx];
        const p0 = srcC.outPos.clone(), p3 = dstC.inPos.clone();
        const chord = Math.hypot(p3.x - p0.x, p3.z - p0.z);
        const pull = Math.min(R * 1.10, chord * 0.36);
        const pts = resamplePolyline3D(cubicBezier3D(
          p0,
          p0.clone().add(srcC.outDir.clone().multiplyScalar(pull)),
          p3.clone().add(dstC.inDir.clone().multiplyScalar(-pull)),
          p3,
          28
        ), 25);
        const lay = resolveRampVerticalConflicts(pts, p0.y, p3.y, 2, [srcC.parentDeck, dstC.parentDeck]);
        const item = { kind: 'cd_trunk', layer: lay, width: 5.4, pts, fromCluster: ci, toCluster: oppIdx };
        ramps.push(item); decks.push(item);
        addEdge(`cluster_${ci}`, `cluster_${oppIdx}`);
      } else if (oppIdx >= 0) {
        addEdge(`cluster_${ci}`, `cluster_${oppIdx}`);
      }
    }
  }

  // --- FINAL STAGE: Directed-Graph BFS Full-Connectivity Verification (proves N*(N-1) reachability!) ---
  const totalPairs = N * (N - 1);
  let reachablePairs = 0;
  for (let i = 0; i < N; i++) {
    const visited = new Set([`arm_in_${i}`]);
    const q = [`arm_in_${i}`];
    while (q.length) {
      const cur = q.shift();
      const nbrs = graphAdj.get(cur);
      if (!nbrs) continue;
      for (const nx of nbrs) {
        if (!visited.has(nx)) { visited.add(nx); q.push(nx); }
      }
    }
    for (let j = 0; j < N; j++) {
      if (i !== j && visited.has(`arm_out_${j}`)) reachablePairs++;
    }
  }

  let maxLayer = 0;
  let maxRampGrade = 0;
  for (const d of decks) {
    if (d.layer > maxLayer) maxLayer = d.layer;
  }
  for (const r of ramps) {
    for (let k = 1; k < r.pts.length; k++) {
      const hd = Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].z - r.pts[k - 1].z) || 1;
      const gr = (Math.abs(r.pts[k].y - r.pts[k - 1].y) / hd) * 100;
      if (gr > maxRampGrade) maxRampGrade = gr;
    }
  }

  const STYLE_LABELS = {
    compact_stack: 'E·极紧凑叠层',
    turbine: 'A·穿心涡轮',
    pinavia: 'B·Pinavia外扫',
    directional_tree: 'C·定向分流树',
    chained_hubs: 'D·串联子枢纽',
  };

  return {
    sorted,
    clusters,
    subHubs,
    mainlines,
    ramps,
    decks,
    throughPairs,
    activeStyle,
    styleLabel: STYLE_LABELS[activeStyle] || activeStyle,
    autoReason,
    geo,
    layerCount: maxLayer + 1,
    clearanceM: LAYER_STEP,
    maxRampGrade,
    connectivity: { totalPairs, reachablePairs },
  };
}

// Cached Procedural PBR Asphalt & Gore Textures (Cities: Skylines / Transport Fever 2 realistic road look)
const _roadTexCache = {};
function getHighwayRoadTexture(kind = 'mainline') {
  if (_roadTexCache[kind]) return _roadTexCache[kind];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Weathered medium-light asphalt grey base (NOT pitch black!)
  ctx.fillStyle = '#505760';
  ctx.fillRect(0, 0, 256, 512);

  // Fine mineral aggregate speckle (deterministic pseudo-random)
  let seed = kind === 'mainline' ? 1337 : (kind === 'gore' ? 9001 : 4242);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * 256;
    const y = rnd() * 512;
    const v = 68 + Math.floor(rnd() * 26); // #44..#5e
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
    ctx.fillRect(x, y, 2, 2);
  }

  if (kind === 'gore') {
    // Triangular gore apron: crisp white diagonal chevron striping (导流标线)
    ctx.fillStyle = 'rgba(245, 248, 252, 0.92)';
    for (let y = -256; y < 768; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y + 96);
      ctx.lineTo(256, y + 112);
      ctx.lineTo(0, y + 16);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp solid white border lines on both edges of gore pocket
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 12, 512);
    ctx.fillRect(244, 0, 12, 512);
  } else if (kind === 'mainline') {
    // Subtle darker tire-wear wheel tracks along 4 lanes (Cities: Skylines / TF2 signature detail)
    const wearCenters = [38, 92, 164, 218];
    wearCenters.forEach((cx) => {
      const g = ctx.createLinearGradient(cx - 20, 0, cx + 20, 0);
      g.addColorStop(0, 'rgba(62, 68, 76, 0)');
      g.addColorStop(0.5, 'rgba(42, 47, 54, 0.42)');
      g.addColorStop(1, 'rgba(62, 68, 76, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 20, 0, 40, 512);
    });

    // Concrete shoulder strip along outer edges
    ctx.fillStyle = '#7c838d';
    ctx.fillRect(0, 0, 10, 512);
    ctx.fillRect(246, 0, 10, 512);

    // Solid white outer edge lines
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(12, 0, 5, 512);
    ctx.fillRect(239, 0, 5, 512);

    // Double warm amber/yellow median centerline
    ctx.fillStyle = '#eab308';
    ctx.fillRect(122, 0, 4, 512);
    ctx.fillRect(130, 0, 4, 512);

    // Crisp white dashed lane dividers (left & right carriageways)
    ctx.fillStyle = '#f8fafc';
    for (let y = 24; y < 512; y += 96) {
      ctx.fillRect(65, y, 4, 46);
      ctx.fillRect(187, y, 4, 46);
    }
  } else {
    // Ramp (1-2 lane): weathered asphalt + subtle tire track + solid white edge lines + center dashed line
    const wearCenters = [76, 180];
    wearCenters.forEach((cx) => {
      const g = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
      g.addColorStop(0, 'rgba(62, 68, 76, 0)');
      g.addColorStop(0.5, 'rgba(42, 47, 54, 0.40)');
      g.addColorStop(1, 'rgba(62, 68, 76, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 28, 0, 56, 512);
    });
    ctx.fillStyle = '#7c838d';
    ctx.fillRect(0, 0, 9, 512);
    ctx.fillRect(247, 0, 9, 512);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(12, 0, 6, 512);
    ctx.fillRect(238, 0, 6, 512);

    ctx.fillStyle = '#f8fafc';
    for (let y = 24; y < 512; y += 96) {
      ctx.fillRect(126, y, 4, 44);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  _roadTexCache[kind] = tex;
  return tex;
}

// Procedural Box-Girder Extrusion along 3D polyline
// Supports Cities: Skylines / TF2 asphalt UVs, thick concrete Jersey barriers, mainline guardrail gaps, and organic ramp tapers
function buildBoxGirderMesh(pts3, width, deckColor, boxColor, addGuardrails = true, deckOpacity = 1.0, opts = null) {
  if (pts3.length < 2) return null;
  const group = new THREE.Group();
  const hw = width * 0.5;
  const bh = 1.55; // box girder depth
  const bhw = hw * 0.74; // tapered underside concrete box width
  const useAsphaltTex = !!(opts && opts.useAsphaltTex && deckOpacity >= 0.99);
  const isMainline = !!(opts && opts.isMainline);
  const guardrailGaps = (opts && opts.guardrailGaps) || [];
  const taperStart = (opts && opts.taperStart) || null;
  const taperEnd = (opts && opts.taperEnd) || null;

  const topPos = [], topUv = [], boxPos = [], railPos = [], topBarPos = [];
  const frames = [];
  let accLen = 0;
  for (let i = 0; i < pts3.length; i++) {
    const p = pts3[i];
    if (i > 0) accLen += p.distanceTo(pts3[i - 1]);
    const prev = pts3[Math.max(0, i - 1)];
    const next = pts3[Math.min(pts3.length - 1, i + 1)];
    const tx = next.x - prev.x, tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    const rx = -tz / tl, rz = tx / tl;
    frames.push({ p, rx, rz, v: accLen / 18.0 });
  }

  const pushQuad = (arr, a, b, c, d) => {
    arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    arr.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };
  const pushQuadUV = (posArr, uvArr, a, b, c, d, u0, v0, u1, v1) => {
    pushQuad(posArr, a, b, c, d);
    uvArr.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };

  // Check if segment midpoint on side (-1 = -r, +1 = +r) falls inside an opened mainline guardrail gap or ramp inner taper
  const isRailSuppressed = (segIdx, sideSign, f0, f1) => {
    const mx = (f0.p.x + f1.p.x) * 0.5;
    const mz = (f0.p.z + f1.p.z) * 0.5;
    const dirX = f0.rx * sideSign;
    const dirZ = f0.rz * sideSign;

    // 1. Mainline guardrail openings where ramps peel off / merge in
    for (let g = 0; g < guardrailGaps.length; g++) {
      const gap = guardrailGaps[g];
      const d = Math.hypot(mx - gap.cx, mz - gap.cz);
      if (d < gap.r && (dirX * gap.sx + dirZ * gap.sz) > 0.25) return true;
    }
    // 2. Ramp inner guardrail suppressed along start/end taper contact with mainline
    if (taperStart && segIdx < taperStart.steps) {
      if (dirX * taperStart.innerVec[0] + dirZ * taperStart.innerVec[1] > 0.20) return true;
    }
    if (taperEnd && segIdx >= frames.length - 1 - taperEnd.steps) {
      if (dirX * taperEnd.innerVec[0] + dirZ * taperEnd.innerVec[1] > 0.20) return true;
    }
    return false;
  };

  const pushJerseyParapet = (p0, p1, nx, nz, sideSign, hScale0 = 1.0, hScale1 = 1.0) => {
    // Sculpted thick concrete Jersey barrier (0.42m wide, 0.90m tall, smoothly feathered at ramp ends)
    const outX = nx * sideSign, outZ = nz * sideSign;
    const inW = 0.42;
    const gh0 = 0.90 * hScale0;
    const gh1 = 0.90 * hScale1;
    if (gh0 < 0.04 && gh1 < 0.04) return;
    const gh = (gh0 + gh1) * 0.5;
    const bOut0 = p0;
    const bOut1 = p1;
    const bIn0 = new THREE.Vector3(p0.x - outX * inW, p0.y, p0.z - outZ * inW);
    const bIn1 = new THREE.Vector3(p1.x - outX * inW, p1.y, p1.z - outZ * inW);
    const tOut0 = new THREE.Vector3(p0.x - outX * 0.06, p0.y + gh, p0.z - outZ * 0.06);
    const tOut1 = new THREE.Vector3(p1.x - outX * 0.06, p1.y + gh, p1.z - outZ * 0.06);
    const tIn0 = new THREE.Vector3(p0.x - outX * 0.30, p0.y + gh, p0.z - outZ * 0.30);
    const tIn1 = new THREE.Vector3(p1.x - outX * 0.30, p1.y + gh, p1.z - outZ * 0.30);

    // Outer face, inner face, and top cap
    pushQuad(railPos, bOut0, bOut1, tOut1, tOut0);
    pushQuad(railPos, tIn0, tIn1, bIn1, bIn0);
    pushQuad(railPos, tOut0, tOut1, tIn1, tIn0);

    // Thin dark steel top rail accent
    const r0 = new THREE.Vector3((tOut0.x + tIn0.x) * 0.5, p0.y + gh + 0.14, (tOut0.z + tIn0.z) * 0.5);
    const r1 = new THREE.Vector3((tOut1.x + tIn1.x) * 0.5, p1.y + gh + 0.14, (tOut1.z + tIn1.z) * 0.5);
    const r0b = new THREE.Vector3(r0.x, p0.y + gh + 0.05, r0.z);
    const r1b = new THREE.Vector3(r1.x, p1.y + gh + 0.05, r1.z);
    pushQuad(topBarPos, r0b, r1b, r1, r0);
  };

  const taperFactorAt = (idx) => {
    let f = 1.0;
    if (taperStart && !taperStart.isFork && idx < taperStart.steps) {
      const t = idx / Math.max(1, taperStart.steps);
      f = Math.min(f, t * t * (3 - 2 * t));
    }
    if (taperEnd && !taperEnd.isFork && idx > frames.length - 1 - taperEnd.steps) {
      const t = (frames.length - 1 - idx) / Math.max(1, taperEnd.steps);
      f = Math.min(f, t * t * (3 - 2 * t));
    }
    return f;
  };

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i], f1 = frames[i + 1];
    const tf0 = taperFactorAt(i);
    const tf1 = taperFactorAt(i + 1);
    // Smoothly feather width (0.76 -> 1.0) & box underside depth (0.14m -> 1.55m) at ramp peel-off/merge tips
    const hw0 = hw * (0.76 + 0.24 * tf0);
    const hw1 = hw * (0.76 + 0.24 * tf1);
    const bhw0 = hw0 * 0.74;
    const bhw1 = hw1 * 0.74;
    const bh0 = 0.14 + (bh - 0.14) * tf0;
    const bh1 = 0.14 + (bh - 0.14) * tf1;

    const tl0 = new THREE.Vector3(f0.p.x - f0.rx * hw0, f0.p.y, f0.p.z - f0.rz * hw0);
    const tr0 = new THREE.Vector3(f0.p.x + f0.rx * hw0, f0.p.y, f0.p.z + f0.rz * hw0);
    const tl1 = new THREE.Vector3(f1.p.x - f1.rx * hw1, f1.p.y, f1.p.z - f1.rz * hw1);
    const tr1 = new THREE.Vector3(f1.p.x + f1.rx * hw1, f1.p.y, f1.p.z + f1.rz * hw1);

    const bl0 = new THREE.Vector3(f0.p.x - f0.rx * bhw0, Math.max(0.05, f0.p.y - bh0), f0.p.z - f0.rz * bhw0);
    const br0 = new THREE.Vector3(f0.p.x + f0.rx * bhw0, Math.max(0.05, f0.p.y - bh0), f0.p.z + f0.rz * bhw0);
    const bl1 = new THREE.Vector3(f1.p.x - f1.rx * bhw1, Math.max(0.05, f1.p.y - bh1), f1.p.z - f1.rz * bhw1);
    const br1 = new THREE.Vector3(f1.p.x + f1.rx * bhw1, Math.max(0.05, f1.p.y - bh1), f1.p.z + f1.rz * bhw1);

    pushQuadUV(topPos, topUv, tl0, tr0, tr1, tl1, 0, f0.v, 1, f1.v);
    pushQuad(boxPos, tl0, tl1, bl1, bl0);
    pushQuad(boxPos, tr1, tr0, br0, br1);
    pushQuad(boxPos, bl0, bl1, br1, br0);

    if (addGuardrails) {
      const railH0 = Math.min(1.0, tf0 * 2.2);
      const railH1 = Math.min(1.0, tf1 * 2.2);
      if (!isRailSuppressed(i, -1, f0, f1)) {
        pushJerseyParapet(tl0, tl1, f0.rx, f0.rz, -1, railH0, railH1);
      }
      if (!isRailSuppressed(i, +1, f0, f1)) {
        pushJerseyParapet(tr0, tr1, f0.rx, f0.rz, +1, railH0, railH1);
      }
    }
  }

  const makeMesh = (pos, color, rough, uvArr = null, tex = null) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uvArr) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.computeVertexNormals();
    const isTrans = deckOpacity < 0.99;
    const matOpts = {
      color: tex ? 0xffffff : color,
      roughness: rough,
      metalness: 0.04,
      side: THREE.DoubleSide,
      transparent: isTrans,
      opacity: deckOpacity,
      depthWrite: !isTrans,
    };
    if (tex) matOpts.map = tex;
    const mat = new THREE.MeshStandardMaterial(matOpts);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const deckTex = useAsphaltTex ? getHighwayRoadTexture(isMainline ? 'mainline' : 'ramp') : null;
  group.add(makeMesh(topPos, deckColor, 0.88, topUv, deckTex));
  group.add(makeMesh(boxPos, boxColor, 0.80));
  if (railPos.length) group.add(makeMesh(railPos, 0xcfd6de, 0.68));
  if (topBarPos.length) group.add(makeMesh(topBarPos, 0x64748b, 0.45));

  return group;
}

// Organic Triangular Gore Apron (分流/合流渐变三角区 + 白色导流斜线 + 黄黑防撞缓冲桶)
function buildGoreWedgeMesh(gore, hwLift = 0) {
  if (!gore || !gore.mainEdge || !gore.rampEdge || gore.mainEdge.length < 2) return null;
  const grp = new THREE.Group();
  const n = Math.min(gore.mainEdge.length, gore.rampEdge.length);
  const pos = [], uv = [];
  let accV = 0;
  for (let i = 0; i < n - 1; i++) {
    const m0 = gore.mainEdge[i], m1 = gore.mainEdge[i + 1];
    const r0 = gore.rampEdge[i], r1 = gore.rampEdge[i + 1];
    const segL = m0.distanceTo(m1);
    const v0 = accV / 12.0;
    accV += segL;
    const v1 = accV / 12.0;
    pos.push(
      m0.x, m0.y + hwLift, m0.z,
      r0.x, r0.y + hwLift, r0.z,
      r1.x, r1.y + hwLift, r1.z,
      m0.x, m0.y + hwLift, m0.z,
      r1.x, r1.y + hwLift, r1.z,
      m1.x, m1.y + hwLift, m1.z
    );
    uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: getHighwayRoadTexture('gore'),
    roughness: 0.86,
    metalness: 0.03,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  grp.add(mesh);

  // Yellow-black impact attenuator crash barrel at the gore nose (分流鼻防撞桶)
  const noseM = gore.mainEdge[n - 1], noseR = gore.rampEdge[n - 1];
  const gapW = noseM.distanceTo(noseR);
  if (gapW > 0.65) {
    const cx = (noseM.x + noseR.x) * 0.5;
    const cy = (noseM.y + noseR.y) * 0.5 + hwLift;
    const cz = (noseM.z + noseR.z) * 0.5;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.92, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.08 })
    );
    barrel.position.set(cx, cy + 0.46, cz);
    barrel.castShadow = true;
    grp.add(barrel);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.43, 0.43, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
    );
    cap.position.set(cx, cy + 0.86, cz);
    grp.add(cap);
  }
  return grp;
}

// Cyan directional flow guide ribbon + chevrons (matches reference screenshot!)
function buildFlowGuideMesh(pts3) {
  if (pts3.length < 3) return null;
  const grp = new THREE.Group();
  const linePts = pts3.map(p => new THREE.Vector3(p.x, p.y + 0.35, p.z));
  const geo = new THREE.BufferGeometry().setFromPoints(linePts);
  const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 });
  grp.add(new THREE.Line(geo, mat));

  // Arrow cones along the ramp
  const arrowGeo = new THREE.ConeGeometry(1.15, 3.0, 5);
  arrowGeo.rotateX(Math.PI * 0.5);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const idxs = [Math.floor(pts3.length * 0.32), Math.floor(pts3.length * 0.68)];
  for (const idx of idxs) {
    if (idx <= 0 || idx >= pts3.length - 1) continue;
    const p = pts3[idx], nxt = pts3[idx + 1];
    const cone = new THREE.Mesh(arrowGeo, arrowMat);
    cone.position.set(p.x, p.y + 0.45, p.z);
    cone.lookAt(nxt.x, nxt.y + 0.45, nxt.z);
    grp.add(cone);
  }
  return grp;
}

// Collision-aware Concrete T-Piers along a 3D polyline (never pierces a lower roadway!)
function buildPiersAlong(pts3, spacing, width, pierMat, capMat, lowerDecks = []) {
  const piers = new THREE.Group();
  let count = 0;
  let acc = spacing * 0.5;

  const hitsLowerDeck = (px, py, pz) => {
    for (let di = 0; di < lowerDecks.length; di++) {
      const ld = lowerDecks[di];
      const pad = (ld.width || 10) * 0.62 + 1.8;
      for (let k = 0; k < ld.pts.length - 1; k++) {
        const a = ld.pts[k], b = ld.pts[k + 1];
        if (Math.min(a.y, b.y) >= py - 2.0) continue; // only check strictly lower decks
        if (ptSegDistXZ(px, pz, a, b) < pad) return true;
      }
    }
    return false;
  };

  for (let i = 1; i < pts3.length; i++) {
    const a = pts3[i - 1], b = pts3[i];
    const segL = Math.hypot(b.x - a.x, b.z - a.z);
    acc += segL;
    if (acc >= spacing && b.y >= 3.0) {
      if (hitsLowerDeck(b.x, b.y, b.z)) {
        // Shift pier attempt forward rather than poking through lower deck
        acc = spacing * 0.65;
        continue;
      }
      acc = 0;
      const h = b.y - 1.45;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, h, 8), pierMat);
      col.position.set(b.x, h * 0.5, b.z);
      col.castShadow = true;
      col.receiveShadow = true;
      piers.add(col);

      const ang = Math.atan2(b.z - a.z, b.x - a.x);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.15, width * 0.80), capMat);
      cap.position.set(b.x, h, b.z);
      cap.rotation.y = -ang;
      cap.castShadow = true;
      piers.add(cap);
      count++;
    }
  }
  return { group: piers, count };
}


// Crisp 3D Floating Port Number Badge (①..⑥)
function buildPortBadgeSprite(label, bgHex, borderHex, textHex, scale = 14) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = borderHex;
  ctx.stroke();
  ctx.fillStyle = textHex;
  ctx.font = 'bold 64px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label), 64, 67);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(scale, scale, 1);
  sp.renderOrder = 50;
  return sp;
}

// Glowing Green/Red 3D Connectivity Ribbon + Directional Arrowheads
function buildConnectivityRibbonMesh(pts3, hexColor, lateralOffset = 0.0, radius = 1.05, yLift = 1.15) {
  if (!pts3 || pts3.length < 2) return null;
  const grp = new THREE.Group();
  const shifted = [];
  for (let i = 0; i < pts3.length; i++) {
    const p = pts3[i];
    const prev = pts3[Math.max(0, i - 1)];
    const next = pts3[Math.min(pts3.length - 1, i + 1)];
    const tx = next.x - prev.x, tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    const rx = -tz / tl, rz = tx / tl;
    shifted.push(new THREE.Vector3(p.x + rx * lateralOffset, p.y + yLift, p.z + rz * lateralOffset));
  }
  const curve = new THREE.CatmullRomCurve3(shifted);
  const segs = Math.max(12, shifted.length * 2);
  const tubeGeo = new THREE.TubeGeometry(curve, segs, radius, 6, false);
  const tubeMat = new THREE.MeshBasicMaterial({ color: hexColor });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.renderOrder = 30;
  grp.add(tube);

  // Place directional 3D cones along the ribbon
  const arrowGeo = new THREE.ConeGeometry(radius * 2.15, radius * 4.6, 7);
  arrowGeo.rotateX(Math.PI * 0.5);
  const arrowMat = new THREE.MeshBasicMaterial({ color: hexColor });
  const fracs = shifted.length > 14 ? [0.25, 0.55, 0.82] : [0.50];
  for (const f of fracs) {
    const idx = Math.max(1, Math.min(shifted.length - 2, Math.floor(f * (shifted.length - 1))));
    const p = shifted[idx], nxt = shifted[idx + 1];
    if (p.distanceTo(nxt) < 0.05) continue;
    const cone = new THREE.Mesh(arrowGeo, arrowMat);
    cone.position.copy(p);
    cone.lookAt(nxt);
    cone.renderOrder = 31;
    grp.add(cone);
  }
  return grp;
}

function clearGroup(grp) {
  while (grp.children.length > 0) {
    const ch = grp.children.pop();
    if (ch.geometry) ch.geometry.dispose();
  }
}

function rebuildViaduct3D() {
  if (!threeReady || !viaductGroup) return;
  clearGroup(viaductGroup);
  clearGroup(trafficGroup);
  trafficPaths = [];
  trafficCars = [];

  const sorted = vState.angles.map((a, idx) => ({ a, idx })).sort((x, y) => x.a - y.a);
  let minAngDeg = 360;
  for (let i = 0; i < sorted.length; i++) {
    let diff = sorted[(i + 1) % sorted.length].a - sorted[i].a;
    if (diff <= 0) diff += Math.PI * 2;
    minAngDeg = Math.min(minAngDeg, diff * 180 / Math.PI);
  }

  const pierMat = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.82 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x969fa8, roughness: 0.78 });
  let totalPiers = 0;
  let maxRampGrade = 0;
  let clearanceM = 6.2;
  let layerSummary = '2 层';

  const connActive = (vState.mode === 'huangjuewan_dynamic' && vState.connectivityMode !== 'off');
  const deckAlpha = connActive ? 0.24 : 1.0;

  const hwLift = vState.hwElevOffset || 0;
  const liftPts = (arr) => hwLift ? arr.map(p => new THREE.Vector3(p.x, p.y + hwLift, p.z)) : arr;

  const addRoad = (rawPts3, w, layerIdx, isRamp = false, rawLowerDecks = [], role = '', deckMeta = null) => {
    const pts3 = liftPts(rawPts3);
    const lowerDecks = hwLift ? rawLowerDecks.map(d => ({ ...d, pts: liftPts(d.pts) })) : rawLowerDecks;
    const isTunnel = (role === 'main_tunnel');
    const useAsphaltTex = !connActive && !vState.layerColor;
    const deckCol = connActive
      ? 0x475569
      : (vState.layerColor
          ? LAYER_PALETTE[layerIdx % LAYER_PALETTE.length]
          : 0x6c737c);
    const boxCol = connActive
      ? 0x64748b
      : (vState.layerColor
          ? LAYER_PALETTE[layerIdx % LAYER_PALETTE.length]
          : (isTunnel ? 0x9da4ae : 0xa6adb6));
    const mesh = buildBoxGirderMesh(pts3, w, deckCol, boxCol, !connActive, deckAlpha, {
      useAsphaltTex,
      isMainline: !isRamp,
      guardrailGaps: (deckMeta && deckMeta.guardrailGaps) || [],
      taperStart: (deckMeta && deckMeta.taperStart) || null,
      taperEnd: (deckMeta && deckMeta.taperEnd) || null,
    });
    if (mesh) viaductGroup.add(mesh);
    if (vState.showPiers && !connActive) {
      const res = buildPiersAlong(pts3, vState.pierGap, w, pierMat, capMat, lowerDecks);
      viaductGroup.add(res.group);
      totalPiers += res.count;
    }
    if (isRamp && vState.showFlowGuide && !connActive && vState.mode === 'huangjuewan_dynamic') {
      const guide = buildFlowGuideMesh(pts3);
      if (guide) viaductGroup.add(guide);
    }
    trafficPaths.push(pts3);
  };

  const armLen = vState.armLen;
  const R = vState.radius;

  if (vState.mode === 'huangjuewan_dynamic') {
    const layout = solveHuangjuewanViaductLayout(vState.angles, armLen, R, vState.interchangeStyle);
    clearanceM = layout.clearanceM;
    maxRampGrade = layout.maxRampGrade;
    const prefix = vState.interchangeStyle === 'auto' ? `自动→${layout.styleLabel}` : layout.styleLabel;
    layerSummary = `${prefix} · ${layout.layerCount}层 · ${layout.ramps.length}匝道 · ${layout.connectivity.reachablePairs}/${layout.connectivity.totalPairs}全通`;

    for (const m of layout.mainlines) {
      const lower = layout.decks.filter(d => d !== m && d.layer < m.layer);
      addRoad(m.pts, m.width, m.layer, false, lower, m.role || '', m);
    }
    for (const r of layout.ramps) {
      const lower = layout.decks.filter(d => d !== r && d.layer < r.layer);
      addRoad(r.pts, r.width, r.layer, true, lower, r.role || '', r);
    }
    if (!connActive && layout.goreWedges && layout.goreWedges.length) {
      for (const gw of layout.goreWedges) {
        const gMesh = buildGoreWedgeMesh(gw, hwLift);
        if (gMesh) viaductGroup.add(gMesh);
      }
    }

    // Always render 3D port badges & Multi-Color Directional Connectivity Graph Overlay
    let greenPort = -1, redPort = -1;
    const destColorMap = {}; // portIdx -> css color when node connectivity is active
    let connMsg = '点击画面上方「连通图」路口按钮或直接点击 3D 场景中的路口编号，查看该路口前往其他所有路口的彩色有向路径。';
    const legendBar = document.getElementById('connLegendBar');
    if (legendBar) { legendBar.innerHTML = ''; legendBar.classList.add('hidden'); }

    if (connActive && layout.routesByPair) {
      const N = vState.angles.length;
      if (vState.connectivityMode === 'node') {
        const p = Math.min(vState.selectedPort, N - 1);
        greenPort = p;
        const pDir = getCompassLabel(vState.angles[p] || 0);
        const reachOut = [];
        let colorIdx = 0;
        const destItems = [];

        for (let j = 0; j < N; j++) {
          if (j === p) continue;
          const outPath = layout.routesByPair[`${p}->${j}`];
          const colObj = CONN_ROUTE_COLORS[colorIdx % CONN_ROUTE_COLORS.length];
          colorIdx++;
          if (outPath && outPath.length) {
            reachOut.push(j + 1);
            destColorMap[j] = colObj.css;
            const jDir = getCompassLabel(vState.angles[j] || 0);
            destItems.push({ j, jDir, colObj, edges: outPath });

            const showThis = (vState.selectedDestPort < 0 || vState.selectedDestPort === j);
            if (showThis) {
              // Spread overlapping tubes slightly laterally so every outgoing destination line is distinct
              const latSpread = (vState.selectedDestPort >= 0) ? 0.0 : ((colorIdx - (N * 0.5)) * 0.72);
              const yExtra = 1.15 + (colorIdx % 4) * 0.28;
              const rad = (vState.selectedDestPort >= 0) ? 1.35 : 0.95;
              outPath.forEach((e) => {
                const rib = buildConnectivityRibbonMesh(liftPts(e.pts), colObj.hex, latSpread, rad, yExtra);
                if (rib) viaductGroup.add(rib);
              });
            }
          }
        }
        connMsg = `<span class="text-emerald-400 font-bold">口${p + 1}(${pDir}) 出发</span> → ${reachOut.join('、')}（${reachOut.length}/${N - 1}全通）`;
        if (legendBar && destItems.length) {
          legendBar.classList.remove('hidden');
          const allActive = vState.selectedDestPort < 0;
          let html = `<span class="text-[11px] font-bold text-emerald-300 shrink-0">从口${p + 1}(${pDir})出发 (${reachOut.length}/${N - 1}全通):</span>`;
          html += `<button data-cdest="-1" class="cdest-btn px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${allActive ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">全部</button>`;
          for (const it of destItems) {
            const on = (vState.selectedDestPort === it.j);
            html += `<button data-cdest="${it.j}" style="border-color:${it.colObj.css};${on ? 'background:' + it.colObj.css + ';color:#0f172a;' : 'color:' + it.colObj.css + ';'}" class="cdest-btn px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-900/90 cursor-pointer shrink-0">→ ${it.j + 1}${it.jDir}</button>`;
          }
          legendBar.innerHTML = html;
          legendBar.querySelectorAll('.cdest-btn').forEach(b => {
            b.addEventListener('click', () => {
              const d = parseInt(b.dataset.cdest, 10);
              vState.selectedDestPort = (vState.selectedDestPort === d) ? -1 : d;
              rebuildViaduct3D();
            });
          });
        }
      } else {
        const greenEdgeSet = new Map();
        const redEdgeSet = new Map();
        const axisIdx = vState.connectivityMode === 'axis0' ? 0 : (vState.connectivityMode === 'axis1' ? 1 : 2);
        const ap = (layout.axisPairs && layout.axisPairs[axisIdx]) || (layout.axisPairs && layout.axisPairs[0]);
        if (ap) {
          greenPort = ap.a;
          redPort = ap.b;
          const reachG = [], reachR = [];
          for (let j = 0; j < N; j++) {
            if (j !== ap.a && layout.routesByPair[`${ap.a}->${j}`]) {
              reachG.push(j + 1);
              layout.routesByPair[`${ap.a}->${j}`].forEach(e => greenEdgeSet.set(e.id, e));
            }
            if (j !== ap.b && layout.routesByPair[`${ap.b}->${j}`]) {
              reachR.push(j + 1);
              layout.routesByPair[`${ap.b}->${j}`].forEach(e => redEdgeSet.set(e.id, e));
            }
          }
          connMsg = `<span class="text-emerald-400 font-bold">绿 (${ap.a + 1}→${ap.b + 1}及全支路)</span>：通往 ${reachG.join('、')}<br><span class="text-rose-400 font-bold">红 (${ap.b + 1}→${ap.a + 1}及全支路)</span>：通往 ${reachR.join('、')}`;
        }
        for (const e of redEdgeSet.values()) {
          const shared = greenEdgeSet.has(e.id);
          const rib = buildConnectivityRibbonMesh(liftPts(e.pts), 0xff3355, shared ? -1.45 : 0.0, e.isRamp ? 0.95 : 1.30, 1.15);
          if (rib) viaductGroup.add(rib);
        }
        for (const e of greenEdgeSet.values()) {
          const shared = redEdgeSet.has(e.id);
          const rib = buildConnectivityRibbonMesh(liftPts(e.pts), 0x00ff66, shared ? +1.45 : 0.0, e.isRamp ? 0.95 : 1.30, 1.35);
          if (rib) viaductGroup.add(rib);
        }
      }
    }

    // Draw interactive 3D Port Number Sprites (1..N) with Raycaster click metadata
    portBadgeSprites = [];
    const pList = layout.portPositions || vState.angles.map((a, idx) => ({
      origIdx: idx,
      pos: new THREE.Vector3(Math.cos(a) * (armLen + 8), 9.5, Math.sin(a) * (armLen + 8))
    }));
    for (const pp of pList) {
      const isG = (pp.origIdx === greenPort);
      const isR = (pp.origIdx === redPort);
      const destCss = destColorMap[pp.origIdx];
      const bg = isG ? '#10b981' : (isR ? '#e62244' : (destCss || '#0f172a'));
      const bd = (isG || isR || destCss) ? '#ffffff' : '#38bdf8';
      const tc = (isG || destCss) ? '#0f172a' : '#ffffff';
      const sp = buildPortBadgeSprite(pp.origIdx + 1, bg, bd, tc, (isG || isR) ? 20 : 16);
      sp.position.set(pp.pos.x, pp.pos.y + hwLift, pp.pos.z);
      sp.userData = { portIdx: pp.origIdx };
      viaductGroup.add(sp);
      portBadgeSprites.push(sp);
    }

    if (typeof window.syncAllConnectivityUI === 'function') window.syncAllConnectivityUI();
    const readout = document.getElementById('connReadout');
    if (readout) readout.innerHTML = connMsg;
  } else if (vState.mode === 'tokyo_csur') {
    clearanceM = 7.0;
    const armEnds = sorted.map((s, idx) => {
      const layer = idx % 2;
      const h = layer === 0 ? 7.5 : 14.5;
      const dx = Math.cos(s.a), dz = Math.sin(s.a);
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const dist = lerp(armLen, R * 0.28, t);
        const y = lerp(7.5, h, t * t * (3 - 2 * t));
        pts.push(new THREE.Vector3(dx * dist, y, dz * dist));
      }
      addRoad(pts, 11.5, layer, false);
      return { s, layer, h, dx, dz, inner: pts[pts.length - 1], mid: pts[4] };
    });

    if (armEnds.length >= 2) {
      const a0 = armEnds[0], a1 = armEnds[Math.floor(armEnds.length / 2)];
      const midBridge = cubicBezier3D(
        a0.inner,
        a0.inner.clone().add(new THREE.Vector3(-a0.dx * 14, 0, -a0.dz * 14)),
        a1.inner.clone().add(new THREE.Vector3(-a1.dx * 14, 0, -a1.dz * 14)),
        a1.inner,
        14
      );
      addRoad(midBridge, 11.5, a0.layer, false);
    }
    if (armEnds.length >= 4) {
      const b0 = armEnds[1], b1 = armEnds[3];
      const topBridge = cubicBezier3D(
        b0.inner,
        b0.inner.clone().add(new THREE.Vector3(-b0.dx * 14, 0, -b0.dz * 14)),
        b1.inner.clone().add(new THREE.Vector3(-b1.dx * 14, 0, -b1.dz * 14)),
        b1.inner,
        14
      );
      addRoad(topBridge, 11.5, b0.layer, false);
    }

    for (let i = 0; i < armEnds.length; i++) {
      const A = armEnds[i];
      const B = armEnds[(i + 1) % armEnds.length];
      const p0 = new THREE.Vector3(A.dx * (R + 30), lerp(7.5, A.h, 0.55), A.dz * (R + 30));
      const p3 = new THREE.Vector3(B.dx * (R + 30), lerp(7.5, B.h, 0.55), B.dz * (R + 30));
      const pull = Math.max(18, R * 0.85);
      const p1 = p0.clone().add(new THREE.Vector3(-A.dx * pull, (p3.y - p0.y) * 0.35, -A.dz * pull));
      const p2 = p3.clone().add(new THREE.Vector3(-B.dx * pull, (p0.y - p3.y) * 0.35, -B.dz * pull));
      const rampPts = cubicBezier3D(p0, p1, p2, p3, 20);
      addRoad(rampPts, 6.2, 2, true);
      for (let k = 1; k < rampPts.length; k++) {
        const hd = Math.hypot(rampPts[k].x - rampPts[k - 1].x, rampPts[k].z - rampPts[k - 1].z) || 1;
        const gr = Math.abs(rampPts[k].y - rampPts[k - 1].y) / hd * 100;
        if (gr > maxRampGrade) maxRampGrade = gr;
      }
    }
  } else if (vState.mode === 'godot_ngon') {
    clearanceM = 9.0;
    const deckY = 9.0;
    const hw = 6.2;
    const ringVerts = [];
    for (let i = 0; i < sorted.length; i++) {
      const s = sorted[i];
      const dx = Math.cos(s.a), dz = Math.sin(s.a);
      const rx = -dz, rz = dx;
      const armPts = [];
      for (let k = 0; k <= 8; k++) {
        const d = lerp(armLen, R * 0.82, k / 8);
        armPts.push(new THREE.Vector3(dx * d, deckY, dz * d));
      }
      addRoad(armPts, hw * 2, 0, false);
      const edgeDist = R * 0.82;
      ringVerts.push(new THREE.Vector3(dx * edgeDist - rx * hw, deckY, dz * edgeDist - rz * hw));
      ringVerts.push(new THREE.Vector3(dx * edgeDist + rx * hw, deckY, dz * edgeDist + rz * hw));
    }
    const shape = new THREE.Shape();
    ringVerts.forEach((v, idx) => {
      if (idx === 0) shape.moveTo(v.x, -v.z);
      else shape.lineTo(v.x, -v.z);
    });
    shape.closePath();
    const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.75, bevelEnabled: false });
    slabGeo.rotateX(-Math.PI / 2);
    const slabMat = new THREE.MeshStandardMaterial({ color: vState.layerColor ? 0x38bdf8 : 0x334155, roughness: 0.85 });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.y = deckY + hwLift - 1.75;
    slab.castShadow = true; slab.receiveShadow = true;
    viaductGroup.add(slab);
    if (vState.showPiers) {
      const cPierH = deckY + hwLift - 1.75;
      const cPier = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, cPierH, 12), pierMat);
      cPier.position.set(0, cPierH * 0.5, 0);
      cPier.castShadow = true;
      viaductGroup.add(cPier);
      totalPiers++;
    }
    maxRampGrade = 0.0;
    layerSummary = '1 层 (NGon平交)';
  } else {
    clearanceM = 9.5;
    const deckY = 9.5;
    const ringPts = [];
    const segs = 40;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * R, deckY, Math.sin(a) * R));
    }
    addRoad(ringPts, 10.5, 1, false);
    for (let i = 0; i < sorted.length; i++) {
      const s = sorted[i];
      const dx = Math.cos(s.a), dz = Math.sin(s.a);
      const p0 = new THREE.Vector3(dx * armLen, 4.5, dz * armLen);
      const p3 = new THREE.Vector3(dx * R, deckY, dz * R);
      const p1 = new THREE.Vector3(dx * lerp(armLen, R, 0.35), 6.2, dz * lerp(armLen, R, 0.35));
      const p2 = new THREE.Vector3(dx * lerp(armLen, R, 0.72), deckY, dz * lerp(armLen, R, 0.72));
      const pts = cubicBezier3D(p0, p1, p2, p3, 14);
      addRoad(pts, 10.0, 0, false);
      for (let k = 1; k < pts.length; k++) {
        const hd = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z) || 1;
        const gr = Math.abs(pts[k].y - pts[k - 1].y) / hd * 100;
        if (gr > maxRampGrade) maxRampGrade = gr;
      }
    }
    layerSummary = '1 层 (高架环岛)';
  }

  // Spawn demo traffic vehicles along paths
  if (vState.showTraffic && !connActive && trafficPaths.length) {
    const carGeo = new THREE.BoxGeometry(2.1, 1.3, 4.0);
    for (let i = 0; i < Math.min(42, trafficPaths.length * 3); i++) {
      const path = trafficPaths[i % trafficPaths.length];
      const mat = new THREE.MeshStandardMaterial({ color: i % 3 === 0 ? 0xfbbf24 : (i % 3 === 1 ? 0xf8fafc : 0x38bdf8), roughness: 0.4 });
      const car = new THREE.Mesh(carGeo, mat);
      car.castShadow = true;
      trafficGroup.add(car);
      trafficCars.push({ mesh: car, path, t: (i * 0.17) % 1, speed: 0.0038 + (i % 4) * 0.0011 });
    }
  }

  // Build Integrated 3D Steam Train Viaduct + 15° Mountain Slope & Switchback Demo
  trainAnimState = { trains: [], slopeCars: [] };
  let slopeInfoText = '--';
  if (typeof window !== 'undefined' && window.TrainViaductIntegration) {
    const intRes = window.TrainViaductIntegration.buildIntegratedRailAndSlope3D(viaductGroup, trainAnimState, {
      railElev: vState.railElev,
      railZ: vState.railZ,
      railRampEnds: vState.railRampEnds,
      showRail: vState.showRail3D,
      showSlopeLab: vState.showSlopeLab,
      slopeDeg: vState.slopeDeg,
      slopeMode: vState.slopeMode,
      showPiers: vState.showPiers,
      pierGap: vState.pierGap,
    });
    if (intRes) {
      totalPiers += intRes.extraPiers || 0;
      const st = intRes.slopeStats;
      if (st) {
        slopeInfoText = vState.slopeMode === 'direct'
          ? `直爬 ${st.terrainDeg}° (${st.terrainGradePct}%) · 高速${st.hwStatus} · 铁路${st.railStatus}`
          : `横切盘山(${st.terrainDeg}°山体) · 高速${st.hwActualGradePct}% · 铁路${st.railActualGradePct}%`;
      }
    }
  }

  // Update Telemetry
  const elMinAng = document.getElementById('statMinAng');
  if (elMinAng) {
    elMinAng.textContent = Math.round(minAngDeg) + '°';
    elMinAng.className = minAngDeg < 42
      ? 'font-mono font-bold text-rose-400 text-xs mt-0.5'
      : 'font-mono font-bold text-amber-300 text-xs mt-0.5';
  }
  const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setT('statPiers', totalPiers + ' 座');
  setT('statClearance', clearanceM.toFixed(1) + 'm');
  setT('statRampGrade', maxRampGrade.toFixed(1) + '%');
  setT('statLayerInfo', layerSummary);
  setT('statSlopeInfo', slopeInfoText);
}

function animateThree() {
  requestAnimationFrame(animateThree);
  if (activeTab !== 'viaduct' || !renderer) return;
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastThreeTime) / 1000));
  lastThreeTime = now;
  if (vState.showTraffic) {
    for (const c of trafficCars) {
      c.t = (c.t + c.speed) % 1;
      const pts = c.path;
      if (pts.length < 2) continue;
      const f = c.t * (pts.length - 1);
      const i0 = Math.floor(f), i1 = Math.min(pts.length - 1, i0 + 1);
      const frac = f - i0;
      const p = new THREE.Vector3().lerpVectors(pts[i0], pts[i1], frac);
      c.mesh.position.set(p.x, p.y + 0.85, p.z);
      c.mesh.lookAt(pts[i1].x, pts[i1].y + 0.85, pts[i1].z);
    }
    if (typeof window !== 'undefined' && window.TrainViaductIntegration) {
      window.TrainViaductIntegration.tickIntegratedTrainsAndSlope(trainAnimState, dt);
    }
  }
  renderer.render(scene, camera);
}

// Bind Topic 2 Events
if (typeof document !== 'undefined') {
  document.querySelectorAll('.v-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      vState.mode = btn.dataset.vmode;
      document.querySelectorAll('.v-mode-btn').forEach(b => {
        b.classList.toggle('algo-card-active', b === btn);
        b.classList.toggle('algo-card-idle', b !== btn);
      });
      if (typeof syncQuickVPills === 'function') syncQuickVPills();
      rebuildViaduct3D();
    });
  });

  const syncArmBtns = (activeN) => {
    document.querySelectorAll('.arm-btn').forEach(b => {
      const on = parseInt(b.dataset.arms, 10) === activeN;
      b.className = on
        ? 'arm-btn px-2 py-1 rounded text-xs font-bold bg-blue-600 text-white cursor-pointer'
        : 'arm-btn px-2 py-1 rounded text-xs font-bold bg-slate-700 text-slate-300 hover:bg-slate-600 cursor-pointer';
    });
  };

  document.querySelectorAll('.istyle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      vState.interchangeStyle = btn.dataset.istyle;
      document.querySelectorAll('.istyle-btn').forEach(b => {
        const on = (b === btn);
        b.className = on
          ? 'istyle-btn px-2 py-1 rounded text-[11px] font-bold bg-cyan-600 text-white cursor-pointer'
          : 'istyle-btn px-2 py-1 rounded text-[11px] font-semibold bg-slate-700/80 text-slate-300 hover:bg-slate-600 cursor-pointer';
      });
      rebuildViaduct3D();
    });
  });

  document.querySelectorAll('.arm-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = parseInt(btn.dataset.arms, 10);
      resetArmAngles(n);
      syncArmBtns(n);
      drawAnglePad();
      rebuildViaduct3D();
    });
  });

  const btnHJW = document.getElementById('btnPresetHuangjuewan');
  if (btnHJW) {
    btnHJW.addEventListener('click', () => {
      applyHuangjuewanPreset();
      syncArmBtns(6);
      drawAnglePad();
      rebuildViaduct3D();
    });
  }

  const btnReset = document.getElementById('btnResetAngles');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      resetArmAngles(vState.numArms);
      drawAnglePad();
      rebuildViaduct3D();
    });
  }
  const slR = document.getElementById('slVRadius');
  if (slR) {
    slR.addEventListener('input', (e) => {
      vState.radius = parseInt(e.target.value, 10);
      document.getElementById('valVRadius').textContent = vState.radius + 'm';
      rebuildViaduct3D();
    });
  }
  const slP = document.getElementById('slPierGap');
  if (slP) {
    slP.addEventListener('input', (e) => {
      vState.pierGap = parseInt(e.target.value, 10);
      document.getElementById('valPierGap').textContent = vState.pierGap + 'm';
      rebuildViaduct3D();
    });
  }
  const bindVChk = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', (e) => { fn(e.target.checked); rebuildViaduct3D(); });
  };
  bindVChk('chkPiers', v => { vState.showPiers = v; });
  bindVChk('chkLayerColor', v => { vState.layerColor = v; });
  bindVChk('chkTraffic', v => { vState.showTraffic = v; });
  bindVChk('chkFlowGuide', v => { vState.showFlowGuide = v; });

  const syncCModeBtns = () => {
    document.querySelectorAll('.cmode-btn').forEach(b => {
      const on = (b.dataset.cmode === vState.connectivityMode);
      b.className = on
        ? 'cmode-btn px-2 py-1 rounded text-[11px] font-bold bg-emerald-600 text-white cursor-pointer'
        : 'cmode-btn px-2 py-1 rounded text-[11px] font-semibold bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer';
    });
  };
  const syncCPortBtns = () => {
    document.querySelectorAll('.cport-btn').forEach(b => {
      const p = parseInt(b.dataset.cport, 10);
      const visible = p < vState.numArms;
      b.style.display = visible ? '' : 'none';
      const on = (p === vState.selectedPort);
      b.className = on
        ? 'cport-btn w-6 h-6 rounded-full text-[11px] font-bold bg-emerald-600 text-white cursor-pointer'
        : 'cport-btn w-6 h-6 rounded-full text-[11px] font-bold bg-slate-700 text-slate-200 hover:bg-emerald-600 cursor-pointer';
    });
  };
  document.querySelectorAll('.cmode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      vState.connectivityMode = btn.dataset.cmode;
      syncCModeBtns();
      rebuildViaduct3D();
    });
  });
  const syncFloatConnBar = () => {
    const bar = document.getElementById('connFloatBar');
    if (!bar) return;
    const N = vState.angles.length;
    const isOff = (vState.connectivityMode === 'off');
    let html = `<span class="text-[10px] font-bold text-emerald-300 shrink-0">连通图:</span>`;
    html += `<button data-fport="-1" class="fport-btn px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer shrink-0 ${isOff ? 'bg-slate-600 text-white' : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'}">关</button>`;
    for (let i = 0; i < N; i++) {
      const dir = getCompassLabel(vState.angles[i] || 0);
      const on = (vState.connectivityMode === 'node' && vState.selectedPort === i);
      html += `<button data-fport="${i}" class="fport-btn px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer shrink-0 ${on ? 'bg-emerald-500 text-slate-950 shadow' : 'bg-slate-800/90 text-slate-200 hover:bg-emerald-700'}">${i + 1}${dir}</button>`;
    }
    bar.innerHTML = html;
    bar.querySelectorAll('.fport-btn').forEach(b => {
      b.addEventListener('click', () => {
        const p = parseInt(b.dataset.fport, 10);
        if (p < 0) {
          vState.connectivityMode = 'off';
          vState.selectedDestPort = -1;
        } else {
          vState.connectivityMode = 'node';
          vState.selectedPort = p;
          vState.selectedDestPort = -1;
        }
        syncAllConnectivityUI();
        rebuildViaduct3D();
      });
    });
  };
  const syncAllConnectivityUI = () => {
    syncCModeBtns();
    syncCPortBtns();
    syncFloatConnBar();
  };
  window.syncAllConnectivityUI = syncAllConnectivityUI;

  document.querySelectorAll('.cport-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      vState.selectedPort = parseInt(btn.dataset.cport, 10);
      vState.selectedDestPort = -1;
      vState.connectivityMode = 'node';
      syncAllConnectivityUI();
      rebuildViaduct3D();
    });
  });
  syncAllConnectivityUI();

  document.querySelectorAll('.cam-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.cam;
      camTarget.set(0, 10, 0);
      if (p === 'bird') { camSph = { radius: 310, theta: 0.72, phi: 0.94 }; camTarget.set(0, 8, 0); }
      else if (p === 'pier') { camSph = { radius: 155, theta: 0.42, phi: 1.40 }; camTarget.set(0, 8, 0); }
      else if (p === 'top') { camSph = { radius: 410, theta: 0.01, phi: 0.14 }; camTarget.set(0, 8, 0); }
      else if (p === 'slope') { camTarget.set(600, 20, 0); camSph = { radius: 240, theta: 1.05, phi: 1.04 }; }
      updateCamera();
    });
  });

  // Integrated Train Viaduct, Highway Elevation & 15° Slope/Switchback Controls
  const slHwElev = document.getElementById('slHwElev');
  if (slHwElev) {
    slHwElev.addEventListener('input', (e) => {
      vState.hwElevOffset = parseInt(e.target.value, 10);
      const el = document.getElementById('valHwElev');
      if (el) el.textContent = '+' + vState.hwElevOffset + 'm';
      rebuildViaduct3D();
    });
  }
  const slRailElev = document.getElementById('slRailElev');
  const setRailElev = (val) => {
    vState.railElev = val;
    if (slRailElev) slRailElev.value = String(val);
    const el = document.getElementById('valRailElev');
    if (el) el.textContent = val + 'm';
    rebuildViaduct3D();
  };
  if (slRailElev) {
    slRailElev.addEventListener('input', (e) => setRailElev(parseInt(e.target.value, 10)));
  }
  document.querySelectorAll('.rail-elev-preset').forEach(btn => {
    btn.addEventListener('click', () => setRailElev(parseInt(btn.dataset.relev, 10)));
  });
  const slRailZ = document.getElementById('slRailZ');
  if (slRailZ) {
    slRailZ.addEventListener('input', (e) => {
      vState.railZ = parseInt(e.target.value, 10);
      const el = document.getElementById('valRailZ');
      if (el) el.textContent = vState.railZ + 'm';
      rebuildViaduct3D();
    });
  }
  const slSlopeDeg = document.getElementById('slSlopeDeg');
  if (slSlopeDeg) {
    slSlopeDeg.addEventListener('input', (e) => {
      vState.slopeDeg = parseInt(e.target.value, 10);
      const pct = (Math.tan(vState.slopeDeg * Math.PI / 180) * 100).toFixed(1);
      const el = document.getElementById('valSlopeDeg');
      if (el) el.textContent = `${vState.slopeDeg}° (${pct}%)`;
      rebuildViaduct3D();
    });
  }
  const syncSlopeModeBtns = () => {
    document.querySelectorAll('.slope-mode-btn').forEach(b => {
      const on = (b.dataset.smode === vState.slopeMode);
      b.className = on
        ? 'slope-mode-btn flex-1 px-2 py-1.5 rounded text-[11px] font-bold bg-amber-600 text-white cursor-pointer'
        : 'slope-mode-btn flex-1 px-2 py-1.5 rounded text-[11px] font-semibold bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer';
    });
  };
  document.querySelectorAll('.slope-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      vState.slopeMode = btn.dataset.smode;
      syncSlopeModeBtns();
      rebuildViaduct3D();
    });
  });
  bindVChk('chkShowRail3D', v => { vState.showRail3D = v; });
  bindVChk('chkRailRampEnds', v => { vState.railRampEnds = v; });
  bindVChk('chkShowSlopeLab', v => { vState.showSlopeLab = v; });

  window.addEventListener('resize', () => {
    if (activeTab === 'highway') { resizeHwCanvas(); drawHwScene(); }
    else resizeThree();
  });
}
