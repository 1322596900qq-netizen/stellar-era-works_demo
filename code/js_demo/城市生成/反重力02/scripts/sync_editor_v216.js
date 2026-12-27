/**
 * @file scripts/sync_editor_v216.js
 * @description Injects the repaired V2.16 road network directly into a copy of the user's
 *   interactive drag-editable standalone HTML editor (`editor/road_vector_editor_v216_standalone.html`),
 *   preserving 100% of the drag/snap/undo/note/export/DNA-panel UI!
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const srcHtml = fs.readFileSync(path.join(ROOT, 'editor/road_vector_editor_v213_standalone.html'), 'utf8');
const v216 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/stage2_full_scale_v216_smooth_fixed.json'), 'utf8'));

const m = srcHtml.match(/const MAP_DATA = (\{[\s\S]*?\});\r?\n/);
if (!m) throw new Error('Could not locate MAP_DATA inside road_vector_editor_v213_standalone.html');

const mapData = JSON.parse(m[1]);

// Convert repaired majR & secR into editor's `{ id, tier, ctrl: [[x,y], ...] }` format!
// Lightly thin control points (~26m spacing) so drag-editing handles feel responsive while keeping exact curves!
function thinCtrl(pts, minStep) {
  if (pts.length <= 2) return pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  const out = [[Math.round(pts[0][0] * 10) / 10, Math.round(pts[0][1] * 10) / 10]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= minStep) {
      out.push([Math.round(pts[i][0] * 10) / 10, Math.round(pts[i][1] * 10) / 10]);
    }
  }
  const last = pts[pts.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) < 4 && out.length > 2) out.pop();
  out.push([Math.round(last[0] * 10) / 10, Math.round(last[1] * 10) / 10]);
  return out;
}

const newRoads = [];
(v216.majR || []).forEach((pts, i) => {
  if (pts.length >= 2) newRoads.push({ id: `M${i + 1}`, tier: 'majR', ctrl: thinCtrl(pts, 22) });
});
(v216.secR || []).forEach((pts, i) => {
  if (pts.length >= 2) newRoads.push({ id: `S${i + 1}`, tier: 'secR', ctrl: thinCtrl(pts, 20) });
});

mapData.roads = newRoads;

let outHtml = srcHtml.replace(m[0], `const MAP_DATA = ${JSON.stringify(mapData)};\n`);
outHtml = outHtml.replace(/V2\.13/g, 'V2.16（顺滑6-DNA精修）');

const outPath = path.join(ROOT, 'editor/road_vector_editor_v216_standalone.html');
fs.writeFileSync(outPath, outHtml, 'utf8');
console.log(`Synced V2.16 Editor: ${newRoads.length} roads (${v216.majR.length} majR + ${v216.secR.length} secR) -> ${outPath}`);
