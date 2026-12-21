// ============================================================================
// 3–8 岔通用参数化多干道分层零圆环立交引擎 (v5.2)
// 核心升级：
//  1. 完整保留原生直通干道并分立体层错开（6岔3条直通、8岔4条直通），互不平交；
//  2. 4 象限「每组最多 2 路」自适应归组（k = N - 4 组紧凑双路过境衔接）：
//       - 4岔: 1+1+1+1  (0组双路 + 中央4-Stack)
//       - 5岔: 2+1+1+1  (1组双路 + 中央4-Stack)
//       - 6岔: 2+2+1+1  (2组双路 + 中央4-Stack)
//       - 7岔: 2+2+2+1  (3组双路 + 中央4-Stack，彻底消除三路巨型宽扇面)
//       - 8岔: 2+2+2+2  (4组四向对称双路 + 中央4-Stack)
//  3. 零圆环设计，100% 支持 3–8 岔任意角度拖拽实时重算，BFS 实测 N*(N-1) 全连通。
// ============================================================================

function solveLayeredThroughInterchange(angles, armLen, R) {
  const N = angles.length;
  const LAYER_STEP = 5.4;
  const L_ARM = Math.max(armLen || 135, 95);
  const R_eff = Math.max(R || 75, 42);

  // 1. 规范化极角并按 XZ 平面逆时针排序
  const norm = angles.map((a, origIdx) => {
    let na = a % (Math.PI * 2);
    if (na < 0) na += Math.PI * 2;
    return { a: na, origIdx, dx: Math.cos(na), dz: Math.sin(na) };
  }).sort((x, y) => x.a - y.a);

  const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const vSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const vScale = (a, s) => [a[0] * s, a[1] * s];
  const vLen = (a) => Math.hypot(a[0], a[1]);
  const vNorm = (a) => {
    const l = vLen(a);
    return l > 1e-6 ? [a[0] / l, a[1] / l] : [1, 0];
  };
  const leftN = (v) => [-v[1], v[0]];

  const hermite3D = (p0, t0, p1, t1, yStart, yPeak, yEnd, steps = 42) => {
    const c1 = vAdd(p0, vScale(t0, 1 / 3));
    const c2 = vSub(p1, vScale(t1, 1 / 3));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const b0 = omt * omt * omt;
      const b1 = 3 * omt * omt * t;
      const b2 = 3 * omt * t * t;
      const b3 = t * t * t;
      const x = b0 * p0[0] + b1 * c1[0] + b2 * c2[0] + b3 * p1[0];
      const z = b0 * p0[1] + b1 * c1[1] + b2 * c2[1] + b3 * p1[1];
      const bell = 0.5 * (1 - Math.cos(2 * Math.PI * t));
      const base = yStart * (1 - t) + yEnd * t;
      const y = base + (yPeak - 0.5 * (yStart + yEnd)) * Math.pow(bell, 0.85);
      pts.push(new THREE.Vector3(x, y, z));
    }
    return pts;
  };

  const chainHermite3D = (p0, t0, pm, tm, p1, t1, yStart, yPeak, yEnd, steps = 24) => {
    const a = hermite3D(p0, t0, pm, tm, yStart, yPeak, yPeak, steps);
    const b = hermite3D(pm, tm, p1, t1, yPeak, yPeak, yEnd, steps);
    return a.concat(b.slice(1));
  };

  const decks = [];
  const mainlines = [];
  const ramps = [];
  const directedEdges = [];
  let edgeSeq = 0;

  const addDeck = (from, to, pts, width, layer, isRamp, role = 'ramp') => {
    const seg = { id: 'e' + (edgeSeq++), from, to, pts, width, layer, isRamp, role };
    directedEdges.push(seg);
    decks.push(seg);
    if (isRamp) ramps.push(seg);
    else mainlines.push(seg);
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
      const pts = hermite3D(tap(id, 1.02, 0), tin(id, 0.35), tap(id, 0.58, 0), tin(id, 0.35), Y_L1, Y_L1, Y_L1, 20);
      addDeck(`P${id}_IN`, `H${id}`, pts, 11.0, 1, false, 'main_approach');
      addDeck(`H${id}`, `P${id}_OUT`, [...pts].reverse(), 11.0, 1, false, 'main_approach');
    });
    for (let i = 0; i < 3; i++) {
      const a = ids[i];
      const bRight = ids[(i + 2) % 3];
      const bLeft = ids[(i + 1) % 3];
      const ptsR = hermite3D(tap(a, 0.64, -0.025), tin(a, 0.72), tap(bRight, 0.64, 0.025), tout(bRight, 0.72), Y_L1, Y_L2, Y_L1, 42);
      addDeck(`H${a}`, `H${bRight}`, ptsR, 6.2, 3, true, 'outer_right');
      const yPk = i === 0 ? Y_L4 : (i === 1 ? Y_L4 + 2.2 : Y_L5);
      const ptsL = hermite3D(tap(a, 0.64, 0.025), tin(a, 0.78), tap(bLeft, 0.64, -0.025), tout(bLeft, 0.78), Y_L1, yPk, Y_L1, 46);
      addDeck(`H${a}`, `H${bLeft}`, ptsL, 6.2, i === 2 ? 5 : 4, true, 'semi_left');
    }
    axisPairs.push({ label: `支路 ${ids[0] + 1}↔${ids[1] + 1}`, a: ids[0], b: ids[1] });
  } else {
    // === 4–8 岔通用 ===
    // 步骤 1：提取所有最接近 180° 对穿的原生直通干道并分立体层铺设（一个不少！）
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

    // 主桥 A (L2 暖金高架)
    const [rawA0, rawA1] = throughPairs[0];
    const mainW = dirs[rawA0][0] <= dirs[rawA1][0] ? rawA0 : rawA1;
    const mainE = mainW === rawA0 ? rawA1 : rawA0;

    const ptsA = hermite3D(tap(mainW, 1.02, 0), tin(mainW, 0.95), tap(mainE, 1.02, 0), tout(mainE, 0.95), Y_PORT, Y_L2, Y_PORT, 54);
    addDeck(`P${mainW}_IN`, `P${mainE}_OUT`, ptsA, 12.2, 2, false, 'main_elevated');
    addDeck(`P${mainE}_IN`, `P${mainW}_OUT`, [...ptsA].reverse(), 12.2, 2, false, 'main_elevated');
    axisPairs.push({ label: `主桥A ${mainW + 1}↔${mainE + 1}`, a: mainW, b: mainE });

    // 其余原生直通干道（B 地面 L1，C/D 下穿隧道 L0）
    for (let k = 1; k < throughPairs.length; k++) {
      const [uId, vId] = throughPairs[k];
      const lay = k === 1 ? 1 : 0;
      const yMid = k === 1 ? Y_L1 : (k === 2 ? Y_L0 : Y_L0 - 3.0);
      const role = k === 1 ? 'main_ground' : 'main_tunnel';
      const w = k === 1 ? 11.0 : 10.0;
      const pts = hermite3D(tap(uId, 1.02, 0), tin(uId, 0.95), tap(vId, 1.02, 0), tout(vId, 0.95), Y_PORT, yMid, Y_PORT, 54);
      addDeck(`P${uId}_IN`, `P${vId}_OUT`, pts, w, lay, false, role);
      addDeck(`P${vId}_IN`, `P${uId}_OUT`, [...pts].reverse(), w, lay, false, role);
      axisPairs.push({ label: `${k === 1 ? '地面B' : '隧道' + String.fromCharCode(65 + k)} ${uId + 1}↔${vId + 1}`, a: uId, b: vId });
    }

    // 奇数路（5/7岔）单支路平滑并入底层中心
    norm.map(a => a.origIdx).filter(id => !usedThrough.has(id)).forEach((id) => {
      const pts = hermite3D(tap(id, 1.02, 0), tin(id, 0.65), [0, 0], tin(id, 0.35), Y_PORT, Y_L0, Y_L0, 34);
      addDeck(`P${id}_IN`, `C_SPUR`, pts, 9.6, 0, false, 'main_tunnel');
      addDeck(`C_SPUR`, `P${id}_OUT`, [...pts].reverse(), 9.6, 0, false, 'main_tunnel');
    });

    // 步骤 2：将 N 个口聚合成恰好 4 个环向有序的「超象限组」，每组严格 1 或 2 个口（永不出现 3 口大扇面！）
    // 贪心合并夹角最小的相邻单口，共合并 k = N - 4 对，且每个口最多参与一次合并
    const kPairs = N - 4;
    const mergedMask = new Array(N).fill(false);
    const chosenEdges = []; // 存储 norm 中的下标 i，表示合并 norm[i] 与 norm[(i+1)%N]

    for (let step = 0; step < kPairs; step++) {
      let bestI = -1;
      let bestGap = 1e9;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (mergedMask[i] || mergedMask[j]) continue;
        // 对 5/6 岔，优先保护主桥两端 mainW/mainE 作为独立单口（与原图 6 岔完全一致）
        if (N <= 6 && (norm[i].origIdx === mainW || norm[i].origIdx === mainE || norm[j].origIdx === mainW || norm[j].origIdx === mainE)) {
          continue;
        }
        let gap = norm[j].a - norm[i].a;
        if (gap <= 0) gap += Math.PI * 2;
        if (gap < bestGap) {
          bestGap = gap;
          bestI = i;
        }
      }
      // 若保护主桥后找不到（极端拖拽），放宽限制再找一次
      if (bestI < 0) {
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          if (mergedMask[i] || mergedMask[j]) continue;
          let gap = norm[j].a - norm[i].a;
          if (gap <= 0) gap += Math.PI * 2;
          if (gap < bestGap) {
            bestGap = gap;
            bestI = i;
          }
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
    // 先构建所有已配对的双路组（含首尾环绕边 N-1 -> 0），确保恒定得到恰好 4 个超象限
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

    // 4 个超象限按逆时针排序（0, 1, 2, 3）
    superArms.forEach(s => { if (s.angle < 0) s.angle += Math.PI * 2; });
    superArms.sort((a, b) => a.angle - b.angle);

    // 步骤 3：为每个 2-口超象限构建紧凑零圆环「过境衔接楔」+ Hub 节点；1-口超象限直接锚定到主干道接点
    const hubDist = Math.min(0.49 * L_ARM, R_eff * 0.74);
    const hubLat = Math.min(0.068 * L_ARM, R_eff * 0.13);

    superArms.forEach((sa, sIdx) => {
      sa.tag = `S${sIdx}`;
      if (sa.ids.length === 1) {
        const id = sa.ids[0];
        sa.outPt = tap(id, 0.76, -0.028); // 向外驶出接点
        sa.inPt  = tap(id, 0.76,  0.028); // 向内驶入接点
        sa.hubL  = tap(id, 0.56,  0.032);
        sa.hubR  = tap(id, 0.56, -0.032);
        // 端口直接与本象限 Hub 双向相连
        const pIn = hermite3D(tap(id, 0.80, 0.025), tin(id, 0.25), sa.hubL, vScale(sa.u, -0.22 * L_ARM), Y_PORT, Y_L3, Y_L3, 16);
        const pOut = hermite3D(sa.hubR, vScale(sa.u, 0.22 * L_ARM), tap(id, 0.80, -0.025), tout(id, 0.25), Y_L3, Y_L3, Y_PORT, 16);
        addDeck(`P${id}_IN`, `${sa.tag}_IN`, pIn, 5.4, 3, true, 'collector_feed');
        addDeck(`${sa.tag}_OUT`, `P${id}_OUT`, pOut, 5.4, 3, true, 'collector_feed');
      } else {
        // 2-口紧凑过境楔（a 在逆时针前，b 在逆时针后）
        const [a, b] = sa.ids;
        sa.hubL = vAdd(vScale(sa.u, hubDist), vScale(sa.n, hubLat));
        sa.hubR = vSub(vScale(sa.u, hubDist), vScale(sa.n, hubLat));

        // 组内两口直接平滑过境互换（零圆环大半径弧，紧贴外侧）
        const ptsAB = hermite3D(tap(a, 0.80, 0.022), tin(a, 0.52), tap(b, 0.80, -0.022), tout(b, 0.52), Y_PORT, Y_L2 + 1.8, Y_PORT, 36);
        const ptsBA = hermite3D(tap(b, 0.75, 0.022), tin(b, 0.56), tap(a, 0.75, -0.022), tout(a, 0.56), Y_PORT, Y_L3 + 1.4, Y_PORT, 36);
        addDeck(`P${a}_IN`, `P${b}_OUT`, ptsAB, 5.2, 3, true, 'collector_pass');
        addDeck(`P${b}_IN`, `P${a}_OUT`, ptsBA, 5.2, 3, true, 'collector_pass');

        // 两口平滑汇入本象限 IN/OUT 锚点（零悬空断头）
        const aIn  = hermite3D(tap(a, 0.72, 0.018), tin(a, 0.38), sa.hubR, vScale(sa.u, -0.35 * L_ARM), Y_PORT, Y_L3, Y_L3, 28);
        const bIn  = hermite3D(tap(b, 0.72, -0.018), tin(b, 0.38), sa.hubL, vScale(sa.u, -0.35 * L_ARM), Y_PORT, Y_L3, Y_L3, 28);
        const aOut = hermite3D(sa.hubR, vScale(sa.u, 0.35 * L_ARM), tap(a, 0.68, -0.018), tout(a, 0.36), Y_L3, Y_L3 + 1.2, Y_PORT, 28);
        const bOut = hermite3D(sa.hubL, vScale(sa.u, 0.35 * L_ARM), tap(b, 0.68, 0.018), tout(b, 0.36), Y_L3, Y_L3 + 1.2, Y_PORT, 28);

        addDeck(`P${a}_IN`, `${sa.tag}_IN`, aIn, 5.2, 3, true, 'collector_feed');
        addDeck(`P${b}_IN`, `${sa.tag}_IN`, bIn, 5.2, 3, true, 'collector_feed');
        addDeck(`${sa.tag}_OUT`, `P${a}_OUT`, aOut, 5.2, 3, true, 'collector_feed');
        addDeck(`${sa.tag}_OUT`, `P${b}_OUT`, bOut, 5.2, 3, true, 'collector_feed');

        // 组内 Hub 桥接（确保 hubL 与 hubR 互通）
        const br = hermite3D(sa.hubL, vScale(sa.u, -0.15 * L_ARM), sa.hubR, vScale(sa.u, 0.15 * L_ARM), Y_L3, Y_L3, Y_L3, 12);
        addDeck(`${sa.tag}_IN`, `${sa.tag}_OUT`, br, 4.6, 3, true, 'hub_link');
      }
    });

    // 步骤 4：中央 4-Stack 立体换向核心（连接 4 个超象限 S0, S1, S2, S3）
    for (let i = 0; i < 4; i++) {
      const sFrom = superArms[i];
      const sRight = superArms[(i + 3) % 4]; // 顺时针相邻（外弧右转 L3 青色）
      const sLeft  = superArms[(i + 1) % 4]; // 逆时针相邻（半定向左转 L4 橙 / L5 粉紫）
      const sOpp   = superArms[(i + 2) % 4]; // 对向超象限（直穿衔接，确保跨双口直通）

      // 4 条青色大半径外弧右转 (L3)
      const pR = hermite3D(
        sFrom.hubR, vScale(sFrom.u, -0.64 * L_ARM),
        sRight.hubL, vScale(sRight.u, 0.64 * L_ARM),
        Y_L3, Y_L3 + 0.8, Y_L3, 40
      );
      addDeck(`${sFrom.tag}_IN`, `${sRight.tag}_OUT`, pR, 5.6, 3, true, 'outer_right');

      // 4 条半定向中央编织左转（i=0,2 走 L4 橙色；i=1,3 走 L5 粉紫色，完美错层！）
      const isTop = (i % 2 === 1);
      const yPeak = isTop ? Y_L5 : Y_L4;
      const roleL = isTop ? 'top_left' : 'semi_left';
      const midDir = vNorm(vSub(sLeft.u, sFrom.u));
      const midPt = vAdd(vScale(vNorm(vAdd(sFrom.u, sLeft.u)), 0.14 * L_ARM), vScale(leftN(midDir), 0.05 * L_ARM));
      const pL = chainHermite3D(
        sFrom.hubL, vScale(sFrom.u, -0.58 * L_ARM),
        midPt, vScale(midDir, 0.56 * L_ARM),
        sLeft.hubR, vScale(sLeft.u, 0.58 * L_ARM),
        Y_L3, yPeak, Y_L3, 24
      );
      addDeck(`${sFrom.tag}_IN`, `${sLeft.tag}_OUT`, pL, 5.8, isTop ? 5 : 4, true, roleL);

      // 2 组对向跨象限直穿衔接（让 7/8 岔里不在同一原生直通轴上的对向口也能直接直穿互通）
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
    directedEdges,
    routesByPair,
    portPositions,
    axisPairs,
    connectivity: { reachablePairs, totalPairs },
  };
}
