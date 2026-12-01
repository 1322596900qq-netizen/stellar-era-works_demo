/**
 * 把 isometric-city 各城市的 OSM 数据转成 Unity Demo 用的城市数据。
 *
 * 输入：Overpass `out geom` 的 JSON（公路、建筑、土地利用、水系、铁路）。
 * 输出：Unity `Assets/StreamingAssets/IsometricCity/<cityId>.json` + `manifest.json`
 *
 * 投影与 isometric-city 完全一致：WGS84 → ECEF → 以区域 origin 为原点的 ENU（东、北、天），
 * 再由 Unity 侧把 (e, n, u) 映射成 (x, y, z) = (e, u, n)。街道方位、宽度、间距因此与被复刻对象一致。
 *
 * 建筑不再画成立方体：保留真实 OSM 脚印（真实大小与朝向），高度取 OSM 标签估计，
 * 屋顶按类型近似成「平屋顶 / 四坡屋顶」（Unity 侧挤出）。对应 pipeline/page/renderer.ts 里
 * `data.b` 的脚印挤出 + 墙/屋顶配色逻辑（LoD2 网格在公开数据里拿不到，只能用 OSM 脚印近似）。
 *
 * 用法：node build_city_data.js [cityId...]
 */
const fs = require("fs");
const path = require("path");
const CITIES = require("./cities.config.js");

const OSM_DIR = "D:/gitcode/osm";
const OUT_DIR = path.join(__dirname, "../../stellar-era-works-demo/Assets/StreamingAssets/IsometricCity");

// ---- WGS84 / ENU（每个城市一套，按区域 origin 建系） -----------------------
const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const RAD = Math.PI / 180;

function llhToEcef(lat, lon, h) {
  const p = lat * RAD, l = lon * RAD;
  const N = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2);
  return [(N + h) * Math.cos(p) * Math.cos(l), (N + h) * Math.cos(p) * Math.sin(l), (N * (1 - E2) + h) * Math.sin(p)];
}

/** 为某个区域 origin 建立投影器。 */
function makeProjector(origin) {
  const P0 = origin.lat * RAD, L0 = origin.lon * RAD;
  const O = llhToEcef(origin.lat, origin.lon, 0);
  const EAST = [-Math.sin(L0), Math.cos(L0), 0];
  const NORTH = [-Math.sin(P0) * Math.cos(L0), -Math.sin(P0) * Math.sin(L0), Math.cos(P0)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** [lon, lat] → ENU [east, north]（地面，u=0）。 */
  return function toEnu(lon, lat) {
    const p = llhToEcef(lat, lon, 0);
    const d = [p[0] - O[0], p[1] - O[1], p[2] - O[2]];
    return [dot(EAST, d), dot(NORTH, d)];
  };
}

// ---- 道路宽度（照抄 pipeline/src/roadspec.ts） -----------------------------
const ROAD = {
  motorway: [11, false], trunk: [10, false], primary: [13, true], secondary: [10, true], tertiary: [8, true],
  motorway_link: [5, false], trunk_link: [5, false], primary_link: [5, true], secondary_link: [5, true], tertiary_link: [5, true],
  unclassified: [6.5, true], residential: [6.5, true], living_street: [5, true], service: [4, false], road: [6, true],
  busway: [7, true], track: [3, false], raceway: [8, false],
};
const isOneway = (t) => t.oneway === "yes" || t.oneway === "-1" || t.junction === "roundabout" || t.highway === "motorway";
function roadWidth(t) {
  const road = ROAD[t.highway];
  if (!road) return 0;
  const lanes = Number(t.lanes) || 0;
  const w = Number(String(t.width).replace(",", "."));
  return w > 1 && w < 60 ? w : lanes ? lanes * 3.3 : road[0] * (isOneway(t) && road[0] > 7 ? 0.6 : 1);
}
const isStone = (t) => ["sett", "cobblestone", "unhewn_cobblestone", "paving_stones", "stone", "granite"].includes(t.surface);
const isCarFree = (t) => {
  const access = t.motor_vehicle ?? t.motorcar ?? t.vehicle ?? t.access;
  return ["no", "agricultural", "forestry"].includes(access) || (t.highway === "living_street" && isStone(t));
};
/** export.ts 的类别：0 高速/快速路，1 主干，2 次干，3 三级，4 居住区/未分类，5 服务道/生活街道，6 禁车道 */
const CLS = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, unclassified: 4, residential: 4, living_street: 5, service: 5 };
/** 步行类（不在 ROAD 里）：path/plaza 等，用来铺浅色地面 */
const PATH_W = { footway: 2.5, path: 2.5, pedestrian: 4, cycleway: 2.5, steps: 2, living_street: 5, bridleway: 2 };

// ---- 工具 -----------------------------------------------------------------
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;

/** Douglas-Peucker（ENU 平面，容差米）。 */
function simplify(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    if (j <= i + 1) continue;
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = pts[k];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > best) { best = d; bi = k; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([i, bi], [bi, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** 等距重采样：最多每 step 米一个点（贴地画带子用）。 */
function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

function ringArea(pts) {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return s / 2;
}
function bboxDim(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x1 - x0, y1 - y0];
}

/** 建筑高度（米）：OSM height → building:levels → 按类型估计。 */
function buildingHeight(t) {
  const h = parseFloat(String(t.height ?? t["building:height"] ?? "").replace(",", "."));
  if (Number.isFinite(h) && h > 1 && h < 400) return h;
  const lv = parseFloat(String(t["building:levels"] ?? "").replace(",", "."));
  if (Number.isFinite(lv) && lv > 0) return lv * 3.2 + 1.2;
  const b = String(t.building ?? t.amenity ?? "");
  if (/^(church|cathedral|temple|mosque|synagogue)$/.test(b)) return 22;
  if (/^(apartments|residential|dormitory)$/.test(b)) return 16;
  if (/^(hotel|office|commercial|retail|supermarket|department_store)$/.test(b)) return 15;
  if (/^(school|university|hospital|public|civic|government)$/.test(b)) return 14;
  if (/^(industrial|warehouse|factory|hangar)$/.test(b)) return 9;
  if (/^(garage|garages|carport|shed|hut|roof|kiosk|garage_boxes)$/.test(b)) return 3.2;
  if (/^(house|detached|terrace|bungalow|farm|villa|yes)$/.test(b)) return 10;
  return 12;
}

/**
 * 屋顶形态：1 = 四坡/坡屋顶，0 = 平屋顶。
 * 优先 roof:shape；否则按建筑类型与占地猜（参考 renderer.ts 的风格观感，不求准确）。
 */
function roofShape(t, area, defaultFlat) {
  const rs = String(t["roof:shape"] || "").toLowerCase();
  if (["flat", "skillion", "lean_to"].includes(rs)) return 0;
  if (["gabled", "hipped", "half-hipped", "pyramidal", "gambrel", "mansard", "round", "dome", "onion", "saltbox"].includes(rs)) return 1;
  if (defaultFlat) return 0; // 特拉维夫这类以平屋顶为主的城市
  const b = String(t.building || "");
  if (/^(church|cathedral|chapel|temple|mosque|synagogue)/.test(b)) return 1;
  if (/^(shed|garage|garages|carport|hut|kiosk|warehouse|industrial|factory|hangar|silo|storage_tank|roof|roofs)$/.test(b)) return 0;
  if (/^(apartments|residential|house|detached|semidetached_house|terrace|bungalow|villa|dormitory|civic)$/.test(b)) return area < 3000 ? 1 : 0;
  if (/^(commercial|retail|office|hotel|supermarket|department_store|mall|school|university|hospital)$/.test(b)) return area < 1200 ? 1 : 0;
  return area < 900 ? 1 : 0;
}

/** 土地利用分类 → 调色板键（照抄 page/ground.ts 的 FILL / STYLED_FILL）。 */
function areaKind(t) {
  const lu = t.landuse, nat = t.natural, lei = t.leisure, am = t.amenity, ww = t.waterway;
  if (ww === "riverbank" || ww === "dock" || lu === "reservoir" || lu === "basin" || nat === "water" || lei === "swimming_pool") return "water";
  if (lu === "residential") return "residential";
  if (["commercial", "retail"].includes(lu)) return "commercial";
  if (["industrial", "port", "military", "depot", "garages", "railway"].includes(lu)) return "industrial";
  if (lu === "cemetery" || am === "grave_yard") return "cemetery";
  if (lu === "grass" || lu === "meadow" || lu === "village_green") return "meadow";
  if (lu === "forest" || nat === "wood") return "wood";
  if (lu === "allotments") return "allotments";
  if (lu === "orchard") return "orchard";
  if (lu === "vineyard") return "vineyard";
  if (lu === "farmland") return "farm";
  if (lu === "construction") return "construction";
  if (lu === "quarry" || lu === "landfill") return "dirt";
  if (lu === "brownfield" || lu === "greenfield") return "scrub";
  if (nat === "scrub" || nat === "heath") return "scrub";
  if (nat === "sand" || nat === "beach") return "sand";
  if (lei === "park" || lei === "garden" || lei === "golf_course" || nat === "grassland") return "park";
  if (lei === "pitch" || lei === "track") return "pitch";
  if (lei === "playground") return "playground";
  if (lei === "common") return "park";
  if (lei === "nature_reserve") return "wood";
  if (am === "parking" || am === "parking_space" || lei === "parking") return "parking";
  if (am === "school" || am === "university" || am === "college") return "campus";
  if (am === "hospital") return "campus";
  if (t.highway === "pedestrian" || t.area === "yes" && t.highway === "footway") return "paving";
  return null;
}

/** 绘制顺序（page/ground.ts AREA_ORDER 的简化版：先大面，后细节）。 */
const AREA_ORDER = ["residential", "commercial", "industrial", "campus", "farm", "meadow", "orchard", "vineyard", "allotments",
  "dirt", "construction", "cemetery", "scrub", "wood", "park", "sand", "parking", "paving", "pitch", "playground", "water"];

const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** 把一个 OSM 脚印转成 Demo 的建筑条目（真实多边形 + 高度 + 屋顶形态）。 */
function pushBuilding(ring, tags, buildings, state, defaultFlat) {
  if (ring.length < 3) return;
  const area = Math.abs(ringArea(ring));
  if (area < 8) return;
  // 闭合环做 Douglas-Peucker：首尾同点参与，简化后去掉重复尾点
  let s = simplify([...ring, ring[0]], 0.45);
  if (s.length > 2 && s[0][0] === s[s.length - 1][0] && s[0][1] === s[s.length - 1][1]) s = s.slice(0, -1);
  if (s.length > 64) {
    s = simplify([...ring, ring[0]], 1.2);
    if (s.length > 2 && s[0][0] === s[s.length - 1][0] && s[0][1] === s[s.length - 1][1]) s = s.slice(0, -1);
  }
  if (s.length < 3 || s.length > 64) return;
  const [w, d] = bboxDim(s);
  if (w < 1.2 || d < 1.2) return;
  const h = buildingHeight(tags);
  const seed = ++state.seed;
  const shape = roofShape(tags, area, defaultFlat);
  // 坡屋顶偏红/棕瓦，平屋顶偏灰/砾石（偶尔绿屋顶），避免整城一个色
  const roofPalette = shape === 1 ? [0, 0, 1, 1, 2, 3] : [3, 5, 7, 7, 5, 6];
  buildings.push({
    p: s.flatMap((q) => [r2(q[0]), r2(q[1])]),
    h: r1(h),
    w: Math.floor(hash(seed) * 6),
    r: roofPalette[Math.floor(hash(seed * 3.7) * roofPalette.length)],
    s: shape,
  });
}

/** 处理一个城市。 */
function buildCity(city) {
  const INPUT = path.join(OSM_DIR, `${city.id}-osm.json`);
  if (!fs.existsSync(INPUT)) {
    console.error(`[${city.id}] 缺少 OSM 输入：${INPUT}`);
    return false;
  }
  const toEnu = makeProjector(city.origin);
  const raw = JSON.parse(fs.readFileSync(INPUT, "utf8"));
  const elements = raw.elements || [];
  console.log(`[${city.id}] OSM 元素：${elements.length}`);

  const roads = [];
  const rails = [];
  const areas = [];
  const buildings = [];
  const state = { seed: 0 };
  const defaultFlat = !!city.defaultFlat;
  const vertexUse = new Map(); // "lon,lat" -> { n, w }
  const vertexPos = new Map();

  function addVertexUse(lon, lat, w) {
    const k = lon.toFixed(7) + "," + lat.toFixed(7);
    const u = vertexUse.get(k) || { n: 0, w: 0 };
    u.n++;
    if (w > u.w) u.w = w;
    vertexUse.set(k, u);
    if (!vertexPos.has(k)) vertexPos.set(k, toEnu(lon, lat));
  }

  for (const el of elements) {
    const t = el.tags || {};
    if (!el.geometry && !el.members) continue;

    // ---- 关系（多边形的 outer 环）----
    if (el.type === "relation" && el.members) {
      const outer = el.members.filter((m) => m.type === "way" && m.geometry && m.role !== "inner");
      if (!outer.length) continue;
      if (t.building && t.building !== "no") {
        for (const m of outer) {
          const ring = m.geometry.map((p) => toEnu(p.lon, p.lat)).filter(Boolean);
          if (ring.length >= 3) pushBuilding(ring, t, buildings, state, defaultFlat);
        }
        continue;
      }
      const k = areaKind(t);
      if (!k) continue;
      for (const m of outer) {
        const ring = simplify(m.geometry.map((p) => toEnu(p.lon, p.lat)), 0.3);
        if (ring.length >= 3 && Math.abs(ringArea(ring)) > 6) areas.push({ k, p: ring.flatMap((q) => [r2(q[0]), r2(q[1])]) });
      }
      continue;
    }

    const g = el.geometry;
    if (!g || g.length < 2) continue;

    // ---- 建筑（闭合 way）----
    if (t.building && t.building !== "no" && g.length >= 4) {
      const first = g[0], last = g[g.length - 1];
      if (first.lat === last.lat && first.lon === last.lon) {
        pushBuilding(g.slice(0, -1).map((p) => toEnu(p.lon, p.lat)), t, buildings, state, defaultFlat);
        continue;
      }
    }

    // ---- 公路 ----
    if (t.highway) {
      const isTunnel = t.tunnel === "yes" || t.tunnel === "building_passage" || String(t.layer ?? "").startsWith("-") || t.covered === "yes";
      if (isTunnel) continue;
      const road = ROAD[t.highway];
      const pts = simplify(g.map((p) => toEnu(p.lon, p.lat)), 0.35);
      if (road) {
        const w = roadWidth(t);
        if (w <= 0) continue;
        const cls = isCarFree(t) ? 6 : CLS[String(t.highway).replace("_link", "")] ?? 5;
        roads.push({ c: cls, w: r2(w), o: isOneway(t) ? 1 : 0, n: Number(t.lanes) || 0, l: resample(pts, 5).flatMap((q) => [r2(q[0]), r2(q[1])]) });
        for (const p of g) addVertexUse(p.lon, p.lat, w);
      } else if (PATH_W[t.highway] && t.highway !== "steps") {
        roads.push({ c: 7, w: PATH_W[t.highway], o: 0, n: 1, l: resample(pts, 5).flatMap((q) => [r2(q[0]), r2(q[1])]) });
      }
      continue;
    }

    // ---- 铁路 ----
    if (t.railway) {
      if (t.railway !== "rail" && t.railway !== "light_rail" && t.railway !== "tram") continue;
      if (t.tunnel === "yes" || t.covered === "yes" || String(t.layer ?? "").startsWith("-")) continue;
      const pts = simplify(g.map((p) => toEnu(p.lon, p.lat)), 0.35);
      rails.push({ l: resample(pts, 4).flatMap((q) => [r2(q[0]), r2(q[1])]) });
      continue;
    }

    // ---- 面状地物 ----
    if (g.length >= 4) {
      const first = g[0], last = g[g.length - 1];
      if (first.lat === last.lat && first.lon === last.lon && !t.highway) {
        const k = areaKind(t);
        if (k) {
          const ring = simplify(g.slice(0, -1).map((p) => toEnu(p.lon, p.lat)), 0.3);
          if (ring.length >= 3 && Math.abs(ringArea(ring)) > 6) areas.push({ k, p: ring.flatMap((q) => [r2(q[0]), r2(q[1])]) });
        }
      }
    }
  }

  // ---- 海岸线：Overpass 的 coastline 是线不是面，这里按「向海一侧」拉成闭合水面 ----
  const coastWays = [];
  for (const el of elements) {
    if (el.type === "way" && el.tags && el.tags.natural === "coastline" && el.geometry && el.geometry.length >= 2) {
      coastWays.push(simplify(el.geometry.map((p) => toEnu(p.lon, p.lat)), 0.3));
    }
  }
  if (coastWays.length) {
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 5;
    const lines = [];
    for (const w of coastWays) {
      let placed = false;
      for (const L of lines) {
        if (near(L[L.length - 1], w[0])) { L.push(...w.slice(1)); placed = true; break; }
        if (near(L[L.length - 1], w[w.length - 1])) { L.push(...w.slice(0, -1).reverse()); placed = true; break; }
        if (near(L[0], w[w.length - 1])) { L.unshift(...w.slice(0, -1)); placed = true; break; }
        if (near(L[0], w[0])) { L.unshift(...w.slice(1).reverse()); placed = true; break; }
      }
      if (!placed) lines.push(w.slice());
    }
    const seaSign = city.seaSign ?? -1; // -1 = 海在 ENU 西侧（负东向），特拉维夫
    for (const L of lines) {
      if (L.length < 2) continue;
      const far = seaSign * 20000;
      const ring = [
        ...L,
        [L[L.length - 1][0] + far, L[L.length - 1][1]],
        [L[0][0] + far, L[0][1]],
      ];
      areas.push({ k: "water", p: ring.flatMap((q) => [r2(q[0]), r2(q[1])]) });
    }
  }

  // 路口圆盘（isometric-city 的 disks）：被 2 条以上道路共用的节点
  const junctions = [];
  for (const [k, u] of vertexUse) {
    if (u.n >= 2) {
      const p = vertexPos.get(k);
      junctions.push({ x: r2(p[0]), z: r2(p[1]), w: r2(u.w) });
    }
  }

  areas.sort((a, b) => AREA_ORDER.indexOf(a.k) - AREA_ORDER.indexOf(b.k));
  const centerEnu = toEnu(city.center.lon, city.center.lat);

  const out = {
    version: 2,
    title: city.title,
    source: "isometric-city · OpenStreetMap contributors (ODbL)",
    widthM: city.widthM,
    headingDeg: city.headingDeg,
    pitchDeg: 45,
    style: city.style,
    origin: [city.origin.lat, city.origin.lon],
    center: [r2(centerEnu[0]), r2(centerEnu[1])],
    roads,
    junctions,
    rails,
    areas,
    buildings,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const OUTPUT = path.join(OUT_DIR, `${city.id}.json`);
  fs.writeFileSync(OUTPUT, JSON.stringify(out));
  const kb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`[${city.id}] 道路 ${roads.length}，路口 ${junctions.length}，铁路 ${rails.length}，面 ${areas.length}，建筑 ${buildings.length} → ${OUTPUT}  ${kb(fs.statSync(OUTPUT).size)}`);
  return true;
}

const want = process.argv.slice(2);
const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
let ok = 0;
for (const c of list) if (buildCity(c)) ok++;

// 清单：顶部城市切换按钮用（只列本次实际生成的城市，避免缺数据时点空）
const manifest = list.map((c) => ({ id: c.id, title: c.title, widthM: c.widthM, headingDeg: c.headingDeg }));
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify({ version: 2, cities: manifest }));
console.log(`完成 ${ok}/${list.length}`);
process.exit(ok === list.length ? 0 : 1);
