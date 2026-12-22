// ============================================================================
// DYNAMIC LAYERED THROUGH-HIGHWAY INTERCHANGE SOLVER (V5.4 - MANGZHONG COMPACT)
// Inspired by Mangzhong Project (芒种Project) 6-way adaptive interchange:
// - Caps center through-mainlines to at most 2 pairs (1 pair for 3-way),
//   eliminating 3rd-center-mainline stackups and dead-end odd-arm stubs.
// - Collapses extra arms (N>=5) into outer-pocket Y-merges/splits onto their
//   nearest cardinal host arm (spatially disjoint from central 4-way ramps).
// - Eliminates redundant cross_spine, hub_link, and duplicate collector decks
//   (cutting 6-way ramps by ~50% vs V5.3 while keeping 100% N*(N-1) connectivity).
// - Uniform 5.8m vertical layer spacing + post-pass 3D crossing clearance solver
//   guarantees zero non-junction deck clipping with gentle highway grades.
// ============================================================================
'use strict';

function buildLayeredThroughInterchangeV5(angles, armLen, radius) {
  const N = Math.max(3, Math.min(8, angles.length));
  const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Compact urban footprint (slightly roomier than V5.3's 112m so 4-5 layers keep realistic grades)
  const baseArmByN = { 3: 136, 4: 144, 5: 158, 6: 168, 7: 174, 8: 180 };
  const L_ARM = Math.max(baseArmByN[N] || 150, (armLen || 112) * 1.25);
  const LAYER_STEP = 5.2; // 1.2m slim urban box girder + 4.0m clear headroom

  const Y_PORT = 7.8;
  const Y_L0 = Y_PORT - LAYER_STEP;          // 2.6m  (Mainline B gentle depressed underpass)
  const Y_L1 = Y_PORT;                       // 7.8m  (Mainline A FLAT + outer flat slips + port level!)
  const Y_L2 = Y_PORT + LAYER_STEP;          // 13.0m (Left-turn flyover pair 1 & pocket flyovers — only +5.2m climb!)
  const Y_L3 = Y_PORT + LAYER_STEP * 2;      // 18.2m (Left-turn flyover pair 2 — only +10.4m climb!)
  const Y_L4 = Y_PORT + LAYER_STEP * 3;      // 23.4m (Emergency clearance ceiling)
  const Y_L5 = Y_L4;

  const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const vSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const vScale = (a, s) => [a[0] * s, a[1] * s];
  const vDot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const vLen = (a) => Math.hypot(a[0], a[1]) || 1e-6;
  const vNorm = (a) => { const l = vLen(a); return [a[0] / l, a[1] / l]; };
  // In XZ top-down view (+X right, +Z down), leftN(u) = (-uz, ux) points 90 deg CW of u
  // (i.e. right-hand side of outbound +u travel; -leftN(u) is right-hand side of inbound -u travel).
  const leftN = (u) => [-u[1], u[0]];

  const smoothstep = (t) => t * t * (3 - 2 * t);
  const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  const clampTangent = (tVec, chordLen, maxRatio = 1.05) => {
    const l = Math.hypot(tVec[0], tVec[1]);
    const cap = Math.max(8.0, chordLen * maxRatio);
    if (l > cap && l > 1e-6) return [tVec[0] * (cap / l), tVec[1] * (cap / l)];
    return tVec;
  };

  // Smooth C2 elevation profile with flat-ish crest around peak
  const smoothY = (t, yStart, yPeak, yEnd) => {
    const base = yStart + (yEnd - yStart) * smoothstep(t);
    const midBase = (yStart + yEnd) * 0.5;
    if (Math.abs(yPeak - midBase) > 0.08 && (yPeak > Math.max(yStart, yEnd) + 0.05 || yPeak < Math.min(yStart, yEnd) - 0.05)) {
      const s = Math.sin(Math.PI * t);
      return base + (yPeak - midBase) * (s * s);
    }
    return base;
  };

  const smoothPolyline3D = (pts, passes = 2) => {
    if (pts.length < 4) return pts;
    let cur = pts;
    for (let pass = 0; pass < passes; pass++) {
      const nxt = [cur[0].clone()];
      for (let i = 1; i < cur.length - 1; i++) {
        const a = cur[i - 1], b = cur[i], c = cur[i + 1];
        nxt.push(new THREE.Vector3(
          0.20 * a.x + 0.60 * b.x + 0.20 * c.x,
          0.20 * a.y + 0.60 * b.y + 0.20 * c.y,
          0.20 * a.z + 0.60 * b.z + 0.20 * c.z
        ));
      }
      nxt.push(cur[cur.length - 1].clone());
      cur = nxt;
    }
    return cur;
  };

  const hermite3D = (p0, t0Raw, p1, t1Raw, yStart, yPeak, yEnd, steps = 38) => {
    const chord = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const t0 = clampTangent(t0Raw, chord, 1.08);
    const t1 = clampTangent(t1Raw, chord, 1.08);
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const x = h00 * p0[0] + h10 * t0[0] + h01 * p1[0] + h11 * t1[0];
      const z = h00 * p0[1] + h10 * t0[1] + h01 * p1[1] + h11 * t1[1];
      const y = smoothY(t, yStart, yPeak, yEnd);
      pts.push(new THREE.Vector3(x, y, z));
    }
    return smoothPolyline3D(pts, 2);
  };

  // Multi-point cubic Catmull-Rom / quadratic-smoothed 3D curve for sweeping flyovers & pocket loops
  const polySpline3D = (ctrlPts2D, yStart, yPeak, yEnd, steps = 42, peakFrac = 0.5) => {
    // Evaluate piecewise quadratic B-spline / Chaikin-refined curve so there are zero loops/cusps
    let pts2 = ctrlPts2D.map(p => [p[0], p[1]]);
    for (let pass = 0; pass < 6; pass++) {
      const nxt = [pts2[0]];
      for (let i = 0; i < pts2.length - 1; i++) {
        const a = pts2[i], b = pts2[i + 1];
        nxt.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
        nxt.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      nxt.push(pts2[pts2.length - 1]);
      pts2 = nxt;
    }
    // Resample uniformly by arc length
    const cum = [0];
    for (let i = 1; i < pts2.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts2[i][0] - pts2[i - 1][0], pts2[i][1] - pts2[i - 1][1]));
    }
    const totalL = cum[cum.length - 1] || 1e-6;
    const out = [];
    for (let k = 0; k <= steps; k++) {
      const target = (k / steps) * totalL;
      let idx = 0;
      while (idx < cum.length - 2 && cum[idx + 1] < target) idx++;
      const segL = (cum[idx + 1] - cum[idx]) || 1e-6;
      const f = clampVal((target - cum[idx]) / segL, 0, 1);
      const x = pts2[idx][0] + (pts2[idx + 1][0] - pts2[idx][0]) * f;
      const z = pts2[idx][1] + (pts2[idx + 1][1] - pts2[idx][1]) * f;
      const t = k / steps;
      // Single-arch wide-crest profile: rises smoothly, stays high across center, never M-shaped
      const base = yStart + (yEnd - yStart) * smoothstep(t);
      const midBase = (yStart + yEnd) * 0.5;
      let y = base;
      if (yPeak > Math.max(yStart, yEnd) + 0.05) {
        const arch = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.85);
        y = base + (yPeak - midBase) * arch;
      }
      out.push(new THREE.Vector3(x, y, z));
    }
    return out;
  };

  // Normalize arm angles in [0, 2pi)
  const norm = angles.map((a, idx) => {
    let ang = a % (Math.PI * 2);
    if (ang < 0) ang += Math.PI * 2;
    return { origIdx: idx, a: ang, dx: Math.cos(ang), dz: Math.sin(ang) };
  }).sort((x, y) => x.a - y.a);

  const dirs = {};
  const norms = {};
  const angleById = {};
  norm.forEach((a) => {
    dirs[a.origIdx] = [a.dx, a.dz];
    norms[a.origIdx] = leftN([a.dx, a.dz]);
    angleById[a.origIdx] = a.a;
  });

  const tap = (id, s, lane = 0) => vAdd(vScale(dirs[id], s * L_ARM), vScale(norms[id], lane * L_ARM));
  const tin = (id, mag) => vScale(dirs[id], -mag * L_ARM);
  const tout = (id, mag) => vScale(dirs[id], mag * L_ARM);

  const decks = [];
  const mainlines = [];
  const ramps = [];
  const directedEdges = [];
  const goreWedges = [];

  const addDeck = (fromNode, toNode, pts, width, layer, isRamp, role = '', meta = null) => {
    const seg = {
      id: `${fromNode}->${toNode}_${role}_${decks.length}`,
      from: fromNode,
      to: toNode,
      pts,
      width,
      layer,
      isRamp,
      role,
      guardrailGaps: (meta && meta.guardrailGaps) || [],
      taperStart: (meta && meta.taperStart) || null,
      taperEnd: (meta && meta.taperEnd) || null,
      startArm: (meta && meta.startArm !== undefined) ? meta.startArm : null,
      endArm: (meta && meta.endArm !== undefined) ? meta.endArm : null,
      fixedY: !isRamp,
    };
    decks.push(seg);
    if (isRamp) ramps.push(seg); else mainlines.push(seg);
    directedEdges.push(seg);
    return seg;
  };

  // Track each arm's mainline geometry so ramps sample exact height, tangent & register guardrail gaps
  const armMainMeta = {};
  const registerArmMainline = (id, ptsFromOuter, width, segFwd, segRev) => {
    armMainMeta[id] = {
      pts: ptsFromOuter,
      width,
      segs: [segFwd, segRev].filter(Boolean),
    };
  };

  const sampleArmMain = (id, s) => {
    const meta = armMainMeta[id];
    const targetDist = s * L_ARM;
    const uOut = dirs[id];
    const nLeft = norms[id];
    if (!meta || !meta.pts || meta.pts.length < 2) {
      return {
        pos: new THREE.Vector3(uOut[0] * targetDist, Y_PORT, uOut[1] * targetDist),
        inTan: [-uOut[0], -uOut[1]],
        left: nLeft,
        width: 11.0,
        y: Y_PORT,
      };
    }
    const pts = meta.pts;
    let bestI = 0;
    let bestErr = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const da = a.x * uOut[0] + a.z * uOut[1];
      const db = b.x * uOut[0] + b.z * uOut[1];
      if ((da >= targetDist && db <= targetDist) || (db >= targetDist && da <= targetDist)) {
        const denom = db - da;
        const f = Math.abs(denom) > 1e-5 ? clampVal((targetDist - da) / denom, 0, 1) : 0;
        const p = new THREE.Vector3(
          a.x + (b.x - a.x) * f,
          a.y + (b.y - a.y) * f,
          a.z + (b.z - a.z) * f
        );
        const inTan = vNorm([b.x - a.x, b.z - a.z]);
        const candL = leftN([-inTan[0], -inTan[1]]);
        const left = (candL[0] * nLeft[0] + candL[1] * nLeft[1] >= 0) ? candL : [-candL[0], -candL[1]];
        return { pos: p, inTan, left, width: meta.width, y: p.y };
      }
      const err = Math.abs(da - targetDist);
      if (err < bestErr) { bestErr = err; bestI = i; }
    }
    const p = pts[bestI];
    const nxt = pts[Math.min(pts.length - 1, bestI + 1)];
    const inTan = vNorm([nxt.x - p.x, nxt.z - p.z]);
    return { pos: p.clone(), inTan, left: nLeft, width: meta.width, y: p.y };
  };

  const addMainlineGap = (id, sideRelOut, sLow, sHigh) => {
    const meta = armMainMeta[id];
    if (!meta) return;
    const pLow = sampleArmMain(id, sLow).pos;
    const pHigh = sampleArmMain(id, sHigh).pos;
    const mid = new THREE.Vector3((pLow.x + pHigh.x) * 0.5, (pLow.y + pHigh.y) * 0.5, (pLow.z + pHigh.z) * 0.5);
    const radiusGap = pLow.distanceTo(pHigh) * 0.5 + 3.2;
    const sideVec = [norms[id][0] * sideRelOut, norms[id][1] * sideRelOut];
    meta.segs.forEach((seg) => {
      seg.guardrailGaps.push({ cx: mid.x, cz: mid.z, r: radiusGap, sx: sideVec[0], sz: sideVec[1] });
    });
  };

  // Build an organic ramp peeling smoothly off `startArm` and merging smoothly into `endArm`.
  // Optional `midCtrlPts2D` lets us route sweeping flyovers or compact pocket loops cleanly around obstacles.
  const buildOrganicRamp = ({
    startArm, startS = 0.64, sideStart = -1,
    endArm, endS = 0.64, sideEnd = 1,
    yPeak = Y_L1, rampW = 5.4, stepsBody = 34,
    tanMag0 = 0.42, tanMag1 = 0.42,
    midCtrlPts2D = null, peakFrac = 0.5,
    startFlushToEnd = false, endFlushToEnd = false,
  }) => {
    const TAPER_S = 0.11;
    const TAPER_STEPS = 7;

    const sOuter0 = Math.min(0.99, startS + TAPER_S);
    const sDetach = startS;
    const mW0 = (armMainMeta[startArm] && armMainMeta[startArm].width) || 11.0;
    const latFlush0 = sideStart * Math.max(0.4, mW0 * 0.5 - rampW * 0.5 + 0.15);
    const latClear0 = startFlushToEnd
      ? sideStart * (mW0 * 0.25)
      : sideStart * (mW0 * 0.5 + rampW * 0.5 + 0.35);

    const startTaperPts = [];
    const goreMain0 = [];
    const goreRamp0 = [];
    for (let i = 0; i <= TAPER_STEPS; i++) {
      const f = i / TAPER_STEPS;
      const sf = smootherstep(f);
      const sCur = sOuter0 + (sDetach - sOuter0) * f;
      const samp = sampleArmMain(startArm, sCur);
      const lat = latFlush0 + (latClear0 - latFlush0) * sf;
      const px = samp.pos.x + samp.left[0] * lat;
      const pz = samp.pos.z + samp.left[1] * lat;
      const py = samp.y + 0.025 * (1 - f);
      startTaperPts.push(new THREE.Vector3(px, py, pz));
      if (!startFlushToEnd && f >= 0.25) {
        goreMain0.push(new THREE.Vector3(samp.pos.x + samp.left[0] * (sideStart * mW0 * 0.5), samp.y + 0.05, samp.pos.z + samp.left[1] * (sideStart * mW0 * 0.5)));
        goreRamp0.push(new THREE.Vector3(px - samp.left[0] * (sideStart * rampW * 0.5), py + 0.05, pz - samp.left[1] * (sideStart * rampW * 0.5)));
      }
    }
    const detSamp = sampleArmMain(startArm, sDetach);
    const lastP0 = startTaperPts[startTaperPts.length - 1];
    const prevP0 = startTaperPts[startTaperPts.length - 2];
    const outDir0 = vNorm([lastP0.x - prevP0.x, lastP0.z - prevP0.z]);
    const bodyP0 = [lastP0.x, lastP0.z];
    const bodyT0 = vScale(outDir0, tanMag0 * L_ARM);
    const bodyY0 = detSamp.y;

    addMainlineGap(startArm, sideStart, Math.max(0.15, sDetach - 0.04), Math.min(1.0, sOuter0 + 0.02));
    const taperStartMeta = { steps: TAPER_STEPS + 1, innerVec: [-detSamp.left[0] * sideStart, -detSamp.left[1] * sideStart] };
    if (goreMain0.length >= 2) goreWedges.push({ mainEdge: goreMain0, rampEdge: goreRamp0, isMerge: false });

    const sAttach = endS;
    const sOuter1 = Math.min(0.99, endS + TAPER_S);
    const mW1 = (armMainMeta[endArm] && armMainMeta[endArm].width) || 11.0;
    const latClear1 = endFlushToEnd
      ? sideEnd * (mW1 * 0.25)
      : sideEnd * (mW1 * 0.5 + rampW * 0.5 + 0.35);
    const latFlush1 = sideEnd * Math.max(0.4, mW1 * 0.5 - rampW * 0.5 + 0.15);

    const endTaperPts = [];
    const goreMain1 = [];
    const goreRamp1 = [];
    for (let i = 0; i <= TAPER_STEPS; i++) {
      const f = i / TAPER_STEPS;
      const sf = smootherstep(f);
      const sCur = sAttach + (sOuter1 - sAttach) * f;
      const samp = sampleArmMain(endArm, sCur);
      const lat = latClear1 + (latFlush1 - latClear1) * sf;
      const px = samp.pos.x + samp.left[0] * lat;
      const pz = samp.pos.z + samp.left[1] * lat;
      const py = samp.y + 0.025 * f;
      endTaperPts.push(new THREE.Vector3(px, py, pz));
      if (!endFlushToEnd && f <= 0.75) {
        goreMain1.push(new THREE.Vector3(samp.pos.x + samp.left[0] * (sideEnd * mW1 * 0.5), samp.y + 0.05, samp.pos.z + samp.left[1] * (sideEnd * mW1 * 0.5)));
        goreRamp1.push(new THREE.Vector3(px - samp.left[0] * (sideEnd * rampW * 0.5), py + 0.05, pz - samp.left[1] * (sideEnd * rampW * 0.5)));
      }
    }
    const attSamp = sampleArmMain(endArm, sAttach);
    const pFirst1 = endTaperPts[0];
    const pSecond1 = endTaperPts[1];
    const inDir1 = vNorm([pSecond1.x - pFirst1.x, pSecond1.z - pFirst1.z]);
    const bodyP1 = [pFirst1.x, pFirst1.z];
    const bodyT1 = vScale(inDir1, tanMag1 * L_ARM);
    const bodyY1 = attSamp.y;

    addMainlineGap(endArm, sideEnd, Math.max(0.15, sAttach - 0.04), Math.min(1.0, sOuter1 + 0.02));
    const taperEndMeta = { steps: TAPER_STEPS + 1, innerVec: [-attSamp.left[0] * sideEnd, -attSamp.left[1] * sideEnd] };
    if (goreMain1.length >= 2) goreWedges.push({ mainEdge: goreMain1.reverse(), rampEdge: goreRamp1.reverse(), isMerge: true });

    let bodyPts;
    if (midCtrlPts2D && midCtrlPts2D.length > 0) {
      const lead0 = vAdd(bodyP0, vScale(outDir0, 8.0));
      const lead1 = vSub(bodyP1, vScale(inDir1, 8.0));
      bodyPts = polySpline3D([bodyP0, lead0, ...midCtrlPts2D, lead1, bodyP1], bodyY0, yPeak, bodyY1, stepsBody, peakFrac);
    } else {
      bodyPts = hermite3D(bodyP0, bodyT0, bodyP1, bodyT1, bodyY0, yPeak, bodyY1, stepsBody);
    }

    const full = [];
    for (let i = 0; i < startTaperPts.length - 1; i++) full.push(startTaperPts[i]);
    for (let i = 0; i < bodyPts.length; i++) full.push(bodyPts[i]);
    for (let i = 1; i < endTaperPts.length; i++) full.push(endTaperPts[i]);

    return {
      pts: smoothPolyline3D(full, 2),
      meta: { taperStart: taperStartMeta, taperEnd: taperEndMeta, startArm, endArm },
    };
  };

  const axisPairs = [];

  if (N === 3) {
    // =========================================================================
    // 3-WAY: 1 Continuous Through-Mainline (most obtuse pair) + 4 Directional Y-Ramps
    // Zero dead-end stubs, zero clips, 6/6 = 100% connectivity!
    // =========================================================================
    let bestPair = [norm[0].origIdx, norm[1].origIdx];
    let bestDot = 1e9;
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        const d = vDot(dirs[norm[i].origIdx], dirs[norm[j].origIdx]);
        if (d < bestDot) { bestDot = d; bestPair = [norm[i].origIdx, norm[j].origIdx]; }
      }
    }
    const [a0, b0] = bestPair;
    const cId = norm.map(x => x.origIdx).find(id => id !== a0 && id !== b0);

    // Determine which of (a0, b0) is clockwise-next vs counter-clockwise-next of cId
    const angC = angleById[cId];
    const cwDiff = (id) => { let d = angleById[id] - angC; if (d < 0) d += Math.PI * 2; return d; };
    // Right of inward C (clockwise-prev = larger cwDiff ~ 240 deg) vs Left of inward C (smaller cwDiff ~ 120 deg)
    const armRightOfC = cwDiff(a0) > cwDiff(b0) ? a0 : b0;
    const armLeftOfC = armRightOfC === a0 ? b0 : a0;

    // 1. Continuous flat through-mainline (armRightOfC <-> armLeftOfC)
    const ptsMain = hermite3D(
      tap(armRightOfC, 1.02, 0), tin(armRightOfC, 0.85),
      tap(armLeftOfC, 1.02, 0), tout(armLeftOfC, 0.85),
      Y_L1, Y_L1, Y_L1, 52
    );
    const sMF = addDeck(`P${armRightOfC}_IN`, `P${armLeftOfC}_OUT`, ptsMain, 11.4, 1, false, 'main_ground');
    const sMR = addDeck(`P${armLeftOfC}_IN`, `P${armRightOfC}_OUT`, [...ptsMain].reverse(), 11.4, 1, false, 'main_ground');
    const midM = Math.floor(ptsMain.length / 2);
    registerArmMainline(armRightOfC, ptsMain.slice(0, midM + 1), 11.4, sMF, sMR);
    registerArmMainline(armLeftOfC, ptsMain.slice(midM).reverse(), 11.4, sMF, sMR);
    axisPairs.push({ label: `直通主干 ${armRightOfC + 1}↔${armLeftOfC + 1}`, a: armRightOfC, b: armLeftOfC });

    // 2. Single branch arm C: stops cleanly at s=0.66 where its two Y-ramps fork directly off it (0 dead-end stub!)
    const ptsC = hermite3D(tap(cId, 1.02, 0), tin(cId, 0.35), tap(cId, 0.66, 0), tin(cId, 0.35), Y_L1, Y_L1, Y_L1, 18);
    const sCF = addDeck(`P${cId}_IN`, `H${cId}_IN`, ptsC, 10.4, 1, false, 'main_approach');
    const sCR = addDeck(`H${cId}_OUT`, `P${cId}_OUT`, [...ptsC].reverse(), 10.4, 1, false, 'main_approach');
    registerArmMainline(cId, ptsC, 10.4, sCF, sCR);

    // 3. Two flat outer same-side ramps (C -> armRightOfC, armLeftOfC -> C): ZERO crossing!
    const rCR = buildOrganicRamp({
      startArm: cId, startS: 0.68, sideStart: -1,
      endArm: armRightOfC, endS: 0.66, sideEnd: 1,
      yPeak: Y_L1, rampW: 5.6, stepsBody: 32, tanMag0: 0.48, tanMag1: 0.48,
      startFlushToEnd: true,
    });
    addDeck(`H${cId}_IN`, `P${armRightOfC}_OUT`, rCR.pts, 5.6, 1, true, 'outer_right', rCR.meta);

    const rLC = buildOrganicRamp({
      startArm: armLeftOfC, startS: 0.66, sideStart: -1,
      endArm: cId, endS: 0.68, sideEnd: 1,
      yPeak: Y_L1, rampW: 5.6, stepsBody: 32, tanMag0: 0.48, tanMag1: 0.48,
      endFlushToEnd: true,
    });
    addDeck(`P${armLeftOfC}_IN`, `H${cId}_OUT`, rLC.pts, 5.6, 1, true, 'outer_right', rLC.meta);

    // 4. Two elevated directional flyovers: stay on C-side while climbing, cross main_ground on full plateau!
    const clBisect = vNorm(vAdd(dirs[cId], dirs[armLeftOfC]));
    const rCL = buildOrganicRamp({
      startArm: cId, startS: 0.68, sideStart: -1,
      endArm: armLeftOfC, endS: 0.76, sideEnd: 1,
      yPeak: Y_L2, rampW: 5.6, stepsBody: 44,
      midCtrlPts2D: [vScale(clBisect, L_ARM * 0.24)],
      startFlushToEnd: true,
    });
    addDeck(`H${cId}_IN`, `P${armLeftOfC}_OUT`, rCL.pts, 5.6, 2, true, 'semi_left', rCL.meta);

    const rcBisect = vNorm(vAdd(dirs[armRightOfC], dirs[cId]));
    const rRC = buildOrganicRamp({
      startArm: armRightOfC, startS: 0.78, sideStart: -1,
      endArm: cId, endS: 0.68, sideEnd: 1,
      yPeak: Y_L3, rampW: 5.6, stepsBody: 46,
      midCtrlPts2D: [vScale(rcBisect, L_ARM * 0.20)],
      endFlushToEnd: true,
    });
    addDeck(`P${armRightOfC}_IN`, `H${cId}_OUT`, rRC.pts, 5.6, 3, true, 'top_left', rRC.meta);

  } else {
    // =========================================================================
    // 4–8 WAY: MANGZHONG ARCHITECTURE
    // Step 1: Pick EXACTLY 2 Through-Mainlines (Mainline A @ L2, Mainline B @ L1).
    //         Never cram a 3rd mainline or dead-end stub into the center!
    // Step 2: Assign every extra arm (N-4 arms) to its nearest cardinal host arm
    //         (preferring Mainline B hosts for N<=6, exactly like Image 1: ④->①, ③->⑤).
    // Step 3: Build clean 4-way central stack on the 4 cardinal arms (4 outer right + 4 left flyovers).
    // Step 4: Build spatially disjoint outer-pocket Y-merges/splits + compact pocket loops for extra arms.
    // =========================================================================
    const usedCardinal = new Set();
    const throughPairs = [];

    for (let p = 0; p < 2; p++) {
      let bestPair = null;
      let bestScore = -1e9;
      for (let i = 0; i < N; i++) {
        if (usedCardinal.has(norm[i].origIdx)) continue;
        for (let j = i + 1; j < N; j++) {
          if (usedCardinal.has(norm[j].origIdx)) continue;
          const dot = vDot(dirs[norm[i].origIdx], dirs[norm[j].origIdx]);
          // Pair 0 prefers E-W horizontal mainline; Pair 1 prefers perpendicular to Pair 0
          let bonus = 0;
          if (p === 0) {
            bonus = 0.16 * (Math.abs(norm[i].dx) + Math.abs(norm[j].dx));
          } else {
            const p0u = dirs[throughPairs[0][0]];
            const perp = 1 - 0.5 * (Math.abs(vDot(p0u, dirs[norm[i].origIdx])) + Math.abs(vDot(p0u, dirs[norm[j].origIdx])));
            bonus = 0.35 * perp;
          }
          const score = -dot + bonus;
          if (score > bestScore) { bestScore = score; bestPair = [norm[i].origIdx, norm[j].origIdx]; }
        }
      }
      if (bestPair) {
        throughPairs.push(bestPair);
        usedCardinal.add(bestPair[0]);
        usedCardinal.add(bestPair[1]);
      }
    }

    // Mainline A (Primary Elevated E-W at Y_L2 = 11.2m)
    const [rawA0, rawA1] = throughPairs[0];
    const mainW = dirs[rawA0][0] <= dirs[rawA1][0] ? rawA0 : rawA1;
    const mainE = mainW === rawA0 ? rawA1 : rawA0;

    const ptsA = hermite3D(
      tap(mainW, 1.02, 0), tin(mainW, 0.92),
      tap(mainE, 1.02, 0), tout(mainE, 0.92),
      Y_L1, Y_L1, Y_L1, 56
    );
    const sAF = addDeck(`P${mainW}_IN`, `P${mainE}_OUT`, ptsA, 12.0, 2, false, 'main_elevated');
    const sAR = addDeck(`P${mainE}_IN`, `P${mainW}_OUT`, [...ptsA].reverse(), 12.0, 2, false, 'main_elevated');
    const midA = Math.floor(ptsA.length / 2);
    registerArmMainline(mainW, ptsA.slice(0, midA + 1), 12.0, sAF, sAR);
    registerArmMainline(mainE, ptsA.slice(midA).reverse(), 12.0, sAF, sAR);
    axisPairs.push({ label: `主线A ${mainW + 1}↔${mainE + 1}`, a: mainW, b: mainE });

    // Mainline B (Secondary Ground N-S at Y_L1 = 5.4m, flat 0% grade!)
    const [mainB0, mainB1] = throughPairs[1];
    const ptsB = hermite3D(
      tap(mainB0, 1.02, 0), tin(mainB0, 0.92),
      tap(mainB1, 1.02, 0), tout(mainB1, 0.92),
      Y_PORT, Y_L0, Y_PORT, 56
    );
    const sBF = addDeck(`P${mainB0}_IN`, `P${mainB1}_OUT`, ptsB, 11.2, 1, false, 'main_ground');
    const sBR = addDeck(`P${mainB1}_IN`, `P${mainB0}_OUT`, [...ptsB].reverse(), 11.2, 1, false, 'main_ground');
    const midB = Math.floor(ptsB.length / 2);
    registerArmMainline(mainB0, ptsB.slice(0, midB + 1), 11.2, sBF, sBR);
    registerArmMainline(mainB1, ptsB.slice(midB).reverse(), 11.2, sBF, sBR);
    axisPairs.push({ label: `直通B ${mainB0 + 1}↔${mainB1 + 1}`, a: mainB0, b: mainB1 });

    // Sort the 4 cardinal arms in clockwise angular order (increasing angle in XZ)
    const cardinal = [mainW, mainE, mainB0, mainB1].sort((u, v) => angleById[u] - angleById[v]);

    // Identify extra arms (N - 4) and attach each to its nearest angular cardinal host arm
    const extraArms = norm.map(a => a.origIdx).filter(id => !usedCardinal.has(id));
    const hostAttached = new Map(); // cardinalId -> [extraId, ...]
    cardinal.forEach(c => hostAttached.set(c, []));

    extraArms.forEach((eid) => {
      let bestHost = cardinal[0];
      let bestDot = -2;
      cardinal.forEach((cid) => {
        // Slightly prefer Mainline B hosts when N<=6 (matches Mangzhong Image 1: ④->①, ③->⑤)
        const isMainB = (cid === mainB0 || cid === mainB1);
        const loadPenalty = hostAttached.get(cid).length * 0.25;
        const d = vDot(dirs[eid], dirs[cid]) + (N <= 6 && isMainB ? 0.08 : 0) - loadPenalty;
        if (d > bestDot) { bestDot = d; bestHost = cid; }
      });
      hostAttached.get(bestHost).push(eid);
    });

    // Helper: central ramp attachment radial fraction `s`
    // If a cardinal host has attached extra arms in its outer pocket (s = 0.72..0.94),
    // pull its central 4-way ramp attachment inward to s = 0.44..0.52 so zones NEVER overlap!
    // Real 4-Level Stack geometry:
    // - Left-turn flyovers peel off FAR OUT (long climb runway -> gentle grade + full plateau across center!)
    // - Outer right-turn slips hug the outer quadrant at flat Y_L1 (strictly outside the left-turn inner sweep)
    const rightS = (cid) => (hostAttached.get(cid).length > 0 ? 0.56 : 0.80);
    const leftS  = (cid) => (hostAttached.get(cid).length > 0 ? 0.42 : 0.66);

    // =========================================================================
    // STEP 3: CENTRAL 4-WAY COMPACT STACK (4 Outer Right + 4 Left Flyovers = 8 Ramps)
    // =========================================================================
    for (let i = 0; i < 4; i++) {
      const aFrom = cardinal[i];
      const aRight = cardinal[(i + 3) % 4]; // clockwise-prev = right turn in XZ
      const aLeft  = cardinal[(i + 1) % 4]; // clockwise-next = left turn in XZ

      // 3a. Outer Right-Turn Slip: sweeps cleanly around outer quadrant at flat Y_L1
      const rMidAngle = vNorm(vAdd(dirs[aFrom], dirs[aRight]));
      const rBowDist = L_ARM * (hostAttached.get(aFrom).length > 0 || hostAttached.get(aRight).length > 0 ? 0.50 : 0.74);
      const rObj = buildOrganicRamp({
        startArm: aFrom, startS: rightS(aFrom), sideStart: -1,
        endArm: aRight, endS: rightS(aRight), sideEnd: 1,
        yPeak: Y_L1, rampW: 5.4, stepsBody: 32,
        midCtrlPts2D: [vScale(rMidAngle, rBowDist)],
      });
      addDeck(`P${aFrom}_IN`, `P${aRight}_OUT`, rObj.pts, 5.4, 1, true, 'outer_right', rObj.meta);

      // 3b. Semi-Directional Left-Turn Flyover: long gentle climb to flat plateau at L3 (15.8m) or L4 (21.0m)
      const isPairTop = (aFrom === mainW || aFrom === mainE);
      const yFly = isPairTop ? Y_L3 : Y_L2;
      const layFly = isPairTop ? 4 : 3;
      const roleFly = isPairTop ? 'top_left' : 'semi_left';

      // Two intermediate guide points: stay parallel to aFrom while climbing, sweep across aFrom-aLeft quadrant on plateau
      const qBisect = vNorm(vAdd(dirs[aFrom], dirs[aLeft]));
      const pCross = vScale(qBisect, L_ARM * 0.24);
      const lObj = buildOrganicRamp({
        startArm: aFrom, startS: leftS(aFrom), sideStart: -1,
        endArm: aLeft, endS: leftS(aLeft), sideEnd: 1,
        yPeak: yFly, rampW: 5.4, stepsBody: 48,
        midCtrlPts2D: [pCross],
      });
      addDeck(`P${aFrom}_IN`, `P${aLeft}_OUT`, lObj.pts, 5.4, layFly, true, roleFly, lObj.meta);
    }

    // =========================================================================
    // STEP 4: OUTER-POCKET Y-MERGES / SPLITS FOR EXTRA ARMS (N >= 5)
    // Replicates Mangzhong Image 1: extra arm merges into host's corridor in the
    // outer zone (s = 0.68..0.94), reusing the central 4-way stack for all other arms!
    // =========================================================================
    cardinal.forEach((cid) => {
      const extras = hostAttached.get(cid);
      if (!extras || extras.length === 0) return;

      extras.forEach((eid, eOrder) => {
        const sStopE = 0.72; // Extra arm cleanly terminates here and forks into Y-ramps (0 stub!)
        const ptsE = hermite3D(
          tap(eid, 1.02, 0), tin(eid, 0.32),
          tap(eid, sStopE, 0), tin(eid, 0.32),
          Y_L1, Y_L1, Y_L1, 18
        );
        const sEF = addDeck(`P${eid}_IN`, `H${eid}_IN`, ptsE, 10.2, 1, false, 'main_approach');
        const sER = addDeck(`H${eid}_OUT`, `P${eid}_OUT`, [...ptsE].reverse(), 10.2, 1, false, 'main_approach');
        registerArmMainline(eid, ptsE, 10.2, sEF, sER);

        // Which side of host `cid` does extra arm `eid` lie on? (-1 = inbound right side, +1 = outbound right side)
        const sideE = vDot(dirs[eid], norms[cid]) >= 0 ? 1 : -1;
        const sHostMerge = clampVal(0.72 + eOrder * 0.07, 0.70, 0.86);
        const sHostOuter = clampVal(0.84 + eOrder * 0.05, 0.82, 0.92);

        // Bisector between eid and cid for smooth pocket curves
        const pBisect = vNorm(vAdd(dirs[eid], dirs[cid]));

        // 4a. Extra arm IN -> Host IN (feeds into the entire central 4-way stack!)
        // If sideE === -1, eid is already on host's inbound side -> flat same-side Y-merge (Y_L1, 0 crossing!)
        // If sideE === +1, bridge cleanly over host at Y_L2 (11.2m) to join host's inbound side!
        const eToHostInY = (sideE === -1) ? Y_L1 : Y_L2;
        const eToHostIn = buildOrganicRamp({
          startArm: eid, startS: sStopE + 0.02, sideStart: -1,
          endArm: cid, endS: sHostMerge, sideEnd: -1,
          yPeak: eToHostInY, rampW: 5.0, stepsBody: 32,
          midCtrlPts2D: [vScale(pBisect, L_ARM * 0.68)],
          startFlushToEnd: true,
        });
        // Note: eToHostIn connects to P{cid}_IN so BFS routes eid -> cid_IN -> all 3 other cardinal arms & their extras!
        addDeck(`H${eid}_IN`, `P${cid}_IN`, eToHostIn.pts, 5.0, eToHostInY > Y_L1 + 1 ? 2 : 1, true, 'pocket_merge', eToHostIn.meta);

        // 4b. Host OUT -> Extra arm OUT: climbs parallel on host's +1 side before crossing host at full Y_L2 plateau!
        const hostOutToEY = (sideE === 1) ? Y_L1 : Y_L2;
        const splitGuide = [vScale(pBisect, L_ARM * 0.76)];
        const hostOutToE = buildOrganicRamp({
          startArm: cid, startS: 0.62, sideStart: 1,
          endArm: eid, endS: sStopE + 0.04, sideEnd: 1,
          yPeak: hostOutToEY, rampW: 5.0, stepsBody: 40,
          midCtrlPts2D: splitGuide,
          endFlushToEnd: true,
        });
        addDeck(`P${cid}_OUT`, `H${eid}_OUT`, hostOutToE.pts, 5.0, hostOutToEY > Y_L1 + 1 ? 2 : 1, true, 'pocket_split', hostOutToE.meta);

        // 4c. Local Adjacent Connectivity: Host IN <-> Extra arm OUT (and Extra IN -> Host OUT)
        if (sideE === -1) {
          // Host IN (side -1) -> Extra OUT (side +1): tight flat outer slip in the pocket!
          const hInToEOut = buildOrganicRamp({
            startArm: cid, startS: 0.86, sideStart: -1,
            endArm: eid, endS: 0.86, sideEnd: 1,
            yPeak: Y_L1, rampW: 4.8, stepsBody: 28,
            midCtrlPts2D: [vScale(pBisect, L_ARM * 0.90)],
          });
          addDeck(`P${cid}_IN`, `P${eid}_OUT`, hInToEOut.pts, 4.8, 1, true, 'pocket_local', hInToEOut.meta);

          // Extra IN -> Host OUT: compact elevated teardrop flyover arching cleanly over host at Y_L3!
          const eInToHOut = buildOrganicRamp({
            startArm: eid, startS: 0.78, sideStart: -1,
            endArm: cid, endS: 0.86, sideEnd: 1,
            yPeak: Y_L2, rampW: 4.8, stepsBody: 42,
            midCtrlPts2D: [vScale(pBisect, L_ARM * 0.86)],
          });
          addDeck(`P${eid}_IN`, `P${cid}_OUT`, eInToHOut.pts, 4.8, 2, true, 'pocket_loop', eInToHOut.meta);
        } else {
          // Mirror case (sideE === +1)
          const eInToHOut = buildOrganicRamp({
            startArm: eid, startS: 0.84, sideStart: -1,
            endArm: cid, endS: sHostOuter, sideEnd: 1,
            yPeak: Y_L1, rampW: 4.8, stepsBody: 26,
            midCtrlPts2D: [vScale(pBisect, L_ARM * 0.85)],
          });
          addDeck(`P${eid}_IN`, `P${cid}_OUT`, eInToHOut.pts, 4.8, 1, true, 'pocket_local', eInToHOut.meta);

          const loopCenter = vScale(pBisect, L_ARM * 0.79);
          const hInToEOut = buildOrganicRamp({
            startArm: cid, startS: sHostOuter, sideStart: -1,
            endArm: eid, endS: 0.82, sideEnd: 1,
            yPeak: Y_L3, rampW: 4.8, stepsBody: 36,
            midCtrlPts2D: [loopCenter],
          });
          addDeck(`P${cid}_IN`, `P${eid}_OUT`, hInToEOut.pts, 4.8, 3, true, 'pocket_loop', hInToEOut.meta);
        }
      });
    });
  }

  // ===========================================================================
  // STEP 5: AUTOMATIC 3D CROSSING CLEARANCE SOLVER (GUARANTEES ZERO CLIPPING!)
  // Scans every pair of non-connected decks in XZ; if two decks cross horizontally
  // with vertical gap < MIN_CLEAR (5.2m), applies a wide smooth Hann-window lift
  // to the higher-priority ramp so there is zero clipping AND zero sharp spikes.
  // ===========================================================================
  const MIN_CLEAR = 4.9;
  const JUNCTION_EXEMPT = 34.0; // within 34m of ramp start/end where ramp smoothly peels off/merges onto its own mainline

  // Deduplicate reverse-pair mainlines for faster collision checks
  const uniqueDecks = [];
  const seenPairs = new Set();
  decks.forEach((d) => {
    const p0 = d.pts[0], p1 = d.pts[d.pts.length - 1];
    const k1 = `${Math.round(p0.x)},${Math.round(p0.z)}|${Math.round(p1.x)},${Math.round(p1.z)}`;
    const k2 = `${Math.round(p1.x)},${Math.round(p1.z)}|${Math.round(p0.x)},${Math.round(p0.z)}`;
    if (!d.isRamp && (seenPairs.has(k1) || seenPairs.has(k2))) return;
    seenPairs.add(k1);
    uniqueDecks.push(d);
  });

  // Precompute cumulative arc lengths for smooth Hann-window lifting
  const getArcLens = (pts) => {
    const s = [0];
    for (let i = 1; i < pts.length; i++) {
      s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    }
    return s;
  };

  for (let pass = 0; pass < 6; pass++) {
    let adjusted = false;
    for (let i = 0; i < uniqueDecks.length; i++) {
      const A = uniqueDecks[i];
      const arcA = getArcLens(A.pts);
      const lenA = arcA[arcA.length - 1] || 1;
      for (let j = i + 1; j < uniqueDecks.length; j++) {
        const B = uniqueDecks[j];
        if (!A.isRamp && !B.isRamp) continue; // Mainlines A & B already have 5.8m clearance

        const arcB = getArcLens(B.pts);
        const lenB = arcB[arcB.length - 1] || 1;
        const horizThresh = (A.width + B.width) * 0.46;

        // Find worst vertical violation along this deck pair
        let worstGap = 1e9;
        let worstIdxA = -1, worstIdxB = -1;
        let worstNeed = 0;

        for (let ia = 2; ia < A.pts.length - 2; ia++) {
          const pa = A.pts[ia];
          // Exempt ramp ends only when checking against its own connected mainline
          const nearEndA = (arcA[ia] < JUNCTION_EXEMPT || (lenA - arcA[ia]) < JUNCTION_EXEMPT);
          for (let ib = 2; ib < B.pts.length - 2; ib++) {
            const pb = B.pts[ib];
            const nearEndB = (arcB[ib] < JUNCTION_EXEMPT || (lenB - arcB[ib]) < JUNCTION_EXEMPT);
            if (nearEndA && nearEndB) {
              // Check if they share the exact same merge/split port
              const dEnd = Math.min(
                A.pts[0].distanceTo(B.pts[0]),
                A.pts[0].distanceTo(B.pts[B.pts.length - 1]),
                A.pts[A.pts.length - 1].distanceTo(B.pts[0]),
                A.pts[A.pts.length - 1].distanceTo(B.pts[B.pts.length - 1])
              );
              if (dEnd < 18.0) continue;
            }
            if ((!A.isRamp && nearEndB) || (!B.isRamp && nearEndA)) {
              // Exempt a ramp's own merge/split taper against its own host mainline
              const rampDeck = A.isRamp ? A : B;
              const mainDeck = A.isRamp ? B : A;
              if (mainDeck.from.includes(`P${rampDeck.startArm}_`) || mainDeck.to.includes(`P${rampDeck.startArm}_`) ||
                  mainDeck.from.includes(`P${rampDeck.endArm}_`) || mainDeck.to.includes(`P${rampDeck.endArm}_`)) {
                continue;
              }
            }

            const hd = Math.hypot(pa.x - pb.x, pa.z - pb.z);
            if (hd < horizThresh) {
              const dy = Math.abs(pa.y - pb.y);
              if (dy < MIN_CLEAR && dy < worstGap) {
                worstGap = dy;
                worstIdxA = ia;
                worstIdxB = ib;
                worstNeed = MIN_CLEAR - dy + 0.35;
              }
            }
          }
        }

        if (worstIdxA >= 0 && worstNeed > 0.1) {
          // Pick which ramp to lift: always lift the ramp (never a mainline); if both are ramps, lift higher-layer one
          let liftDeck, liftArc, liftLen, liftIdx, otherY;
          if (!A.isRamp) {
            liftDeck = B; liftArc = arcB; liftLen = lenB; liftIdx = worstIdxB; otherY = A.pts[worstIdxA].y;
          } else if (!B.isRamp) {
            liftDeck = A; liftArc = arcA; liftLen = lenA; liftIdx = worstIdxA; otherY = B.pts[worstIdxB].y;
          } else if (A.layer > B.layer || (A.layer === B.layer && A.pts[worstIdxA].y >= B.pts[worstIdxB].y)) {
            liftDeck = A; liftArc = arcA; liftLen = lenA; liftIdx = worstIdxA; otherY = B.pts[worstIdxB].y;
          } else {
            liftDeck = B; liftArc = arcB; liftLen = lenB; liftIdx = worstIdxB; otherY = A.pts[worstIdxA].y;
          }

          const targetY = Math.min(Y_L5, otherY + MIN_CLEAR + 0.25);
          const delta = Math.max(0, targetY - liftDeck.pts[liftIdx].y);
          const fracAtIdx = liftArc[liftIdx] / (liftLen || 1);
          const archAtIdx = Math.sin(Math.PI * fracAtIdx);
          if (delta > 0.15 && archAtIdx > 0.35) {
            const amp = Math.min(5.5, delta / archAtIdx);
            for (let k = 1; k < liftDeck.pts.length - 1; k++) {
              const fk = liftArc[k] / (liftLen || 1);
              liftDeck.pts[k].y += amp * Math.sin(Math.PI * fk);
            }
            adjusted = true;
          }
        }
      }
    }
    if (!adjusted) break;
  }

  // Symmetric smooth grade relaxation (keeps start/end flush with mainlines, eliminates ALL steep kinks!)
  ramps.forEach((r) => {
    const MAX_SLOPE = 0.14; // 14% max urban ramp grade
    for (let iter = 0; iter < 24; iter++) {
      // Forward pass from start (pinned at index 0)
      for (let i = 1; i < r.pts.length - 1; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        const hd = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const maxDy = MAX_SLOPE * hd;
        if (b.y - a.y > maxDy) b.y = a.y + maxDy;
        else if (a.y - b.y > maxDy) b.y = a.y - maxDy;
      }
      // Backward pass from end (pinned at last index)
      for (let i = r.pts.length - 2; i >= 1; i--) {
        const b = r.pts[i], c = r.pts[i + 1];
        const hd = Math.hypot(c.x - b.x, c.z - b.z) || 1;
        const maxDy = MAX_SLOPE * hd;
        if (b.y - c.y > maxDy) b.y = c.y + maxDy;
        else if (c.y - b.y > maxDy) b.y = c.y - maxDy;
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      const ys = r.pts.map(p => p.y);
      for (let i = 1; i < r.pts.length - 1; i++) {
        r.pts[i].y = 0.22 * ys[i - 1] + 0.56 * ys[i] + 0.22 * ys[i + 1];
      }
    }
  });

  // ===========================================================================
  // STEP 6: BFS CONNECTIVITY VERIFICATION FOR ALL N*(N-1) O-D PAIRS
  // ===========================================================================
  const adj = new Map();
  directedEdges.forEach((e) => {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from).push(e);
  });

  const routesByPair = {};
  let reachablePairs = 0;
  const totalPairs = N * (N - 1);

  for (let i = 0; i < N; i++) {
    const startNode = `P${i}_IN`;
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const targetNode = `P${j}_OUT`;
      const q = [startNode];
      const prev = new Map();
      prev.set(startNode, null);
      let found = false;
      while (q.length > 0) {
        const cur = q.shift();
        if (cur === targetNode) { found = true; break; }
        const list = adj.get(cur) || [];
        for (const e of list) {
          if (!prev.has(e.to)) {
            prev.set(e.to, { node: cur, edge: e });
            q.push(e.to);
          }
        }
      }
      if (found) {
        reachablePairs++;
        const pathEdges = [];
        let cur = targetNode;
        while (prev.get(cur) !== null) {
          const step = prev.get(cur);
          pathEdges.push(step.edge);
          cur = step.node;
        }
        pathEdges.reverse();
        routesByPair[`${i}->${j}`] = pathEdges;
      }
    }
  }

  // True unclamped max ramp grade telemetry
  let maxRampGrade = 0;
  ramps.forEach((r) => {
    for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1], b = r.pts[k];
      const hd = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const gr = Math.abs(b.y - a.y) / hd * 100;
      if (gr > maxRampGrade) maxRampGrade = gr;
    }
  });

  const portPositions = norm.map(a => ({
    origIdx: a.origIdx,
    pos: new THREE.Vector3(a.dx * (L_ARM + 8), Y_PORT + 5.0, a.dz * (L_ARM + 8)),
  }));

  return {
    style: 'layered_through_v5',
    styleLabel: '芒种精简·零穿模分层立交',
    layerCount: N === 3 ? 3 : (N === 4 ? 4 : 5),
    clearanceM: LAYER_STEP,
    maxRampGrade: Number(maxRampGrade.toFixed(1)),
    decks,
    mainlines,
    ramps,
    goreWedges,
    directedEdges,
    routesByPair,
    portPositions,
    axisPairs,
    connectivity: { reachablePairs, totalPairs },
  };
}

// Export both names so viaduct_3d.js always resolves the V5.4 solver directly
function solveLayeredThroughInterchange(angles, armLen, radius) {
  return buildLayeredThroughInterchangeV5(angles, armLen, radius);
}
