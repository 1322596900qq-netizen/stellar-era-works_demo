/**
 * 用本机 Chrome 打开 isometric-city 线上版（斯图加特），截取「它自己运行起来」的对照图。
 * 运行：node screenshot_reference.js
 * 输出：art/探索/isometric-city复刻/reference_isometric_city_1600x900.png
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("D:/gitcode/isometric-city/node_modules/playwright-core");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(__dirname, "../../../../art/探索/isometric-city复刻/stuttgart/reference_site_1600x900.png");

(async () => {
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
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("[page]", e.message));
  await page.goto("https://isometriccity.com/stuttgart", { waitUntil: "load", timeout: 120000 });
  // 等瓦片金字塔和 3D 图层稳定：先等画布出现，再给瓦片加载留时间
  await page.waitForSelector("canvas", { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(35000);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await page.screenshot({ path: OUT });
  console.log("saved", OUT);
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
