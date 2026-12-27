/**
 * Builds a clean, standalone interactive HTML visualizer for V2.22 Secondary-Arterial (majR ONLY) P1–P9 inspection.
 * Strictly read-only inspection tool: user can toggle each P1–P9 issue category, toggle R=120m radiation heatmap,
 * toggle road ID labels, and click ANY issue in the sidebar to zoom straight onto it!
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const v222Html = fs.readFileSync(path.join(ROOT, 'editor', 'road_vector_editor_v222.html'), 'utf8');
const auditData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'audit_majr_p1_p9_v222.json'), 'utf8'));

const mapMatch = v222Html.match(/const MAP_DATA = (\{[\s\S]*?\});\n/);
const imgMatch = v222Html.match(/const BASE_IMG_SRC = ("data:image\/png;base64,[^"]+");/);
if (!mapMatch || !imgMatch) throw new Error('Could not extract MAP_DATA or BASE_IMG_SRC from v222.html');

const fullMd = JSON.parse(mapMatch[1]);
// Keep only majR + medieval + rails + z0Ring for super-fast, crystal-clear majR inspection!
const slimMd = {
  half: fullMd.half,
  z0Ring: fullMd.z0Ring,
  exits: fullMd.exits,
  rails: fullMd.rails,
  medRoadsTyped: fullMd.medRoadsTyped,
  roads: fullMd.roads.filter(r => r.tier === 'majR')
};

const outHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>星纪工厂 V2.22 二级主干道 (majR) P1–P9 问题可视化审图器</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Microsoft YaHei", system-ui, sans-serif; background: #0f172a; color: #e2e8f0; height: 100vh; overflow: hidden; display: flex; }
  #sidebar {
    width: 380px; min-width: 340px; max-width: 42vw; height: 100vh;
    background: #111827; border-right: 1px solid #1f2937;
    display: flex; flex-direction: column; z-index: 10;
  }
  .sb-head { padding: 12px 14px; background: #0f172a; border-bottom: 1px solid #1f2937; }
  .sb-head h1 { font-size: 15px; color: #f8fafc; margin-bottom: 4px; }
  .sb-head p { font-size: 11.5px; color: #94a3b8; line-height: 1.45; }
  .sb-controls { padding: 10px 12px; border-bottom: 1px solid #1f2937; display: flex; flex-direction: column; gap: 8px; }
  .row-btns { display: flex; flex-wrap: wrap; gap: 6px; }
  .btn {
    padding: 5px 9px; border-radius: 6px; border: 1px solid #334155;
    background: #1e293b; color: #e2e8f0; font-size: 11.5px; cursor: pointer; font-weight: 600;
  }
  .btn:hover { background: #334155; }
  .btn.on { background: #0284c7; border-color: #38bdf8; color: #fff; }
  .cat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .cat-chk {
    display: flex; align-items: center; justify-content: space-between; gap: 4px;
    padding: 5px 7px; border-radius: 7px; background: #1e293b; border: 1px solid #334155;
    font-size: 11.5px; cursor: pointer; user-select: none;
  }
  .cat-chk input { margin-right: 4px; cursor: pointer; }
  .cat-l { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
  .badge { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 99px; background: #0f172a; color: #f8fafc; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 12px 6px; border-bottom: 1px solid #1f2937; background: #0f172a; }
  .tab {
    padding: 4px 8px; border-radius: 6px; font-size: 11px; cursor: pointer;
    background: #1e293b; color: #cbd5e1; border: 1px solid transparent; font-weight: 600;
  }
  .tab.active { background: #2563eb; color: #fff; border-color: #60a5fa; }
  #issueList { flex: 1; overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .item {
    padding: 8px 10px; border-radius: 8px; background: #1e293b; border: 1px solid #334155;
    cursor: pointer; transition: border-color .15s, background .15s;
  }
  .item:hover { background: #263449; border-color: #60a5fa; }
  .item.sel { background: #1e3a5f; border-color: #38bdf8; box-shadow: 0 0 0 1px #38bdf8; }
  .item-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 3px; }
  .item-tag { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; color: #fff; }
  .item-title { font-size: 12px; font-weight: 700; color: #f8fafc; }
  .item-desc { font-size: 11.5px; color: #cbd5e1; line-height: 1.4; }
  #stage { flex: 1; position: relative; overflow: hidden; background: #e8e6de; }
  #mapCanvas { width: 100%; height: 100%; display: block; cursor: grab; }
  #mapCanvas:active { cursor: grabbing; }
  #hudTop {
    position: absolute; top: 12px; left: 12px; right: 12px; pointer-events: none;
    display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
  }
  .hud-card {
    pointer-events: auto; background: rgba(15, 23, 42, 0.90); backdrop-filter: blur(8px);
    border: 1px solid #334155; border-radius: 10px; padding: 8px 12px; font-size: 12px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.28); max-width: 560px;
  }
  .hud-card b { color: #38bdf8; }
  #zoomBtns {
    position: absolute; right: 14px; bottom: 16px; display: flex; flex-direction: column; gap: 6px;
  }
  #zoomBtns button {
    width: 36px; height: 36px; border-radius: 9px; border: 1px solid #334155;
    background: rgba(15,23,42,0.9); color: #f8fafc; font-size: 16px; font-weight: 700; cursor: pointer;
  }
  #zoomBtns button:hover { background: #1e293b; }
</style>
</head>
<body>
<aside id="sidebar">
  <div class="sb-head">
    <h1>🔍 V2.22 二级主干道 (majR) P1–P9 审图器</h1>
    <p>纯只读体检（296条主干 · 定稿辐射半径 R=120m）。点下方任意问题自动飞行定位放大，审核后再修路。</p>
  </div>
  <div class="sb-controls">
    <div class="row-btns">
      <button id="btnRad" class="btn on">📡 R=120m 辐射叠深: 开</button>
      <button id="btnIds" class="btn">🏷️ 道路编号: 关</button>
      <button id="btnFit" class="btn">🗺️ 全图</button>
      <button id="btnZ0" class="btn">🏰 看老城环</button>
    </div>
    <div class="cat-grid" id="catGrid"></div>
  </div>
  <div class="tabs" id="catTabs"></div>
  <div id="issueList"></div>
</aside>

<main id="stage">
  <canvas id="mapCanvas"></canvas>
  <div id="hudTop">
    <div class="hud-card" id="selInfo">点击左侧任意问题项自动定位，或滚轮缩放 / 拖拽平移审图。</div>
    <div class="hud-card" id="radLegend" style="font-size:11px;">
      辐射叠层：<span style="color:#38bdf8">■ 1层正常</span> · <span style="color:#60a5fa">■ 2层重叠</span> · <span style="color:#a78bfa">■ 3层重度</span> · <span style="color:#fb7185">■ 4+层扎堆</span>
    </div>
  </div>
  <div id="zoomBtns">
    <button id="zIn">+</button>
    <button id="zOut">−</button>
    <button id="zFit" style="font-size:12px;">全图</button>
  </div>
</main>

<script>
const MAP_DATA = ${JSON.stringify(slimMd)};
const AUDIT = ${JSON.stringify(auditData)};
const BASE_IMG_SRC = ${imgMatch[1]};

const HALF = MAP_DATA.half;
const WORLD = HALF * 2;
const canvas = document.getElementById('mapCanvas');
const ctx = canvas.getContext('2d');
const baseImg = new Image();
let baseLoaded = false;
baseImg.onload = () => { baseLoaded = true; render(); };
baseImg.src = BASE_IMG_SRC;

const CATS = [
  { key: 'P6A',   label: 'P6A 扎入老城', color: '#d946ef', on: true,  items: AUDIT.issues.P6A_z0Overlap },
  { key: 'P6B',   label: 'P6B >=90%叠', color: '#e11d48', on: true,  items: AUDIT.issues.P6B_ge90 },
  { key: 'P6C70', label: 'P6C 70-90%',  color: '#f97316', on: true,  items: AUDIT.issues.P6C_70_90 },
  { key: 'P6C50', label: 'P6C 50-70%',  color: '#eab308', on: false, items: AUDIT.issues.P6C_50_70 },
  { key: 'P1',    label: 'P1 老城口断',  color: '#7c3aed', on: true,  items: AUDIT.issues.P1 },
  { key: 'P9',    label: 'P9 无障碍断',  color: '#06b6d4', on: true,  items: AUDIT.issues.P9_nearDisconnect },
  { key: 'P3',    label: 'P3 锐角路口',  color: '#f59e0b', on: true,  items: AUDIT.issues.P3_acute },
  { key: 'P7',    label: 'P7 缺老城尾',  color: '#10b981', on: true,  items: AUDIT.issues.P7_outerMissing },
  { key: 'P2',    label: 'P2 其余断头',  color: '#f87171', on: false, items: AUDIT.issues.P2_dangling },
  { key: 'KINK',  label: '急拐<125°',   color: '#6366f1', on: false, items: AUDIT.issues.P3_kinks },
];

const state = {
  camX: 0, camY: 0, scale: 0.25,
  showRad: true, showIds: false,
  activeTab: 'ALL',
  selected: null,
  catOn: Object.fromEntries(CATS.map(c => [c.key, c.on]))
};

// Precompute Skylines heat LUT
const LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 4);
  const stops = [
    [0,0,0,0,0],[16,56,189,248,48],[32,56,189,248,86],[64,29,78,216,150],[96,109,40,217,188],[128,190,18,60,212],[255,136,19,55,230]
  ];
  for (let v = 0; v < 256; v++) {
    let s0 = stops[0], s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) { if (v >= stops[k][0] && v <= stops[k+1][0]) { s0 = stops[k]; s1 = stops[k+1]; break; } }
    const t = (v - s0[0]) / Math.max(1, s1[0] - s0[0]);
    for (let c = 0; c < 4; c++) lut[v*4+c] = Math.round(s0[c+1] + (s1[c+1]-s0[c+1])*t);
  }
  return lut;
})();

let offC = null, offCtx = null;

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(2, Math.round(r.width * dpr));
  canvas.height = Math.max(2, Math.round(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}
function getW() { return canvas.parentElement.clientWidth || 800; }
function getH() { return canvas.parentElement.clientHeight || 600; }
function w2s(wx, wy) { return [getW()/2 + (wx - state.camX) * state.scale, getH()/2 - (wy - state.camY) * state.scale]; }
function s2w(sx, sy) { return [state.camX + (sx - getW()/2) / state.scale, state.camY - (sy - getH()/2) / state.scale]; }

function fitAll() {
  state.camX = 0; state.camY = 0;
  state.scale = Math.min(getW(), getH()) / (WORLD * 0.96);
  render();
}
function fitZ0() {
  state.camX = 0; state.camY = 0;
  state.scale = Math.min(getW(), getH()) / 1550;
  render();
}
function focusIssue(catKey, item) {
  state.selected = { catKey, item };
  if (!state.catOn[catKey]) {
    state.catOn[catKey] = true;
    const chk = document.getElementById('chk_' + catKey);
    if (chk) chk.checked = true;
  }
  const pt = item.center || item.pt;
  if (pt) {
    state.camX = pt[0]; state.camY = pt[1];
    state.scale = Math.max(0.85, Math.min(getW(), getH()) / 620);
  }
  document.getElementById('selInfo').innerHTML =
    '<b>[' + catKey + '] ' + (item.roadId || item.roadA || item.id) + (item.vsId ? ' ↔ ' + item.vsId : '') + '</b><br>' +
    (item.reason || '') + (pt ? ' <span style="color:#94a3b8;">(' + pt[0] + ', ' + pt[1] + ')</span>' : '');
  buildList();
  render();
}

function drawRadiation(cw, ch) {
  if (!state.showRad) return;
  const ds = 0.5, ow = Math.max(2, Math.round(cw * ds)), oh = Math.max(2, Math.round(ch * ds));
  if (!offC) { offC = document.createElement('canvas'); offCtx = offC.getContext('2d', { willReadFrequently: true }); }
  if (offC.width !== ow || offC.height !== oh) { offC.width = ow; offC.height = oh; }
  offCtx.globalCompositeOperation = 'source-over';
  offCtx.fillStyle = '#000'; offCtx.fillRect(0, 0, ow, oh);
  offCtx.globalCompositeOperation = 'lighter';
  offCtx.strokeStyle = 'rgb(32,0,0)';
  offCtx.lineCap = 'round'; offCtx.lineJoin = 'round';
  offCtx.lineWidth = Math.max(1.5, 120 * 2 * state.scale * ds);
  for (const r of MAP_DATA.roads) {
    const pts = r.ctrl; if (pts.length < 2) continue;
    offCtx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [sx, sy] = w2s(pts[i][0], pts[i][1]);
      if (i === 0) offCtx.moveTo(sx * ds, sy * ds); else offCtx.lineTo(sx * ds, sy * ds);
    }
    offCtx.stroke();
  }
  const img = offCtx.getImageData(0, 0, ow, oh), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const c = d[i]; if (c === 0) { d[i+3] = 0; continue; }
    const o = c * 4; d[i] = LUT[o]; d[i+1] = LUT[o+1]; d[i+2] = LUT[o+2]; d[i+3] = Math.round(LUT[o+3] * 0.65);
  }
  offCtx.putImageData(img, 0, 0);
  ctx.drawImage(offC, 0, 0, cw, ch);
}

function drawPoly(pts, color, width, dash = null) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  if (dash) ctx.setLineDash(dash);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [sx, sy] = w2s(pts[i][0], pts[i][1]);
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  ctx.restore();
}

function render() {
  const cw = getW(), ch = getH();
  ctx.fillStyle = '#e8e6de'; ctx.fillRect(0, 0, cw, ch);

  if (baseLoaded) {
    const [x0, y0] = w2s(-HALF, HALF);
    const [x1, y1] = w2s(HALF, -HALF);
    ctx.drawImage(baseImg, x0, y0, x1 - x0, y1 - y0);
  }

  // Mask blurry bitmap old town & draw crisp vector medieval roads
  if (MAP_DATA.z0Ring && MAP_DATA.z0Ring.length >= 3) {
    ctx.save();
    ctx.beginPath();
    MAP_DATA.z0Ring.forEach((p, i) => { const [sx, sy] = w2s(p[0], p[1]); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
    ctx.closePath();
    ctx.fillStyle = '#f6f5f0'; ctx.fill();
    ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke();
    ctx.restore();
  }

  drawRadiation(cw, ch);

  // Medieval vector roads
  for (const [tier, pts] of MAP_DATA.medRoadsTyped) {
    const col = tier === 0 ? '#b83d00' : (tier === 1 ? '#1d4ed8' : '#94a3b8');
    const w = tier === 0 ? Math.max(1.8, 3.2 * Math.min(state.scale, 1.4)) : (tier === 1 ? Math.max(1.1, 2.0 * Math.min(state.scale, 1.4)) : 1.0);
    drawPoly(pts, col, w);
  }

  // Railways
  for (const rl of (MAP_DATA.rails || [])) {
    drawPoly(rl, '#1e293b', Math.max(2.5, 4.2 * Math.min(state.scale, 1.4)));
    drawPoly(rl, '#f8fafc', Math.max(1.1, 1.8 * Math.min(state.scale, 1.4)), [7, 7]);
  }

  // All 296 majR roads
  const baseW = Math.max(1.8, 3.2 * Math.min(state.scale, 1.5));
  for (const r of MAP_DATA.roads) {
    drawPoly(r.ctrl, '#c2410c', baseW);
    if (state.showIds || state.scale >= 0.75) {
      const m = r.ctrl[Math.floor(r.ctrl.length / 2)];
      const [sx, sy] = w2s(m[0], m[1]);
      if (sx > -30 && sx < cw + 30 && sy > -30 && sy < ch + 30) {
        ctx.font = 'bold 10.5px sans-serif';
        const tw = ctx.measureText(r.id).width;
        ctx.fillStyle = 'rgba(255,247,237,0.88)';
        ctx.fillRect(sx - tw/2 - 3, sy - 7, tw + 6, 14);
        ctx.fillStyle = '#9a3412';
        ctx.fillText(r.id, sx - tw/2, sy + 4);
      }
    }
  }

  // Issue Overlays
  if (state.catOn.P6C50) for (const it of AUDIT.issues.P6C_50_70) drawPoly(it.pts, '#eab308', Math.max(4, 7 * Math.min(state.scale, 1.4)));
  if (state.catOn.P6C70) for (const it of AUDIT.issues.P6C_70_90) drawPoly(it.pts, '#f97316', Math.max(5, 8 * Math.min(state.scale, 1.4)));
  if (state.catOn.P6B)   for (const it of AUDIT.issues.P6B_ge90)  drawPoly(it.pts, '#e11d48', Math.max(6, 10 * Math.min(state.scale, 1.4)));
  if (state.catOn.P6A)   for (const it of AUDIT.issues.P6A_z0Overlap) drawPoly(it.pts, '#d946ef', Math.max(6, 9 * Math.min(state.scale, 1.4)));

  if (state.catOn.P2) {
    for (const it of AUDIT.issues.P2_dangling) {
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI*2);
      ctx.fillStyle = '#fecaca'; ctx.fill(); ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (state.catOn.P9) {
    for (const it of AUDIT.issues.P9_nearDisconnect) {
      drawPoly([it.pt, it.targetPt], '#06b6d4', 3.2, [6, 4]);
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, Math.PI*2);
      ctx.fillStyle = '#0891b2'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  if (state.catOn.P1) {
    for (const it of AUDIT.issues.P1) {
      drawPoly([it.pt, it.nearPt], '#7c3aed', 3.5, [6, 4]);
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      ctx.beginPath(); ctx.moveTo(sx, sy-9); ctx.lineTo(sx+9, sy); ctx.lineTo(sx, sy+9); ctx.lineTo(sx-9, sy); ctx.closePath();
      ctx.fillStyle = '#7c3aed'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  if (state.catOn.P3) {
    for (const it of AUDIT.issues.P3_acute) {
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      ctx.beginPath(); ctx.moveTo(sx, sy-8); ctx.lineTo(sx+8, sy+7); ctx.lineTo(sx-8, sy+7); ctx.closePath();
      ctx.fillStyle = '#f59e0b'; ctx.fill(); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (state.catOn.KINK) {
    for (const it of AUDIT.issues.P3_kinks) {
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI*2);
      ctx.fillStyle = '#6366f1'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  if (state.catOn.P7) {
    for (const it of AUDIT.issues.P7_outerMissing) {
      const [sx, sy] = w2s(it.pt[0], it.pt[1]);
      const r = it.tier === 0 ? 7.5 : (it.tier === 1 ? 5 : 3.5);
      ctx.fillStyle = it.tier === 0 ? '#10b981' : '#34d399';
      ctx.strokeStyle = '#022c22'; ctx.lineWidth = it.tier === 0 ? 2 : 1;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2); ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
    }
  }

  // Highlight Selected Issue Halo
  if (state.selected) {
    const it = state.selected.item;
    if (it.pts && it.pts.length >= 2) drawPoly(it.pts, '#ffffff', 12);
    if (it.pts && it.pts.length >= 2) drawPoly(it.pts, '#0284c7', 7);
    if (it.partnerPts && it.partnerPts.length >= 2) drawPoly(it.partnerPts, '#38bdf8', 5, [6, 4]);
    const pt = it.center || it.pt;
    if (pt) {
      const [sx, sy] = w2s(pt[0], pt[1]);
      ctx.beginPath(); ctx.arc(sx, sy, 18, 0, Math.PI*2);
      ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, sy, 25, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

// Build UI Controls
const catGrid = document.getElementById('catGrid');
for (const c of CATS) {
  const el = document.createElement('label');
  el.className = 'cat-chk';
  el.innerHTML = '<span class="cat-l"><input id="chk_' + c.key + '" type="checkbox" ' + (c.on ? 'checked' : '') + ' /><span class="dot" style="background:' + c.color + '"></span>' + c.label + '</span><span class="badge">' + c.items.length + '</span>';
  el.querySelector('input').addEventListener('change', (e) => { state.catOn[c.key] = e.target.checked; render(); });
  catGrid.appendChild(el);
}

const catTabs = document.getElementById('catTabs');
function buildTabs() {
  catTabs.innerHTML = '';
  const tabs = [{ key: 'ALL', label: '重点全部' }, ...CATS.map(c => ({ key: c.key, label: c.key + '(' + c.items.length + ')' }))];
  for (const t of tabs) {
    const b = document.createElement('button');
    b.className = 'tab' + (state.activeTab === t.key ? ' active' : '');
    b.textContent = t.label;
    b.onclick = () => { state.activeTab = t.key; buildTabs(); buildList(); };
    catTabs.appendChild(b);
  }
}

function buildList() {
  const list = document.getElementById('issueList');
  list.innerHTML = '';
  const showCats = state.activeTab === 'ALL'
    ? CATS.filter(c => ['P1', 'P6B', 'P6A', 'P9', 'P3', 'P6C70', 'P7'].includes(c.key))
    : CATS.filter(c => c.key === state.activeTab);

  for (const c of showCats) {
    for (const it of c.items) {
      const div = document.createElement('div');
      const isSel = state.selected && state.selected.item === it;
      div.className = 'item' + (isSel ? ' sel' : '');
      const title = (it.roadId || it.roadA || it.id) + (it.vsId ? ' ↔ ' + it.vsId : (it.target ? ' → ' + it.target : (it.nearMaj ? ' → ' + it.nearMaj : '')));
      div.innerHTML = '<div class="item-top"><span class="item-title">' + title + '</span><span class="item-tag" style="background:' + c.color + '">' + c.key + '</span></div><div class="item-desc">' + (it.reason || '') + '</div>';
      div.onclick = () => focusIssue(c.key, it);
      list.appendChild(div);
    }
  }
}

document.getElementById('btnRad').onclick = (e) => { state.showRad = !state.showRad; e.target.classList.toggle('on', state.showRad); e.target.textContent = '📡 R=120m 辐射叠深: ' + (state.showRad ? '开' : '关'); render(); };
document.getElementById('btnIds').onclick = (e) => { state.showIds = !state.showIds; e.target.classList.toggle('on', state.showIds); e.target.textContent = '🏷️ 道路编号: ' + (state.showIds ? '开' : '关'); render(); };
document.getElementById('btnFit').onclick = fitAll;
document.getElementById('btnZ0').onclick = fitZ0;
document.getElementById('zIn').onclick = () => { state.scale *= 1.35; render(); };
document.getElementById('zOut').onclick = () => { state.scale /= 1.35; render(); };
document.getElementById('zFit').onclick = fitAll;

// Pan & Zoom interactions
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: state.camX, cy: state.camY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  state.camX = drag.cx - (e.clientX - drag.x) / state.scale;
  state.camY = drag.cy + (e.clientY - drag.y) / state.scale;
  render();
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
  const [wx, wy] = s2w(sx, sy);
  const f = e.deltaY < 0 ? 1.18 : 1 / 1.18;
  state.scale = Math.max(0.05, Math.min(8, state.scale * f));
  state.camX = wx - (sx - getW()/2) / state.scale;
  state.camY = wy + (sy - getH()/2) / state.scale;
  render();
}, { passive: false });

window.addEventListener('resize', resize);
buildTabs();
buildList();
resize();
fitAll();
</script>
</body>
</html>`;

const outPath = path.join(ROOT, 'editor', 'v222_majr_audit_visualizer.html');
fs.writeFileSync(outPath, outHtml, 'utf8');
console.log(`Built Interactive Audit Visualizer (${(Buffer.byteLength(outHtml) / 1024 / 1024).toFixed(2)} MB): ${outPath}`);
