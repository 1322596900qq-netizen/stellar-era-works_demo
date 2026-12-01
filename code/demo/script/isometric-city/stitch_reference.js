/**
 * 用 isometric-city 线上瓦片，按 Demo 相机视框（城市默认宽度、45°、该城 heading、1600x900）精确拼一张对照图。
 * 这样对比图与原版共用同一相机与同一比例，差异只来自渲染风格。
 *
 * 运行：node stitch_reference.js [cityId...]
 * 输出：art/探索/isometric-city复刻/<cityId>/reference_<width>m.png
 */
const fs = require("fs");
const path = require("path");
const sharp = require("D:/gitcode/isometric-city/node_modules/sharp");
const CITIES = require("./cities.config.js");

const REPO = path.join(__dirname, "../../../..");
const OUT_ROOT = path.join(REPO, "art/探索/isometric-city复刻");
const DATA_DIR = path.join(__dirname, "../../stellar-era-works-demo/Assets/StreamingAssets/IsometricCity");
const REF_DIR = path.join(__dirname, "ref");
const LEVEL = 7;
const TS = 512;
const MPP = 0.25;        // isometric-city: 1 米 = 4 画布像素
const NATIVE = 8;
const TILE_SPAN = TS * Math.pow(2, NATIVE - LEVEL); // 1024 画布像素
const SCALE = TS / TILE_SPAN;                       // 画布像素 → 瓦片像素

async function getJson(url, file, force) {
  if (!force && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
  const text = await r.text();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return JSON.parse(text);
}

async function getTile(base, index, level, tx, ty) {
  const v = index[`${tx}_${ty}`];
  if (!v) return null;
  const url = `${base}/tiles/map/${level}/${tx}/${ty}.avif?v=${v}`;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i === 2) { console.warn(`  ${tx}_${ty} ${e.message}`); return null; }
      await new Promise((res) => setTimeout(res, 800));
    }
  }
}

async function stitchCity(city) {
  const data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, city.id + ".json"), "utf8"));
  const cx = data.center[0], cy = data.center[1];
  const wm = data.widthM || city.widthM;
  const hm = wm * 900 / 1600;

  const world = await getJson(
    `https://tiles.isometriccity.com/regions/${city.region}/data/world.json`,
    path.join(REF_DIR, `world-${city.region}.json`));
  const mapName = world.files && world.files["tiles-map"];
  if (!mapName) throw new Error(`${city.region} 没有 tiles-map`);
  const maps = await getJson(
    `https://tiles.isometriccity.com/regions/${city.region}/data/${mapName}`,
    path.join(REF_DIR, `${city.region}-tiles-map.json`));

  // 城市中心 → 画布像素（world.json 的 enu2px：已含相机朝向的旋转）
  const m = world.enu2px;
  const cpx = m[0][0] * cx + m[0][1] * cy;
  const cpy = m[1][0] * cx + m[1][1] * cy;

  // 视框（画布像素，尺寸 = 米 × 4 px/m）
  const X0 = Math.round(cpx - (wm / 2) * 4), X1 = Math.round(cpx + (wm / 2) * 4);
  const Y0 = Math.round(cpy - (hm / 2) * 4), Y1 = Math.round(cpy + (hm / 2) * 4);
  const tx0 = Math.floor(X0 / TILE_SPAN), tx1 = Math.floor((X1 - 1) / TILE_SPAN);
  const ty0 = Math.floor(Y0 / TILE_SPAN), ty1 = Math.floor((Y1 - 1) / TILE_SPAN);
  const nx = tx1 - tx0 + 1, ny = ty1 - ty0 + 1;
  console.log(`[${city.id}] tiles ${nx}x${ny} = ${nx * ny}`);

  const index = maps[String(LEVEL)];
  const base = `https://tiles.isometriccity.com/regions/${city.region}`;
  const composites = [];
  const jobs = [];
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) jobs.push([x, y]);
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (jobs.length) {
      const [x, y] = jobs.pop();
      const buf = await getTile(base, index, LEVEL, x, y);
      if (!buf) continue;
      const png = await sharp(buf).png().toBuffer();
      composites.push({ input: png, left: (x - tx0) * TS, top: (y - ty0) * TS });
    }
  }));

  const flat = await sharp({
    create: { width: nx * TS, height: ny * TS, channels: 3, background: { r: 168, g: 192, b: 108 } },
  }).composite(composites).png().toBuffer();

  const left = Math.round((X0 - tx0 * TILE_SPAN) * SCALE);
  const top = Math.round((Y0 - ty0 * TILE_SPAN) * SCALE);
  const width = Math.round((X1 - X0) * SCALE);
  const height = Math.round((Y1 - Y0) * SCALE);
  const outDir = path.join(OUT_ROOT, city.id);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `reference_${Math.round(wm)}m.png`);
  await sharp(flat).extract({ left, top, width, height }).resize(1600, 900, { kernel: "lanczos3" }).png().toFile(out);
  console.log(`[${city.id}] → ${out}`);
}

(async () => {
  const want = process.argv.slice(2);
  const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
  for (const c of list) {
    try { await stitchCity(c); } catch (e) { console.error(`[${c.id}] 失败：${e.message}`); }
  }
})();
