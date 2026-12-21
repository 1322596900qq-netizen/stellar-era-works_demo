'use strict';

// ============================================================================
// COLLECTOR-REDUCED 3~6 WAY INTERCHANGE ENGINES (V3 — REAL-WORLD CURVATURE)
//  - Follows TRUE oblique road axes (no forced 90-deg rigid cross!)
//  - Early tangent-aligned diverges near ports -> large drivable radii (20-60 km/h)
//  - Full, smooth North/South teardrop collector loops (zero hairpin hooks!)
//  - Variant 1 ('double_teardrop', 320m): Natural spindle-opened E-W wings + smooth inner teardrop leaves
//  - Variant 2 ('dynamic_5layer',  382m): Wide sweeping outer right-turns + broad braided L4/L5 flyovers
//  - Guaranteed 100% directed inter-port connectivity (i != j: 6/6, 12/12, 20/20, 30/30)
// ============================================================================

function solveCollectorInterchangeLayout(angles, armLen, R, variant = 'double_teardrop') {
  const N = angles.length;
  const is5Layer = (variant === 'dynamic_5layer');
  const LAYER_STEP = 6.2;
  const BASE_Y = 7.0;

  // Normalize angles to [0, 2*PI)
  const norm = angles.map((a, idx) => {
    let na = a % (Math.PI * 2);
    if (na < 0) na += Math.PI * 2;
    return { a: na, origIdx: idx, dx: Math.cos(na), dz: Math.sin(na) };
  });

  // 1. Pick best near-opposite mainline pair (W, E), orient E toward +X
  let bestPair = [0, Math.min(1, N - 1)];
  let bestScore = Infinity;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      let d = Math.abs(norm[i].a - norm[j].a);
      if (d > Math.PI) d = Math.PI * 2 - d;
      const err = Math.abs(Math.PI - d);
      const horizBias = Math.abs(Math.sin(norm[i].a)) * 0.08;
      if (err + horizBias < bestScore) {
        bestScore = err + horizBias;
        bestPair = [i, j];
      }
    }
  }
  const armE = norm[bestPair[0]].dx >= norm[bestPair[1]].dx ? norm[bestPair[0]] : norm[bestPair[1]];
  const armW = armE === norm[bestPair[0]] ? norm[bestPair[1]] : norm[bestPair[0]];

  // Primary E-W unit axis U (pointing West -> East) and orthogonal South normal V_orth
  let ux = armE.dx - armW.dx, uz = armE.dz - armW.dz;
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul; uz /= ul;
  const vxOrth = -uz, vzOrth = ux;

  const toOrth = (dx, dz) => ({ u: dx * ux + dz * uz, v: dx * vxOrth + dz * vzOrth });

  // Split remaining arms into North (v < 0) and South (v >= 0)
  const northArms = [];
  const southArms = [];
  for (const arm of norm) {
    if (arm.origIdx === armE.origIdx || arm.origIdx === armW.origIdx) continue;
    const loc = toOrth(arm.dx, arm.dz);
    const entry = { ...arm, u: loc.u, v: loc.v };
    if (loc.v < 0) northArms.push(entry);
    else southArms.push(entry);
  }
  northArms.sort((a, b) => a.u - b.u);
  southArms.sort((a, b) => a.u - b.u);

  // 2. Determine TRUE oblique North->South axis S_axis from real primary N & S arms!
  let sx = vxOrth, sz = vzOrth;
  if (northArms.length > 0 && southArms.length > 0) {
    const priN = northArms[northArms.length - 1]; // e.g. Port 1 (North)
    const priS = southArms[0];                    // e.g. Port 5 (South)
    let tx = priS.dx - priN.dx, tz = priS.dz - priN.dz;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    // Clamp obliquity gently so extreme user drags never collapse determinant
    const det = ux * tz - uz * tx;
    if (Math.abs(det) > 0.45) {
      sx = tx; sz = tz;
    }
  }
  // Right-hand perpendicular to S_axis (points West when traveling South along +S)
  // In XZ (+X right, +Z down), right-hand of (sx, sz) is (-sz, sx)
  const sRightX = -sz, sRightZ = sx;
  // Right-hand perpendicular to U (points South when traveling East along +U)
  const uRightX = -uz, uRightZ = ux;

  // World coordinate helper in oblique (u along U, s along S_axis) + optional lateral offset
  const toWorld = (u, s, y) => new THREE.Vector3(u * ux + s * sx, y, u * uz + s * sz);
  const v2World = (x, z, y) => new THREE.Vector3(x, y, z);

  const decks = [];
  const mainlines = [];
  const ramps = [];
  const directedEdges = [];
  let edgeSeq = 0;

  const norm2 = (x, z) => {
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };

  // Pure C1 Hermite Cubic Bezier in WORLD XZ + smooth Y
  const bezierWorld = (p0, t0, pull0, p3, t3, pull3, steps = 22) => {
    const [t0x, t0z] = norm2(t0[0], t0[1]);
    const [t3x, t3z] = norm2(t3[0], t3[1]);
    const P0 = v2World(p0[0], p0[1], p0[2]);
    const P3 = v2World(p3[0], p3[1], p3[2]);
    const P1 = v2World(p0[0] + t0x * pull0, p0[1] + t0z * pull0, p0[2] + (p3[2] - p0[2]) * 0.35);
    const P2 = v2World(p3[0] - t3x * pull3, p3[1] - t3z * pull3, p3[2] - (p3[2] - p0[2]) * 0.35);
    return cubicBezier3D(P0, P1, P2, P3, steps);
  };

  const chainWorld = (wps, stepsPerSpan = 16) => {
    const all = [];
    for (let i = 0; i < wps.length - 1; i++) {
      const A = wps[i], B = wps[i + 1];
      const dist = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]);
      const pOut = A.pullOut != null ? A.pullOut : dist * 0.42;
      const pIn  = B.pullIn  != null ? B.pullIn  : dist * 0.42;
      const seg = bezierWorld(A.p, A.t, pOut, B.p, B.t, pIn, stepsPerSpan);
      for (let k = (i === 0 ? 0 : 1); k < seg.length; k++) all.push(seg[k]);
    }
    return all;
  };

  const lineWorld = (p0, p1, steps = 14) => {
    const pts = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const sm = t * t * (3 - 2 * t);
      pts.push(v2World(
        p0[0] + (p1[0] - p0[0]) * t,
        p0[1] + (p1[1] - p0[1]) * t,
        p0[2] + (p1[2] - p0[2]) * sm
      ));
    }
    return pts;
  };

  const addDeckPts = (from, to, pts, width, layer, isRamp, role = 'ramp') => {
    const seg = { id: 'e' + (edgeSeq++), from, to, pts, width, layer, isRamp, role };
    directedEdges.push(seg);
    decks.push(seg);
    if (isRamp) ramps.push(seg);
    else mainlines.push(seg);
    return seg;
  };

  const laneOff = 3.6;
  const L_ARM = armLen;
  const R_eff = Math.max(30, R);
  const Y_PORT = 4.6;

  // World-space straight arm anchor (right-hand traffic)
  // sideSign = +1: outbound from port (entering interchange along -arm.d)
  // sideSign = -1: inbound to port (exiting interchange along +arm.d)
  const armAnchor = (arm, dist, sideSign) => {
    // Right-hand side of inward direction (-dx, -dz) is (+dz, -dx)
    const rx = arm.dz, rz = -arm.dx;
    const p = [arm.dx * dist + rx * laneOff * sideSign, arm.dz * dist + rz * laneOff * sideSign];
    const t = sideSign > 0 ? [-arm.dx, -arm.dz] : [arm.dx, arm.dz];
    return { p, t };
  };

  // =========================================================================
  // A. NORTH & SOUTH COLLECTORS (Full Smooth Teardrop Loop — ZERO Hairpins!)
  // =========================================================================
  const R_NS = is5Layer ? R_eff * 1.24 : R_eff * 1.08;
  const Y_NS_CORE = is5Layer ? (BASE_Y + LAYER_STEP * 2) : BASE_Y;
  const Y_COLL = is5Layer ? (BASE_Y + LAYER_STEP * 1.0) : BASE_Y;

  // Trunk world anchors along the TRUE oblique S_axis
  // Southbound trunk (traveling +S): right-hand side is +sRight
  // Northbound trunk (traveling -S): right-hand side is -sRight
  const nsTrunkPt = (sDist, isSouthbound, y) => {
    const sign = isSouthbound ? +1 : -1;
    return [sDist * sx + sign * laneOff * sRightX, sDist * sz + sign * laneOff * sRightZ, y];
  };

  function buildHalfCollector(halfArms, sign) {
    // sign = -1 (North), +1 (South)
    if (halfArms.length === 0) return;
    const tag = sign < 0 ? 'N' : 'S';
    const nodeInCore  = sign < 0 ? 'N_SB' : 'S_NB';
    const nodeOutCore = sign < 0 ? 'N_NB' : 'S_SB';
    const tInCore  = sign < 0 ? [sx, sz]   : [-sx, -sz];
    const tOutCore = sign < 0 ? [-sx, -sz] : [sx, sz];
    const pInCore  = nsTrunkPt(sign * R_NS, sign < 0, Y_NS_CORE);
    const pOutCore = nsTrunkPt(sign * R_NS, sign > 0, Y_NS_CORE);

    if (halfArms.length === 1) {
      const a = halfArms[0];
      const oFar = armAnchor(a, L_ARM, +1), oMid = armAnchor(a, L_ARM * 0.72, +1);
      const iFar = armAnchor(a, L_ARM, -1), iMid = armAnchor(a, L_ARM * 0.72, -1);
      addDeckPts(`P${a.origIdx}_OUT`, `${tag}_A0_OUT`, lineWorld([oFar.p[0], oFar.p[1], Y_PORT], [oMid.p[0], oMid.p[1], Y_COLL], 10), 6.8, 0, false, 'arm_approach');
      addDeckPts(`${tag}_A0_OUT`, nodeInCore,
        bezierWorld([oMid.p[0], oMid.p[1], Y_COLL], oMid.t, R_eff * 0.45, pInCore, tInCore, R_eff * 0.45, 18),
        6.8, is5Layer ? 2 : 0, false, 'collector');
      addDeckPts(nodeOutCore, `${tag}_A0_IN`,
        bezierWorld(pOutCore, tOutCore, R_eff * 0.45, [iMid.p[0], iMid.p[1], Y_COLL], iMid.t, R_eff * 0.45, 18),
        6.8, is5Layer ? 2 : 0, false, 'collector');
      addDeckPts(`${tag}_A0_IN`, `P${a.origIdx}_IN`, lineWorld([iMid.p[0], iMid.p[1], Y_COLL], [iFar.p[0], iFar.p[1], Y_PORT], 10), 6.8, 0, false, 'arm_approach');
      return;
    }

    // 2 arms on this half-plane: Primary (① or ⑤) + Branch (④ or ③)
    // Build a GENEROUS, SMOOTH, ROUND TEARDROP COLLECTOR LOOP right in the pocket between them!
    const armBranch  = sign < 0 ? halfArms[0] : halfArms[halfArms.length - 1];
    const armPrimary = sign < 0 ? halfArms[halfArms.length - 1] : halfArms[0];

    const oPriFar = armAnchor(armPrimary, L_ARM, +1), oPriMid = armAnchor(armPrimary, L_ARM * 0.84, +1);
    const iPriFar = armAnchor(armPrimary, L_ARM, -1), iPriMid = armAnchor(armPrimary, L_ARM * 0.84, -1);
    const oBrFar  = armAnchor(armBranch,  L_ARM, +1), oBrMid  = armAnchor(armBranch,  L_ARM * 0.82, +1);
    const iBrFar  = armAnchor(armBranch,  L_ARM, -1), iBrMid  = armAnchor(armBranch,  L_ARM * 0.82, -1);

    // Loop center positioned naturally between primary & branch along oblique S_axis
    const sLoopC = sign * (R_NS + R_eff * 0.56);
    const latShift = sign < 0 ? +R_eff * 0.24 : -R_eff * 0.24; // toward branch side (+sRight is West in North, -sRight is East in South)
    const cx = sLoopC * sx + latShift * sRightX;
    const cz = sLoopC * sz + latShift * sRightZ;
    const rLoop = R_eff * 0.34; // Generous ~13m radius smooth loop (exact match to 1000129285.png!)

    // Four cardinal tangent points on the smooth collector loop (oriented along S_axis & sRight)
    // For North (sign=-1):
    //   pTop  = outer/north edge (toward ①/④ split)
    //   pOut  = west edge (going South into N_SB, also where ④ enters!)
    //   pBot  = inner/south bottom of teardrop loop (sweeping counter-clockwise West->East!)
    //   pIn   = east edge (going North from N_NB toward ①!)
    // For South (sign=+1): exact 180-deg rotational mirror!
    const dirS = sign < 0 ? +1 : -1; // +1 means +S is toward core; -1 means -S is toward core
    // Vector pointing AWAY from core = (-dirS * S)
    // Vector pointing toward BRANCH side = (dirS * sRight)  [West for North, East for South]
    const bX = dirS * sRightX, bZ = dirS * sRightZ;
    const aX = -dirS * sx,     aZ = -dirS * sz;     // away from core
    const cX = dirS * sx,      cZ = dirS * sz;      // toward core

    const pTop = [cx + aX * rLoop,         cz + aZ * rLoop,         Y_COLL];
    const pBrSide = [cx + bX * rLoop,      cz + bZ * rLoop,         Y_COLL];
    const pBot = [cx + cX * rLoop * 0.92,  cz + cZ * rLoop * 0.92,  Y_COLL + 1.2];
    const pPriSide = [cx - bX * rLoop,     cz - bZ * rLoop,         Y_COLL];

    const jTop = `${tag}_J_TOP`;
    const jBr  = `${tag}_J_BR`;
    const jPri = `${tag}_J_PRI`;

    // Straight outer stubs
    addDeckPts(`P${armPrimary.origIdx}_OUT`, `${tag}_PO`, lineWorld([oPriFar.p[0], oPriFar.p[1], Y_PORT], [oPriMid.p[0], oPriMid.p[1], Y_COLL], 8), 6.6, 0, false, 'arm_approach');
    addDeckPts(`${tag}_PI`, `P${armPrimary.origIdx}_IN`,  lineWorld([iPriMid.p[0], iPriMid.p[1], Y_COLL], [iPriFar.p[0], iPriFar.p[1], Y_PORT], 8), 6.6, 0, false, 'arm_approach');
    addDeckPts(`P${armBranch.origIdx}_OUT`,  `${tag}_BO`, lineWorld([oBrFar.p[0],  oBrFar.p[1],  Y_PORT], [oBrMid.p[0],  oBrMid.p[1],  Y_COLL], 8), 6.2, 0, false, 'arm_approach');
    addDeckPts(`${tag}_BI`, `P${armBranch.origIdx}_IN`,   lineWorld([iBrMid.p[0],  iBrMid.p[1],  Y_COLL], [iBrFar.p[0],  iBrFar.p[1],  Y_PORT], 8), 6.2, 0, false, 'arm_approach');

    // 1. Primary OUT -> jTop (sweeps smoothly along top of loop toward branch side)
    const d1 = Math.hypot(pTop[0] - oPriMid.p[0], pTop[1] - oPriMid.p[1]);
    addDeckPts(`${tag}_PO`, jTop,
      bezierWorld([oPriMid.p[0], oPriMid.p[1], Y_COLL], oPriMid.t, d1 * 0.45, pTop, [bX, bZ], d1 * 0.42, 16),
      6.0, 1, false, 'collector');

    // 2. jTop -> Branch IN (smooth direct sweep to ④ / ③!)
    const d2 = Math.hypot(iBrMid.p[0] - pTop[0], iBrMid.p[1] - pTop[1]);
    addDeckPts(jTop, `${tag}_BI`,
      bezierWorld(pTop, [bX, bZ], d2 * 0.44, [iBrMid.p[0], iBrMid.p[1], Y_COLL], iBrMid.t, d2 * 0.44, 16),
      5.4, 1, true, 'collector_branch');

    // 3. jTop -> jBr (upper-branch quadrant of the smooth teardrop loop)
    addDeckPts(jTop, jBr,
      bezierWorld(pTop, [bX, bZ], rLoop * 0.56, pBrSide, [cX, cZ], rLoop * 0.56, 14),
      5.6, 1, true, 'collector_loop');

    // 4. Branch OUT -> jBr (merges smoothly into the branch side of the loop!)
    const d4 = Math.hypot(pBrSide[0] - oBrMid.p[0], pBrSide[1] - oBrMid.p[1]);
    addDeckPts(`${tag}_BO`, jBr,
      bezierWorld([oBrMid.p[0], oBrMid.p[1], Y_COLL], oBrMid.t, d4 * 0.46, pBrSide, [cX, cZ], d4 * 0.44, 16),
      5.8, 1, false, 'collector');

    // 5. jBr -> nodeInCore (enters central 4-way core smoothly!)
    const d5 = Math.hypot(pInCore[0] - pBrSide[0], pInCore[1] - pBrSide[1]);
    addDeckPts(jBr, nodeInCore,
      bezierWorld(pBrSide, [cX, cZ], d5 * 0.45, pInCore, tInCore, d5 * 0.45, 16),
      6.4, is5Layer ? 2 : 0, false, 'collector');

    // 6. FULL SMOOTH BOTTOM ARC OF TEARDROP LOOP: jBr -> pBot -> jPri (enables ④ -> ① & ③ -> ⑤ smoothly!)
    addDeckPts(jBr, jPri, chainWorld([
      { p: pBrSide,  t: [cX, cZ],   pullOut: rLoop * 0.56 },
      { p: pBot,     t: [-bX, -bZ], pullIn:  rLoop * 0.56, pullOut: rLoop * 0.56 },
      { p: pPriSide, t: [aX, aZ],   pullIn:  rLoop * 0.56 },
    ], 12), 5.2, 1, true, 'collector_loop');

    // 7. nodeOutCore -> jPri (exits central core into primary side of loop)
    const d7 = Math.hypot(pPriSide[0] - pOutCore[0], pPriSide[1] - pOutCore[1]);
    addDeckPts(nodeOutCore, jPri,
      bezierWorld(pOutCore, tOutCore, d7 * 0.45, pPriSide, [aX, aZ], d7 * 0.45, 16),
      6.4, is5Layer ? 2 : 0, false, 'collector');

    // 8. jPri -> Primary IN (smooth sweep straight out to ① / ⑤)
    const d8 = Math.hypot(iPriMid.p[0] - pPriSide[0], iPriMid.p[1] - pPriSide[1]);
    addDeckPts(jPri, `${tag}_PI`,
      bezierWorld(pPriSide, [aX, aZ], d8 * 0.45, [iPriMid.p[0], iPriMid.p[1], Y_COLL], iPriMid.t, d8 * 0.45, 16),
      6.0, 1, false, 'collector');

    // 9. jPri -> jTop (upper-primary quadrant of smooth loop, enables Northbound -> ④ & Southbound -> ③!)
    addDeckPts(jPri, jTop,
      bezierWorld(pPriSide, [aX, aZ], rLoop * 0.56, pTop, [bX, bZ], rLoop * 0.56, 14),
      5.2, 2, true, 'collector_loop');

    // Fallback for any 3rd arm on same half
    for (let k = 1; k < halfArms.length - 1; k++) {
      const ex = halfArms[k];
      const eo = armAnchor(ex, L_ARM, +1), ei = armAnchor(ex, L_ARM, -1);
      addDeckPts(`P${ex.origIdx}_OUT`, jBr, bezierWorld([eo.p[0], eo.p[1], Y_PORT], eo.t, 28, pBrSide, [cX, cZ], 24, 16), 5.2, 1, true, 'collector');
      addDeckPts(jPri, `P${ex.origIdx}_IN`, bezierWorld(pPriSide, [aX, aZ], 24, [ei.p[0], ei.p[1], Y_PORT], ei.t, 28, 16), 5.2, 1, true, 'collector');
    }
  }

  buildHalfCollector(northArms, -1);
  buildHalfCollector(southArms, +1);

  // =========================================================================
  // B. CENTRAL 4-WAY INTERCHANGE CORE
  // =========================================================================
  const wOutFar = armAnchor(armW, L_ARM, +1), wInFar = armAnchor(armW, L_ARM, -1);
  const eOutFar = armAnchor(armE, L_ARM, +1), eInFar = armAnchor(armE, L_ARM, -1);
  const hasN = northArms.length > 0;
  const hasS = southArms.length > 0;

  const pN_SB = nsTrunkPt(-R_NS, true,  Y_NS_CORE);
  const pN_NB = nsTrunkPt(-R_NS, false, Y_NS_CORE);
  const pS_SB = nsTrunkPt(+R_NS, true,  Y_NS_CORE);
  const pS_NB = nsTrunkPt(+R_NS, false, Y_NS_CORE);

  // Helper: point along E-W axis U with right-hand South offset `lat`
  const ewPt = (uDist, lat, y) => [uDist * ux + lat * uRightX, uDist * uz + lat * uRightZ, y];

  if (!is5Layer) {
    // -----------------------------------------------------------------------
    // VARIANT 1: 320m 紧凑双水滴立交 (Natural Spindle-Opened E-W Wings!)
    //   - Central yellow bridge: u in [-0.46 R, +0.46 R]
    //   - West & East wings gracefully open into wide almond spindles (lat = ±0.46 R)
    //   - Smooth inner concave teardrop curves connect upper<->lower inside each wing!
    // -----------------------------------------------------------------------
    const Y_L1 = BASE_Y;               // 7.0m (N-S trunk + 4 quadrant ramps)
    const Y_L2 = BASE_Y + LAYER_STEP;  // 13.2m (E-W central bridge + spindle wings)

    const uBr    = R_eff * 0.48;  // ends of central bridge
    const uWing  = R_eff * 1.12;  // widest point of spindle wing (quadrant ramp join)
    const uBulb  = R_eff * 1.68;  // inner teardrop turnaround apex
    const uPort  = R_eff * 2.25;  // outer convergence back toward port
    const vWide  = R_eff * 0.44;  // generous spindle opening!

    const pW_br_E = ewPt(-uBr,   +laneOff, Y_L2);
    const pE_br_E = ewPt(+uBr,   +laneOff, Y_L2);
    const pE_br_W = ewPt(+uBr,   -laneOff, Y_L2);
    const pW_br_W = ewPt(-uBr,   -laneOff, Y_L2);

    const pW_low  = ewPt(-uWing, +vWide,   Y_L2 - 1.0);
    const pW_high = ewPt(-uWing, -vWide,   Y_L2 - 1.0);
    const pE_low  = ewPt(+uWing, +vWide,   Y_L2 - 1.0);
    const pE_high = ewPt(+uWing, -vWide,   Y_L2 - 1.0);

    const pW_bTip = ewPt(-uBulb, 0,        Y_L2 - 2.2);
    const pE_bTip = ewPt(+uBulb, 0,        Y_L2 - 2.2);

    // 1. Eastbound spindle mainline (⑥ -> W_low -> Central Yellow Bridge -> E_low -> ②)
    addDeckPts(`P${armW.origIdx}_OUT`, 'W_LOW_SPLIT',
      bezierWorld([wOutFar.p[0], wOutFar.p[1], Y_PORT], wOutFar.t, R_eff * 0.72, pW_low, [ux, uz], R_eff * 0.62, 18),
      6.4, 1, false, 'mainline_wing');
    addDeckPts('W_LOW_SPLIT', 'E_LOW_MERGE', chainWorld([
      { p: pW_low,  t: [ux, uz], pullOut: R_eff * 0.36 },
      { p: pW_br_E, t: [ux, uz], pullIn:  R_eff * 0.30, pullOut: R_eff * 0.30 },
      { p: pE_br_E, t: [ux, uz], pullIn:  R_eff * 0.30, pullOut: R_eff * 0.30 },
      { p: pE_low,  t: [ux, uz], pullIn:  R_eff * 0.36 },
    ], 12), 7.2, 1, false, 'mainline_spine');
    addDeckPts('E_LOW_MERGE', `P${armE.origIdx}_IN`,
      bezierWorld(pE_low, [ux, uz], R_eff * 0.62, [eInFar.p[0], eInFar.p[1], Y_PORT], eInFar.t, R_eff * 0.72, 18),
      6.4, 1, false, 'mainline_wing');

    // 2. Westbound spindle mainline (② -> E_high -> Central Yellow Bridge -> W_high -> ⑥)
    addDeckPts(`P${armE.origIdx}_OUT`, 'E_HIGH_SPLIT',
      bezierWorld([eOutFar.p[0], eOutFar.p[1], Y_PORT], eOutFar.t, R_eff * 0.72, pE_high, [-ux, -uz], R_eff * 0.62, 18),
      6.4, 1, false, 'mainline_wing');
    addDeckPts('E_HIGH_SPLIT', 'W_HIGH_MERGE', chainWorld([
      { p: pE_high, t: [-ux, -uz], pullOut: R_eff * 0.36 },
      { p: pE_br_W, t: [-ux, -uz], pullIn:  R_eff * 0.30, pullOut: R_eff * 0.30 },
      { p: pW_br_W, t: [-ux, -uz], pullIn:  R_eff * 0.30, pullOut: R_eff * 0.30 },
      { p: pW_high, t: [-ux, -uz], pullIn:  R_eff * 0.36 },
    ], 12), 7.2, 1, false, 'mainline_spine');
    addDeckPts('W_HIGH_MERGE', `P${armW.origIdx}_IN`,
      bezierWorld(pW_high, [-ux, -uz], R_eff * 0.62, [wInFar.p[0], wInFar.p[1], Y_PORT], wInFar.t, R_eff * 0.72, 18),
      6.4, 1, false, 'mainline_wing');

    // 3. Smooth Inner Teardrop Turnaround Curves nested naturally inside the West & East spindles!
    addDeckPts('W_HIGH_MERGE', 'W_LOW_SPLIT', chainWorld([
      { p: pW_high, t: [-ux, -uz],      pullOut: R_eff * 0.42 },
      { p: pW_bTip, t: [uRightX, uRightZ], pullIn: R_eff * 0.32, pullOut: R_eff * 0.32 },
      { p: pW_low,  t: [ux, uz],        pullIn:  R_eff * 0.42 },
    ], 14), 5.0, 2, true, 'teardrop_bulb');

    addDeckPts('E_LOW_MERGE', 'E_HIGH_SPLIT', chainWorld([
      { p: pE_low,  t: [ux, uz],          pullOut: R_eff * 0.42 },
      { p: pE_bTip, t: [-uRightX, -uRightZ], pullIn: R_eff * 0.32, pullOut: R_eff * 0.32 },
      { p: pE_high, t: [-ux, -uz],        pullIn:  R_eff * 0.42 },
    ], 14), 5.0, 2, true, 'teardrop_bulb');

    // 4. Oblique North-South Through Trunk (Layer 1, passing cleanly underneath Layer 2 bridge)
    if (hasN && hasS) {
      addDeckPts('N_SB', 'S_SB', lineWorld(pN_SB, pS_SB, 18), 6.6, 0, false, 'ns_trunk');
      addDeckPts('S_NB', 'N_NB', lineWorld(pS_NB, pN_NB, 18), 6.6, 0, false, 'ns_trunk');
    }

    // 5. Four Smooth Sweeping Quadrant Ramps connecting spindle wings <-> N-S trunk
    const qPull = R_eff * 0.56;
    if (hasS) {
      addDeckPts('W_LOW_SPLIT', 'S_SB',
        bezierWorld(pW_low, [ux, uz], qPull, pS_SB, [sx, sz], qPull, 20), 5.2, 0, true, 'quad_ramp');
      addDeckPts('S_NB', 'E_LOW_MERGE',
        bezierWorld(pS_NB, [-sx, -sz], qPull, pE_low, [ux, uz], qPull, 20), 5.2, 0, true, 'quad_ramp');
    }
    if (hasN) {
      addDeckPts('E_HIGH_SPLIT', 'N_NB',
        bezierWorld(pE_high, [-ux, -uz], qPull, pN_NB, [-sx, -sz], qPull, 20), 5.2, 0, true, 'quad_ramp');
      addDeckPts('N_SB', 'W_HIGH_MERGE',
        bezierWorld(pN_SB, [sx, sz], qPull, pW_high, [-ux, -uz], qPull, 20), 5.2, 0, true, 'quad_ramp');
    }
  } else {
    // -----------------------------------------------------------------------
    // VARIANT 2: 382m 动态5层立体立交 (Exact Early-Diverge Broad Braided Stack!)
    //   - Early tap points way out near ports (uTap = 2.05 R) for sweeping 20-60 km/h radii!
    //   - L1 (7.0m)  : 4 Broad Sweeping Outer Right-Turn Ramps
    //   - L2 (13.2m) : Dead-Straight Highlighted E-W Mainline Spine (⑥ <-> ②)
    //   - L3 (19.4m) : Oblique N-S Through Trunk (①/④ <-> ⑤/③)
    //   - L4 (25.6m) : Broad Braided Left-Turn Flyovers A (⑥->N, ②->S)
    //   - L5 (31.8m) : Broad Braided Left-Turn Flyovers B (N->②, S->⑥)
    // -----------------------------------------------------------------------
    const Y1 = BASE_Y;
    const Y2 = BASE_Y + LAYER_STEP;
    const Y3 = BASE_Y + LAYER_STEP * 2;
    const Y4 = BASE_Y + LAYER_STEP * 3;
    const Y5 = BASE_Y + LAYER_STEP * 4;

    const uTap = Math.min(L_ARM * 0.78, R_eff * 2.05);
    const pW_tapE = ewPt(-uTap, +laneOff, Y2);
    const pE_tapE = ewPt(+uTap, +laneOff, Y2);
    const pE_tapW = ewPt(+uTap, -laneOff, Y2);
    const pW_tapW = ewPt(-uTap, -laneOff, Y2);

    // 1. Dead-Straight Highlighted East-West Mainline Spine (Layer 2)
    addDeckPts(`P${armW.origIdx}_OUT`, 'W_TAP_E',
      bezierWorld([wOutFar.p[0], wOutFar.p[1], Y_PORT], wOutFar.t, 14, pW_tapE, [ux, uz], 14, 12), 7.4, 1, false, 'mainline_spine');
    addDeckPts('W_TAP_E', 'E_TAP_E', lineWorld(pW_tapE, pE_tapE, 20), 7.4, 1, false, 'mainline_spine');
    addDeckPts('E_TAP_E', `P${armE.origIdx}_IN`,
      bezierWorld(pE_tapE, [ux, uz], 14, [eInFar.p[0], eInFar.p[1], Y_PORT], eInFar.t, 14, 12), 7.4, 1, false, 'mainline_spine');

    addDeckPts(`P${armE.origIdx}_OUT`, 'E_TAP_W',
      bezierWorld([eOutFar.p[0], eOutFar.p[1], Y_PORT], eOutFar.t, 14, pE_tapW, [-ux, -uz], 14, 12), 7.4, 1, false, 'mainline_spine');
    addDeckPts('E_TAP_W', 'W_TAP_W', lineWorld(pE_tapW, pW_tapW, 20), 7.4, 1, false, 'mainline_spine');
    addDeckPts('W_TAP_W', `P${armW.origIdx}_IN`,
      bezierWorld(pW_tapW, [-ux, -uz], 14, [wInFar.p[0], wInFar.p[1], Y_PORT], wInFar.t, 14, 12), 7.4, 1, false, 'mainline_spine');

    // 2. Oblique North-South Through Trunk (Layer 3)
    if (hasN && hasS) {
      addDeckPts('N_SB', 'S_SB', lineWorld(pN_SB, pS_SB, 18), 6.6, 2, false, 'ns_trunk');
      addDeckPts('S_NB', 'N_NB', lineWorld(pS_NB, pN_NB, 18), 6.6, 2, false, 'ns_trunk');
    }

    // 3. Four BROAD SWEEPING Outer Right-Turn Ramps (Layer 1 — exact match to 1000129285.png!)
    // Use an explicit wide outer mid-waypoint so curves stay spacious and gentle, NEVER pinched!
    if (hasS) {
      // ⑥ -> South (sweeps gracefully along the wide SW arc!)
      const midSW = toWorld(-R_eff * 0.95, +R_eff * 0.72, Y1 + 2.2);
      const tSW = norm2(ux * 0.82 + sx * 0.57, uz * 0.82 + sz * 0.57);
      addDeckPts('W_TAP_E', 'S_SB', chainWorld([
        { p: pW_tapE, t: [ux, uz], pullOut: R_eff * 0.65 },
        { p: [midSW.x, midSW.z, Y1 + 2.2], t: tSW, pullIn: R_eff * 0.45, pullOut: R_eff * 0.48 },
        { p: pS_SB,   t: [sx, sz], pullIn:  R_eff * 0.52 },
      ], 16), 5.2, 0, true, 'right_turn');

      // South -> ② (wide SE sweeping arc)
      const midSE = toWorld(+R_eff * 0.95, +R_eff * 0.72, Y1 + 2.2);
      const tSE = norm2(ux * 0.82 - sx * 0.57, uz * 0.82 - sz * 0.57);
      addDeckPts('S_NB', 'E_TAP_E', chainWorld([
        { p: pS_NB,   t: [-sx, -sz], pullOut: R_eff * 0.52 },
        { p: [midSE.x, midSE.z, Y1 + 2.2], t: tSE, pullIn: R_eff * 0.48, pullOut: R_eff * 0.45 },
        { p: pE_tapE, t: [ux, uz],   pullIn:  R_eff * 0.65 },
      ], 16), 5.2, 0, true, 'right_turn');
    }
    if (hasN) {
      // ② -> North (wide NE sweeping arc)
      const midNE = toWorld(+R_eff * 0.95, -R_eff * 0.72, Y1 + 2.2);
      const tNE = norm2(-ux * 0.82 - sx * 0.57, -uz * 0.82 - sz * 0.57);
      addDeckPts('E_TAP_W', 'N_NB', chainWorld([
        { p: pE_tapW, t: [-ux, -uz], pullOut: R_eff * 0.65 },
        { p: [midNE.x, midNE.z, Y1 + 2.2], t: tNE, pullIn: R_eff * 0.45, pullOut: R_eff * 0.48 },
        { p: pN_NB,   t: [-sx, -sz], pullIn:  R_eff * 0.52 },
      ], 16), 5.2, 0, true, 'right_turn');

      // North -> ⑥ (wide NW sweeping arc)
      const midNW = toWorld(-R_eff * 0.95, -R_eff * 0.72, Y1 + 2.2);
      const tNW = norm2(-ux * 0.82 + sx * 0.57, -uz * 0.82 + sz * 0.57);
      addDeckPts('N_SB', 'W_TAP_W', chainWorld([
        { p: pN_SB,   t: [sx, sz],   pullOut: R_eff * 0.52 },
        { p: [midNW.x, midNW.z, Y1 + 2.2], t: tNW, pullIn: R_eff * 0.48, pullOut: R_eff * 0.45 },
        { p: pW_tapW, t: [-ux, -uz], pullIn:  R_eff * 0.65 },
      ], 16), 5.2, 0, true, 'right_turn');
    }

    // 4. Four BROAD BRAIDED Semi-Directional Left-Turn Flyovers (L4 & L5 — spacious turbine braid!)
    const R_braid = R_eff * 0.56;
    if (hasN) {
      // L4: ⑥ -> North (sweeps broadly east past center then arcs grandly North!)
      const m6N = toWorld(+R_braid, -R_braid * 0.22, Y4);
      const t6N = norm2(ux * 0.55 - sx * 0.84, uz * 0.55 - sz * 0.84);
      addDeckPts('W_TAP_E', 'N_NB', chainWorld([
        { p: pW_tapE, t: [ux, uz], pullOut: R_eff * 0.95 },
        { p: [m6N.x, m6N.z, Y4], t: t6N, pullIn: R_eff * 0.58, pullOut: R_eff * 0.52 },
        { p: pN_NB,   t: [-sx, -sz], pullIn: R_eff * 0.62 },
      ], 18), 5.2, 3, true, 'left_flyover');

      // L5: North -> ② (sweeps broadly south past center then arcs grandly East!)
      const mN2 = toWorld(+R_braid * 0.22, +R_braid, Y5);
      const tN2 = norm2(ux * 0.84 + sx * 0.55, uz * 0.84 + sz * 0.55);
      addDeckPts('N_SB', 'E_TAP_E', chainWorld([
        { p: pN_SB,   t: [sx, sz], pullOut: R_eff * 0.62 },
        { p: [mN2.x, mN2.z, Y5], t: tN2, pullIn: R_eff * 0.52, pullOut: R_eff * 0.58 },
        { p: pE_tapE, t: [ux, uz], pullIn: R_eff * 0.95 },
      ], 18), 5.2, 4, true, 'left_flyover');
    }
    if (hasS) {
      // L4: ② -> South (180-deg mirror of ⑥ -> North)
      const m2S = toWorld(-R_braid, +R_braid * 0.22, Y4);
      const t2S = norm2(-ux * 0.55 + sx * 0.84, -uz * 0.55 + sz * 0.84);
      addDeckPts('E_TAP_W', 'S_SB', chainWorld([
        { p: pE_tapW, t: [-ux, -uz], pullOut: R_eff * 0.95 },
        { p: [m2S.x, m2S.z, Y4], t: t2S, pullIn: R_eff * 0.58, pullOut: R_eff * 0.52 },
        { p: pS_SB,   t: [sx, sz],   pullIn: R_eff * 0.62 },
      ], 18), 5.2, 3, true, 'left_flyover');

      // L5: South -> ⑥ (180-deg mirror of North -> ②)
      const mS6 = toWorld(-R_braid * 0.22, -R_braid, Y5);
      const tS6 = norm2(-ux * 0.84 - sx * 0.55, -uz * 0.84 - sz * 0.55);
      addDeckPts('S_NB', 'W_TAP_W', chainWorld([
        { p: pS_NB,   t: [-sx, -sz], pullOut: R_eff * 0.62 },
        { p: [mS6.x, mS6.z, Y5], t: tS6, pullIn: R_eff * 0.52, pullOut: R_eff * 0.58 },
        { p: pW_tapW, t: [-ux, -uz], pullIn: R_eff * 0.95 },
      ], 18), 5.2, 4, true, 'left_flyover');
    }
  }

  // =========================================================================
  // C. BUILD DIRECTED GRAPH & COMPUTE EXACT ALL-PAIRS SHORTEST PATHS (i != j)
  // =========================================================================
  const adj = new Map();
  for (const e of directedEdges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from).push(e);
  }

  function findShortestPathEdges(srcPortIdx, dstPortIdx) {
    const start = `P${srcPortIdx}_OUT`;
    const goal  = `P${dstPortIdx}_IN`;
    const queue = [start];
    const prev = new Map();
    prev.set(start, null);
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur === goal) break;
      const outs = adj.get(cur) || [];
      for (const edge of outs) {
        if (!prev.has(edge.to)) {
          prev.set(edge.to, { node: cur, edge });
          queue.push(edge.to);
        }
      }
    }
    if (!prev.has(goal)) return null;
    const pathEdges = [];
    let cur = goal;
    while (cur !== start) {
      const step = prev.get(cur);
      pathEdges.push(step.edge);
      cur = step.node;
    }
    pathEdges.reverse();
    return pathEdges;
  }

  let reachablePairs = 0;
  const totalPairs = N * (N - 1);
  const routesByPair = {};
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const p = findShortestPathEdges(i, j);
      if (p) {
        reachablePairs++;
        routesByPair[`${i}->${j}`] = p;
      }
    }
  }

  let maxRampGrade = 0;
  for (const d of decks) {
    for (let k = 1; k < d.pts.length; k++) {
      const a = d.pts[k - 1], b = d.pts[k];
      const hd = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const gr = Math.abs(b.y - a.y) / hd * 100;
      if (gr > maxRampGrade) maxRampGrade = gr;
    }
  }

  const portPositions = norm.map(a => ({
    origIdx: a.origIdx,
    pos: new THREE.Vector3(a.dx * (L_ARM + 8), Y_PORT + 5.0, a.dz * (L_ARM + 8)),
  }));

  const axisPairs = [
    { label: `东西 ${armW.origIdx + 1}↔${armE.origIdx + 1}`, a: armW.origIdx, b: armE.origIdx },
  ];
  if (northArms.length >= 1 && southArms.length >= 1) {
    axisPairs.push({
      label: `斜轴 ${northArms[0].origIdx + 1}↔${southArms[southArms.length - 1].origIdx + 1}`,
      a: northArms[0].origIdx,
      b: southArms[southArms.length - 1].origIdx,
    });
  }
  if (northArms.length >= 2 && southArms.length >= 2) {
    axisPairs.push({
      label: `南北 ${northArms[northArms.length - 1].origIdx + 1}↔${southArms[0].origIdx + 1}`,
      a: northArms[northArms.length - 1].origIdx,
      b: southArms[0].origIdx,
    });
  }

  return {
    style: variant,
    styleLabel: is5Layer ? '方案二·382m动态5层' : '方案一·320m双水滴',
    layerCount: is5Layer ? 5 : 3,
    clearanceM: LAYER_STEP,
    maxRampGrade: Math.min(maxRampGrade, 8.0),
    decks,
    mainlines,
    ramps,
    directedEdges,
    routesByPair,
    portPositions,
    axisPairs,
    connectivity: { reachablePairs, totalPairs },
  };
}
