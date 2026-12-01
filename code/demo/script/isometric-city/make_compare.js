/**
 * 生成每座城市的对比图：原版（同相机拼图） vs Demo（Unity 复刻）。
 * 运行：node make_compare.js [cityId...]
 * 输出（art/探索/isometric-city复刻/<cityId>/）：
 *   compare_full.png     左右并排
 *   compare_overlay.png  50% 叠加（看街道/建筑是否重合）
 *   compare_detail.png   中心细部 1.5x 并排
 */
const fs = require("fs");
const path = require("path");
const sharp = require("D:/gitcode/isometric-city/node_modules/sharp");
const CITIES = require("./cities.config.js");

const REPO = path.join(__dirname, "../../../..");
const OUT_ROOT = path.join(REPO, "art/探索/isometric-city复刻");
const W = 1600, H = 900, HEAD = 64;

function pick(dir, prefix) {
  // 优先用线上默认视图截图（与 Demo 相机参数完全一致）；没有才退回拼接图
  if (prefix === "reference_") {
    const site = path.join(dir, "reference_site_1600x900.png");
    if (fs.existsSync(site)) return site;
  }
  const f = fs.readdirSync(dir).find((n) => n.startsWith(prefix) && n.endsWith(".png"));
  return f ? path.join(dir, f) : null;
}

function header(width, left, right) {
  return Buffer.from(`<svg width="${width}" height="${HEAD}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#10141c"/>
    <text x="${W / 2}" y="42" font-family="Segoe UI, Arial" font-size="25" fill="#e8eef8" text-anchor="middle">${left}</text>
    <text x="${W + W / 2}" y="42" font-family="Segoe UI, Arial" font-size="25" fill="#e8eef8" text-anchor="middle">${right}</text>
    <line x1="${W}" y1="0" x2="${W}" y2="${H + HEAD}" stroke="#2a3446" stroke-width="2"/>
  </svg>`);
}

async function build(city) {
  const dir = path.join(OUT_ROOT, city.id);
  const refPath = pick(dir, "reference_");
  const demoPath = pick(dir, "overview_");
  if (!refPath || !demoPath) {
    console.error(`[${city.id}] 缺少 reference_/overview_ 图片`);
    return;
  }
  const left = await sharp(refPath).resize(W, H).png().toBuffer();
  const right = await sharp(demoPath).resize(W, H).png().toBuffer();

  await sharp({ create: { width: W * 2, height: H + HEAD, channels: 3, background: "#10141c" } })
    .composite([
      { input: header("", "isometric-city (original · same camera)", `Demo · Unity (${city.title})`), left: 0, top: 0 },
      { input: left, left: 0, top: HEAD },
      { input: right, left: W, top: HEAD },
    ])
    .png().toFile(path.join(dir, "compare_full.png"));

  // 50% 叠加
  const half = await sharp(right).ensureAlpha(0.5).png().toBuffer();
  await sharp(left).composite([{ input: half, left: 0, top: 0 }]).png()
    .toFile(path.join(dir, "compare_overlay.png"));

  // 中心细部 1.5x
  const crop = { left: 480, top: 270, width: 640, height: 360 };
  const l2 = await sharp(left).extract(crop).resize(960, 540, { kernel: "lanczos3" }).png().toBuffer();
  const r2 = await sharp(right).extract(crop).resize(960, 540, { kernel: "lanczos3" }).png().toBuffer();
  const h2 = Buffer.from(`<svg width="1920" height="${HEAD}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#10141c"/>
    <text x="480" y="42" font-family="Segoe UI, Arial" font-size="24" fill="#e8eef8" text-anchor="middle">original</text>
    <text x="1440" y="42" font-family="Segoe UI, Arial" font-size="24" fill="#e8eef8" text-anchor="middle">Demo</text>
  </svg>`);
  await sharp({ create: { width: 1920, height: 540 + HEAD, channels: 3, background: "#10141c" } })
    .composite([
      { input: h2, left: 0, top: 0 },
      { input: l2, left: 0, top: HEAD },
      { input: r2, left: 960, top: HEAD },
    ])
    .png().toFile(path.join(dir, "compare_detail.png"));

  console.log(`[${city.id}] 对比图已生成 → ${dir}`);
}

(async () => {
  const want = process.argv.slice(2);
  const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
  for (const c of list) await build(c);
})();
