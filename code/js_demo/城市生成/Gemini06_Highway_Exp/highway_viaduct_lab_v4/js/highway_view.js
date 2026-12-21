'use strict';

// ============================================================================
// TOPIC 1 ADAPTER & 2D CANVAS RENDERER
// Renders 100% REAL Gemini06_CrossEra_Exp V4.6.1 (#2026 inland_hills) city shape
// + Level-1 highways ONLY from the Top 3 GitHub macro highway ports.
// ============================================================================

function solveHighwayAlgo() {
  const world = hwState.world;
  const opts = {
    demoPenalty: hwState.demoPenalty,
    bridgeCost: hwState.bridgeCost,
    filletRadius: hwState.filletRadius,
  };

  // Step 1: Solve Resource Freight Railway first (independent routing; 1 Large Hub + 7 Small Stations)
  if (typeof runResourceRailBCB3DHA === 'function') {
    hwState.railResult = (typeof runRailAlgoById === 'function' ? runRailAlgoById(hwState.railAlgo || 'bcb3dha', world, {
      tunnelPenalty: hwState.railTunnelPenalty || 35.0,
      tensorWeight: typeof hwState.railTensorWeight === 'number' ? hwState.railTensorWeight : 0.16,
    }) : runResourceRailBCB3DHA(world));
    if (typeof document !== 'undefined') {
      const rk = hwState.railResult.kpis;
      const elR = document.getElementById('statRailKpi');
      if (elR) {
        elR.textContent = `${rk.connectedTowns}/${rk.totalTowns}全通 · ${rk.totalRouteKm}km(净${rk.uniqueCorridorKm}km) · 坡≤${rk.maxGradePct}% · 隧${rk.tunnelKm}km`;
      }
    }
  }

  // Step 2: Bake rail/station non-overlap mask (keeps each mode independent, only prevents overlap!)
  if (hwState.preventOverlap !== false && hwState.railResult && typeof buildRailExclusionRaster === 'function') {
    const ex = buildRailExclusionRaster(world, hwState.railResult);
    world.railExclusionRaster = ex.exclusionCost;
  } else {
    world.railExclusionRaster = null;
  }

  // Step 3: Solve selected Highway algorithm (Beneš / Physarum / Gabriel)
  let out;
  if (hwState.algo === 'benes') out = runBenesPort(world, opts);
  else if (hwState.algo === 'physarum') out = runPhysarumPort(world, opts);
  else out = runGabrielPort(world, opts);

  // Level-1 highways ONLY (secondary/minor roads stripped — handled by user's own tensor field)
  const corridors = (out.corridors || []).filter(c => c.major !== false);
  const congestedUrban = out.congestedUrban || [];
  const costBase = out.costBase;
  const ics = [];

  let totalLenM = 0;
  let coreViolations = 0;

  for (const c of corridors) {
    let acc = 0;
    for (let i = 1; i < c.smooth.length; i++) {
      const d = dist2(c.smooth[i - 1], c.smooth[i]);
      totalLenM += d;
      acc += d;
      if (world.sampleMed(c.smooth[i].x, c.smooth[i].y) > 0.45) coreViolations++;
      if (acc >= 950 && i < c.smooth.length - 1 && ics.length < 28) {
        acc = 0;
        const pt = c.smooth[i];
        if (!world.sampleWater(pt.x, pt.y)) {
          ics.push({ x: pt.x, y: pt.y, kind: 'IC' });
        }
      }
    }
  }

  // Detect JCT interchanges where 3+ corridors meet at shared endpoints (graph-based algos)
  const epClusters = [];
  for (const c of corridors) {
    if (!c.smooth || c.smooth.length < 2) continue;
    for (const pt of [c.smooth[0], c.smooth[c.smooth.length - 1]]) {
      let hit = epClusters.find(cl => dist2(cl, pt) < 120);
      if (hit) hit.deg++;
      else epClusters.push({ x: pt.x, y: pt.y, deg: 1 });
    }
  }
  for (const cl of epClusters) {
    if (cl.deg >= 3 && !world.sampleWater(cl.x, cl.y) && !ics.some(ic => dist2(ic, cl) < 320) && ics.length < 36) {
      ics.push({ x: cl.x, y: cl.y, kind: 'JCT' });
    }
  }

  // Detect JCT interchanges where two major corridors cross/meet
  const majors = corridors.slice(0, 28);
  for (let i = 0; i < majors.length; i++) {
    for (let j = i + 1; j < majors.length; j++) {
      const aPts = majors[i].smooth, bPts = majors[j].smooth;
      for (let a = 1; a < aPts.length - 1; a += 2) {
        for (let b = 1; b < bPts.length - 1; b += 2) {
          if (dist2(aPts[a], bPts[b]) < 130) {
            if (!ics.some(ic => dist2(ic, aPts[a]) < 320) && ics.length < 36) {
              ics.push({ x: aPts[a].x, y: aPts[a].y, kind: 'JCT' });
            }
          }
        }
      }
    }
  }

  // Step 4: Mutual Non-Overlap Geometry Guard & Overpass Audit (0 station overlap, 0 pier conflict)
  if (typeof enforceHighwayRailNonOverlap === 'function' && hwState.railResult) {
    hwState.overlapAudit = enforceHighwayRailNonOverlap(world, corridors, hwState.railResult, ics, {
      enforce: hwState.preventOverlap !== false,
    });
  } else {
    hwState.overlapAudit = null;
  }

  // Elevation profile along longest major corridor + Laplacian max-grade smoothing (<= 4.5%)
  let mainCor = corridors[0];
  let bestLen = 0;
  for (const c of corridors) {
    let l = 0;
    for (let i = 1; i < c.smooth.length; i++) l += dist2(c.smooth[i - 1], c.smooth[i]);
    if (l > bestLen) { bestLen = l; mainCor = c; }
  }

  const rawElev = [];
  const smoothElev = [];
  let maxGradePct = 0;
  if (mainCor && mainCor.smooth.length >= 2) {
    const pts = mainCor.smooth;
    const sampleN = 64;
    const cumD = [0];
    for (let i = 1; i < pts.length; i++) cumD.push(cumD[i - 1] + dist2(pts[i - 1], pts[i]));
    const tot = cumD[cumD.length - 1] || 1;
    const stepM = tot / (sampleN - 1);

    for (let s = 0; s < sampleN; s++) {
      const target = (s / (sampleN - 1)) * tot;
      let k = 0;
      while (k < cumD.length - 2 && cumD[k + 1] < target) k++;
      const frac = (target - cumD[k]) / Math.max(1e-4, cumD[k + 1] - cumD[k]);
      const wx = lerp(pts[k].x, pts[k + 1].x, frac);
      const wy = lerp(pts[k].y, pts[k + 1].y, frac);
      const e = Math.max(6, world.sampleElev(wx, wy));
      rawElev.push(e);
      smoothElev.push(e);
    }

    const maxDelta = stepM * 0.045;
    for (let pass = 0; pass < 36; pass++) {
      for (let i = 1; i < sampleN - 1; i++) {
        smoothElev[i] = smoothElev[i] * 0.4 + (smoothElev[i - 1] + smoothElev[i + 1]) * 0.3;
      }
      for (let i = 1; i < sampleN; i++) {
        const d = smoothElev[i] - smoothElev[i - 1];
        if (Math.abs(d) > maxDelta) {
          const mid = (smoothElev[i] + smoothElev[i - 1]) * 0.5;
          smoothElev[i - 1] = mid - Math.sign(d) * maxDelta * 0.49;
          smoothElev[i] = mid + Math.sign(d) * maxDelta * 0.49;
        }
      }
    }
    for (let i = 1; i < sampleN; i++) {
      const g = (Math.abs(smoothElev[i] - smoothElev[i - 1]) / Math.max(1, stepM)) * 100;
      if (g > maxGradePct) maxGradePct = g;
    }
  }

  hwState.result = { corridors, congestedUrban, costBase, ics, rawElev, smoothElev, maxGradePct, totalLenM };

  const names = {
    benes: '1. Beneš 拥堵分流 (richardyantas) · 真实 V4.6.1 城区',
    physarum: '2. Physarum 东京黏菌管网 (Tero 2010) · 真实 V4.6.1 城区',
    gabriel: '3. Gabriel 图 + RNG (C4RL05/pcg-ts) · 真实 V4.6.1 城区',
  };
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('hwOverlayTitle', `${names[hwState.algo] || hwState.algo} · Seed #${hwState.seed}`);
  setTxt('statHwLen', `${(totalLenM / 1000).toFixed(1)} km`);
  setTxt('statHwIC', `${ics.length} 座`);
  setTxt('statHwGrade', `${maxGradePct.toFixed(1)}%`);
  setTxt('statHwCore', `${coreViolations} 节点`);
  setTxt('gradeBadge', `最大纵坡 ${maxGradePct.toFixed(1)}% (≤4.5% 限坡)`);
  if (hwState.overlapAudit) {
    const oa = hwState.overlapAudit;
    const statusTag = (oa.stationOverlaps === 0 && oa.icConflicts === 0 && oa.parallelOverlapM < 80) ? '✓ 零重叠' : '⚠ 有冲突';
    setTxt('statOverlapKpi', `${statusTag} · 压站${oa.stationOverlaps} · 立交冲突${oa.icConflicts} · 压轨${oa.parallelOverlapM}m · 上跨桥${oa.overpassCount}座`);
  }
}

function resizeHwCanvas() {
  if (!hwCanvas || !profCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = hwCanvas.parentElement.getBoundingClientRect();
  hwCanvas.width = Math.max(300, Math.floor(r.width * dpr));
  hwCanvas.height = Math.max(240, Math.floor(r.height * dpr));
  hwCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pr = profCanvas.parentElement.getBoundingClientRect();
  profCanvas.width = Math.max(200, Math.floor(pr.width * dpr));
  profCanvas.height = Math.max(40, Math.floor((pr.height - 20) * dpr));
  profCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// Cache the static real V4.6.1 base map onto an offscreen canvas for 60fps interaction
let cachedBaseMap = null;
let cachedBaseSeed = null;

function ensureBaseMapCanvas(world) {
  if (cachedBaseMap && cachedBaseSeed === world.seed) return cachedBaseMap;
  const N = world.gridN;
  const off = document.createElement('canvas');
  off.width = N;
  off.height = N;
  const octx = off.getContext('2d');
  const img = octx.createImageData(N, N);
  const d = img.data;

  for (let i = 0; i < N * N; i++) {
    // Base warm parchment land (matches Gemini06 V4.6.1 aesthetic)
    let r = 240, g = 235, b = 222;

    // Subtle elevation shading + mountain ridges
    const mtn = world.mtnGrid[i] / 255;
    if (mtn > 0.05) {
      r = Math.round(lerp(r, 204, mtn * 0.85));
      g = Math.round(lerp(g, 195, mtn * 0.85));
      b = Math.round(lerp(b, 174, mtn * 0.85));
    }

    // Real modern urban outward growth footprint (slate-blue/grey)
    const modD = world.modGrid[i] / 255;
    if (modD > 0.08) {
      const a = Math.min(0.88, 0.25 + modD * 0.65);
      r = Math.round(lerp(r, 76, a));
      g = Math.round(lerp(g, 92, a));
      b = Math.round(lerp(b, 114, a));
    }

    // Real industrial campuses (industrial yellow)
    const indD = world.indGrid[i] / 255;
    if (indD > 0.1) {
      const aInd = Math.min(0.92, 0.55 + indD * 0.40);
      r = Math.round(lerp(r, 234, aInd));
      g = Math.round(lerp(g, 186, aInd));
      b = Math.round(lerp(b, 48, aInd));
    }

    // Real medieval old town core (warm terracotta orange-brown, matches V4.6.1!)
    const medD = world.medGrid[i] / 255;
    if (medD > 0.08) {
      const a = Math.min(0.95, 0.35 + medD * 0.65);
      r = Math.round(lerp(r, 184, a));
      g = Math.round(lerp(g, 92, a));
      b = Math.round(lerp(b, 58, a));
    }

    // Real lakes (crisp pale sky-blue)
    if (world.waterGrid[i]) {
      r = 178; g = 210; b = 226;
    }

    const p = i * 4;
    d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  cachedBaseMap = off;
  cachedBaseSeed = world.seed;
  return off;
}

function drawHwScene() {
  if (!hwCtx || !hwState.world || !hwState.result) return;
  const world = hwState.world;
  const res = hwState.result;
  const W = hwCanvas.clientWidth;
  const H = hwCanvas.clientHeight;
  const pad = 20;
  const span = Math.min(W, H) - pad * 2;
  const ox = (W - span) * 0.5;
  const oy = (H - span) * 0.5;

  const toScreen = (p) => ({
    x: ox + ((p.x / world.halfM) * 0.5 + 0.5) * span,
    y: oy + ((p.y / world.halfM) * 0.5 + 0.5) * span,
  });

  // Outer canvas background
  hwCtx.fillStyle = '#0f172a';
  hwCtx.fillRect(0, 0, W, H);

  // 1. Draw real Gemini06 V4.6.1 terrain + lakes + medieval core + modern footprint
  const baseCanvas = ensureBaseMapCanvas(world);
  hwCtx.save();
  hwCtx.imageSmoothingEnabled = true;
  hwCtx.drawImage(baseCanvas, ox, oy, span, span);
  hwCtx.restore();

  // Optional cost heatmap overlay
  if (hwState.showHeatmap && res.costBase) {
    const N = world.gridN;
    const cellW = span / N;
    for (let gy = 0; gy < N; gy++) {
      for (let gx = 0; gx < N; gx++) {
        const c = res.costBase[gy * N + gx];
        if (c > 1.8) {
          const alpha = clamp((c - 1.5) / 14, 0, 0.52);
          hwCtx.fillStyle = `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
          hwCtx.fillRect(ox + gx * cellW, oy + gy * cellW, cellW + 0.5, cellW + 0.5);
        }
      }
    }
  }

  // 2. Subtle backdrop of real V4.6.1 modern major roads (for spatial orientation)
  if (world.modRoads && world.modRoads.length) {
    hwCtx.save();
    hwCtx.strokeStyle = 'rgba(30, 58, 138, 0.22)';
    hwCtx.lineWidth = 1.1;
    hwCtx.beginPath();
    for (const flat of world.modRoads) {
      if (flat.length < 4) continue;
      const p0 = toScreen({ x: flat[0], y: flat[1] });
      hwCtx.moveTo(p0.x, p0.y);
      for (let i = 2; i < flat.length; i += 2) {
        const pt = toScreen({ x: flat[i], y: flat[i + 1] });
        hwCtx.lineTo(pt.x, pt.y);
      }
    }
    hwCtx.stroke();
    hwCtx.restore();
  }

  // 3. Congested medieval core markers (Beneš events.js)
  if (res.congestedUrban && res.congestedUrban.length) {
    hwCtx.save();
    hwCtx.strokeStyle = 'rgba(220, 38, 38, 0.65)';
    hwCtx.lineWidth = 2.0;
    for (const s of res.congestedUrban) {
      const a = toScreen(s.a), b = toScreen(s.b);
      hwCtx.beginPath();
      hwCtx.moveTo(a.x, a.y);
      hwCtx.lineTo(b.x, b.y);
      hwCtx.stroke();
    }
    hwCtx.restore();
  }

  // 4. Raw A*/Graph trace (dashed white-amber)
  if (hwState.showRawTrace) {
    hwCtx.save();
    hwCtx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    hwCtx.lineWidth = 1.1;
    hwCtx.setLineDash([4, 4]);
    for (const c of res.corridors) {
      if (!c.raw || c.raw.length < 2) continue;
      hwCtx.beginPath();
      const p0 = toScreen(c.raw[0]);
      hwCtx.moveTo(p0.x, p0.y);
      for (let i = 1; i < c.raw.length; i++) {
        const pt = toScreen(c.raw[i]);
        hwCtx.lineTo(pt.x, pt.y);
      }
      hwCtx.stroke();
    }
    hwCtx.restore();
  }

  // 5. Level-1 Highways ONLY (animated progressive reveal, crisp orange-gold deck + dark casing)
  const drawCorridorPath = (pts, frac) => {
    if (!pts || pts.length < 2) return;
    const maxIdx = Math.max(1, Math.floor((pts.length - 1) * clamp(frac, 0.02, 1)));
    hwCtx.beginPath();
    const p0 = toScreen(pts[0]);
    hwCtx.moveTo(p0.x, p0.y);
    for (let i = 1; i <= maxIdx; i++) {
      const pt = toScreen(pts[i]);
      hwCtx.lineTo(pt.x, pt.y);
    }
    hwCtx.stroke();
  };

  hwCtx.save();
  hwCtx.lineCap = 'round';
  hwCtx.lineJoin = 'round';
  // Outer dark casing
  hwCtx.strokeStyle = '#1e293b';
  hwCtx.lineWidth = 6.2;
  if (hwState.showHighway !== false) { for (const c of res.corridors) drawCorridorPath(c.smooth, hwState.animT); }
  // Inner vibrant highway amber-orange deck
  hwCtx.strokeStyle = '#f59e0b';
  hwCtx.lineWidth = 3.6;
  if (hwState.showHighway !== false) { for (const c of res.corridors) drawCorridorPath(c.smooth, hwState.animT); }
  // Subtle center median line
  hwCtx.strokeStyle = '#fef3c7';
  hwCtx.lineWidth = 0.8;
  hwCtx.setLineDash([6, 6]);
  if (hwState.showHighway !== false) { for (const c of res.corridors) drawCorridorPath(c.smooth, hwState.animT); }
  hwCtx.restore();

  // 6. Interchanges (IC / JCT)
  if (hwState.showHighway !== false && hwState.showIC && hwState.animT > 0.7) {
    hwCtx.save();
    for (const ic of res.ics) {
      const p = toScreen(ic);
      hwCtx.beginPath();
      hwCtx.arc(p.x, p.y, ic.kind === 'JCT' ? 6.0 : 4.2, 0, Math.PI * 2);
      hwCtx.fillStyle = ic.kind === 'JCT' ? '#ef4444' : '#ffffff';
      hwCtx.fill();
      hwCtx.lineWidth = 2;
      hwCtx.strokeStyle = '#1e293b';
      hwCtx.stroke();
    }
    hwCtx.restore();
  }

  // 6.5 Resource Freight Railway Overlay (1 Large Central Hub + 7 Small Stations)
  if (hwState.showRail && hwState.railResult) {
    const rail = hwState.railResult;
    const scaleM = span / (2 * world.halfM);
    hwCtx.save();
    for (const line of rail.lines) {
      if (!line.connected || !line.points || line.points.length < 2) continue;
      const isHeavy = line.category === 'heavy_resource';
      const col = isHeavy ? '#f97316' : '#65a30d';
      hwCtx.lineCap = 'round';
      hwCtx.lineJoin = 'round';
      // Ballast casing
      hwCtx.beginPath();
      line.points.forEach((pt, idx) => {
        const p = toScreen(pt);
        if (idx === 0) hwCtx.moveTo(p.x, p.y); else hwCtx.lineTo(p.x, p.y);
      });
      hwCtx.strokeStyle = '#0f172a';
      hwCtx.lineWidth = 4.6;
      hwCtx.stroke();
      // Main rail line
      hwCtx.strokeStyle = col;
      hwCtx.lineWidth = 2.4;
      hwCtx.stroke();
      // Sleeper ticks
      hwCtx.setLineDash([2.5, 4.5]);
      hwCtx.strokeStyle = '#fef3c7';
      hwCtx.lineWidth = 1.0;
      hwCtx.stroke();
      hwCtx.setLineDash([]);
    }
    // Large Central Hub (6-track seam station)
    const hub = rail.centralHub;
    const hp = toScreen(hub);
    hwCtx.save();
    hwCtx.translate(hp.x, hp.y);
    hwCtx.rotate(hub.angle);
    const hL = Math.max(18, hub.lengthM * scaleM), hW = Math.max(8, hub.widthM * scaleM);
    hwCtx.fillStyle = '#7f1d1d';
    hwCtx.strokeStyle = '#fbbf24';
    hwCtx.lineWidth = 2;
    hwCtx.fillRect(-hL / 2, -hW / 2, hL, hW);
    hwCtx.strokeRect(-hL / 2, -hW / 2, hL, hW);
    hwCtx.restore();
    // 7 Small Stations
    for (const st of rail.townStations) {
      const sp = toScreen(st);
      hwCtx.save();
      hwCtx.translate(sp.x, sp.y);
      hwCtx.rotate(st.angle);
      const sL = Math.max(10, st.lengthM * scaleM), sW = Math.max(4.5, st.widthM * scaleM);
      hwCtx.fillStyle = st.category === 'heavy_resource' ? '#0284c7' : '#65a30d';
      hwCtx.strokeStyle = '#ffffff';
      hwCtx.lineWidth = 1.2;
      hwCtx.fillRect(-sL / 2, -sW / 2, sL, sW);
      hwCtx.strokeRect(-sL / 2, -sW / 2, sL, sW);
      hwCtx.restore();
    }
    // Optional subtle safety envelope around stations when non-overlap is active
    if (hwState.preventOverlap !== false) {
      hwCtx.save();
      hwCtx.setLineDash([3, 3]);
      hwCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      hwCtx.lineWidth = 1.0;
      const allSt = [hub, ...rail.townStations];
      for (const st of allSt) {
        const sp = toScreen(st);
        hwCtx.save();
        hwCtx.translate(sp.x, sp.y);
        hwCtx.rotate(st.angle);
        const eL = Math.max(14, (st.lengthM + 64) * scaleM);
        const eW = Math.max(9, (st.widthM + 56) * scaleM);
        hwCtx.strokeRect(-eL / 2, -eW / 2, eL, eW);
        hwCtx.restore();
      }
      hwCtx.restore();
    }
    hwCtx.restore();
  }

  // 6.6 Grade-Separated Highway-over-Rail Overpasses (+9.0m clearance, pier-clear)
  if (hwState.showHighway !== false && hwState.showRail && hwState.overlapAudit && hwState.overlapAudit.crossings.length) {
    hwCtx.save();
    for (const cr of hwState.overlapAudit.crossings) {
      const cp = toScreen(cr);
      const ang = Math.atan2(cr.ty, cr.tx);
      hwCtx.save();
      hwCtx.translate(cp.x, cp.y);
      hwCtx.rotate(ang);
      if (hwState.preventOverlap !== false) {
        // Crisp elevated highway overpass deck spanning cleanly over the rail
        hwCtx.fillStyle = '#0f172a';
        hwCtx.fillRect(-10, -4.5, 20, 9);
        hwCtx.fillStyle = '#fbbf24';
        hwCtx.fillRect(-9, -2.8, 18, 5.6);
        hwCtx.strokeStyle = '#38bdf8';
        hwCtx.lineWidth = 1.4;
        hwCtx.beginPath();
        hwCtx.moveTo(-10, -4.5); hwCtx.lineTo(10, -4.5);
        hwCtx.moveTo(-10, 4.5); hwCtx.lineTo(10, 4.5);
        hwCtx.stroke();
      } else {
        // Uncoupled mode: highlight unprotected crossing in red ring
        hwCtx.beginPath();
        hwCtx.arc(0, 0, 6.5, 0, Math.PI * 2);
        hwCtx.strokeStyle = '#ef4444';
        hwCtx.lineWidth = 2;
        hwCtx.stroke();
      }
      hwCtx.restore();
    }
    hwCtx.restore();
  }

  // 7. Labels for real districts, 4 real industrial campuses, and 6 border gates
  hwCtx.save();
  hwCtx.font = 'bold 10px system-ui, -apple-system, sans-serif';
  hwCtx.textAlign = 'center';
  hwCtx.textBaseline = 'middle';

  for (const d of world.districts) {
    const p = toScreen(d);
    const label = d.name;
    const tw = hwCtx.measureText(label).width + 8;
    hwCtx.fillStyle = d.role === 'industrial' ? 'rgba(30, 41, 59, 0.82)' : 'rgba(15, 23, 42, 0.72)';
    hwCtx.fillRect(p.x - tw * 0.5, p.y - 8, tw, 16);
    hwCtx.fillStyle = d.role === 'core' ? '#fca5a5' : (d.role === 'industrial' ? '#e2e8f0' : '#bae6fd');
    hwCtx.fillText(label, p.x, p.y);
  }

  for (const g of world.borderGates) {
    const p = toScreen(g);
    hwCtx.beginPath();
    hwCtx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    hwCtx.fillStyle = '#0f172a';
    hwCtx.fill();
    hwCtx.strokeStyle = '#fbbf24';
    hwCtx.lineWidth = 1.8;
    hwCtx.stroke();
    hwCtx.fillStyle = '#0f172a';
    hwCtx.fillText(g.name, p.x, p.y - 12);
  }
  hwCtx.restore();

  // Map border frame
  hwCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  hwCtx.lineWidth = 1.5;
  hwCtx.strokeRect(ox, oy, span, span);

  drawElevProfile();
}

function drawElevProfile() {
  if (!profCtx || !hwState.result) return;
  const res = hwState.result;
  const W = profCanvas.clientWidth;
  const H = profCanvas.clientHeight;
  profCtx.clearRect(0, 0, W, H);
  profCtx.fillStyle = '#0f172a';
  profCtx.fillRect(0, 0, W, H);

  const raw = res.rawElev || [];
  const smooth = res.smoothElev || [];
  if (raw.length < 2) return;

  let lo = Infinity, hi = -Infinity;
  for (const v of raw) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (const v of smooth) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const spanV = Math.max(20, hi - lo + 12);

  const toXY = (i, v) => ({
    x: 8 + (i / (raw.length - 1)) * (W - 16),
    y: H - 6 - ((v - (lo - 4)) / spanV) * (H - 14),
  });

  // Raw terrain profile
  profCtx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  profCtx.lineWidth = 1.2;
  profCtx.beginPath();
  for (let i = 0; i < raw.length; i++) {
    const p = toXY(i, raw[i]);
    if (i === 0) profCtx.moveTo(p.x, p.y); else profCtx.lineTo(p.x, p.y);
  }
  profCtx.stroke();

  // Smoothed highway grade profile
  profCtx.strokeStyle = '#f59e0b';
  profCtx.lineWidth = 2.0;
  profCtx.beginPath();
  for (let i = 0; i < smooth.length; i++) {
    const p = toXY(i, smooth[i]);
    if (i === 0) profCtx.moveTo(p.x, p.y); else profCtx.lineTo(p.x, p.y);
  }
  profCtx.stroke();
}

function rebuildHighway(animate) {
  hwState.world = buildCityWorld(hwState.seed);
  solveHighwayAlgo();
  if (hwState.animRaf) cancelAnimationFrame(hwState.animRaf);
  if (animate) {
    hwState.animT = 0.05;
    const step = () => {
      hwState.animT = Math.min(1, hwState.animT + 0.055);
      drawHwScene();
      if (hwState.animT < 1) hwState.animRaf = requestAnimationFrame(step);
    };
    hwState.animRaf = requestAnimationFrame(step);
  } else {
    hwState.animT = 1;
    drawHwScene();
  }
}

function startHwAnim() {
  if (hwState.animRaf) cancelAnimationFrame(hwState.animRaf);
  hwState.animT = 0.05;
  const tick = () => {
    hwState.animT = Math.min(1.0, hwState.animT + 0.045);
    drawHwScene();
    if (hwState.animT < 1.0) hwState.animRaf = requestAnimationFrame(tick);
    else hwState.animRaf = 0;
  };
  hwState.animRaf = requestAnimationFrame(tick);
}

// Bind Topic 1 Events
if (typeof document !== 'undefined') {
  document.querySelectorAll('.hw-algo-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hwState.algo = btn.dataset.algo;
      document.querySelectorAll('.hw-algo-btn').forEach(b => {
        b.classList.toggle('algo-card-active', b === btn);
        b.classList.toggle('algo-card-idle', b !== btn);
      });
      if (typeof syncQuickHwPills === 'function') syncQuickHwPills();
      solveHighwayAlgo();
      startHwAnim();
    });
  });

  const bindRange = (id, valId, fmt, setter) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      setter(v);
      const vEl = document.getElementById(valId);
      if (vEl) vEl.textContent = fmt(v);
      solveHighwayAlgo();
      drawHwScene();
    });
  };
  bindRange('slDemo', 'valDemo', v => v.toFixed(1) + '×', v => { hwState.demoPenalty = v; });
  bindRange('slBridge', 'valBridge', v => v.toFixed(1) + '×', v => { hwState.bridgeCost = v; });
  bindRange('slFillet', 'valFillet', v => Math.round(v) + 'm', v => { hwState.filletRadius = v; });

  const bindChk = (id, setter) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', (e) => { setter(e.target.checked); drawHwScene(); });
  };
  bindChk('chkHeatmap', v => { hwState.showHeatmap = v; });
  bindChk('chkRawTrace', v => { hwState.showRawTrace = v; });
  bindChk('chkShowIC', v => { hwState.showIC = v; });
  bindChk('chkShowRail', v => { hwState.showRail = v; });
  bindChk('chkShowHighway', v => { hwState.showHighway = v; });
  const elOverlap = document.getElementById('chkPreventOverlap');
  if (elOverlap) {
    elOverlap.addEventListener('change', (e) => {
      hwState.preventOverlap = e.target.checked;
      solveHighwayAlgo();
      drawHwScene();
    });
  }

  const syncRailBtns = () => {
    document.querySelectorAll('.rail-algo-btn').forEach(b => {
      const on = b.dataset.ralgo === hwState.railAlgo;
      b.classList.toggle('algo-card-active', on);
      b.classList.toggle('algo-card-idle', !on);
    });
    document.querySelectorAll('.q-rail-btn').forEach(b => {
      const on = b.dataset.qralgo === hwState.railAlgo;
      b.className = on
        ? 'q-rail-btn px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-600 text-white shrink-0 cursor-pointer'
        : 'q-rail-btn px-2 py-0.5 rounded text-[11px] font-semibold text-slate-300 hover:bg-slate-800 shrink-0 cursor-pointer';
    });
  };
  document.querySelectorAll('.rail-algo-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hwState.railAlgo = btn.dataset.ralgo;
      syncRailBtns();
      solveHighwayAlgo();
      drawHwScene();
    });
  });
  document.querySelectorAll('.q-rail-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hwState.railAlgo = btn.dataset.qralgo;
      syncRailBtns();
      solveHighwayAlgo();
      drawHwScene();
    });
  });

  const btnReplay = document.getElementById('btnHwReplay');
  if (btnReplay) btnReplay.addEventListener('click', () => startHwAnim());

  const btnSeed = document.getElementById('btnHwSeed');
  if (btnSeed) btnSeed.addEventListener('click', () => {
    hwState.seed = Math.floor(1000 + Math.random() * 8999);
    hwState.world = buildCityWorld(hwState.seed);
    solveHighwayAlgo();
    startHwAnim();
  });

  window.addEventListener('resize', () => {
    resizeHwCanvas();
    drawHwScene();
  });
}
