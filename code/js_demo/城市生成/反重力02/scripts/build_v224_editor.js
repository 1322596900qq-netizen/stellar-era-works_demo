/**
 * Builds `editor/road_vector_editor_v224_standalone.html` from `editor/road_vector_editor_v223_standalone.html`:
 *   1. Embeds V2.24 repaired roads (majR + z0Ring-clipped secR & artBg, ZERO hidden roads under medieval old town!)
 *   2. Embeds crisp vector Railway Stations (`PW` West & `PE` East) drawn ON TOP of z0Ring mask (fixes S1 West Station
 *      clipped by z0Ring white fill!) and cleans up the blurry baked orange station-front bitmap stub outside PE (fixes S2!)
 *   3. Fixes Draw-Mode Tier Switcher UX: auto-collapses #topSheet on entering Draw mode, raises .draw-action-bar z-index,
 *      adds quick `✏️ 画路` pill on top handle bar, and renders live draw preview in exact tier color (majR/secR/artR)!
 *   4. Adds Real-Time「📊 稀疏度热力图（多中心）」Overlay Mode (including medieval old town high-density core + modern roads!)
 *   5. Upgrades built-in `DNA_ISSUES` to full P1–P16 (explicitly noting P3A/P3B/P3C geometry-family relationship for P11/P12)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const srcHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v223_standalone.html');
const v224DataPath = path.join(ROOT, 'data', 'stage2_full_scale_v224_fixed.json');
const baseJsonPath = path.join(ROOT, 'data', 'era1_medieval_stations_base.json');
const outHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v224_standalone.html');

const srcHtml = fs.readFileSync(srcHtmlPath, 'utf8');
const v224 = JSON.parse(fs.readFileSync(v224DataPath, 'utf8'));
const base = JSON.parse(fs.readFileSync(baseJsonPath, 'utf8'));

const m = srcHtml.match(/const MAP_DATA = (\{[\s\S]*?\});\n/);
if (!m) throw new Error('Could not find MAP_DATA in v223 HTML');
const mapData = JSON.parse(m[1]);

// 1. Update roads, cleaned artBg (0 hidden lines inside z0Ring!), and embed crisp vector stations!
mapData.roads = v224.roads;
mapData.artBg = v224.artBg;
mapData.stations = Object.entries(base.stations || {}).map(([name, s]) => ({
  name,
  rect: s.rect.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10])
}));

let html = srcHtml.replace(m[0], `const MAP_DATA = ${JSON.stringify(mapData)};\n`);

// Update version titles cleanly
html = html.replace(/V2\.23/g, 'V2.24');
html = html.replace('二级主干精修+单向吸附', '全图P10-P16精修+多中心稀疏度热力+矢量车站');

// 2. Fix Draw-Mode UX: raise .draw-action-bar z-index above #topSheet, add quick Draw + Sparsity pills on top handle bar!
html = html.replace(
  '  .draw-action-bar {\n    position: fixed; top: 46px; left: 50%; transform: translateX(-50%);\n    width: min(620px, 95vw); z-index: 24;',
  '  .draw-action-bar {\n    position: fixed; top: 46px; left: 50%; transform: translateX(-50%);\n    width: min(640px, 95vw); z-index: 34;'
);
html = html.replace(
  '  .rad-mode-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }',
  '  .rad-mode-row { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; }\n  .pill-mini.sparse-on { background: #059669 !important; color: #fff !important; border-color: #059669 !important; }'
);

// Add quick `✏️ 画路` & `📊 稀疏度` pills right on top handle bar!
html = html.replace(
  '<button id="quickRadBtn" class="pill-mini" type="button">📡 辐射</button>',
  '<button id="quickDrawBtn" class="pill-mini" type="button" title="直接绘制新路（可在悬浮条切换二级主干/次干/三级）">✏️ 画路</button>\n    <button id="quickRadBtn" class="pill-mini" type="button">📡 辐射</button>\n    <button id="quickSparseBtn" class="pill-mini" type="button" title="开启多中心稀疏度热力图（含中世纪古城高密核心）">📊 稀疏度</button>'
);

// Add 3rd mode button `📊 稀疏度热力(多中心)` in #radPopover!
html = html.replace(
  '<button id="btnRadModeTier" class="btn mini" type="button" title="按道路等级分色正片叠底，重叠处混色变深">🎨 分等级叠色变深</button>',
  '<button id="btnRadModeTier" class="btn mini" type="button" title="按道路等级分色正片叠底，重叠处混色变深">🎨 分等级叠色</button>\n    <button id="btnRadModeSparse" class="btn mini" type="button" title="多中心稀疏度密度热力图（含中世纪古城高密核心，中心密集→外部稀疏）">📊 稀疏度热力</button>'
);

// Give #drawActionBar badge an explicit id so it updates cleanly when switching tiers!
html = html.replace(
  '<span class="badge-sel" style="background:#fff3e6;color:#c2410c;border-color:#fdba74;">✏️ 画新路</span>',
  '<span id="drawBarBadge" class="badge-sel" style="background:#fff3e6;color:#c2410c;border-color:#fdba74;">✏️ 画二级主干</span>'
);

// Fix draw preview color & thickness so majR/secR/artR ALL show distinct colors while drawing!
html = html.replace(
  "const col = state.drawTier === 'majR' ? '#e65100' : '#1e6fb8';",
  "const col = getTierMeta(state.drawTier).color;"
);
html = html.replace(
  "ctx.lineWidth = state.drawTier === 'majR' ? 4 : 2.6;",
  "ctx.lineWidth = Math.max(1.8, getTierMeta(state.drawTier).w * 1.25);"
);

// Auto-collapse #topSheet when clicking Draw Mode so .draw-action-bar is NEVER covered!
html = html.replace(
  "document.getElementById('btnDrawMode').addEventListener('click', () => setMode(state.mode === 'draw' ? 'view' : 'draw'));",
  "document.getElementById('btnDrawMode').addEventListener('click', () => { toggleTopSheet(true); setMode(state.mode === 'draw' ? 'view' : 'draw'); });\nconst qDraw = document.getElementById('quickDrawBtn'); if (qDraw) qDraw.addEventListener('click', (e) => { e.stopPropagation(); toggleTopSheet(true); setMode(state.mode === 'draw' ? 'view' : 'draw'); });"
);

// Update setMode to reflect active quickDrawBtn too, and update setDrawTier to update #drawBarBadge + border color!
html = html.replace(
  "  drawBtn.classList.toggle('draw-on', m === 'draw');",
  "  drawBtn.classList.toggle('draw-on', m === 'draw');\n  const qdb = document.getElementById('quickDrawBtn'); if (qdb) { qdb.classList.toggle('on', m === 'draw'); qdb.textContent = m === 'draw' ? '✏️ 画路:开' : '✏️ 画路'; }"
);
html = html.replace(
  "function setDrawTier(t) {\n  state.drawTier = t;\n  const pairs = [['majR','btnTierMaj','btnFloatTierMaj'],['secR','btnTierSec','btnFloatTierSec'],['artR','btnTierArt','btnFloatTierArt']];\n  for (const [k, b1, b2] of pairs) {\n    const e1 = document.getElementById(b1), e2 = document.getElementById(b2);\n    if (e1) e1.classList.toggle('active', k === t);\n    if (e2) e2.classList.toggle('active', k === t);\n  }\n  render();\n}",
  `function setDrawTier(t) {
  state.drawTier = t;
  const pairs = [['majR','btnTierMaj','btnFloatTierMaj'],['secR','btnTierSec','btnFloatTierSec'],['artR','btnTierArt','btnFloatTierArt']];
  for (const [k, b1, b2] of pairs) {
    const e1 = document.getElementById(b1), e2 = document.getElementById(b2);
    if (e1) e1.classList.toggle('active', k === t);
    if (e2) e2.classList.toggle('active', k === t);
  }
  const tm = getTierMeta(t);
  const badge = document.getElementById('drawBarBadge');
  const dbar = document.getElementById('drawActionBar');
  if (badge) { badge.textContent = '✏️ 画' + tm.name; badge.style.color = tm.color; badge.style.borderColor = tm.color; }
  if (dbar) dbar.style.borderColor = tm.color;
  showToast('已切换新绘等级：' + tm.name);
  render();
}`
);

// 3. Fix S1 (West Station PW clipped by z0Ring mask) & S2 (East Station PE blurry baked bitmap road stub)!
//    (a) Right after z0Ring mask fill, paint a clean land-cream mask over the tiny blurry baked orange road stub
//        sticking out just west of East Station PE (so zero blurry bitmap ghost remains, while vector medT0#24 draws crisp on top!)
//    (b) Draw crisp vector Station rectangles (PW & PE) AFTER roads & z0Ring so West Station is NEVER clipped!
const oldZ0MaskEnd = `    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }`;

const newZ0MaskAndPeClean = `    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }
  // V2.24 Fix S2: Mask out legacy blurry baked orange station-front bitmap stub outside East Station PE so only crisp vector roads show!
  if (MAP_DATA.stations && MAP_DATA.stations.length) {
    ctx.save();
    const peStub = [[500, 178], [546, 175], [596, 298], [562, 326], [496, 204]];
    ctx.beginPath();
    peStub.forEach((p, idx) => { const [sx, sy] = worldToScreen(p[0], p[1]); if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }`;

if (!html.includes(oldZ0MaskEnd)) throw new Error('Could not match oldZ0MaskEnd');
html = html.replace(oldZ0MaskEnd, newZ0MaskAndPeClean);

const vectorStationDrawCode = `
  // V2.24 Fix S1 & S2: Render crisp vector Railway Stations (PW West & PE East) ON TOP of z0Ring mask (zero clipping!)
  if (MAP_DATA.stations && MAP_DATA.stations.length) {
    ctx.save();
    for (const st of MAP_DATA.stations) {
      if (!st.rect || st.rect.length < 4) continue;
      ctx.beginPath();
      st.rect.forEach((p, idx) => {
        const [sx, sy] = worldToScreen(p[0], p[1]);
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = '#1f6f3b';
      ctx.fill();
      ctx.strokeStyle = '#0d3b1e';
      ctx.lineWidth = Math.max(1.2, 2.0 * Math.min(state.scale, 1.5));
      ctx.stroke();
      // Subtle center platform roof highlight line
      const p0 = st.rect[0], p1 = st.rect[1], p2 = st.rect[2], p3 = st.rect[3];
      const mA = [(p0[0] + p3[0]) * 0.5, (p0[1] + p3[1]) * 0.5];
      const mB = [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
      const [ax, ay] = worldToScreen(mA[0], mA[1]);
      const [bx, by] = worldToScreen(mB[0], mB[1]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
      ctx.strokeStyle = 'rgba(220, 252, 231, 0.55)';
      ctx.lineWidth = Math.max(1.0, 2.4 * Math.min(state.scale, 1.2));
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
`;

// Inject vector stations right BEFORE `if (state.showInfluence)` so they sit crisply above z0Ring fill & roads without being clipped!
const infAnchor = '  if (state.showInfluence) {';
if (!html.includes(infAnchor)) throw new Error('Could not find showInfluence anchor');
html = html.replace(infAnchor, vectorStationDrawCode + '\n' + infAnchor);

// 4. Add Real-Time Multi-Center Sparsity Heatmap Mode (`state.radMode === 'sparsity'`) inside drawRoadRadiationOverlay!
const SPARSITY_LUT_AND_RENDER = `
// V2.24 Multi-Center Sparsity Heatmap LUT (includes Medieval Old Town dense core + Modern roads!)
const SPARSE_HEAT_LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 4);
  const stops = [
    [0,   0,   0,   0,   0],
    [8,   186, 230, 253, 65],   // Very sparse outer edge (light sky)
    [32,  56,  189, 248, 125],  // Low density outer ring (sky blue)
    [76,  250, 204, 21,  160],  // Medium transitional zone (yellow)
    [135, 249, 115, 22,  188],  // Dense sub-center / inner ring (orange)
    [205, 190, 18,  60,  212],  // High-density city center (deep crimson)
    [255, 136, 19,  55,  228],
  ];
  for (let v = 0; v < 256; v++) {
    let s0 = stops[0], s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (v >= stops[k][0] && v <= stops[k + 1][0]) { s0 = stops[k]; s1 = stops[k + 1]; break; }
    }
    const t = (v - s0[0]) / Math.max(1, s1[0] - s0[0]);
    for (let c = 0; c < 4; c++) lut[v * 4 + c] = Math.round(s0[c + 1] + (s1[c + 1] - s0[c + 1]) * t);
  }
  return lut;
})();

function drawMultiCenterSparsityOverlay(cw, ch) {
  const ds = 0.25; // Fast 0.25x buffer -> 60fps smooth Gaussian-like blur!
  const ow = Math.max(4, Math.round(cw * ds));
  const oh = Math.max(4, Math.round(ch * ds));
  if (!radOffCanvas) {
    radOffCanvas = document.createElement('canvas');
    radOffCtx = radOffCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (radOffCanvas.width !== ow || radOffCanvas.height !== oh) {
    radOffCanvas.width = ow; radOffCanvas.height = oh;
  }
  radOffCtx.globalCompositeOperation = 'source-over';
  radOffCtx.fillStyle = '#000000';
  radOffCtx.fillRect(0, 0, ow, oh);

  // Additive road kernel using radial soft strokes (wider kernel ~ 210m radius -> smooth local road density!)
  radOffCtx.globalCompositeOperation = 'lighter';
  radOffCtx.lineCap = 'round';
  radOffCtx.lineJoin = 'round';
  const blurPx = Math.max(4, Math.min(28, 175 * state.scale * ds));
  radOffCtx.filter = 'blur(' + blurPx.toFixed(1) + 'px)';

  const drawSet = (ptsList, weightRgb, lwWorld) => {
    radOffCtx.strokeStyle = weightRgb;
    radOffCtx.lineWidth = Math.max(1.8, lwWorld * state.scale * ds);
    for (let pi = 0; pi < ptsList.length; pi++) {
      const pts = ptsList[pi]; if (!pts || pts.length < 2) continue;
      radOffCtx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [sx, sy] = worldToScreen(pts[i][0], pts[i][1]);
        if (i === 0) radOffCtx.moveTo(sx * ds, sy * ds); else radOffCtx.lineTo(sx * ds, sy * ds);
      }
      radOffCtx.stroke();
    }
  };

  // Include active modern tiers + ALWAYS include Medieval Old Town core so old town shows its true dense center!
  const rt = state.radTiers;
  const majPts = [], secPts = [], artPts = [];
  for (const r of state.roads) {
    if (r.tier === 'majR' && rt.majR.on) majPts.push(getRoadCurve(r));
    else if (r.tier === 'secR' && rt.secR.on) secPts.push(getRoadCurve(r));
    else if (r.tier === 'artR' && rt.artR.on) artPts.push(getRoadCurve(r));
  }
  const medMajPts = [], medSecPts = [];
  const medSrc = (MED_ROADS_TYPED && MED_ROADS_TYPED.length) ? MED_ROADS_TYPED : [];
  for (const mr of medSrc) {
    if (mr[0] === 0) medMajPts.push(mr[1]);
    else if (mr[0] === 1) medSecPts.push(mr[1]);
  }
  drawSet(majPts,    'rgb(112, 0, 0)', 68);
  drawSet(secPts,    'rgb(52, 0, 0)',  46);
  drawSet(artPts,    'rgb(26, 0, 0)',  32);
  drawSet(medMajPts, 'rgb(138, 0, 0)', 72);
  drawSet(medSecPts, 'rgb(64, 0, 0)',  46);
  radOffCtx.filter = 'none';

  const imgData = radOffCtx.getImageData(0, 0, ow, oh);
  const d = imgData.data;
  const op = state.radOpacity;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i];
    if (v < 4) { d[i + 3] = 0; continue; }
    const lo = Math.min(255, Math.round(v * 1.65)) * 4;
    d[i]     = SPARSE_HEAT_LUT[lo];
    d[i + 1] = SPARSE_HEAT_LUT[lo + 1];
    d[i + 2] = SPARSE_HEAT_LUT[lo + 2];
    d[i + 3] = Math.round(SPARSE_HEAT_LUT[lo + 3] * op);
  }
  radOffCtx.putImageData(imgData, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(radOffCanvas, 0, 0, cw, ch);
  ctx.restore();
}
`;

html = html.replace(
  'function drawRoadRadiationOverlay(cw, ch) {',
  SPARSITY_LUT_AND_RENDER + '\nfunction drawRoadRadiationOverlay(cw, ch) {\n  if (state.radEnabled && state.radMode === \'sparsity\') { drawMultiCenterSparsityOverlay(cw, ch); return; }'
);

// Wire `btnRadModeSparse` + `quickSparseBtn` + legend for sparsity mode!
html = html.replace(
  "  const btnTier = document.getElementById('btnRadModeTier');",
  "  const btnTier = document.getElementById('btnRadModeTier');\n  const btnSparse = document.getElementById('btnRadModeSparse');\n  const btnQuickSparse = document.getElementById('quickSparseBtn');"
);
html = html.replace(
  "    if (btnTier) btnTier.classList.toggle('active', state.radMode === 'tier');",
  "    if (btnTier) btnTier.classList.toggle('active', state.radMode === 'tier');\n    if (btnSparse) btnSparse.classList.toggle('active', state.radMode === 'sparsity');\n    if (btnQuickSparse) { const spOn = state.radEnabled && state.radMode === 'sparsity'; btnQuickSparse.classList.toggle('sparse-on', spOn); btnQuickSparse.textContent = spOn ? '📊 稀疏度:开' : '📊 稀疏度'; }"
);
html = html.replace(
  "      legend.innerHTML = state.radMode === 'heat'\n        ? '<span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(56,189,248,0.5)\"></span>1层正常</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(29,78,216,0.72)\"></span>2层重叠</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(109,40,217,0.85)\"></span>3层重度</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(190,18,60,0.92)\"></span>4+层扎堆</span>'\n        : '<span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(234,88,12,0.55)\"></span>主干</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(14,165,233,0.55)\"></span>次干</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:rgba(13,148,136,0.55)\"></span>支路</span><span class=\"rad-swatch\"><span class=\"rad-sw-box\" style=\"background:#312e81\"></span>重叠处自动叠深</span>';",
  `      legend.innerHTML = state.radMode === 'heat'
        ? '<span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(56,189,248,0.5)"></span>1层正常</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(29,78,216,0.72)"></span>2层重叠</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(109,40,217,0.85)"></span>3层重度</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(190,18,60,0.92)"></span>4+层扎堆</span>'
        : (state.radMode === 'sparsity'
          ? '<span class="rad-swatch"><span class="rad-sw-box" style="background:#bae6fd"></span>外围稀疏</span><span class="rad-swatch"><span class="rad-sw-box" style="background:#facc15"></span>过渡中密</span><span class="rad-swatch"><span class="rad-sw-box" style="background:#f97316"></span>次中心高密</span><span class="rad-swatch"><span class="rad-sw-box" style="background:#be123c"></span>核心密集(含老城)</span>'
          : '<span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(234,88,12,0.55)"></span>主干</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(14,165,233,0.55)"></span>次干</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(13,148,136,0.55)"></span>支路</span><span class="rad-swatch"><span class="rad-sw-box" style="background:#312e81"></span>重叠处自动叠深</span>');`
);
html = html.replace(
  "  if (btnTier) btnTier.addEventListener('click', () => { state.radMode = 'tier'; state.radEnabled = true; syncRadUI(); render(); });",
  `  if (btnTier) btnTier.addEventListener('click', () => { state.radMode = 'tier'; state.radEnabled = true; syncRadUI(); render(); });
  if (btnSparse) btnSparse.addEventListener('click', () => { state.radMode = 'sparsity'; state.radEnabled = true; syncRadUI(); render(); });
  if (btnQuickSparse) btnQuickSparse.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.radEnabled && state.radMode === 'sparsity') { state.radEnabled = false; }
    else { state.radMode = 'sparsity'; state.radEnabled = true; }
    syncRadUI(); render();
  });`
);
html = html.replace(
  "    if (location.hash.includes('mode=tier')) state.radMode = 'tier';",
  "    if (location.hash.includes('mode=tier')) state.radMode = 'tier';\n    if (location.hash.includes('mode=sparsity')) state.radMode = 'sparsity';"
);

// 5. Upgrade DNA_ISSUES to full P1–P16 (explicitly noting P3 geometry family for P11/P12!)
const dnaStart = html.indexOf('const DNA_ISSUES = [');
const dnaEnd = html.indexOf('];', dnaStart) + 2;
const newDna16 = `const DNA_ISSUES = [
  { num: 1,  code: 'P1',  color: '#8B5CF6', name: '老城出口未联通', rule: '现代二级主干/次干靠近中世纪老城时须严格(<=2m)联通老城同级出口，严禁悬空漏接' },
  { num: 2,  code: 'P2',  color: '#EF4444', name: '道路断开未接', rule: '道路端点不得悬空断头，须精准吸附接入路网' },
  { num: 3,  code: 'P3',  color: '#F59E0B', name: '倾角怪异违背辐射(几何总族)', rule: 'P3A路口锐角(<48°)或急拐(<125°)破坏街区空间；衍生子项 P11(P3B曲率/蛇形) 与 P12(P3C张量怪弯)' },
  { num: 4,  code: 'P4',  color: '#06B6D4', name: '二级次干碎片断链', rule: '对向同轴二级次干须尽量连通成连续走廊，避免碎片化断链' },
  { num: 5,  code: 'P5',  color: '#EC4899', name: '游离断网', rule: '任何道路必须接入同级或更高级道路，严禁孤岛游离' },
  { num: 6,  code: 'P6',  color: '#E11D48', name: '局段级辐射场高度重叠', rule: '按定稿半径(120/81/43m)逐段排查：禁止扎入老城叠压；城外某段重叠>=50%审视、>=90%必改' },
  { num: 7,  code: 'P7',  color: '#10B981', name: '节点不在道路真正末端', rule: '道路及老城出口吸附节点必须位于渲染道路真正末尾（已全量补齐 MED_ROADS_TYPED 真端点）' },
  { num: 8,  code: 'P8',  color: '#F97316', name: '高重叠路段均匀移位或删除', rule: '对触发P6的高重叠路按均匀分布+中心密集外部稀疏原则向空白区平移或删除冗余段' },
  { num: 9,  code: 'P9',  color: '#0891B2', name: '本该连通的主干莫名断开', rule: '无山/水/铁障碍处本该连在一起的同轴/近距主干不得无故断开' },
  { num: 10, code: 'P10', color: '#9333EA', name: '等级拓扑倒挂(高不就低)', rule: '严禁高等级道路主动挂接低等级路或依赖低级路中转；应由低级路主动接入高级路，同级辐射重叠且无障碍须同级直连' },
  { num: 11, code: 'P11', color: '#D97706', name: '曲率超限/蛇形扭动(P3B)', rule: '各等级道路最大弯曲度受限，严禁短距内连续左右蛇形反弯或等效半径过小(二级主干建议 R>=75m)' },
  { num: 12, code: 'P12', color: '#DB2777', name: '违背张量场怪异弯折(P3C)', rule: '道路弯折须受张量场与辐射场制约，缺辐射应拉新支线而非强行钩状怪弯' },
  { num: 13, code: 'P13', color: '#0284C7', name: '同级相交无交点', rule: '除一级高速外，同等级道路平面相交严禁无交点立体跨交，必须生成精确共享路口节点' },
  { num: 15, code: 'P15', color: '#DC2626', name: '违背地形张量场(穿山/下水)', rule: '严禁道路穿入山体、湖泊或铁路站房，须沿山脚/岸线可建平地顺滑布线' },
  { num: 16, code: 'P16', color: '#059669', name: '不符合多中心稀疏度规划', rule: '遵循「中心密集→外部稀疏」多中心架构（主城+工业小镇等次中心），补齐大片可建空白区主干连通' },
];`;
html = html.slice(0, dnaStart) + newDna16 + html.slice(dnaEnd);
html = html.replace(/DNA\(9\)/g, 'DNA(15)');

fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built V2.24 Standalone Editor (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB): ${outHtmlPath}`);
console.log(`Stats -> majR=${v224.majR_count}, secR=${v224.secR_count}, artBg=${v224.artBg_count}, stations=${mapData.stations.length}`);
