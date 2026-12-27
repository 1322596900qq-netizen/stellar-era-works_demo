/**
 * Builds `editor/road_vector_editor_v223_standalone.html` from `editor/road_vector_editor_v222.html`:
 *   1. Injects V2.23 repaired `majR` roads (secR 100% untouched!)
 *   2. Fixes Editor Bug #1 (`jointDrag` bug): defaults `jointDrag: false`, unchecks `#chkJointDrag`,
 *      and tightens any manually-enabled joint grab radius from 24m -> 3m so dragging a node ONLY snaps
 *      one-way onto target roads and NEVER drags neighboring roads away!
 *   3. Fixes Editor Bug #2 (`P7` missing medieval real endpoints + `P1–P9` DNA ruleset):
 *      - Merges ALL real endpoints of `MAP_DATA.medRoadsTyped` into `MAP_DATA.medNodes` with outer exits prioritized first (`isExit = 1`)
 *      - Upgrades `findSnapTarget` edge-sliding to use `MED_ROADS_TYPED`
 *      - Updates built-in `DNA_ISSUES` to full P1–P9 standard
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const srcHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v222.html');
const v223RoadsPath = path.join(ROOT, 'data', 'stage2_full_scale_v223_majr_fixed.json');
const outHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v223_standalone.html');

const srcHtml = fs.readFileSync(srcHtmlPath, 'utf8');
const v223 = JSON.parse(fs.readFileSync(v223RoadsPath, 'utf8'));

const m = srcHtml.match(/const MAP_DATA = (\{[\s\S]*?\});\n/);
if (!m) throw new Error('Could not locate MAP_DATA in v222.html');
const mapData = JSON.parse(m[1]);

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function ptToPolyDist(p, poly) {
  let bd = 1e9;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, l2 > 1e-9 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0));
    const d = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    if (d < bd) bd = d;
  }
  return bd;
}

// 1. Replace roads with V2.23 repaired majR + verbatim secR
mapData.roads = v223.roads;

// 2. Fix P7 completely: build prioritized MED_NODES containing EVERY real endpoint of MED_ROADS_TYPED!
//    Priority order: (a) MAP_DATA.exits (isExit=1), (b) MED_ROADS_TYPED outer endpoints near z0Ring <=30m (isExit=1),
//    (c) MED_ROADS_TYPED interior endpoints (isExit=0), (d) legacy medNodes not yet covered.
const z0Ring = mapData.z0Ring || [];
const newMedNodes = [];
function addMedNode(x, y, isExit) {
  const rx = Math.round(x * 10) / 10, ry = Math.round(y * 10) / 10;
  for (const n of newMedNodes) {
    if (Math.hypot(n[0] - rx, n[1] - ry) < 0.8) {
      if (isExit) n[2] = 1;
      return;
    }
  }
  newMedNodes.push([rx, ry, isExit ? 1 : 0]);
}

for (const ex of (mapData.exits || [])) addMedNode(ex[0], ex[1], 1);
for (const [tier, pts] of (mapData.medRoadsTyped || [])) {
  if (!pts || pts.length < 2) continue;
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const isOuter = ptToPolyDist(p, z0Ring) <= 30;
    if (isOuter) addMedNode(p[0], p[1], 1);
  }
}
for (const [tier, pts] of (mapData.medRoadsTyped || [])) {
  if (!pts || pts.length < 2) continue;
  for (const p of [pts[0], pts[pts.length - 1]]) {
    addMedNode(p[0], p[1], 0);
  }
}
for (const oldN of (mapData.medNodes || [])) addMedNode(oldN[0], oldN[1], oldN[2] ? 1 : 0);

const oldMedNodeCount = (mapData.medNodes || []).length;
mapData.medNodes = newMedNodes;

let html = srcHtml.replace(m[0], `const MAP_DATA = ${JSON.stringify(mapData)};\n`);

// Update version strings cleanly
html = html.replace(/V2\.22/g, 'V2.23');
html = html.replace('<title>星纪工厂 道路矢量编辑器 V2.23', '<title>星纪工厂 道路矢量编辑器 V2.23（二级主干精修+单向吸附）');

// 3. Fix Editor Bug #1 (`jointDrag` bug): default OFF + label clarification + tighten manual threshold 24m -> 3m
html = html.replace(
  '<label><input id="chkJointDrag" type="checkbox" checked /> 路口联动</label>',
  '<label title="默认关闭：拖节点只单向吸附目标路，严禁联动拖走相邻他路"><input id="chkJointDrag" type="checkbox" /> 路口联动(默认关)</label>'
);
html = html.replace('  jointDrag: true,', '  jointDrag: false,');
html = html.replace(
  'if (Math.hypot(p[0] - origPt[0], p[1] - origPt[1]) < 24) linked.push({ road: other, idx: j });',
  'if (Math.hypot(p[0] - origPt[0], p[1] - origPt[1]) < 3.0) linked.push({ road: other, idx: j });'
);

// 4. Upgrade findSnapTarget: prioritize isExit=1 medieval outer tips even when multiple nodes are within snap radius,
//    AND slide along MED_ROADS_TYPED edges cleanly!
const oldMedSnapBlock = `  // 1. Medieval Old Town Nodes (Outer exits & interior road junctions)
  let best = null, bestD2 = snapSq;
  for (let i = 0; i < MED_NODES.length; i++) {
    const mn = MED_NODES[i];
    const d2 = (wx - mn[0])*(wx - mn[0]) + (wy - mn[1])*(wy - mn[1]);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = { kind: 'med-node', x: mn[0], y: mn[1], label: mn[2] ? '🏰 接入中世纪出口' : '🏰 接入中世纪节点' };
    }
  }
  if (best) return best;`;

const newMedSnapBlock = `  // 1. Medieval Old Town Real Outer Endpoints (P7 Fixed: highest priority on true MED_ROADS_TYPED outer ends!)
  let bestExit = null, bestExitD2 = snapSq;
  let bestInner = null, bestInnerD2 = snapSq;
  for (let i = 0; i < MED_NODES.length; i++) {
    const mn = MED_NODES[i];
    const d2 = (wx - mn[0])*(wx - mn[0]) + (wy - mn[1])*(wy - mn[1]);
    if (mn[2]) {
      if (d2 < bestExitD2) {
        bestExitD2 = d2;
        bestExit = { kind: 'med-node', x: mn[0], y: mn[1], label: '🏰 吸附老城出口真端点' };
      }
    } else if (d2 < bestInnerD2) {
      bestInnerD2 = d2;
      bestInner = { kind: 'med-node', x: mn[0], y: mn[1], label: '🏰 吸附老城路端节点' };
    }
  }
  if (bestExit) return bestExit;
  if (bestInner) return bestInner;

  let best = null, bestD2 = snapSq;`;

// Also refine snapWorld floor (14m -> 4m) so high-zoom micro-dragging feels silky and never "sticks" 50px away!
html = html.replace(
  'const snapWorld = Math.max(14, Math.min(95, 22 / Math.max(0.05, state.scale)));',
  'const snapWorld = Math.max(4, Math.min(85, 20 / Math.max(0.05, state.scale)));'
);

if (!html.includes(oldMedSnapBlock)) throw new Error('Could not match oldMedSnapBlock');
html = html.replace(oldMedSnapBlock, newMedSnapBlock);

const oldMedEdgeBlock = `  for (let mi = 0; mi < MED_ROADS.length; mi++) {
    const seg = MED_ROADS[mi];
    for (let i = 0; i < seg.length - 1; i++) {
      const pr = projectOnSeg(wx, wy, seg[i][0], seg[i][1], seg[i+1][0], seg[i+1][1]);
      if (pr.d2 < bestEdgeD2) {
        bestEdgeD2 = pr.d2;
        bestEdge = { kind: 'med-edge', x: Math.round(pr.x*10)/10, y: Math.round(pr.y*10)/10, tx: pr.tx, ty: pr.ty, label: '🏰 沿中世纪路滑轨吸附' };
      }
    }
  }`;

const newMedEdgeBlock = `  const medEdgeSrc = (MED_ROADS_TYPED && MED_ROADS_TYPED.length) ? MED_ROADS_TYPED : MED_ROADS;
  for (let mi = 0; mi < medEdgeSrc.length; mi++) {
    const entry = medEdgeSrc[mi];
    const seg = (Array.isArray(entry) && typeof entry[0] === 'number') ? entry[1] : entry;
    if (!seg || seg.length < 2) continue;
    for (let i = 0; i < seg.length - 1; i++) {
      const pr = projectOnSeg(wx, wy, seg[i][0], seg[i][1], seg[i+1][0], seg[i+1][1]);
      if (pr.d2 < bestEdgeD2) {
        bestEdgeD2 = pr.d2;
        bestEdge = { kind: 'med-edge', x: Math.round(pr.x*10)/10, y: Math.round(pr.y*10)/10, tx: pr.tx, ty: pr.ty, label: '🏰 沿中世纪路滑轨吸附' };
      }
    }
  }`;

if (!html.includes(oldMedEdgeBlock)) throw new Error('Could not match oldMedEdgeBlock');
html = html.replace(oldMedEdgeBlock, newMedEdgeBlock);

// 5. Upgrade built-in DNA_ISSUES to full P1–P9 ruleset!
const oldDnaBlock = `const DNA_ISSUES = [
  { num: 1, code: 'P1', color: '#8B5CF6', name: '老城次干未联通', rule: '现代二级次干靠近中世纪老城时须联通中世纪二级次干(蓝)/主干(橙)；统一中世纪蓝=二级次干、灰=三级道路' },
  { num: 2, code: 'P2', color: '#EF4444', name: '道路断开未接', rule: '道路端点不得悬空断头，须正确吸附接入路网' },
  { num: 3, code: 'P3', color: '#F59E0B', name: '倾角怪异违背辐射', rule: '路口锐角(<48°)或偏离辐射方向会破坏建筑空间利用，须按次干辐射方向修正' },
  { num: 4, code: 'P4', color: '#06B6D4', name: '二级次干碎片断链', rule: '对向同轴二级次干须尽量连通成连续走廊，避免碎片化断链' },
  { num: 5, code: 'P5', color: '#EC4899', name: '游离断网/辐射重叠', rule: '5A任何道路须接入同级或更高级道路(不得游离)；5B平行净距须满足辐射范围(次干距主干>=52m、双次干>=42m)不得重叠' },
];`;

const newDnaBlock = `const DNA_ISSUES = [
  { num: 1, code: 'P1', color: '#8B5CF6', name: '老城出口未联通', rule: '现代二级主干/次干靠近中世纪老城时须严格(<=2m)联通老城主干(橙)/次干(蓝)出口，严禁悬空漏接' },
  { num: 2, code: 'P2', color: '#EF4444', name: '道路断开未接', rule: '道路端点不得悬空断头，须精准吸附接入路网' },
  { num: 3, code: 'P3', color: '#F59E0B', name: '倾角怪异违背辐射', rule: '路口锐角(<48°)或内部急拐(<125°)破坏街区空间利用，须顺滑修正' },
  { num: 4, code: 'P4', color: '#06B6D4', name: '二级次干碎片断链', rule: '对向同轴二级次干须尽量连通成连续走廊，避免碎片化断链' },
  { num: 5, code: 'P5', color: '#EC4899', name: '游离断网', rule: '任何道路必须接入同级或更高级道路，严禁孤岛游离（原P5独立拆出）' },
  { num: 6, code: 'P6', color: '#E11D48', name: '局段级辐射场高度重叠', rule: '按定稿半径(120/81/43m)逐段/滑窗排查：越界扎入老城叠压须截断；城外某段重叠>=50%慎重审视，>=90%必改' },
  { num: 7, code: 'P7', color: '#10B981', name: '节点不在道路真正末端', rule: '道路及老城出口吸附节点必须位于渲染道路的真正末尾（V2.23已补全全部MED_ROADS_TYPED真端点）' },
  { num: 8, code: 'P8', color: '#F97316', name: '高重叠路段均匀移位或删除', rule: '对触发P6的高重叠路按均匀分布+内密外疏原则，向周边空白区平移或删除冗余段' },
  { num: 9, code: 'P9', color: '#0891B2', name: '本该连通的主干莫名断开', rule: '无山/水/铁障碍处本该连在一起的同轴/近距主干不得无故断开，须顺滑接通' },
];`;

if (!html.includes(oldDnaBlock)) throw new Error('Could not match oldDnaBlock');
html = html.replace(oldDnaBlock, newDnaBlock);

// Also update the initial pill badge count DNA(5) -> DNA(9)
html = html.replace('🧬 DNA(5)', '🧬 DNA(9)');
html = html.replace('🧬 问题DNA(5)', '🧬 问题DNA(9)');

fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built V2.23 Standalone Editor (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB): ${outHtmlPath}`);
console.log(`MED_NODES upgraded: ${oldMedNodeCount} -> ${newMedNodes.length} (outer exits prioritized: ${newMedNodes.filter(n => n[2]).length})`);
