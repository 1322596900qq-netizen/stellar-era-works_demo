using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 world/terrain_manager.js：
    /// 统一地形管理器（湖泊/核弹坑/山脉/河流/海岸与码头/城市沼泽·小湖·小山微地貌→自动升级城市公园）。
    /// </summary>
    public sealed class TerrainManager
    {
        public struct PoolSpot { public float x, y, r; }
        public struct TreeSpot { public float x, y, r, shade; }

        public struct BoundaryTensorSample
        {
            public bool valid;
            public float weight;
            public float tx;
            public float ty;
            public string kind;
        }

        public sealed class TerrainFeature
        {
            public string id;
            public string type; // "lake" | "crater" | "mountain" | "river" | "sea" | "marsh" | "urban_lake" | "urban_hill"
            public bool urbanGreen;
            public bool isPark;
            public float cx, cy;
            public float rx, ry, radius;
            public float blastR;
            public float halfWidth;
            public string side;
            public List<Vec2> poly;
            public List<Vec2> parkPoly;
            public List<Vec2> innerPoly;
            public List<Vec2> peakPoly;
            public List<Vec2> coastPts;
            public List<Vec2> riverPts;
            public List<PoolSpot> innerPools;
            public List<TreeSpot> trees;
            public string wildLabel;
            public string parkLabel;
        }

        public sealed class PortPier
        {
            public string id;
            public string kind;
            public float x, y, landY, w, h;
            public string label;
        }

        public readonly List<TerrainFeature> features = new List<TerrainFeature>();
        public readonly List<PortPier> ports = new List<PortPier>();
        public readonly List<RoadPortal> portPortals = new List<RoadPortal>();
        public readonly BayTerrainField bayField;

        public bool urbanGreenEnabled = true;
        public int urbanGreenSeedOffset = 0;
        public int FeaturesVersion { get; private set; } = 1;

        int _seq = 1;

        public TerrainManager()
        {
            bayField = new BayTerrainField(512, 14000f);
        }

        public void Clear()
        {
            features.Clear();
            ports.Clear();
            portPortals.Clear();
            bayField?.Clear();
            FeaturesVersion++;
        }

        public void Dispose()
        {
            bayField?.Dispose();
        }

        List<Vec2> BuildOrganicPoly(float cx, float cy, float rx, float ry, int sides, float jitter, int seed)
        {
            var rng = TensorNoise.Mulberry32(seed);
            var pts = new List<Vec2>(sides);
            for (int i = 0; i < sides; i++)
            {
                float a = ((float)i / sides) * Mathf.PI * 2f;
                float wave = 1f + Mathf.Sin(a * 2f + seed * 0.7f) * jitter * 0.65f + (rng() - 0.5f) * jitter;
                pts.Add(new Vec2(cx + Mathf.Cos(a) * rx * wave, cy + Mathf.Sin(a) * ry * wave));
            }
            return pts;
        }

        public TerrainFeature AddLake(float cx, float cy, float rx, float ry, int seed = 101)
        {
            var feat = new TerrainFeature
            {
                id = "lake_" + (_seq++),
                type = "lake",
                cx = cx, cy = cy,
                radius = Mathf.Max(rx, ry),
                poly = BuildOrganicPoly(cx, cy, rx, ry, 20, 0.22f, seed + _seq * 31),
            };
            features.Add(feat);
            FeaturesVersion++;
            return feat;
        }

        public TerrainFeature AddCrater(float cx, float cy, float craterRadius = 135f, float blastRadius = 340f, int seed = 2026)
        {
            int sId = _seq++;
            var feat = new TerrainFeature
            {
                id = "crater_" + sId,
                type = "crater",
                cx = cx, cy = cy,
                radius = craterRadius,
                blastR = blastRadius,
                poly = BuildOrganicPoly(cx, cy, craterRadius, craterRadius * 0.94f, 18, 0.16f, seed + sId * 57),
                innerPoly = BuildOrganicPoly(cx, cy, craterRadius * 0.56f, craterRadius * 0.52f, 14, 0.14f, seed + sId * 83),
            };
            features.Add(feat);
            FeaturesVersion++;
            return feat;
        }

        public TerrainFeature AddMountain(float cx, float cy, float radius, int seed = 303)
        {
            int sId = _seq++;
            var feat = new TerrainFeature
            {
                id = "mtn_" + sId,
                type = "mountain",
                cx = cx, cy = cy,
                radius = radius,
                poly = BuildOrganicPoly(cx, cy, radius, radius * 0.85f, 16, 0.25f, seed + sId * 41),
            };
            features.Add(feat);
            FeaturesVersion++;
            return feat;
        }

        static float CoastYAt(List<Vec2> coastPts, float x)
        {
            if (coastPts == null || coastPts.Count == 0) return 1320f;
            if (x <= coastPts[0].x) return coastPts[0].y;
            if (x >= coastPts[coastPts.Count - 1].x) return coastPts[coastPts.Count - 1].y;
            for (int i = 0; i < coastPts.Count - 1; i++)
            {
                if (x >= coastPts[i].x && x <= coastPts[i + 1].x)
                {
                    float dx = coastPts[i + 1].x - coastPts[i].x;
                    float t = (x - coastPts[i].x) / (Mathf.Abs(dx) > 1e-6f ? dx : 1f);
                    return coastPts[i].y + (coastPts[i + 1].y - coastPts[i].y) * t;
                }
            }
            return coastPts[0].y;
        }

        static void PolyBoundaryDist(float px, float py, List<Vec2> poly, out float minD, out float bestTx, out float bestTy)
        {
            minD = 1e9f;
            bestTx = 1f;
            bestTy = 0f;
            int n = poly.Count;
            for (int i = 0; i < n; i++)
            {
                Vec2 a = poly[i], b = poly[(i + 1) % n];
                float d = TensorPolyClip.DistToSegment(px, py, a.x, a.y, b.x, b.y).dist;
                if (d < minD)
                {
                    minD = d;
                    float dx = b.x - a.x, dy = b.y - a.y;
                    float dl = Vec2.Hypot(dx, dy);
                    if (dl < 1e-6f) dl = 1f;
                    bestTx = dx / dl;
                    bestTy = dy / dl;
                }
            }
        }

        public int GenerateUrbanGreenFeatures(Vec2 center, int seed, BayTerrainField bf = null, bool isMedievalOnly = false, IList<HubInfo> existingHubs = null)
        {
            features.RemoveAll(f => f.urbanGreen);
            if (!urbanGreenEnabled) return 0;

            float cx0 = center.x, cy0 = center.y;
            uint uSeed = unchecked((uint)(seed * 733 + urbanGreenSeedOffset * 9973 + 41));
            var rng = TensorNoise.Mulberry32(uSeed);
            int targetCount = isMedievalOnly ? (4 + Mathf.FloorToInt(rng() * 3f)) : (7 + Mathf.FloorToInt(rng() * 4f));
            float minR = isMedievalOnly ? 260f : 480f;
            float maxR = isMedievalOnly ? 1050f : 2550f;
            string[] kinds = { "marsh", "urban_lake", "urban_hill" };
            string[] marshNames = { "翠苇湿地公园", "芦溪湿地公园", "鹭洲湿地公园", "荷塘湿地公园" };
            string[] lakeNames  = { "镜湖公园", "碧波湖公园", "柳岸湖公园", "玉潭公园" };
            string[] hillNames  = { "翠屏山公园", "望城山公园", "青岚山公园", "松涛山公园" };
            int cntMarsh = 0, cntLake = 0, cntHill = 0;

            int placed = 0;
            for (int attempt = 0; attempt < 160 && placed < targetCount; attempt++)
            {
                string kind = placed < 3 ? kinds[placed] : kinds[Mathf.Min(2, Mathf.FloorToInt(rng() * 3f))];
                float ang = rng() * Mathf.PI * 2f;
                float dist = minR + Mathf.Pow(rng(), 0.78f) * (maxR - minR);
                float fx = Mathf.Round(cx0 + Mathf.Cos(ang) * dist);
                float fy = Mathf.Round(cy0 + Mathf.Sin(ang) * dist);
                float rx = isMedievalOnly ? (65f + rng() * 55f) : (95f + rng() * 115f);
                float ry = rx * (0.62f + rng() * 0.58f);
                float rad = Mathf.Max(rx, ry);

                if (bf != null && bf.active && bf.IsRoadBlocked(fx, fy, rad * 0.72f)) continue;

                bool overlap = false;
                for (int i = 0; i < features.Count; i++)
                {
                    var o = features[i];
                    if (Vec2.Hypot(o.cx - fx, o.cy - fy) < (o.radius + rad) * 1.38f + 140f)
                    {
                        overlap = true; break;
                    }
                }
                if (!overlap && existingHubs != null)
                {
                    for (int i = 0; i < existingHubs.Count; i++)
                    {
                        var hb = existingHubs[i];
                        float minClear = hb.role == "main" ? (rad + 360f) : (rad + 240f);
                        if (Vec2.Hypot(hb.x - fx, hb.y - fy) < minClear) { overlap = true; break; }
                    }
                }
                if (overlap) continue;

                uint fSeed = unchecked((uint)(seed * 31 + urbanGreenSeedOffset * 197 + placed * 89 + 17));
                float rot = rng() * Mathf.PI;
                float cr = Mathf.Cos(rot), sr = Mathf.Sin(rot);

                List<Vec2> BuildRotPoly(float scaleX, float scaleY, int sides, float jit, uint sOff)
                {
                    var r2 = TensorNoise.Mulberry32(unchecked(fSeed + sOff));
                    var pts = new List<Vec2>(sides);
                    for (int i = 0; i < sides; i++)
                    {
                        float a = ((float)i / sides) * Mathf.PI * 2f;
                        float wave = 1f
                            + Mathf.Sin(a * 2f + fSeed * 0.3f) * jit * 0.55f
                            + Mathf.Cos(a * 3f - fSeed * 0.7f) * jit * 0.42f
                            + (r2() - 0.5f) * jit * 0.75f;
                        float lx = Mathf.Cos(a) * rx * scaleX * wave;
                        float ly = Mathf.Sin(a) * ry * scaleY * wave;
                        pts.Add(new Vec2(fx + lx * cr - ly * sr, fy + lx * sr + ly * cr));
                    }
                    return pts;
                }

                float jitter = kind == "marsh" ? 0.34f : (kind == "urban_lake" ? 0.28f : 0.24f);
                var poly = BuildRotPoly(1.0f, 1.0f, 18, jitter, 0u);
                var parkPoly = BuildRotPoly(1.22f, 1.22f, 18, jitter * 0.65f, 11u);
                var innerPoly = BuildRotPoly(0.62f, 0.62f, 14, jitter * 0.85f, 29u);
                var peakPoly = kind == "urban_hill" ? BuildRotPoly(0.34f, 0.34f, 12, jitter * 0.7f, 53u) : null;

                var innerPools = new List<PoolSpot>();
                if (kind == "marsh")
                {
                    int pCnt = 2 + (rng() < 0.55f ? 1 : 0);
                    for (int p = 0; p < pCnt; p++)
                    {
                        float pa = ((float)p / pCnt) * Mathf.PI * 2f + rng() * 1.1f;
                        float pd = rad * (0.18f + rng() * 0.24f);
                        innerPools.Add(new PoolSpot
                        {
                            x = fx + Mathf.Cos(pa) * pd,
                            y = fy + Mathf.Sin(pa) * pd,
                            r = rad * (0.15f + rng() * 0.14f),
                        });
                    }
                }

                var trees = new List<TreeSpot>();
                int tCnt = 9 + Mathf.FloorToInt(rng() * 8f);
                for (int t = 0; t < tCnt; t++)
                {
                    float ta = rng() * Mathf.PI * 2f;
                    float tr = kind == "urban_lake" ? (0.98f + rng() * 0.18f) : (0.18f + rng() * 0.82f);
                    float lx = Mathf.Cos(ta) * rx * tr;
                    float ly = Mathf.Sin(ta) * ry * tr;
                    trees.Add(new TreeSpot
                    {
                        x = fx + lx * cr - ly * sr,
                        y = fy + lx * sr + ly * cr,
                        r = 8f + rng() * 10f,
                        shade = rng(),
                    });
                }

                string wildLabel, parkLabel;
                if (kind == "marsh")
                {
                    wildLabel = "沼泽湿地";
                    parkLabel = marshNames[(cntMarsh++) % marshNames.Length];
                }
                else if (kind == "urban_lake")
                {
                    wildLabel = "自然小湖";
                    parkLabel = lakeNames[(cntLake++) % lakeNames.Length];
                }
                else
                {
                    wildLabel = "丘陵小山";
                    parkLabel = hillNames[(cntHill++) % hillNames.Length];
                }

                features.Add(new TerrainFeature
                {
                    id = kind + "_" + (_seq++),
                    type = kind,
                    urbanGreen = true,
                    isPark = false,
                    cx = fx, cy = fy,
                    rx = rx, ry = ry, radius = rad,
                    poly = poly,
                    parkPoly = parkPoly,
                    innerPoly = innerPoly,
                    peakPoly = peakPoly,
                    innerPools = innerPools,
                    trees = trees,
                    wildLabel = wildLabel,
                    parkLabel = parkLabel,
                });
                placed++;
            }
            FeaturesVersion++;
            return placed;
        }

        public int UpdateUrbanParks(PureRoadGrowthSim sim)
        {
            if (sim == null || sim.isMedieval || features.Count == 0) return 0;
            // v9.12 快速早退：若全部绿地均已升级公园则 O(1) 返回；未完成时每 6 个月复检一次
            int pendingCount = 0;
            for (int fi = 0; fi < features.Count; fi++)
                if (features[fi].urbanGreen && !features[fi].isPark) pendingCount++;
            if (pendingCount == 0) return 0;
            if (!sim.fastOneShot && (sim.totalMonths % 6) != 0) return 0;

            var roads = sim.timedRoads;
            if (roads == null || roads.Count == 0) return 0;
            int converted = 0;
            for (int fi = 0; fi < features.Count; fi++)
            {
                var f = features[fi];
                if (!f.urbanGreen || f.isPark) continue;
                float detectR = f.radius + 260f;
                float detectR2 = detectR * detectR;
                float coarseR = detectR + 900f;
                int nearPts = 0;
                int quadMask = 0;
                for (int i = 0; i < roads.Count; i++)
                {
                    var pts = roads[i].pts;
                    if (pts == null || pts.Count < 2) continue;
                    var p0 = pts[0];
                    var pm = pts[pts.Count >> 1];
                    if (Mathf.Abs(p0.x - f.cx) > coarseR && Mathf.Abs(pm.x - f.cx) > coarseR) continue;
                    if (Mathf.Abs(p0.y - f.cy) > coarseR && Mathf.Abs(pm.y - f.cy) > coarseR) continue;
                    for (int k = 0; k < pts.Count; k += 2)
                    {
                        var pt = pts[k];
                        if (pt.birthT > 0.5f) continue;
                        float dx = pt.x - f.cx, dy = pt.y - f.cy;
                        if (dx * dx + dy * dy <= detectR2)
                        {
                            nearPts++;
                            int q = (dx >= 0f ? 1 : 0) | (dy >= 0f ? 2 : 0);
                            quadMask |= (1 << q);
                            int qCnt0 = (quadMask & 1) + ((quadMask >> 1) & 1) + ((quadMask >> 2) & 1) + ((quadMask >> 3) & 1);
                            if (nearPts >= 8 && qCnt0 >= 2) break;
                        }
                    }
                    int qCnt = (quadMask & 1) + ((quadMask >> 1) & 1) + ((quadMask >> 2) & 1) + ((quadMask >> 3) & 1);
                    if (nearPts >= 8 && qCnt >= 2)
                    {
                        f.isPark = true;
                        converted++;
                        FeaturesVersion++;
                        break;
                    }
                }
            }
            return converted;
        }

        public bool IsFeatureBlocked(float x, float y, float pad = 0f)
        {
            if (features.Count == 0) return false;
            for (int fi = 0; fi < features.Count; fi++)
            {
                var f = features[fi];
                if (f.type == "sea" && f.coastPts != null)
                {
                    float cy = CoastYAt(f.coastPts, x);
                    if (f.side == "south" && y > cy - pad) return true;
                    if (f.side == "north" && y < cy + pad) return true;
                    continue;
                }
                if (f.type == "river" && f.riverPts != null)
                {
                    for (int i = 0; i < f.riverPts.Count - 1; i++)
                    {
                        if (TensorPolyClip.DistToSegment(x, y, f.riverPts[i].x, f.riverPts[i].y, f.riverPts[i + 1].x, f.riverPts[i + 1].y).dist < f.halfWidth + pad)
                            return true;
                    }
                    continue;
                }
                if (f.poly == null || f.poly.Count < 3) continue;
                float dCenter = Vec2.Hypot(x - f.cx, y - f.cy);
                if (dCenter > f.radius * 1.38f + pad) continue;
                if (TensorPolyClip.PointInPoly(x, y, f.poly)) return true;
                if (pad > 0f)
                {
                    PolyBoundaryDist(x, y, f.poly, out float bd, out _, out _);
                    if (bd < pad) return true;
                }
            }
            return false;
        }

        public bool IsRoadBlocked(float x, float y, float pad = 0f)
        {
            if (bayField != null && bayField.active && bayField.IsRoadBlocked(x, y, pad)) return true;
            return IsFeatureBlocked(x, y, pad);
        }

        public BoundaryTensorSample SampleFeatureBoundaryTensor(float x, float y)
        {
            if (features.Count == 0) return default;
            float bestW = 0f, bestTx = 1f, bestTy = 0f;
            string bestKind = null;
            for (int fi = 0; fi < features.Count; fi++)
            {
                var f = features[fi];
                if (f.type == "sea" && f.coastPts != null)
                {
                    const float influenceR = 230f;
                    float cy = CoastYAt(f.coastPts, x);
                    float dist = Mathf.Abs(y - cy);
                    if (dist < influenceR)
                    {
                        float cy2 = CoastYAt(f.coastPts, x + 60f);
                        float dl = Vec2.Hypot(60f, cy2 - cy);
                        if (dl < 1e-4f) dl = 1f;
                        float w = Mathf.Pow(1f - dist / influenceR, 1.4f) * 2.6f;
                        if (w > bestW) { bestW = w; bestTx = 60f / dl; bestTy = (cy2 - cy) / dl; bestKind = f.type; }
                    }
                    continue;
                }
                if (f.poly == null || f.poly.Count < 3) continue;
                float infR = f.urbanGreen ? Mathf.Clamp(f.radius * 1.15f, 130f, 200f) : 230f;
                float dCenter = Vec2.Hypot(x - f.cx, y - f.cy);
                if (dCenter > f.radius * 1.4f + infR) continue;
                PolyBoundaryDist(x, y, f.poly, out float bd, out float tx, out float ty);
                if (bd < infR)
                {
                    float peakW = f.urbanGreen ? 3.2f : 2.4f;
                    float w = Mathf.Pow(1f - bd / infR, 1.35f) * peakW;
                    if (w > bestW)
                    {
                        bestW = w;
                        bestTx = tx;
                        bestTy = ty;
                        bestKind = f.urbanGreen ? "urban_green" : f.type;
                    }
                }
            }
            if (bestW > 0.02f)
                return new BoundaryTensorSample { valid = true, weight = bestW, tx = bestTx, ty = bestTy, kind = bestKind };
            return default;
        }

        public BoundaryTensorSample SampleBoundaryTensor(float x, float y)
        {
            var fb = SampleFeatureBoundaryTensor(x, y);
            if (fb.valid) return fb;
            if (bayField != null && bayField.active)
                return bayField.SampleBoundaryTensor(x, y);
            return default;
        }
    }
}
