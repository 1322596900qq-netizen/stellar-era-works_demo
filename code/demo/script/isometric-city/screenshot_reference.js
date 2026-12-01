/**
 * 用本机 Chrome 打开 isometric-city 线上版，逐城市截取「它自己运行起来」的对照图。
 * 运行：node screenshot_reference.js [cityId...]（不传则全部）
 * 输出：art/探索/isometric-city复刻/<city>/reference_site_1600x900.png
 */
const path = require("path");
const fs = require("fs");
const CITIES = require("./cities.config.js");
const { chromium } = require("D:/gitcode/isometric-city/node_modules/playwright-core");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ROOT = path.join(__dirname, "../../../../art/探索/isometric-city复刻");

(async () => {
  const want = process.argv.slice(2);
  const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
      "--hide-scrollbars",
    ],
  });
  for (const city of list) {
    const out = path.join(ROOT, city.id, "reference_site_1600x900.png");
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.log("[page]", e.message));
    const url = city.id === "bratislava"
      ? "https://bratislava.jantursky.com/"
      : "https://isometriccity.com/" + city.id;
    await page.goto(url, { waitUntil: "load", timeout: 120000 });
    await page.waitForSelector("canvas", { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(35000);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out });
    console.log("saved", out);
    await page.close();
  }
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
