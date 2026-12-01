/**
 * 把 isometric-city 各城市的 OSM 数据转成 Unity Demo 用的城市数据（P2：支持 multipolygon 拼环 + 内环洞 h）。
 *
 * 输入：Overpass `out geom` 的 JSON（公路、建筑、土地利用、水系、铁路）。
 * 输出：Unity `Assets/StreamingAssets/IsometricCity/<cityId>.json` + `manifest.json`
 *
 * 投影与 isometric-city 完全一致：WGS84 → ECEF → 以区域 origin 为原点的 ENU（东、北、天），
 * 再由 Unity 侧把 (e, n, u) 映射成 (x, y, z) = (e, u, n)。
 *
 * P2 关键修复：
 *   1) OSM relation (multipolygon) 的多段开放 outer / inner way 先按端点首尾拼接成真正闭合环，
 *      彻底解决布拉迪斯拉发多瑙河南岸被淹没、左下角河面出现绿色斜切三角的问题；
 *   2) 保留 role === "inner" 内环洞并归属到对应外环，以 Unity JsonUtility 兼容格式 `h: [{ p: [...] }]` 导出；
 *   3) 补全 waterway=river / natural=water / place=square 等标签，确保 style 字段总是写入城市预设名。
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
const CLS = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, unclassified: 4, residential: 4, living_street: 5, service: 5 };
const PATH_W = { footway: 2.5, path: 2.5, pedestrian: 4, cycleway: 2.5, steps: 2, living_street: 5, bridleway: 2 };

// ---- 工具 -----------------------------------------------------------------
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const dist2D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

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

function simplifyRing(ring, tol) {
  if (ring.length < 3) return [];
  let s = simplify([...ring, ring[0]], tol);
  if (s.length > 2 && dist2D(s[0], s[s.length - 1]) < 1e-4) s = s.slice(0, -1);
  return s;
}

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

function pointInRing(pt, ring) {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * 将 OSM multipolygon 的多条开放/闭合 way 拼接为真正的闭合环列表。
 * 彻底解决多瑙河、大型公园/林地被拆成多条开放 way 时，首尾强行直连造成横穿地图大三角或淹没河岸的问题。
 */
function stitchWaysToRings(wayList, tol = 2.0, allowNearClose = 35.0) {
  const closed = [];
  const open = [];

  for (const raw of wayList) {
    if (!raw || raw.length < 2) continue;
    const pts = raw.slice();
    if (pts.length >= 4 && dist2D(pts[0], pts[pts.length - 1]) <= tol) {
      pts.pop();
      if (pts.length >= 3) closed.push(pts);
    } else {
      open.push(pts);
    }
  }

  // 迭代首尾拼接（允许翻转片段方向）
  let merged = true;
  while (merged && open.length > 0) {
    merged = false;
    for (let i = 0; i < open.length; i++) {
      const a = open[i];
      if (a.length >= 4 && dist2D(a[0], a[a.length - 1]) <= tol) {
        a.pop();
        if (a.length >= 3) closed.push(a);
        open.splice(i, 1);
        merged = true;
        break;
      }
      for (let j = i + 1; j < open.length; j++) {
        const b = open[j];
        const a0 = a[0], a1 = a[a.length - 1], b0 = b[0], b1 = b[b.length - 1];
        if (dist2D(a1, b0) <= tol) {
          a.push(...b.slice(1));
        } else if (dist2D(a1, b1) <= tol) {
          a.push(...b.slice(0, -1).reverse());
        } else if (dist2D(a0, b1) <= tol) {
          a.unshift(...b.slice(0, -1));
        } else if (dist2D(a0, b0) <= tol) {
          a.unshift(...b.slice(1).reverse());
        } else {
          continue;
        }
        open.splice(j, 1);
        merged = true;
        break;
      }
      if (merged) break;
    }
  }

  // 处理被 Overpass bbox 截断后残留的开放链：
  // 1) 若首尾间距很小（<= allowNearClose），直接平滑闭合；
  // 2) 若恰好剩 2 条较长开放岸线（如河流两岸被 bbox 截断），按最近端点对闭合；
  // 3) 其余单条大开口残弧直接丢弃，绝不拉出横穿城区的错误大弦！
  const remaining = [];
  for (const chain of open) {
    if (chain.length >= 3 && dist2D(chain[0], chain[chain.length - 1]) <= allowNearClose) {
      closed.push(chain);
    } else if (chain.length >= 2) {
      remaining.push(chain);
    }
  }

  if (remaining.length === 2) {
    const a = remaining[0], b = remaining[1];
    const dSame = dist2D(a[a.length - 1], b[0]) + dist2D(b[b.length - 1], a[0]);
    const dRev = dist2D(a[a.length - 1], b[b.length - 1]) + dist2D(b[0], a[0]);
    const combined = dSame <= dRev ? [...a, ...b] : [...a, ...b.slice().reverse()];
    if (combined.length >= 3) closed.push(combined);
  }

  return closed;
}

/** 将内环洞归属到包含它的最小外环。 */
function assignHolesToOuters(outerRings, innerRings) {
  const groups = outerRings.map((ring) => ({
    outer: ring,
    area: Math.abs(ringArea(ring)),
    holes: [],
  }));
  for (const hole of innerRings) {
    if (hole.length < 3 || Math.abs(ringArea(hole)) < 4) continue;
    const probe = hole[0];
    let best = null;
    for (const g of groups) {
      if (pointInRing(probe, g.outer)) {
        if (!best || g.area < best.area) best = g;
      }
    }
    if (best) best.holes.push(hole);
  }
  return groups;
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

function roofShape(t, area, defaultFlat) {
  const rs = String(t["roof:shape"] || "").toLowerCase();
  if (["flat", "skillion", "lean_to"].includes(rs)) return 0;
  if (["gabled", "hipped", "half-hipped", "pyramidal", "gambrel", "mansard", "round", "dome", "onion", "saltbox"].includes(rs)) return 1;
  if (defaultFlat) return 0;
  const b = String(t.building || "");
  if (/^(church|cathedral|chapel|temple|mosque|synagogue)/.test(b)) return 1;
  if (/^(shed|garage|garages|carport|hut|kiosk|warehouse|industrial|factory|hangar|silo|storage_tank|roof|roofs)$/.test(b)) return 0;
  if (/^(apartments|residential|house|detached|semidetached_house|terrace|bungalow|villa|dormitory|civic)$/.test(b)) return area < 3000 ? 1 : 0;
  if (/^(commercial|retail|office|hotel|supermarket|department_store|mall|school|university|hospital)$/.test(b)) return area < 1200 ? 1 : 0;
  return area < 900 ? 1 : 0;
}

/** 土地利用分类 → 调色板键（补全 river / water / square / stadium）。 */
function areaKind(t) {
  const lu = t.landuse, nat = t.natural, lei = t.leisure, am = t.amenity, ww = t.waterway;
  if (ww === "riverbank" || ww === "river" || ww === "dock" || lu === "reservoir" || lu === "basin" || nat === "water" || t.water || lei === "swimming_pool") return "water";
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
  if (lei === "park" || lei === "garden" || lei === "golf_course" || lei === "common" || lu === "recreation_ground" || nat === "grassland") return "park";
  if (lei === "pitch" || lei === "track" || lei === "stadium") return "pitch";
  if (lei === "playground") return "playground";
  if (lei === "nature_reserve") return "wood";
  if (am === "parking" || am === "parking_space" || lei === "parking") return "parking";
  if (am === "school" || am === "university" || am === "college" || am === "hospital") return "campus";
  if (t.highway === "pedestrian" || (t.area === "yes" && t.highway === "footway") || t.place === "square") return "paving";
  return null;
}

const AREA_ORDER = ["residential", "commercial", "industrial", "campus", "farm", "meadow", "orchard", "vineyard", "allotments",
  "dirt", "construction", "cemetery", "scrub", "wood", "park", "sand", "parking", "paving", "pitch", "playground", "water"];

const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

function packFlat(ring) {
  return ring.flatMap((q) => [r2(q[0]), r2(q[1])]);
}

/** 把一个 OSM 脚印（可带内环洞）转成 Demo 的建筑条目。 */
function pushBuilding(ring, holes, tags, buildings, state, defaultFlat) {
  if (ring.length < 3) return;
  const area = Math.abs(ringArea(ring));
  if (area < 8) return;
  let s = simplifyRing(ring, 0.45);
  if (s.length > 64) s = simplifyRing(ring, 1.2);
  if (s.length < 3 || s.length > 64) return;
  const [w, d] = bboxDim(s);
  if (w < 1.2 || d < 1.2) return;

  const packedHoles = [];
  if (holes && holes.length) {
    for (const hr of holes) {
      const sh = simplifyRing(hr, 0.45);
      if (sh.length >= 3 && Math.abs(ringArea(sh)) >= 4) {
        packedHoles.push({ p: packFlat(sh) });
      }
    }
  }

  const h = buildingHeight(tags);
  const seed = ++state.seed;
  // 带天井内环洞的合院建筑强制走平屋顶（避免坡屋顶横穿天井）
  const shape = packedHoles.length > 0 ? 0 : roofShape(tags, area, defaultFlat);
  const roofPalette = shape === 1 ? [0, 0, 1, 1, 2, 3] : [3, 5, 7, 7, 5, 6];
  const entry = {
    p: packFlat(s),
    h: r1(h),
    w: Math.floor(hash(seed) * 6),
    r: roofPalette[Math.floor(hash(seed * 3.7) * roofPalette.length)],
    s: shape,
  };
  if (packedHoles.length > 0) entry.hl = packedHoles;
  buildings.push(entry);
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
  const vertexUse = new Map();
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

    // ---- 关系（multipolygon：先拼环、再归属 inner 洞）----
    if (el.type === "relation" && el.members) {
      const outerWays = el.members
        .filter((m) => m.type === "way" && m.geometry && m.geometry.length >= 2 && m.role !== "inner")
        .map((m) => m.geometry.map((p) => toEnu(p.lon, p.lat)).filter(Boolean));
      if (!outerWays.length) continue;

      const innerWays = el.members
        .filter((m) => m.type === "way" && m.geometry && m.geometry.length >= 2 && m.role === "inner")
        .map((m) => m.geometry.map((p) => toEnu(p.lon, p.lat)).filter(Boolean));

      const outerRings = stitchWaysToRings(outerWays, 2.5, 40.0);
      if (!outerRings.length) continue;
      const innerRings = stitchWaysToRings(innerWays, 2.5, 25.0);
      const groups = assignHolesToOuters(outerRings, innerRings);

      if (t.building && t.building !== "no") {
        for (const g of groups) {
          pushBuilding(g.outer, g.holes, t, buildings, state, defaultFlat);
        }
        continue;
      }

      const k = areaKind(t);
      if (!k) continue;
      for (const g of groups) {
        const outer = simplifyRing(g.outer, 0.35);
        if (outer.length < 3 || Math.abs(ringArea(outer)) <= 6) continue;
        const entry = { k, p: packFlat(outer) };
        const packedHoles = [];
        for (const hr of g.holes) {
          const sh = simplifyRing(hr, 0.35);
          if (sh.length >= 3 && Math.abs(ringArea(sh)) > 6) {
            packedHoles.push({ p: packFlat(sh) });
          }
        }
        if (packedHoles.length > 0) entry.hl = packedHoles;
        areas.push(entry);
      }
      continue;
    }

    const g = el.geometry;
    if (!g || g.length < 2) continue;

    // ---- 建筑（闭合 way）----
    if (t.building && t.building !== "no" && g.length >= 4) {
      const first = g[0], last = g[g.length - 1];
      if (first.lat === last.lat && first.lon === last.lon) {
        pushBuilding(g.slice(0, -1).map((p) => toEnu(p.lon, p.lat)), null, t, buildings, state, defaultFlat);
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
        roads.push({ c: cls, w: r2(w), o: isOneway(t) ? 1 : 0, n: Number(t.lanes) || 0, l: packFlat(resample(pts, 5)) });
        for (const p of g) addVertexUse(p.lon, p.lat, w);
      } else if (PATH_W[t.highway] && t.highway !== "steps") {
        roads.push({ c: 7, w: PATH_W[t.highway], o: 0, n: 1, l: packFlat(resample(pts, 5)) });
      }
      continue;
    }

    // ---- 铁路 ----
    if (t.railway) {
      if (t.railway !== "rail" && t.railway !== "light_rail" && t.railway !== "tram") continue;
      if (t.tunnel === "yes" || t.covered === "yes" || String(t.layer ?? "").startsWith("-")) continue;
      const pts = simplify(g.map((p) => toEnu(p.lon, p.lat)), 0.35);
      rails.push({ l: packFlat(resample(pts, 4)) });
      continue;
    }

    // ---- 面状地物 ----
    if (g.length >= 4) {
      const first = g[0], last = g[g.length - 1];
      if (first.lat === last.lat && first.lon === last.lon && !t.highway) {
        const k = areaKind(t);
        if (k) {
          const ring = simplifyRing(g.slice(0, -1).map((p) => toEnu(p.lon, p.lat)), 0.3);
          if (ring.length >= 3 && Math.abs(ringArea(ring)) > 6) areas.push({ k, p: packFlat(ring) });
        }
      }
    }
  }

  // ---- 海岸线：Overpass 的 coastline 是线不是面，按「向海一侧」拉成闭合水面 ----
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
    const seaSign = city.seaSign ?? -1;
    for (const L of lines) {
      if (L.length < 2) continue;
      const far = seaSign * 20000;
      const ring = [
        ...L,
        [L[L.length - 1][0] + far, L[L.length - 1][1]],
        [L[0][0] + far, L[0][1]],
      ];
      areas.push({ k: "water", p: packFlat(ring) });
    }
  }

  // 路口圆盘（被 2 条以上道路共用的节点）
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
    version: 3,
    title: city.title,
    source: "isometric-city · OpenStreetMap contributors (ODbL)",
    widthM: city.widthM,
    headingDeg: city.headingDeg,
    pitchDeg: 45,
    style: city.style || city.id,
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
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  const holeAreas = areas.filter((a) => a.hl && a.hl.length).length;
  const holeBldgs = buildings.filter((b) => b.hl && b.hl.length).length;
  console.log(`[${city.id}] 道路 ${roads.length}，路口 ${junctions.length}，铁路 ${rails.length}，面 ${areas.length}(带洞 ${holeAreas})，建筑 ${buildings.length}(带洞 ${holeBldgs}) → ${OUTPUT}  ${mb(fs.statSync(OUTPUT).size)}`);
  return true;
}

const want = process.argv.slice(2);
const list = want.length ? CITIES.filter((c) => want.includes(c.id)) : CITIES;
let ok = 0;
for (const c of list) if (buildCity(c)) ok++;

const manifest = list.map((c) => ({ id: c.id, title: c.title, widthM: c.widthM, headingDeg: c.headingDeg }));
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify({ version: 3, cities: manifest }));
console.log(`完成 ${ok}/${list.length}`);
process.exit(ok === list.length ? 0 : 1);
