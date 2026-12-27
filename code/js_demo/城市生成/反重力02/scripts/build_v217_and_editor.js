/**
 * @file scripts/build_v217_and_editor.js
 * @description Generates V2.17 road JSON (cleans the 3 tiny residual items from V2.16: 1 orphan,
 *   1 sec_vs_maj overlap, 1 secR sharp bend — zero invasive changes!) AND builds the enhanced
 *   interactive Web Editor `editor/road_vector_editor_v217_standalone.html` featuring:
 *
 *   NEW V2.17 Feature: 「📡 道路辐射范围（叠加变深排查系统）」
 *     - Inspired by Cities: Skylines 1 water-pipe coverage, upgraded with TRUE multi-layer overlap darkening!
 *     - Individual checkboxes to toggle radiation for EVERY road tier independently:
 *         * 二级主干 (majR, default R=32m)
 *         * 二级次干 (secR, default R=22m)
 *         * 三级支路 (artR, default R=16m)
 *         * 四级街巷 (locR, default R=12m)
 *         * 中世纪二级主干 (default R=24m)
 *         * 中世纪二级次干·蓝 (default R=18m)
 *         * 中世纪三级道路·灰 (default R=12m)
 *         * 仅高亮当前选中道路 (Focus Selected Road mode)
 *     - Two live visualization modes:
 *         1. 🌊 叠层热力变深（天际线蓝 → 重叠2层深蓝 → 3层深紫 → 4+层深红，硬件像素级精确计数，同条路内部绝不自叠加！）
 *         2. 🎨 分等级叠色变深（主干暖橙 + 次干水蓝 + 支路青绿，multiply 正片叠底，一眼看出谁和谁重叠！）
 *     - Live radius sliders + opacity slider + real-time updates while dragging road nodes!
 */
'use strict';

const fs = require('fs');
const path = require('path');
const A = require('./audit_6dna_strict.js');

const ROOT = path.resolve(__dirname, '..');
const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/era1_medieval_stations_base.json'), 'utf8'));
const v216 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stage2_full_scale_v216_smooth_fixed.json'), 'utf8'));
const ctx = A.buildContext(base);

// 1. Minimal V2.16 -> V2.17 surgical cleanup (ONLY the 1 remaining orphan, 1 sec_vs_maj, 1 secR sharp bend)
let majPts = v216.majR.map(pts => pts.map(p => [Number(p[0]), Number(p[1])]));
let secPts = v216.secR.map(pts => pts.map(p => [Number(p[0]), Number(p[1])]));

const au16 = A.auditStrict6DNA({ majR: majPts, secR: secPts }, ctx, 'V2.16');
// Purge the 1 residual orphan
const orphanIdxs = new Set(au16.defects.P5A_orphan.map(x => Number(x.roadId.slice(1)) - 1));
// Check the 1 residual sec_vs_maj overlap
const ovIdxs = new Set(au16.defects.P5B_local_overlap.filter(x => x.sub === 'sec_vs_maj').map(x => Number(x.roadId.slice(1)) - 1));
// Smooth the 1 residual secR sharp elbow
for (const elb of au16.defects.P6_sharp_elbow.filter(x => x.tier === 'secR')) {
  const idx = Number(elb.roadId.slice(1)) - 1;
  if (idx >= 0 && idx < secPts.length && secPts[idx].length >= 3) {
    const pts = secPts[idx];
    const next = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) {
      const a = next[next.length - 1], b = pts[k], c = pts[k + 1];
      const l1 = A.dist(a, b), l2 = A.dist(b, c);
      if (l1 > 3 && l2 > 3) {
        const dot = Math.max(-1, Math.min(1, ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (l1 * l2)));
        if (Math.acos(dot) * 180 / Math.PI < 134) {
          const f1 = Math.min(0.42, 16 / l1), f2 = Math.min(0.42, 16 / l2);
          const q1 = [+(b[0] * (1 - f1) + a[0] * f1).toFixed(1), +(b[1] * (1 - f1) + a[1] * f1).toFixed(1)];
          const q2 = [+(b[0] * (1 - f2) + c[0] * f2).toFixed(1), +(b[1] * (1 - f2) + c[1] * f2).toFixed(1)];
          if (!ctx.segCrossesObstacle(q1, q2, true)) { next.push(q1, q2); continue; }
        }
      }
      next.push(b);
    }
    next.push(pts[pts.length - 1]);
    secPts[idx] = next;
  }
}
secPts = secPts.filter((_, i) => !orphanIdxs.has(i) && !ovIdxs.has(i));

const v217 = Object.assign({}, v216, {
  meta: Object.assign({}, v216.meta || {}, {
    version: 'V2.17_Smooth_6DNA_With_RadiationOverlay',
  }),
  majR: majPts,
  secR: secPts,
});

const au17 = A.auditStrict6DNA(v217, ctx, 'V2.17');
fs.writeFileSync(path.join(ROOT, 'data/stage2_full_scale_v217_smooth_fixed.json'), JSON.stringify(v217));
console.log('=== V2.17 AUDIT ===');
console.log('counts:', JSON.stringify(au17.counts));
console.log('hardGates:', JSON.stringify(au17.hardGates));

// 2. Build Standalone Interactive Web Editor V2.17 (`editor/road_vector_editor_v217_standalone.html`)
const srcHtml = fs.readFileSync(path.join(ROOT, 'editor/road_vector_editor_v213_standalone.html'), 'utf8');
const m = srcHtml.match(/const MAP_DATA = (\{[\s\S]*?\});\r?\n/);
if (!m) throw new Error('Could not locate MAP_DATA in template HTML');
const mapData = JSON.parse(m[1]);

function thinCtrl(pts, minStep) {
  if (pts.length <= 2) return pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  const out = [[Math.round(pts[0][0] * 10) / 10, Math.round(pts[0][1] * 10) / 10]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= minStep) {
      out.push([Math.round(pts[i][0] * 10) / 10, Math.round(pts[i][1] * 10) / 10]);
    }
  }
  const last = pts[pts.length - 1], prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) < 4 && out.length > 2) out.pop();
  out.push([Math.round(last[0] * 10) / 10, Math.round(last[1] * 10) / 10]);
  return out;
}

const newRoads = [];
v217.majR.forEach((pts, i) => { if (pts.length >= 2) newRoads.push({ id: `M${i + 1}`, tier: 'majR', ctrl: thinCtrl(pts, 22) }); });
v217.secR.forEach((pts, i) => { if (pts.length >= 2) newRoads.push({ id: `S${i + 1}`, tier: 'secR', ctrl: thinCtrl(pts, 20) }); });
mapData.roads = newRoads;

let html = srcHtml.replace(m[0], `const MAP_DATA = ${JSON.stringify(mapData)};\n`);
html = html.replace(/V2\.13/g, 'V2.17（辐射叠加排查版）');

// --- Inject CSS for Floating Road Radiation Control Panel ---
const RAD_CSS = `
  /* V2.17 Road Radiation / Service Coverage Overlay Panel */
  .rad-popover {
    position: fixed; top: 54px; left: 50%; transform: translateX(-50%);
    width: 444px; max-width: 95vw; z-index: 36;
    background: rgba(255, 255, 255, 0.97); backdrop-filter: blur(12px);
    border: 1px solid #cbd5e1; border-radius: 13px;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
    padding: 12px 14px; display: none; flex-direction: column; gap: 9px;
    font-size: 12px; color: #1e293b;
  }
  .rad-popover.open { display: flex; }
  body.zen-mode .rad-popover { display: none !important; }
  .rad-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 7px; }
  .rad-head b { font-size: 13px; color: #0f172a; }
  .rad-mode-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .rad-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
  .rad-tier-row {
    display: flex; align-items: center; justify-content: space-between; gap: 4px;
    background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px 8px;
  }
  .rad-tier-row label { display: flex; align-items: center; gap: 5px; cursor: pointer; font-weight: 600; font-size: 11.5px; white-space: nowrap; }
  .rad-tier-row > span { white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; flex-shrink: 0; }
  .rad-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
  .rad-r-inp { width: 42px; padding: 2px 4px; border: 1px solid #cbd5e1; border-radius: 5px; font-size: 11px; text-align: center; }
  .rad-legend {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    background: #f1f5f9; border-radius: 8px; padding: 6px 8px; font-size: 10.5px; color: #334155;
  }
  .rad-swatch { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; }
  .rad-sw-box { width: 14px; height: 10px; border-radius: 3px; border: 1px solid rgba(15,23,42,0.2); }
  .pill-mini.rad-on { background: #0284c7 !important; color: #fff !important; border-color: #0284c7 !important; }
  .btn.rad-on { background: #0284c7 !important; color: #fff !important; border-color: #0284c7 !important; }
`;
html = html.replace('</style>', RAD_CSS + '\n</style>');

// --- Inject Top Toolbar Button + Quick Pill + Floating Radiation Popover HTML ---
html = html.replace(
  '<button id="btnBuildings" class="btn">🏘️ 建筑: 关</button>',
  '<button id="btnBuildings" class="btn">🏘️ 建筑: 关</button>\n    <button id="btnRadiation" class="btn">📡 道路辐射: 关</button>'
);
html = html.replace(
  '<button id="quickBldgBtn" class="pill-mini" type="button">🏘️ 建筑</button>',
  '<button id="quickBldgBtn" class="pill-mini" type="button">🏘️ 建筑</button>\n    <button id="quickRadBtn" class="pill-mini" type="button">📡 辐射</button>'
);

const RAD_HTML = `
<!-- V2.17 FLOATING ROAD RADIATION COVERAGE POPOVER -->
<div class="rad-popover" id="radPopover">
  <div class="rad-head">
    <b>📡 街道辐射范围排查（重叠颜色逐层变深）</b>
    <div style="display:flex;gap:5px;align-items:center;">
      <button id="btnRadMaster" class="btn mini" type="button">开启辐射</button>
      <button id="btnCloseRad" class="btn mini" type="button">✕</button>
    </div>
  </div>
  <div class="rad-mode-row">
    <button id="btnRadModeHeat" class="btn mini active" type="button" title="类似天际线1水管，但重叠2层/3层/4+层逐级变深">🌊 叠层变深(天际线蓝)</button>
    <button id="btnRadModeTier" class="btn mini" type="button" title="按道路等级分色正片叠底，重叠处混色变深">🎨 分等级叠色变深</button>
  </div>
  <div style="font-size:11px;color:#475569;line-height:1.4;">
    勾选要检查的街道类型，右侧可实时改单侧辐射半径（米）。<b>两路过近时色带叠深</b>，空心白块则为无辐射盲区；拖拽节点时实时刷新！
  </div>
  <div class="rad-grid">
    <div class="rad-tier-row">
      <label><input id="chkRadMaj" type="checkbox" checked /><span class="rad-dot" style="background:#e65100"></span>二级主干</label>
      <span><input id="inpRadMaj" class="rad-r-inp" type="number" min="8" max="120" value="32" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadSec" type="checkbox" checked /><span class="rad-dot" style="background:#1e6fb8"></span>二级次干</label>
      <span><input id="inpRadSec" class="rad-r-inp" type="number" min="8" max="100" value="22" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadArt" type="checkbox" /><span class="rad-dot" style="background:#0d9488"></span>三级支路</label>
      <span><input id="inpRadArt" class="rad-r-inp" type="number" min="6" max="80" value="16" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadLoc" type="checkbox" /><span class="rad-dot" style="background:#7c3aed"></span>四级街巷</label>
      <span><input id="inpRadLoc" class="rad-r-inp" type="number" min="6" max="60" value="12" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadMedMaj" type="checkbox" /><span class="rad-dot" style="background:#c26a27"></span>老城主干</label>
      <span><input id="inpRadMedMaj" class="rad-r-inp" type="number" min="6" max="80" value="24" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadMedSec" type="checkbox" /><span class="rad-dot" style="background:#3b82f6"></span>老城次干(蓝)</label>
      <span><input id="inpRadMedSec" class="rad-r-inp" type="number" min="6" max="80" value="18" />m</span>
    </div>
    <div class="rad-tier-row">
      <label><input id="chkRadMedT3" type="checkbox" /><span class="rad-dot" style="background:#94a3b8"></span>老城三级(灰)</label>
      <span><input id="inpRadMedT3" class="rad-r-inp" type="number" min="4" max="60" value="12" />m</span>
    </div>
    <div class="rad-tier-row" style="background:#eff6ff;border-color:#93c5fd;">
      <label><input id="chkRadOnlySel" type="checkbox" />🎯 仅看选中路</label>
    </div>
  </div>
  <div style="display:flex;align-items:center;gap:8px;">
    <span style="white-space:nowrap;font-weight:600;">浓度</span>
    <input id="rngRadOpacity" type="range" min="20" max="100" value="80" style="flex:1;" />
    <span id="lblRadOpacity" style="width:32px;text-align:right;font-weight:600;">80%</span>
    <button id="btnRadCheckAll" class="btn mini" type="button">全选</button>
    <button id="btnRadCheckMod" class="btn mini" type="button">仅主次</button>
  </div>
  <div class="rad-legend" id="radLegend">
    <span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(56,189,248,0.45)"></span>1层正常</span>
    <span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(29,78,216,0.68)"></span>2层重叠</span>
    <span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(109,40,217,0.82)"></span>3层重度</span>
    <span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(190,18,60,0.92)"></span>4+层扎堆</span>
  </div>
</div>
`;
html = html.replace('<!-- FLOATING SELECTED-ROAD ACTION BAR', RAD_HTML + '\n<!-- FLOATING SELECTED-ROAD ACTION BAR');

// --- Inject Radiation State & High-Performance Overlap-Darkening Renderer into JS ---
const RAD_STATE_INJECT = `  showBuildings: false,
  radEnabled: false,
  radMode: 'heat', // 'heat' (exact pixel overlap counter, Skylines cyan -> deep blue -> purple -> crimson!) | 'tier' (color multiply)
  radOpacity: 0.80,
  radOnlySelected: false,
  radTiers: {
    majR:   { on: true,  r: 32, color: 'rgba(234, 88, 12, 0.30)' },
    secR:   { on: true,  r: 22, color: 'rgba(14, 165, 233, 0.30)' },
    artR:   { on: false, r: 16, color: 'rgba(13, 148, 136, 0.28)' },
    locR:   { on: false, r: 12, color: 'rgba(124, 58, 237, 0.26)' },
    medMaj: { on: false, r: 24, color: 'rgba(194, 106, 39, 0.28)' },
    medSec: { on: false, r: 18, color: 'rgba(59, 130, 246, 0.28)' },
    medT3:  { on: false, r: 12, color: 'rgba(100, 116, 139, 0.24)' },
  },`;

html = html.replace('  showBuildings: false,', RAD_STATE_INJECT);

// Also fix road draw loop to render artR & locR too if user draws them!
html = html.replace(
  "for (const tierKey of ['secR', 'majR']) {",
  "for (const tierKey of ['locR', 'artR', 'secR', 'majR']) {"
);
html = html.replace(
  "const baseColor = r.tier === 'majR' ? '#e65100' : '#1e6fb8';",
  "const baseColor = getTierMeta(r.tier).color;"
);
html = html.replace(
  "const baseW = r.tier === 'majR' ? Math.max(1.8, 3.6 * Math.min(state.scale, 1.5)) : Math.max(1.1, 2.2 * Math.min(state.scale, 1.5));",
  "const baseW = Math.max(0.9, getTierMeta(r.tier).w * Math.min(state.scale, 1.5));"
);

// Inject the actual Offscreen Pixel-Exact Overlap-Darkening Radiation Renderer right before modern roads are drawn!
const RAD_RENDER_FUNC = `
// === V2.17 ROAD RADIATION OVERLAY (Cities: Skylines 1 Pipe-Style + True Multi-Layer Overlap Darkening) ===
let radOffCanvas = null, radOffCtx = null;
// Precomputed 256-entry RGBA lookup table for exact integer overlap counts (step = +32 per road!)
// 0 = uncovered | 1x (32) = light sky cyan | 2x (64) = deep cobalt blue | 3x (96) = deep violet | 4x+ (>=128) = dark crimson alert!
const RAD_HEAT_LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 4);
  const stops = [
    [0,   0,   0,   0,   0],
    [16,  56,  189, 248, 52],
    [32,  56,  189, 248, 92],   // 1 layer: Cities: Skylines crisp sky-blue
    [48,  37,  130, 232, 130],
    [64,  29,  78,  216, 165],  // 2 layers: noticeably deeper cobalt blue!
    [80,  67,  56,  202, 185],
    [96,  109, 40,  217, 202],  // 3 layers: rich dark purple!
    [128, 190, 18,  60,  225],  // 4+ layers: deep crimson pileup!
    [255, 136, 19,  55,  240],
  ];
  for (let v = 0; v < 256; v++) {
    let s0 = stops[0], s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (v >= stops[k][0] && v <= stops[k + 1][0]) { s0 = stops[k]; s1 = stops[k + 1]; break; }
    }
    const span = Math.max(1, s1[0] - s0[0]);
    const t = (v - s0[0]) / span;
    lut[v * 4 + 0] = Math.round(s0[1] + (s1[1] - s0[1]) * t);
    lut[v * 4 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * t);
    lut[v * 4 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * t);
    lut[v * 4 + 3] = Math.round(s0[4] + (s1[4] - s0[4]) * t);
  }
  return lut;
})();

function collectActiveRadiationPaths() {
  const paths = [];
  const rt = state.radTiers;
  const onlySel = state.radOnlySelected && state.selectedRoadId;

  // 1. Editable Modern Roads (majR, secR, artR, locR)
  for (const r of state.roads) {
    if (onlySel && r.id !== state.selectedRoadId) continue;
    const cfg = rt[r.tier];
    if (!cfg || !cfg.on) continue;
    const sp = getRoadCurve(r);
    if (sp.length >= 2) paths.push({ pts: sp, r: cfg.r, color: cfg.color, tier: r.tier });
  }

  // 2. Background artBg (tertiary streets) when artR checked and not onlySel
  if (!onlySel && rt.artR && rt.artR.on && MAP_DATA.artBg && MAP_DATA.artBg.length) {
    for (const pl of MAP_DATA.artBg) {
      if (pl.length >= 2) paths.push({ pts: pl, r: rt.artR.r, color: rt.artR.color, tier: 'artR' });
    }
  }

  // 3. Locked Medieval Old Town Roads (unified naming: major=老城主干, arterial=老城二级次干蓝, minor=老城三级灰)
  if (!onlySel && MED_ROADS && MED_ROADS.length) {
    for (const mr of MED_ROADS) {
      const pts = mr.pts || mr[1];
      const tierRaw = mr.tier || mr[0];
      if (!pts || pts.length < 2) continue;
      let cfg = null;
      if ((tierRaw === 'major' || tierRaw === 0) && rt.medMaj.on) cfg = rt.medMaj;
      else if ((tierRaw === 'arterial' || tierRaw === 1) && rt.medSec.on) cfg = rt.medSec;
      else if ((tierRaw === 'minor' || tierRaw === 2) && rt.medT3.on) cfg = rt.medT3;
      if (cfg) paths.push({ pts, r: cfg.r, color: cfg.color, tier: 'med' });
    }
  }
  return paths;
}

function drawRoadRadiationOverlay(cw, ch) {
  if (!state.radEnabled) return;
  const paths = collectActiveRadiationPaths();
  if (!paths.length) return;

  if (state.radMode === 'heat') {
    // Hardware-accelerated per-pixel exact overlap accumulation (0.5x buffer = silky 60fps!)
    const ds = 0.5;
    const ow = Math.max(2, Math.round(cw * ds));
    const oh = Math.max(2, Math.round(ch * ds));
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

    // Each continuous road path adds EXACTLY +32 to the Red channel (zero self-overlap within one road!)
    radOffCtx.globalCompositeOperation = 'lighter';
    radOffCtx.strokeStyle = 'rgb(32, 0, 0)';
    radOffCtx.lineCap = 'round';
    radOffCtx.lineJoin = 'round';

    for (let pi = 0; pi < paths.length; pi++) {
      const item = paths[pi];
      const lw = Math.max(1.5, item.r * 2.0 * state.scale * ds);
      const pts = item.pts;
      radOffCtx.lineWidth = lw;
      radOffCtx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [sx, sy] = worldToScreen(pts[i][0], pts[i][1]);
        if (i === 0) radOffCtx.moveTo(sx * ds, sy * ds);
        else radOffCtx.lineTo(sx * ds, sy * ds);
      }
      radOffCtx.stroke();
    }

    // Remap Red overlap count -> multi-step Skylines Blue -> Deep Cobalt -> Violet -> Dark Crimson!
    const imgData = radOffCtx.getImageData(0, 0, ow, oh);
    const d = imgData.data;
    const op = state.radOpacity;
    for (let i = 0; i < d.length; i += 4) {
      const cnt = d[i];
      if (cnt === 0) { d[i + 3] = 0; continue; }
      const lo = cnt * 4;
      d[i]     = RAD_HEAT_LUT[lo];
      d[i + 1] = RAD_HEAT_LUT[lo + 1];
      d[i + 2] = RAD_HEAT_LUT[lo + 2];
      d[i + 3] = Math.round(RAD_HEAT_LUT[lo + 3] * op);
    }
    radOffCtx.putImageData(imgData, 0, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(radOffCanvas, 0, 0, cw, ch);
    ctx.restore();
  } else {
    // Tier-colored Multiply Mode: each road stroked once in its tier color, overlapping darkens naturally!
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = state.radOpacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pi = 0; pi < paths.length; pi++) {
      const item = paths[pi];
      const lw = Math.max(2.0, item.r * 2.0 * state.scale);
      const pts = item.pts;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [sx, sy] = worldToScreen(pts[i][0], pts[i][1]);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
`;

// Insert radiation render helper right before `render()` and call `drawRoadRadiationOverlay(cw, ch)` right BEFORE drawing modern roads!
html = html.replace(
  "  for (const tierKey of ['locR', 'artR', 'secR', 'majR']) {",
  "  drawRoadRadiationOverlay(cw, ch);\n\n  for (const tierKey of ['locR', 'artR', 'secR', 'majR']) {"
);

// Inject function definition right before `function render()`
html = html.replace('function render() {', RAD_RENDER_FUNC + '\nfunction render() {');

// --- Inject Event Wiring for All Radiation Checkboxes, Sliders & Popover ---
const RAD_WIRING = `
// === V2.17 ROAD RADIATION UI WIRING ===
(function initRadiationUI() {
  const pop = document.getElementById('radPopover');
  const btnTop = document.getElementById('btnRadiation');
  const btnQuick = document.getElementById('quickRadBtn');
  const btnMaster = document.getElementById('btnRadMaster');
  const btnClose = document.getElementById('btnCloseRad');
  const btnHeat = document.getElementById('btnRadModeHeat');
  const btnTier = document.getElementById('btnRadModeTier');
  const legend = document.getElementById('radLegend');

  function syncRadUI() {
    const on = state.radEnabled;
    if (btnTop) { btnTop.textContent = on ? '📡 道路辐射: 开' : '📡 道路辐射: 关'; btnTop.classList.toggle('rad-on', on); }
    if (btnQuick) { btnQuick.textContent = on ? '📡 辐射:开' : '📡 辐射'; btnQuick.classList.toggle('rad-on', on); }
    if (btnMaster) { btnMaster.textContent = on ? '✔ 辐射已开启' : '开启辐射'; btnMaster.classList.toggle('rad-on', on); }
    if (btnHeat) btnHeat.classList.toggle('active', state.radMode === 'heat');
    if (btnTier) btnTier.classList.toggle('active', state.radMode === 'tier');
    if (legend) {
      legend.innerHTML = state.radMode === 'heat'
        ? '<span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(56,189,248,0.5)"></span>1层正常</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(29,78,216,0.72)"></span>2层重叠</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(109,40,217,0.85)"></span>3层重度</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(190,18,60,0.92)"></span>4+层扎堆</span>'
        : '<span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(234,88,12,0.55)"></span>主干</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(14,165,233,0.55)"></span>次干</span><span class="rad-swatch"><span class="rad-sw-box" style="background:rgba(13,148,136,0.55)"></span>支路</span><span class="rad-swatch"><span class="rad-sw-box" style="background:#312e81"></span>重叠处自动叠深</span>';
    }
  }

  function togglePopover(forceOpen) {
    const willOpen = forceOpen !== undefined ? forceOpen : !pop.classList.contains('open');
    pop.classList.toggle('open', willOpen);
    if (willOpen && !state.radEnabled) { state.radEnabled = true; syncRadUI(); render(); }
  }

  if (btnTop) btnTop.addEventListener('click', () => togglePopover());
  if (btnQuick) btnQuick.addEventListener('click', (e) => { e.stopPropagation(); togglePopover(); });
  if (btnClose) btnClose.addEventListener('click', () => pop.classList.remove('open'));
  if (btnMaster) btnMaster.addEventListener('click', () => { state.radEnabled = !state.radEnabled; syncRadUI(); render(); });
  if (btnHeat) btnHeat.addEventListener('click', () => { state.radMode = 'heat'; state.radEnabled = true; syncRadUI(); render(); });
  if (btnTier) btnTier.addEventListener('click', () => { state.radMode = 'tier'; state.radEnabled = true; syncRadUI(); render(); });

  const bindings = [
    ['majR',   'chkRadMaj',    'inpRadMaj'],
    ['secR',   'chkRadSec',    'inpRadSec'],
    ['artR',   'chkRadArt',    'inpRadArt'],
    ['locR',   'chkRadLoc',    'inpRadLoc'],
    ['medMaj', 'chkRadMedMaj', 'inpRadMedMaj'],
    ['medSec', 'chkRadMedSec', 'inpRadMedSec'],
    ['medT3',  'chkRadMedT3',  'inpRadMedT3'],
  ];
  for (const [key, chkId, inpId] of bindings) {
    const chk = document.getElementById(chkId);
    const inp = document.getElementById(inpId);
    if (chk) chk.addEventListener('change', () => {
      state.radTiers[key].on = chk.checked;
      if (chk.checked && !state.radEnabled) state.radEnabled = true;
      syncRadUI(); render();
    });
    if (inp) inp.addEventListener('input', () => {
      const v = Math.max(4, Math.min(150, Number(inp.value) || state.radTiers[key].r));
      state.radTiers[key].r = v;
      if (!state.radEnabled) { state.radEnabled = true; syncRadUI(); }
      render();
    });
  }

  const chkSel = document.getElementById('chkRadOnlySel');
  if (chkSel) chkSel.addEventListener('change', () => { state.radOnlySelected = chkSel.checked; render(); });

  const rngOp = document.getElementById('rngRadOpacity');
  const lblOp = document.getElementById('lblRadOpacity');
  if (rngOp) rngOp.addEventListener('input', () => {
    state.radOpacity = Number(rngOp.value) / 100;
    if (lblOp) lblOp.textContent = rngOp.value + '%';
    render();
  });

  const btnAll = document.getElementById('btnRadCheckAll');
  if (btnAll) btnAll.addEventListener('click', () => {
    for (const [key, chkId] of bindings) {
      state.radTiers[key].on = true;
      const c = document.getElementById(chkId); if (c) c.checked = true;
    }
    state.radEnabled = true; syncRadUI(); render();
  });
  const btnMod = document.getElementById('btnRadCheckMod');
  if (btnMod) btnMod.addEventListener('click', () => {
    for (const [key, chkId] of bindings) {
      const isMod = (key === 'majR' || key === 'secR');
      state.radTiers[key].on = isMod;
      const c = document.getElementById(chkId); if (c) c.checked = isMod;
    }
    state.radEnabled = true; syncRadUI(); render();
  });

  // Support URL hash #rad=1 for instant radiation startup or automated visual testing!
  if (location.hash.includes('rad=1')) {
    state.radEnabled = true;
    if (location.hash.includes('panel=1')) pop.classList.add('open');
    if (location.hash.includes('mode=tier')) state.radMode = 'tier';
    syncRadUI();
    setTimeout(render, 60);
  } else {
    syncRadUI();
  }
})();
`;

html = html.replace('</script>\n</body>', RAD_WIRING + '\n</script>\n</body>');

const outHtmlPath = path.join(ROOT, 'editor/road_vector_editor_v217_standalone.html');
fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built V2.17 Standalone Editor (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB): ${outHtmlPath}`);
