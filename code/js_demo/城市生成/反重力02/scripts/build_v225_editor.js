/**
 * Builds `editor/road_vector_editor_v225_standalone.html` from `editor/road_vector_editor_v224_standalone.html`:
 *   1. Embeds V2.25 repaired roads (P17-P20 conservative Plan-A fairing, P20 split M49/M176, exact 800px SDF iso-distance)
 *   2. Upgrades built-in `DNA_ISSUES` from DNA(15) (P1-P16) to DNA(19) (P1-P20, including P17 terminal-blocked exemption & P19B local-grid priority!)
 *   3. Preserves ALL V2.24 features (vector stations PW/PE, PE blurry stub erase, draw-mode tier switcher, real-time sparsity heatmap, jointDrag:false, fixed findSnapTarget!)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const srcHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v224_standalone.html');
const v225DataPath = path.join(ROOT, 'data', 'stage2_full_scale_v225_fixed.json');
const outHtmlPath = path.join(ROOT, 'editor', 'road_vector_editor_v225_standalone.html');

const srcHtml = fs.readFileSync(srcHtmlPath, 'utf8');
const v225 = JSON.parse(fs.readFileSync(v225DataPath, 'utf8'));

const m = srcHtml.match(/const MAP_DATA = (\{[\s\S]*?\});\n/);
if (!m) throw new Error('Could not find MAP_DATA in v224 HTML');
const mapData = JSON.parse(m[1]);

mapData.roads = v225.roads;
mapData.artBg = v225.artBg;

let html = srcHtml.replace(m[0], `const MAP_DATA = ${JSON.stringify(mapData)};\n`);

// Version banner & title upgrade
html = html.replace(/V2\.24/g, 'V2.25');
html = html.replace('全图P10-P16精修+多中心稀疏度热力+矢量车站', 'P17-P20保弧光顺+精确山湖SDF等距+主线独立');

// Upgrade DNA_ISSUES from DNA(15) (P1-P16) to DNA(19) (P1-P20)
const dnaStart = html.indexOf('const DNA_ISSUES = [');
const dnaEnd = html.indexOf('];', dnaStart) + 2;
if (dnaStart < 0 || dnaEnd < 2) throw new Error('Could not find DNA_ISSUES array');

const newDna19 = `const DNA_ISSUES = [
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
  { num: 17, code: 'P17', color: '#0369A1', name: '主线独立性(禁迎合支路折弯)', rule: '贯穿主线优先保持自身直顺/柔和弧度，严禁向侧向支路迎合折弯；终端已被山体封死的单段联通(如M180)属合法豁免；平地应避免本可一线贯通却错位拆段' },
  { num: 18, code: 'P18', color: '#EA580C', name: '保弧光顺(禁锯齿/步长失衡/橡皮筋)', rule: '均匀化控制点步长(CV<0.35)并消除手绘急折反弯；严禁纯拉普拉斯强收缩将有机弧线拉成生硬橡皮筋直线，须采用无收缩Taubin/MVC保弧光顺' },
  { num: 19, code: 'P19', color: '#B91C1C', name: '精确山湖SDF等距+双重张量顺应', rule: '沿山/沿湖切向走廊须基于800px精确底图SDF保持稳定净距(48~75m)；张量场评估须与周边真实街区网格双重校验，严禁强掰与本地街区贴合(<14°)的健康路段' },
  { num: 20, code: 'P20', color: '#BE185D', name: '直角交汇独立拆分(90°=两路相交)', rule: '单条二级主干内部出现近似直角/急角硬转折(如M49/M176)时，应拓扑拆分为两条独立道路在该路口交汇，各自独立光顺' },
];`;

html = html.slice(0, dnaStart) + newDna19 + html.slice(dnaEnd);
html = html.replace(/DNA\(15\)/g, 'DNA(19)');

fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built V2.25 Standalone Editor (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB): ${outHtmlPath}`);
console.log(`Stats -> majR=${v225.majR_count}, secR=${v225.secR_count}, artBg=${v225.artBg_count}, stations=${(mapData.stations || []).length}`);
