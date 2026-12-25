/**
 * @file tests/build_standalone_viewer.js
 * @description Builds compact `data/viewer_bundle_v57.json` AND zero-dependency offline
 *   `index_standalone.html` inside `反重力02/` (includes V5.7 city, locked Era-1 base,
 *   precomputed tensor cross-field glyphs, V2.13 & V4.7.17 pure-road comparisons,
 *   Stage A 8 small modules, and baseline audit metrics).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { buildWorldField } = require(path.join(ROOT, 'src/world_field.js'));

const era1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v213/era1_medieval_stations_base.json'), 'utf8'));
const city = JSON.parse(fs.readFileSync(path.join(ROOT, 'renders/city_v57.json'), 'utf8'));
const v213 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v213/stage2_full_scale_v211.json'), 'utf8'));
const v4717 = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline/v4717/v4717_with_medieval_tier2.json'), 'utf8'));
const baseAudit = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/baseline_audit_metrics.json'), 'utf8'));
const smallModules = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/small_modules_data.json'), 'utf8'));

// Round coordinates cleanly to keep standalone HTML crisp & fast (< 3MB!)
const r1 = v => Math.round(v * 10) / 10;
function compactRoadList(list) {
  return (list || []).map(item => {
    const pts = Array.isArray(item) ? item : (item.pts || []);
    return pts.map(p => Array.isArray(p) ? [r1(p[0]), r1(p[1])] : [r1(p.x), r1(p.y)]);
  }).filter(pts => pts.length >= 2);
}

// Downsample terrain slightly (130x130) for ultra-fast interactive rendering while preserving smooth coastlines!
const N = era1.terr.length;
const terrHalf = [];
for (let y = 0; y < N; y += 2) {
  const row = [];
  for (let x = 0; x < N; x += 2) row.push(Math.round(era1.terr[y][x] * 1000) / 1000);
  terrHalf.push(row);
}

// Precompute Tensor Cross-Field sample grid (every 190m on dry land outside medieval old town!)
const world = buildWorldField(era1, { seed: 202605 });
const tensorGrid = [];
for (let x = -2700; x <= 2700; x += 190) {
  for (let y = -2700; y <= 2700; y += 190) {
    if (!world.isBuildable(x, y, 0.44) || world.isInsideMedieval(x, y, 10)) continue;
    const tf = world.sampleTensor(x, y);
    tensorGrid.push([x, y, Math.round(tf.angle * 100) / 100, Math.round(tf.railWeight * 100) / 100]);
  }
}

const bundle = {
  city,
  terr: terrHalf,
  medB: era1.medB.map(poly => poly.map(p => [r1(p[0]), r1(p[1])])),
  medRTyped: era1.medRTyped.map(r => ({ tier: r.tier, pts: r.pts.map(p => [r1(p[0]), r1(p[1])]) })),
  tensorGrid,
  v213: {
    majR: compactRoadList(v213.majR),
    secR: compactRoadList(v213.secR),
    artR: compactRoadList(v213.artR),
    hwCorridors: [],
  },
  v4717: {
    majR: compactRoadList(v4717.majR),
    secR: compactRoadList(v4717.secR),
    artR: compactRoadList(v4717.artR),
    hwCorridors: compactRoadList(v4717.hwCorridors),
  },
  baselineAudit: baseAudit,
  smallModules,
};

const dataDir = path.join(ROOT, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const bundleJson = JSON.stringify(bundle);
fs.writeFileSync(path.join(dataDir, 'viewer_bundle_v57.json'), bundleJson);

// Build single-file offline `index_standalone.html` (inline CSS + data + JS, ZERO external network requests!)
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'js/viewer.js'), 'utf8');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="./css/style.css" />', `<style>\n${css}\n</style>`);
html = html.replace('<script src="./js/viewer.js"></script>',
  `<script>window.__TGBD_BUNDLE__ = ${bundleJson};</script>\n<script>\n${js}\n</script>`);
const standalonePath = path.join(ROOT, 'index_standalone.html');
fs.writeFileSync(standalonePath, html, 'utf8');

console.log('Built data/viewer_bundle_v57.json:', (bundleJson.length / 1024 / 1024).toFixed(2), 'MB');
console.log('Built index_standalone.html:', (Buffer.byteLength(html) / 1024 / 1024).toFixed(2), 'MB');
