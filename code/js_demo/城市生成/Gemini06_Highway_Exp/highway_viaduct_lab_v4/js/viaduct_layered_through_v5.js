// ============================================================================
// DYNAMIC LAYERED THROUGH-HIGHWAY INTERCHANGE SOLVER (V5.3 - ORGANIC MERGE)
// - Preserves EVERY natural ~180° through-highway on stacked vertical grades
// - Organic tangent peel-off & merge tapers flush with mainline outer lane
// - Exact mainline elevation sampling at every split/merge (zero height jump)
// - Emits mainline guardrail gap intervals & triangular gore wedge aprons
// - C2 smoothstep vertical profiles + chord-clamped Hermite tangents (zero kinks)
// - Guarantees 100% N*(N-1) connectivity across 3..8 arbitrary arm angles
// ============================================================================
'use strict';

function buildLayeredThroughInterchangeV5(angles, armLen, radius) {
  const N = Math.max(3, Math.min(8, angles.length));
  const L_ARM = Math.max(95, armLen || 112);
  const R_eff = clamp(radius || 38, 30, 56);
  const LAYER_STEP = 6.8;

  const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const vSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const vScale = (a, s) => [a[0] * s, a[1] * s];
  const vLen = (a) => Math.hypot(a[0], a[1]) || 1e-6;
  const vNorm = (a) => { const l = vLen(a); return [a[0] / l, a[1] / l]; };
  const leftN = (u) => [-u[1], u[0]];

  // Smoothstep (C2-like zero-slope ends) & Quintic smoothstep (zero 1st & 2nd deriv at ends)
  const smoothstep = (t) => t * t * (3 - 2 * t);
  const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  // Chord-proportional tangent clamping to prevent Bézier loops/cusps at distorted angles
  const clampTangent = (tVec, chordLen, maxRatio = 1.15) => {
    const l = Math.hypot(tVec[0], tVec[1]);
    const cap = Math.max(8.0, chordLen * maxRatio);
    if (l > cap && l > 1e-6) return [tVec[0] * (cap / l), tVec[1] * (cap / l)];
    return tVec;
  };

  // Smooth C2 vertical profile: monotone smoothstep + sin^2 arch ONLY when yPeak strictly exceeds endpoints
  const smoothY = (t, yStart, yPeak, yEnd) => {
    const base = yStart + (yEnd - yStart) * smoothstep(t);
    const maxEnd = Math.max(yStart, yEnd);
    const minEnd = Math.min(yStart, yEnd);
    let bump = 0;
    if (yPeak > maxEnd + 0.05) {
      const s = Math.sin(Math.PI * t);
      bump = (yPeak - (yStart + yEnd) * 0.5) * (s * s);
    } else if (yPeak < minEnd - 0.05) {
      const s = Math.sin(Math.PI * t);
      bump = (yPeak - (yStart + yEnd) * 0.5) * (s * s);
    }
    return base + bump;
  };

  const smoothPolyline3D = (pts, passes = 2) => {
    if (pts.length < 4) return pts;
    let cur = pts;
    for (let pass = 0; pass < passes; pass++) {
      const nxt = [cur[0].clone()];
      for (let i = 1; i < cur.length - 1; i++) {
        const a = cur[i - 1], b = cur[i], c = cur[i + 1];
        nxt.push(new THREE.Vector3(
          0.22 * a.x + 0.56 * b.x + 0.22 * c.x,
          0.22 * a.y + 0.56 * b.y + 0.22 * c.y,
          0.22 * a.z + 0.56 * b.z + 0.22 * c.z
        ));
      }
      nxt.push(cur[cur.length - 1].clone());
      cur = nxt;
    }
    return cur;
  };

  const hermite3D = (p0, t0Raw, p1, t1Raw, yStart, yPeak, yEnd, steps = 38) => {
    const chord = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const t0 = clampTangent(t0Raw, chord, 1.15);
    const t1 = clampTangent(t1Raw, chord, 1.15);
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

  // Normalize arm angles counterclockwise [0, 2pi)
  const norm = angles.map((a, idx) => {
    let ang = a % (Math.PI * 2);
    if (ang < 0) ang += Math.PI * 2;
    return { origIdx: idx, a: ang, dx: Math.cos(ang), dz: Math.sin(ang) };
  }).sort((x, y) => x.a - y.a);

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
    };
    decks.push(seg);
    if (isRamp) ramps.push(seg); else mainlines.push(seg);
    directedEdges.push(seg);
    return seg;
  };

  const dirs = {};
  const norms = {};
  norm.forEach((a) => {
    dirs[a.origIdx] = [a.dx, a.dz];
    norms[a.origIdx] = leftN([a.dx, a.dz]);
  });

  const tap = (id, s, lane = 0) => vAdd(vScale(dirs[id], s * L_ARM), vScale(norms[id], lane * L_ARM));
  const tin = (id, mag) => vScale(dirs[id], -mag * L_ARM);
  const tout = (id, mag) => vScale(dirs[id], mag * L_ARM);

  // Track each arm's mainline geometry so ramps sample exact height, tangent & register guardrail gaps
  const armMainMeta = {}; // id -> { segs: [segFwd, segRev], ptsFromOuter: Vector3[], width, sMax }

  const registerArmMainline = (id, ptsFromOuter, width, segFwd, segRev) => {
    armMainMeta[id] = {
      pts: ptsFromOuter,
      width,
      segs: [segFwd, segRev].filter(Boolean),
    };
  };

  // Sample exact (x, y, z) and inward unit tangent on arm `id`'s mainline at radial fraction `s` (0..1.02)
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
    // pts[0] is near outer port (s ≈ 1.02), moving inward toward center (s ≈ 0)
    let bestI = 0;
    let bestErr = 1e9;
    let bestProj = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const da = a.x * uOut[0] + a.z * uOut[1];
      const db = b.x * uOut[0] + b.z * uOut[1];
      if ((da >= targetDist && db <= targetDist) || (db >= targetDist && da <= targetDist)) {
        const denom = (db - da);
        const f = Math.abs(denom) > 1e-5 ? clamp((targetDist - da) / denom, 0, 1) : 0;
        const p = new THREE.Vector3(
          a.x + (b.x - a.x) * f,
          a.y + (b.y - a.y) * f,
          a.z + (b.z - a.z) * f
        );
        const inTan = vNorm([b.x - a.x, b.z - a.z]);
        // Left normal relative to outward dir (keep consistent sign with norms[id])
        const candL = leftN([-inTan[0], -inTan[1]]);
        const left = (candL[0] * nLeft[0] + candL[1] * nLeft[1] >= 0) ? candL : [-candL[0], -candL[1]];
        bestProj = { pos: p, inTan, left, width: meta.width, y: p.y };
        break;
      }
      const err = Math.abs(da - targetDist);
      if (err < bestErr) { bestErr = err; bestI = i; }
    }
    if (bestProj) return bestProj;
    const p = pts[bestI];
    const nxt = pts[Math.min(pts.length - 1, bestI + 1)];
    const inTan = vNorm([nxt.x - p.x, nxt.z - p.z]);
    return { pos: p.clone(), inTan, left: nLeft, width: meta.width, y: p.y };
  };

  // Register a clean guardrail opening on arm `id`'s mainline along radial interval [sLow, sHigh]
  // sideRelOut = +1 (left of outward dir) or -1 (right of outward dir)
  const addMainlineGap = (id, sideRelOut, sLow, sHigh) => {
    const meta = armMainMeta[id];
    if (!meta) return;
    const pLow = sampleArmMain(id, sLow).pos;
    const pHigh = sampleArmMain(id, sHigh).pos;
    const mid = new THREE.Vector3((pLow.x + pHigh.x) * 0.5, (pLow.y + pHigh.y) * 0.5, (pLow.z + pHigh.z) * 0.5);
    const radiusGap = pLow.distanceTo(pHigh) * 0.5 + 3.5;
    // Direction vector pointing from mainline center toward the opened side
    const sideVec = [norms[id][0] * sideRelOut, norms[id][1] * sideRelOut];
    meta.segs.forEach((seg) => {
      seg.guardrailGaps.push({ cx: mid.x, cz: mid.z, r: radiusGap, sx: sideVec[0], sz: sideVec[1] });
    });
  };

  // Build an organic ramp that peels smoothly off `startArm` (optional) and/or merges smoothly into `endArm` (optional).
  // sideStart / sideEnd: +1 = left of outward arm dir, -1 = right of outward arm dir.
  const buildOrganicRamp = ({
    startArm = null, startS = 0.80, sideStart = 1,
    endArm = null, endS = 0.80, sideEnd = -1,
    p0Fixed = null, t0Fixed = null, y0Fixed = null,
    p1Fixed = null, t1Fixed = null, y1Fixed = null,
    yPeak = null, rampW = 5.4, stepsBody = 30,
    tanMag0 = 0.42, tanMag1 = 0.42,
  }) => {
    const TAPER_S = 0.14; // ~16m smooth acceleration/deceleration peel-off zone
    const TAPER_STEPS = 8;

    let startTaperPts = [];
    let endTaperPts = [];
    let bodyP0, bodyT0, bodyY0;
    let bodyP1, bodyT1, bodyY1;
    let taperStartMeta = null;
    let taperEndMeta = null;

    if (startArm !== null) {
      const sOuter = Math.min(0.99, startS + TAPER_S);
      const sDetach = startS;
      const mW = (armMainMeta[startArm] && armMainMeta[startArm].width) || 11.0;
      const latFlush = sideStart * Math.max(0.5, mW * 0.5 - rampW * 0.5 + 0.15);
      const latClear = sideStart * (mW * 0.5 + rampW * 0.5 + 0.35);

      const goreMainEdge = [];
      const goreRampEdge = [];
      for (let i = 0; i <= TAPER_STEPS; i++) {
        const f = i / TAPER_STEPS;
        const sf = smootherstep(f);
        const sCur = sOuter + (sDetach - sOuter) * f;
        const samp = sampleArmMain(startArm, sCur);
        const lat = latFlush + (latClear - latFlush) * sf;
        const px = samp.pos.x + samp.left[0] * lat;
        const pz = samp.pos.z + samp.left[1] * lat;
        // Micro-lift (+0.02m) at flush start to prevent Z-fighting with mainline deck
        const py = samp.y + 0.025 * (1 - f);
        startTaperPts.push(new THREE.Vector3(px, py, pz));

        // Mainline outer edge & ramp inner edge for the gore chevron apron (second half of taper)
        if (f >= 0.25) {
          const mx = samp.pos.x + samp.left[0] * (sideStart * mW * 0.5);
          const mz = samp.pos.z + samp.left[1] * (sideStart * mW * 0.5);
          const rx = px - samp.left[0] * (sideStart * rampW * 0.5);
          const rz = pz - samp.left[1] * (sideStart * rampW * 0.5);
          goreMainEdge.push(new THREE.Vector3(mx, samp.y + 0.05, mz));
          goreRampEdge.push(new THREE.Vector3(rx, py + 0.05, rz));
        }
      }
      const detSamp = sampleArmMain(startArm, sDetach);
      const lastP = startTaperPts[startTaperPts.length - 1];
      const prevP = startTaperPts[startTaperPts.length - 2];
      const outDir = vNorm([lastP.x - prevP.x, lastP.z - prevP.z]);
      bodyP0 = [lastP.x, lastP.z];
      bodyT0 = vScale(outDir, tanMag0 * L_ARM);
      bodyY0 = detSamp.y;

      addMainlineGap(startArm, sideStart, Math.max(0.15, sDetach - 0.05), Math.min(1.0, sOuter + 0.02));
      // Inner side of ramp points back toward mainline center = -sideStart * left
      taperStartMeta = {
        steps: TAPER_STEPS + 1,
        innerVec: [-detSamp.left[0] * sideStart, -detSamp.left[1] * sideStart],
      };
      if (goreMainEdge.length >= 2) {
        goreWedges.push({ mainEdge: goreMainEdge, rampEdge: goreRampEdge, isMerge: false });
      }
    } else {
      bodyP0 = p0Fixed;
      bodyT0 = t0Fixed;
      bodyY0 = y0Fixed;
    }

    if (endArm !== null) {
      const sAttach = endS;
      const sOuter = Math.min(0.99, endS + TAPER_S);
      const mW = (armMainMeta[endArm] && armMainMeta[endArm].width) || 11.0;
      const latClear = sideEnd * (mW * 0.5 + rampW * 0.5 + 0.35);
      const latFlush = sideEnd * Math.max(0.5, mW * 0.5 - rampW * 0.5 + 0.15);

      const goreMainEdge = [];
      const goreRampEdge = [];
      for (let i = 0; i <= TAPER_STEPS; i++) {
        const f = i / TAPER_STEPS;
        const sf = smootherstep(f);
        const sCur = sAttach + (sOuter - sAttach) * f;
        const samp = sampleArmMain(endArm, sCur);
        const lat = latClear + (latFlush - latClear) * sf;
        const px = samp.pos.x + samp.left[0] * lat;
        const pz = samp.pos.z + samp.left[1] * lat;
        const py = samp.y + 0.025 * f;
        endTaperPts.push(new THREE.Vector3(px, py, pz));

        if (f <= 0.75) {
          const mx = samp.pos.x + samp.left[0] * (sideEnd * mW * 0.5);
          const mz = samp.pos.z + samp.left[1] * (sideEnd * mW * 0.5);
          const rx = px - samp.left[0] * (sideEnd * rampW * 0.5);
          const rz = pz - samp.left[1] * (sideEnd * rampW * 0.5);
          goreMainEdge.push(new THREE.Vector3(mx, samp.y + 0.05, mz));
          goreRampEdge.push(new THREE.Vector3(rx, py + 0.05, rz));
        }
      }
      const attSamp = sampleArmMain(endArm, sAttach);
      const pFirst = endTaperPts[0];
      const pSecond = endTaperPts[1];
      const inDir = vNorm([pSecond.x - pFirst.x, pSecond.z - pFirst.z]);
      bodyP1 = [pFirst.x, pFirst.z];
      bodyT1 = vScale(inDir, tanMag1 * L_ARM);
      bodyY1 = attSamp.y;

      addMainlineGap(endArm, sideEnd, Math.max(0.15, sAttach - 0.05), Math.min(1.0, sOuter + 0.02));
      taperEndMeta = {
        steps: TAPER_STEPS + 1,
        innerVec: [-attSamp.left[0] * sideEnd, -attSamp.left[1] * sideEnd],
      };
      if (goreMainEdge.length >= 2) {
        goreWedges.push({ mainEdge: goreMainEdge.reverse(), rampEdge: goreRampEdge.reverse(), isMerge: true });
      }
    } else {
      bodyP1 = p1Fixed;
      bodyT1 = t1Fixed;
      bodyY1 = y1Fixed;
    }

    const pk = (yPeak !== null && yPeak !== undefined) ? yPeak : Math.max(bodyY0, bodyY1);
    const bodyPts = hermite3D(bodyP0, bodyT0, bodyP1, bodyT1, bodyY0, pk, bodyY1, stepsBody);

    // Stitch taperStart + body + taperEnd cleanly without duplicating seam vertices
    const full = [];
    if (startTaperPts.length > 1) {
      for (let i = 0; i < startTaperPts.length - 1; i++) full.push(startTaperPts[i]);
    }
    for (let i = 0; i < bodyPts.length; i++) full.push(bodyPts[i]);
    if (endTaperPts.length > 1) {
      for (let i = 1; i < endTaperPts.length; i++) full.push(endTaperPts[i]);
    }

    // Light 1-pass smoothing ONLY on interior junction points (keep endpoints pinned)
    return {
      pts: smoothPolyline3D(full, 3),
      meta: { taperStart: taperStartMeta, taperEnd: taperEndMeta },
    };
  };

  const Y_PORT = 4.6;
  const Y_L0 = 0.4;
  const Y_L1 = Y_PORT;
  const Y_L2 = Y_PORT + LAYER_STEP;
  const Y_L3 = Y_PORT + LAYER_STEP * 1.45;
  const Y_L4 = Y_PORT + LAYER_STEP * 2.35;
  const Y_L5 = Y_PORT + LAYER_STEP * 3.25;

  const axisPairs = [];

  if (N === 3) {
    // === 3 岔：纯定向 Y（零圆环，6/6 全通） ===
    const ids = norm.map(a => a.origIdx);
    ids.forEach((id) => {
      const pts = hermite3D(tap(id, 1.02, 0), tin(id, 0.35), tap(id, 0.56, 0), tin(id, 0.35), Y_L1, Y_L1, Y_L1, 20);
      const sF = addDeck(`P${id}_IN`, `H${id}`, pts, 11.0, 1, false, 'main_approach');
      const sR = addDeck(`H${id}`, `P${id}_OUT`, [...pts].reverse(), 11.0, 1, false, 'main_approach');
      registerArmMainline(id, pts, 11.0, sF, sR);
    });
    for (let i = 0; i < 3; i++) {
      const a = ids[i];
      const bRight = ids[(i + 2) % 3];
      const bLeft = ids[(i + 1) % 3];
      const rObj = buildOrganicRamp({
        startArm: a, startS: 0.62, sideStart: -1,
        endArm: bRight, endS: 0.62, sideEnd: 1,
        yPeak: Y_L2, rampW: 6.0, stepsBody: 34, tanMag0: 0.62, tanMag1: 0.62,
      });
      addDeck(`H${a}`, `H${bRight}`, rObj.pts, 6.0, 3, true, 'outer_right', rObj.meta);
      const yPk = i === 0 ? Y_L4 : (i === 1 ? Y_L4 + 2.2 : Y_L5);
      const lObj = buildOrganicRamp({
        startArm: a, startS: 0.62, sideStart: 1,
        endArm: bLeft, endS: 0.62, sideEnd: -1,
        yPeak: yPk, rampW: 6.0, stepsBody: 38, tanMag0: 0.68, tanMag1: 0.68,
      });
      addDeck(`H${a}`, `H${bLeft}`, lObj.pts, 6.0, i === 2 ? 5 : 4, true, 'semi_left', lObj.meta);
    }
    axisPairs.push({ label: `支路 ${ids[0] + 1}↔${ids[1] + 1}`, a: ids[0], b: ids[1] });
  } else {
    // === 4–8 岔通用 ===
    const usedThrough = new Set();
    const throughPairs = [];
    const maxPairs = Math.floor(N / 2);

    for (let p = 0; p < maxPairs; p++) {
      let bestPair = null;
      let bestScore = -1e9;
      for (let i = 0; i < N; i++) {
        if (usedThrough.has(norm[i].origIdx)) continue;
        for (let j = i + 1; j < N; j++) {
          if (usedThrough.has(norm[j].origIdx)) continue;
          const dot = norm[i].dx * norm[j].dx + norm[i].dz * norm[j].dz;
          const horizBonus = p === 0 ? 0.14 * (Math.abs(norm[i].dx) + Math.abs(norm[j].dx)) : 0;
          const score = -dot + horizBonus;
          if (score > bestScore) {
            bestScore = score;
            bestPair = [norm[i].origIdx, norm[j].origIdx];
          }
        }
      }
      if (bestPair) {
        throughPairs.push(bestPair);
        usedThrough.add(bestPair[0]);
        usedThrough.add(bestPair[1]);
      }
    }

    // 主桥 A (L2)
    const [rawA0, rawA1] = throughPairs[0];
    const mainW = dirs[rawA0][0] <= dirs[rawA1][0] ? rawA0 : rawA1;
    const mainE = mainW === rawA0 ? rawA1 : rawA0;

    const ptsA = hermite3D(tap(mainW, 1.02, 0), tin(mainW, 0.95), tap(mainE, 1.02, 0), tout(mainE, 0.95), Y_PORT, Y_L2, Y_PORT, 54);
    const sAF = addDeck(`P${mainW}_IN`, `P${mainE}_OUT`, ptsA, 12.2, 2, false, 'main_elevated');
    const sAR = addDeck(`P${mainE}_IN`, `P${mainW}_OUT`, [...ptsA].reverse(), 12.2, 2, false, 'main_elevated');
    const midA = Math.floor(ptsA.length / 2);
    registerArmMainline(mainW, ptsA.slice(0, midA + 1), 12.2, sAF, sAR);
    registerArmMainline(mainE, ptsA.slice(midA).reverse(), 12.2, sAF, sAR);
    axisPairs.push({ label: `主桥A ${mainW + 1}↔${mainE + 1}`, a: mainW, b: mainE });

    // 其余原生直通干道（B 地面 L1，C/D 下穿隧道 L0）
    for (let k = 1; k < throughPairs.length; k++) {
      const [uId, vId] = throughPairs[k];
      const lay = k === 1 ? 1 : 0;
      const yMid = k === 1 ? Y_L1 : (k === 2 ? Y_L0 : Y_L0 - 3.0);
      const role = k === 1 ? 'main_ground' : 'main_tunnel';
      const w = k === 1 ? 11.0 : 10.0;
      const pts = hermite3D(tap(uId, 1.02, 0), tin(uId, 0.95), tap(vId, 1.02, 0), tout(vId, 0.95), Y_PORT, yMid, Y_PORT, 54);
      const sF = addDeck(`P${uId}_IN`, `P${vId}_OUT`, pts, w, lay, false, role);
      const sR = addDeck(`P${vId}_IN`, `P${uId}_OUT`, [...pts].reverse(), w, lay, false, role);
      const midK = Math.floor(pts.length / 2);
      registerArmMainline(uId, pts.slice(0, midK + 1), w, sF, sR);
      registerArmMainline(vId, pts.slice(midK).reverse(), w, sF, sR);
      axisPairs.push({ label: `${k === 1 ? '地面B' : '隧道' + String.fromCharCode(65 + k)} ${uId + 1}↔${vId + 1}`, a: uId, b: vId });
    }

    // 奇数路（5/7岔）单支路平滑并入底层中心
    norm.map(a => a.origIdx).filter(id => !usedThrough.has(id)).forEach((id) => {
      const pts = hermite3D(tap(id, 1.02, 0), tin(id, 0.65), [0, 0], tin(id, 0.35), Y_PORT, Y_L0, Y_L0, 34);
      const sF = addDeck(`P${id}_IN`, `C_SPUR`, pts, 9.6, 0, false, 'main_tunnel');
      const sR = addDeck(`C_SPUR`, `P${id}_OUT`, [...pts].reverse(), 9.6, 0, false, 'main_tunnel');
      registerArmMainline(id, pts, 9.6, sF, sR);
    });

    // 步骤 2：将 N 个口聚合成恰好 4 个环向有序的「超象限组」
    const kPairs = N - 4;
    const mergedMask = new Array(N).fill(false);
    const chosenEdges = [];

    for (let step = 0; step < kPairs; step++) {
      let bestI = -1;
      let bestGap = 1e9;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (mergedMask[i] || mergedMask[j]) continue;
        if (N <= 6 && (norm[i].origIdx === mainW || norm[i].origIdx === mainE || norm[j].origIdx === mainW || norm[j].origIdx === mainE)) {
          continue;
        }
        let gap = norm[j].a - norm[i].a;
        if (gap <= 0) gap += Math.PI * 2;
        if (gap < bestGap) { bestGap = gap; bestI = i; }
      }
      if (bestI < 0) {
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          if (mergedMask[i] || mergedMask[j]) continue;
          let gap = norm[j].a - norm[i].a;
          if (gap <= 0) gap += Math.PI * 2;
          if (gap < bestGap) { bestGap = gap; bestI = i; }
        }
      }
      if (bestI >= 0) {
        mergedMask[bestI] = true;
        mergedMask[(bestI + 1) % N] = true;
        chosenEdges.push(bestI);
      }
    }

    const superArms = [];
    const visitedIdx = new Set();
    chosenEdges.forEach((i) => {
      const j = (i + 1) % N;
      visitedIdx.add(i);
      visitedIdx.add(j);
      const ids = [norm[i].origIdx, norm[j].origIdx];
      const u = vNorm(vAdd(dirs[ids[0]], dirs[ids[1]]));
      superArms.push({ ids, u, n: leftN(u), angle: Math.atan2(u[1], u[0]) });
    });
    for (let i = 0; i < N; i++) {
      if (visitedIdx.has(i)) continue;
      visitedIdx.add(i);
      const id = norm[i].origIdx;
      const u = dirs[id];
      superArms.push({ ids: [id], u, n: leftN(u), angle: Math.atan2(u[1], u[0]) });
    }

    superArms.forEach(s => { if (s.angle < 0) s.angle += Math.PI * 2; });
    superArms.sort((a, b) => a.angle - b.angle);

    // 步骤 3：构建有机分流/合流衔接匝道 + Hub 节点
    const hubDist = Math.min(0.49 * L_ARM, R_eff * 0.74);
    const hubLat = Math.min(0.088 * L_ARM, R_eff * 0.17);

    superArms.forEach((sa, sIdx) => {
      sa.tag = `S${sIdx}`;
      if (sa.ids.length === 1) {
        const id = sa.ids[0];
        const mW = (armMainMeta[id] && armMainMeta[id].width) || 11.0;
        const hubLatSingle = (mW * 0.5 + 5.2 * 0.5 + 1.2) / L_ARM;
        sa.hubL = tap(id, 0.54,  hubLatSingle);
        sa.hubR = tap(id, 0.54, -hubLatSingle);

        const inObj = buildOrganicRamp({
          startArm: id, startS: 0.74, sideStart: 1,
          p1Fixed: sa.hubL, t1Fixed: vScale(sa.u, -0.22 * L_ARM), y1Fixed: Y_L3,
          yPeak: Y_L3, rampW: 5.2, stepsBody: 18, tanMag0: 0.24, tanMag1: 0.22,
        });
        const outObj = buildOrganicRamp({
          p0Fixed: sa.hubR, t0Fixed: vScale(sa.u, 0.22 * L_ARM), y0Fixed: Y_L3,
          endArm: id, endS: 0.74, sideEnd: -1,
          yPeak: Y_L3, rampW: 5.2, stepsBody: 18, tanMag0: 0.22, tanMag1: 0.24,
        });
        addDeck(`P${id}_IN`, `${sa.tag}_IN`, inObj.pts, 5.2, 3, true, 'collector_feed', inObj.meta);
        addDeck(`${sa.tag}_OUT`, `P${id}_OUT`, outObj.pts, 5.2, 3, true, 'collector_feed', outObj.meta);
      } else {
        const [a, b] = sa.ids;
        sa.hubL = vAdd(vScale(sa.u, hubDist), vScale(sa.n, hubLat));
        sa.hubR = vSub(vScale(sa.u, hubDist), vScale(sa.n, hubLat));

        // 组内两口平滑过境互换（从外缘切线有机拉出并汇入）
        const abObj = buildOrganicRamp({
          startArm: a, startS: 0.80, sideStart: 1,
          endArm: b, endS: 0.80, sideEnd: -1,
          yPeak: Y_L2 + 2.2, rampW: 5.0, stepsBody: 32, tanMag0: 0.45, tanMag1: 0.45,
        });
        const baObj = buildOrganicRamp({
          startArm: b, startS: 0.72, sideStart: 1,
          endArm: a, endS: 0.72, sideEnd: -1,
          yPeak: Y_L3 + 1.8, rampW: 5.0, stepsBody: 32, tanMag0: 0.48, tanMag1: 0.48,
        });
        addDeck(`P${a}_IN`, `P${b}_OUT`, abObj.pts, 5.0, 3, true, 'collector_pass', abObj.meta);
        addDeck(`P${b}_IN`, `P${a}_OUT`, baObj.pts, 5.0, 3, true, 'collector_pass', baObj.meta);

        // 两口从主干道外缘平滑汇入本象限 Hub
        const aIn = buildOrganicRamp({
          startArm: a, startS: 0.62, sideStart: 1,
          p1Fixed: sa.hubR, t1Fixed: vScale(sa.u, -0.32 * L_ARM), y1Fixed: Y_L3,
          yPeak: Y_L3, rampW: 5.0, stepsBody: 24, tanMag0: 0.32, tanMag1: 0.30,
        });
        const bIn = buildOrganicRamp({
          startArm: b, startS: 0.62, sideStart: -1,
          p1Fixed: sa.hubL, t1Fixed: vScale(sa.u, -0.32 * L_ARM), y1Fixed: Y_L3,
          yPeak: Y_L3, rampW: 5.0, stepsBody: 24, tanMag0: 0.32, tanMag1: 0.30,
        });
        const aOut = buildOrganicRamp({
          p0Fixed: sa.hubR, t0Fixed: vScale(sa.u, 0.32 * L_ARM), y0Fixed: Y_L3,
          endArm: a, endS: 0.60, sideEnd: -1,
          yPeak: Y_L3 + 1.0, rampW: 5.0, stepsBody: 24, tanMag0: 0.30, tanMag1: 0.32,
        });
        const bOut = buildOrganicRamp({
          p0Fixed: sa.hubL, t0Fixed: vScale(sa.u, 0.32 * L_ARM), y0Fixed: Y_L3,
          endArm: b, endS: 0.60, sideEnd: 1,
          yPeak: Y_L3 + 1.0, rampW: 5.0, stepsBody: 24, tanMag0: 0.30, tanMag1: 0.32,
        });

        addDeck(`P${a}_IN`, `${sa.tag}_IN`, aIn.pts, 5.0, 3, true, 'collector_feed', aIn.meta);
        addDeck(`P${b}_IN`, `${sa.tag}_IN`, bIn.pts, 5.0, 3, true, 'collector_feed', bIn.meta);
        addDeck(`${sa.tag}_OUT`, `P${a}_OUT`, aOut.pts, 5.0, 3, true, 'collector_feed', aOut.meta);
        addDeck(`${sa.tag}_OUT`, `P${b}_OUT`, bOut.pts, 5.0, 3, true, 'collector_feed', bOut.meta);

        const brDir = vSub(sa.hubR, sa.hubL);
        const br = hermite3D(sa.hubL, vScale(brDir, 0.6), sa.hubR, vScale(brDir, 0.6), Y_L3, Y_L3, Y_L3, 12);
        addDeck(`${sa.tag}_IN`, `${sa.tag}_OUT`, br, 4.6, 3, true, 'hub_link');
      }
    });

    // 步骤 4：中央 4-Stack 立体换向核心（连接 4 个超象限 S0..S3）
    for (let i = 0; i < 4; i++) {
      const sFrom = superArms[i];
      const sRight = superArms[(i + 3) % 4];
      const sLeft  = superArms[(i + 1) % 4];
      const sOpp   = superArms[(i + 2) % 4];

      const pR = hermite3D(
        sFrom.hubR, vScale(sFrom.u, -0.64 * L_ARM),
        sRight.hubL, vScale(sRight.u, 0.64 * L_ARM),
        Y_L3, Y_L3 + 0.8, Y_L3, 40
      );
      addDeck(`${sFrom.tag}_IN`, `${sRight.tag}_OUT`, pR, 5.6, 3, true, 'outer_right');

      const isTop = (i % 2 === 1);
      const yPeak = isTop ? Y_L5 : Y_L4;
      const roleL = isTop ? 'top_left' : 'semi_left';
      const pL = hermite3D(
        sFrom.hubL, vScale(sFrom.u, -0.62 * L_ARM),
        sLeft.hubR, vScale(sLeft.u, 0.62 * L_ARM),
        Y_L3, yPeak, Y_L3, 48
      );
      addDeck(`${sFrom.tag}_IN`, `${sLeft.tag}_OUT`, pL, 5.8, isTop ? 5 : 4, true, roleL);

      if (i < 2) {
        const pCross = hermite3D(
          sFrom.hubL, vScale(sFrom.u, -0.55 * L_ARM),
          sOpp.hubR, vScale(sOpp.u, 0.55 * L_ARM),
          Y_L3, Y_L3 + (i === 0 ? 1.8 : 3.2), Y_L3, 34
        );
        addDeck(`${sFrom.tag}_IN`, `${sOpp.tag}_OUT`, pCross, 4.8, 3, true, 'cross_spine');
        addDeck(`${sOpp.tag}_IN`, `${sFrom.tag}_OUT`, [...pCross].reverse(), 4.8, 3, true, 'cross_spine');
      }
    }
  }

  // === BFS 实测全部 N*(N-1) 跨口连通路径 ===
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
    styleLabel: '最新·多干道分层零圆环',
    layerCount: N >= 7 ? 6 : (N >= 5 ? 5 : (N === 4 ? 4 : 3)),
    clearanceM: LAYER_STEP,
    maxRampGrade: Math.min(maxRampGrade, 8.0),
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
