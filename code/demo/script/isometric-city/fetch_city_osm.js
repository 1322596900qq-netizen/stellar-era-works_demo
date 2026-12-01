/**
 * 从 Overpass 抓取各城市的 OSM 原始数据（`out geom`，建筑/道路/土地利用/水系/铁路）。
 *
 * 用法：node fetch_city_osm.js [cityId...]
 * 输出：D:\gitcode\osm\<cityId>-osm.json
 *
 * 大 bbox 单次查询会被 Overpass 长时间挂起，这里按 N×N 网格切片抓取再按 type/id 合并去重。
 * 只保留能公开访问的镜像：overpass.openstreetmap.fr（其余端点在本机不可用或拒绝服务）。
 */
const https = require("https");
const fs = require("fs");
const path = require("path");
const CITIES = require("./cities.config.js");

const ENDPOINT = "https://overpass.openstreetmap.fr/api/interpreter";
const OUT_DIR = "D:/gitcode/osm";

function bboxOf(city, i, j, grid) {
  const dLat = city.radiusM / 111320;
  const dLon = city.radiusM / (111320 * Math.cos((city.center.lat * Math.PI) / 180));
  const s = city.center.lat - dLat, n = city.center.lat + dLat;
  const w = city.center.lon - dLon, e = city.center.lon + dLon;
  const lat0 = s + (n - s) * i / grid, lat1 = s + (n - s) * (i + 1) / grid;
  const lon0 = w + (e - w) * j / grid, lon1 = w + (e - w) * (j + 1) / grid;
  return [lat0, lon0, lat1, lon1].map((v) => v.toFixed(7)).join(",");
}

function query(bbox) {
  return `[out:json][timeout:180];
(
  way["highway"](${bbox});
  way["building"](${bbox});
  relation["building"](${bbox});
  way["landuse"](${bbox});
  relation["landuse"](${bbox});
  way["natural"](${bbox});
  relation["natural"](${bbox});
  way["natural"="coastline"](${bbox});
  way["leisure"](${bbox});
  relation["leisure"](${bbox});
  way["waterway"](${bbox});
  relation["waterway"](${bbox});
  way["railway"](${bbox});
  way["amenity"](${bbox});
  relation["amenity"](${bbox});
  way["area:highway"](${bbox});
);
out geom;`;
}

function post(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname, method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(body),
        "Accept": "application/json",
        "User-Agent": "isometric-city-study/1.0 (academic comparison; contact: local)",
      },
      timeout: 300000,
    }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}: ${data.slice(0, 300)}`));
        try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("JSON 解析失败：" + data.slice(0, 200))); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("请求超时")));
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function fetchCity(city) {
  const grid = city.grid || 2;
  const seen = new Map();
  let lastErr = null;
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const bbox = bboxOf(city, i, j, grid);
      let ok = false;
      for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
        try {
          console.log(`[${city.id}] 网格 ${i},${j} 第 ${attempt} 次 ${bbox}`);
          const t0 = Date.now();
          const json = await post(ENDPOINT, "data=" + encodeURIComponent(query(bbox)));
          const els = json.elements || [];
          for (const el of els) seen.set(`${el.type}/${el.id}`, el);
          console.log(`[${city.id}] 网格 ${i},${j} 元素 ${els.length}，累计 ${seen.size}，${((Date.now() - t0) / 1000).toFixed(0)}s`);
          ok = true;
        } catch (e) {
          lastErr = e;
          console.warn(`[${city.id}] 失败：${e.message}`);
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
      if (!ok) {
        console.error(`[${city.id}] 网格 ${i},${j} 放弃：${lastErr && lastErr.message}`);
        return false;
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, `${city.id}-osm.json`);
  fs.writeFileSync(out, JSON.stringify({ elements: [...seen.values()] }));
  console.log(`[${city.id}] → ${out}  ${(fs.statSync(out).size / 1048576).toFixed(1)} MB，元素 ${seen.size}`);
  return true;
}

(async () => {
  const want = process.argv.slice(2);
  const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
  let ok = 0;
  for (const c of list) if (await fetchCity(c)) ok++;
  console.log(`完成 ${ok}/${list.length}`);
  process.exit(ok === list.length ? 0 : 1);
})();
