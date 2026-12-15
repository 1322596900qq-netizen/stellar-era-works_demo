'use strict';

// ============================================================================
// TOPIC 2: MULTI-WAY VIADUCT & ARBITRARY-ANGLE BENDING 3D LAB (THREE.JS)
// ============================================================================
const vState = {
  mode: 'tokyo_csur', // 'tokyo_csur' | 'godot_ngon' | 'roadcreator'
  numArms: 4,
  angles: [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5],
  armLen: 95,
  radius: 34,
  pierGap: 24,
  showPiers: true,
  layerColor: false,
  showTraffic: true,
  dragIdx: -1,
};
const ARM_COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#f472b6', '#a78bfa'];

const anglePad = document.getElementById('anglePad');
const padCtx = anglePad.getContext('2d');

function resetArmAngles(n) {
  vState.numArms = n;
  vState.angles = [];
  for (let i = 0; i < n; i++) vState.angles.push((i / n) * Math.PI * 2);
}

function drawAnglePad() {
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
  if (vState.dragIdx < 0) return;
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
anglePad.addEventListener('mousedown', onPadDown);
window.addEventListener('mousemove', onPadMove);
window.addEventListener('mouseup', onPadUp);
anglePad.addEventListener('touchstart', onPadDown, { passive: false });
window.addEventListener('touchmove', onPadMove, { passive: false });
window.addEventListener('touchend', onPadUp);

// Three.js Scene Setup
let threeReady = false;
let scene, camera, renderer, viaductGroup, trafficGroup;
let camTarget = new THREE.Vector3(0, 6, 0);
let camSph = { radius: 168, theta: 0.78, phi: 0.96 };
let isOrbit = false, isPan = false, lastMouse = { x: 0, y: 0 };
let trafficPaths = [];
let trafficCars = [];

function updateCamera() {
  if (!camera) return;
  camSph.phi = clamp(camSph.phi, 0.12, 1.48);
  camSph.radius = clamp(camSph.radius, 45, 340);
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
  scene.background = new THREE.Color(0x0f172a);
  scene.fog = new THREE.Fog(0x0f172a, 240, 520);

  camera = new THREE.PerspectiveCamera(44, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 1, 900);
  updateCamera();

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.72);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff7ed, 1.12);
  sun.position.set(95, 145, 85);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 360;
  const d = 135;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  scene.add(sun);

  // Ground plane + subtle engineering grid
  const groundGeo = new THREE.PlaneGeometry(520, 520);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.04 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(320, 32, 0x334155, 0x1e293b);
  grid.position.y = 0.06;
  scene.add(grid);

  viaductGroup = new THREE.Group();
  trafficGroup = new THREE.Group();
  scene.add(viaductGroup);
  scene.add(trafficGroup);

  // Mouse / Touch Orbit + Pan + Zoom
  const dom = renderer.domElement;
  dom.addEventListener('contextmenu', e => e.preventDefault());
  dom.addEventListener('mousedown', (e) => {
    if (e.button === 2) isPan = true; else isOrbit = true;
    lastMouse = { x: e.clientX, y: e.clientY };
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

// Procedural Box-Girder Extrusion along 3D polyline (top deck + concrete parapets + tapered underside box!)
function buildBoxGirderMesh(pts3, width, deckColor, boxColor, addGuardrails = true) {
  if (pts3.length < 2) return null;
  const group = new THREE.Group();
  const hw = width * 0.5;
  const bh = 1.65; // box girder depth
  const bhw = hw * 0.72; // tapered underside width

  const topPos = [], boxPos = [], railPos = [];
  const frames = [];
  for (let i = 0; i < pts3.length; i++) {
    const p = pts3[i];
    const prev = pts3[Math.max(0, i - 1)];
    const next = pts3[Math.min(pts3.length - 1, i + 1)];
    const tx = next.x - prev.x, tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    const rx = -tz / tl, rz = tx / tl; // right vector in XZ plane
    frames.push({ p, rx, rz });
  }

  const pushQuad = (arr, a, b, c, d) => {
    arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    arr.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };

  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i], f1 = frames[i + 1];
    const tl0 = new THREE.Vector3(f0.p.x - f0.rx * hw, f0.p.y, f0.p.z - f0.rz * hw);
    const tr0 = new THREE.Vector3(f0.p.x + f0.rx * hw, f0.p.y, f0.p.z + f0.rz * hw);
    const tl1 = new THREE.Vector3(f1.p.x - f1.rx * hw, f1.p.y, f1.p.z - f1.rz * hw);
    const tr1 = new THREE.Vector3(f1.p.x + f1.rx * hw, f1.p.y, f1.p.z + f1.rz * hw);

    const bl0 = new THREE.Vector3(f0.p.x - f0.rx * bhw, Math.max(0.05, f0.p.y - bh), f0.p.z - f0.rz * bhw);
    const br0 = new THREE.Vector3(f0.p.x + f0.rx * bhw, Math.max(0.05, f0.p.y - bh), f0.p.z + f0.rz * bhw);
    const bl1 = new THREE.Vector3(f1.p.x - f1.rx * bhw, Math.max(0.05, f1.p.y - bh), f1.p.z - f1.rz * bhw);
    const br1 = new THREE.Vector3(f1.p.x + f1.rx * bhw, Math.max(0.05, f1.p.y - bh), f1.p.z + f1.rz * bhw);

    // Road top surface
    pushQuad(topPos, tl0, tr0, tr1, tl1);
    // Tapered concrete box girder sides + bottom
    pushQuad(boxPos, tl0, tl1, bl1, bl0);
    pushQuad(boxPos, tr1, tr0, br0, br1);
    pushQuad(boxPos, bl0, bl1, br1, br0);

    // Guardrails / Concrete Parapets
    if (addGuardrails) {
      const gh = 0.95;
      const gl0 = tl0.clone().setY(tl0.y + gh), gl1 = tl1.clone().setY(tl1.y + gh);
      const gr0 = tr0.clone().setY(tr0.y + gh), gr1 = tr1.clone().setY(tr1.y + gh);
      pushQuad(railPos, tl0, gl0, gl1, tl1);
      pushQuad(railPos, tr1, gr1, gr0, tr0);
    }
  }

  const makeMesh = (pos, color, rough) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  group.add(makeMesh(topPos, deckColor, 0.85));
  group.add(makeMesh(boxPos, boxColor, 0.78));
  if (railPos.length) group.add(makeMesh(railPos, 0xcbd5e1, 0.65));
  return group;
}

// Spawn Concrete T-Piers along a 3D polyline
function buildPiersAlong(pts3, spacing, width, pierMat, capMat) {
  const piers = new THREE.Group();
  let count = 0;
  let acc = spacing * 0.5;
  for (let i = 1; i < pts3.length; i++) {
    const a = pts3[i - 1], b = pts3[i];
    const segL = Math.hypot(b.x - a.x, b.z - a.z);
    acc += segL;
    if (acc >= spacing && b.y >= 3.2) {
      acc = 0;
      const h = b.y - 1.5;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.35, h, 8), pierMat);
      col.position.set(b.x, h * 0.5, b.z);
      col.castShadow = true;
      col.receiveShadow = true;
      piers.add(col);

      // T-cap beam oriented perpendicular to road
      const ang = Math.atan2(b.z - a.z, b.x - a.x);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, width * 0.82), capMat);
      cap.position.set(b.x, h, b.z);
      cap.rotation.y = -ang;
      cap.castShadow = true;
      piers.add(cap);
      count++;
    }
  }
  return { group: piers, count };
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

  const pierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75 });
  let totalPiers = 0;
  let maxRampGrade = 0;
  let clearanceM = 7.0;

  const addRoad = (pts3, w, layerIdx, isRamp = false) => {
    const deckCol = vState.layerColor
      ? (layerIdx === 0 ? 0x38bdf8 : (layerIdx === 1 ? 0xf59e0b : 0xa78bfa))
      : (isRamp ? 0x475569 : 0x334155);
    const boxCol = isRamp ? 0x64748b : 0x94a3b8;
    const mesh = buildBoxGirderMesh(pts3, w, deckCol, boxCol, true);
    if (mesh) viaductGroup.add(mesh);
    if (vState.showPiers) {
      const res = buildPiersAlong(pts3, vState.pierGap, w, pierMat, capMat);
      viaductGroup.add(res.group);
      totalPiers += res.count;
    }
    trafficPaths.push(pts3);
  };

  const armLen = vState.armLen;
  const R = vState.radius;

  if (vState.mode === 'tokyo_csur') {
    // Multi-layer separated expressway decks (Layer 1 = 7.5m, Layer 2 = 14.5m) + tangent-aligned cubic Bezier ramps
    clearanceM = 7.0;
    const armEnds = sorted.map((s, idx) => {
      const layer = idx % 2; // alternate Layer 1 (7.5m) & Layer 2 (14.5m)
      const h = layer === 0 ? 7.5 : 14.5;
      const dx = Math.cos(s.a), dz = Math.sin(s.a);
      // Smooth graded approach from outer arm down/up toward center layer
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

    // Connect opposite/paired trunks smoothly across center on their respective layers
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

    // Tangent-aligned Cubic Bezier Ramps between EVERY adjacent arm pair!
    for (let i = 0; i < armEnds.length; i++) {
      const A = armEnds[i];
      const B = armEnds[(i + 1) % armEnds.length];
      const p0 = new THREE.Vector3(A.dx * (R + 30), lerp(7.5, A.h, 0.55), A.dz * (R + 30));
      const p3 = new THREE.Vector3(B.dx * (R + 30), lerp(7.5, B.h, 0.55), B.dz * (R + 30));
      // Offset tangent control points smoothly along inward arm directions (CSUR tangent peeling)
      const pull = Math.max(18, R * 0.85);
      const p1 = p0.clone().add(new THREE.Vector3(-A.dx * pull, (p3.y - p0.y) * 0.35, -A.dz * pull));
      const p2 = p3.clone().add(new THREE.Vector3(-B.dx * pull, (p0.y - p3.y) * 0.35, -B.dz * pull));
      const rampPts = cubicBezier3D(p0, p1, p2, p3, 20);
      addRoad(rampPts, 6.2, 2, true);

      // Compute ramp max grade
      for (let k = 1; k < rampPts.length; k++) {
        const hd = Math.hypot(rampPts[k].x - rampPts[k - 1].x, rampPts[k].z - rampPts[k - 1].z) || 1;
        const gr = Math.abs(rampPts[k].y - rampPts[k - 1].y) / hd * 100;
        if (gr > maxRampGrade) maxRampGrade = gr;
      }
    }
  } else if (vState.mode === 'godot_ngon') {
    // Arbitrary N-Way Smoothed NGon Elevated Junction (godot-road-generator style)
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

    // Build smoothed NGon center junction slab + underside box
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
    slab.position.y = deckY - 1.75;
    slab.castShadow = true; slab.receiveShadow = true;
    viaductGroup.add(slab);

    if (vState.showPiers) {
      const cPier = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, deckY - 1.75, 12), pierMat);
      cPier.position.set(0, (deckY - 1.75) * 0.5, 0);
      cPier.castShadow = true;
      viaductGroup.add(cPier);
      totalPiers++;
    }
    maxRampGrade = 0.0;
  } else {
    // MarcusElg/roadcreator style: Elevated Procedural Roundabout + Curved Approach Viaducts + Auto Piers
    clearanceM = 9.5;
    const deckY = 9.5;
    const ringPts = [];
    const segs = 40;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * R, deckY, Math.sin(a) * R));
    }
    addRoad(ringPts, 10.5, 1, false);

    // Curved approach viaducts smoothly joining the elevated roundabout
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
  }

  // Spawn demo traffic vehicles along paths
  if (vState.showTraffic && trafficPaths.length) {
    const carGeo = new THREE.BoxGeometry(2.1, 1.3, 4.0);
    for (let i = 0; i < Math.min(28, trafficPaths.length * 3); i++) {
      const path = trafficPaths[i % trafficPaths.length];
      const mat = new THREE.MeshStandardMaterial({ color: i % 3 === 0 ? 0xfbbf24 : (i % 3 === 1 ? 0xf8fafc : 0x38bdf8), roughness: 0.4 });
      const car = new THREE.Mesh(carGeo, mat);
      car.castShadow = true;
      trafficGroup.add(car);
      trafficCars.push({ mesh: car, path, t: (i * 0.17) % 1, speed: 0.004 + (i % 4) * 0.0012 });
    }
  }

  // Update Telemetry
  document.getElementById('statMinAng').textContent = Math.round(minAngDeg) + '°';
  document.getElementById('statMinAng').className = minAngDeg < 42
    ? 'font-mono font-bold text-rose-400 text-xs mt-0.5'
    : 'font-mono font-bold text-amber-300 text-xs mt-0.5';
  document.getElementById('statPiers').textContent = totalPiers + ' 座';
  document.getElementById('statClearance').textContent = clearanceM.toFixed(1) + 'm';
  document.getElementById('statRampGrade').textContent = maxRampGrade.toFixed(1) + '%';
}

function animateThree() {
  requestAnimationFrame(animateThree);
  if (activeTab !== 'viaduct' || !renderer) return;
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
  }
  renderer.render(scene, camera);
}

// Bind Topic 2 Events
document.querySelectorAll('.v-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    vState.mode = btn.dataset.vmode;
    document.querySelectorAll('.v-mode-btn').forEach(b => {
      b.classList.toggle('algo-card-active', b === btn);
      b.classList.toggle('algo-card-idle', b !== btn);
    });
    rebuildViaduct3D();
  });
});

document.querySelectorAll('.arm-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const n = parseInt(btn.dataset.arms, 10);
    resetArmAngles(n);
    document.querySelectorAll('.arm-btn').forEach(b => {
      b.className = b === btn
        ? 'arm-btn px-2.5 py-1 rounded text-xs font-bold bg-blue-600 text-white cursor-pointer'
        : 'arm-btn px-2.5 py-1 rounded text-xs font-bold bg-slate-700 text-slate-300 hover:bg-slate-600 cursor-pointer';
    });
    drawAnglePad();
    rebuildViaduct3D();
  });
});

document.getElementById('btnResetAngles').addEventListener('click', () => {
  resetArmAngles(vState.numArms);
  drawAnglePad();
  rebuildViaduct3D();
});
document.getElementById('slVRadius').addEventListener('input', (e) => {
  vState.radius = parseInt(e.target.value, 10);
  document.getElementById('valVRadius').textContent = vState.radius + 'm';
  rebuildViaduct3D();
});
document.getElementById('slPierGap').addEventListener('input', (e) => {
  vState.pierGap = parseInt(e.target.value, 10);
  document.getElementById('valPierGap').textContent = vState.pierGap + 'm';
  rebuildViaduct3D();
});
document.getElementById('chkPiers').addEventListener('change', (e) => { vState.showPiers = e.target.checked; rebuildViaduct3D(); });
document.getElementById('chkLayerColor').addEventListener('change', (e) => { vState.layerColor = e.target.checked; rebuildViaduct3D(); });
document.getElementById('chkTraffic').addEventListener('change', (e) => { vState.showTraffic = e.target.checked; rebuildViaduct3D(); });

document.querySelectorAll('.cam-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const p = btn.dataset.cam;
    camTarget.set(0, 6, 0);
    if (p === 'bird') { camSph = { radius: 168, theta: 0.78, phi: 0.96 }; }
    else if (p === 'pier') { camSph = { radius: 92, theta: 0.42, phi: 1.38 }; camTarget.set(0, 8, 0); }
    else if (p === 'top') { camSph = { radius: 195, theta: 0.01, phi: 0.14 }; }
    updateCamera();
  });
});

// Init on load & resize
window.addEventListener('resize', () => {
  if (activeTab === 'highway') { resizeHwCanvas(); drawHwScene(); }
  else resizeThree();
});

// Collapsible Sidebar Panel (defaults collapsed on mobile < 1024px so canvas is never blocked!)
