using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 roads/streamlines.js：
    /// 基于 RK4 双向流线积分与波前限域在线推进的三级城市道路骨架生成器。
    /// </summary>
    public sealed class StreamlineRoadGenerator
    {
        public struct GridPoint
        {
            public float x;
            public float y;
            public int streamId;
        }

        public sealed class SpatialGrid
        {
            public readonly float cellSize;
            readonly Dictionary<long, List<GridPoint>> _cells = new Dictionary<long, List<GridPoint>>(512);

            public SpatialGrid(float cellSize)
            {
                this.cellSize = Mathf.Max(1f, cellSize);
            }

            static long Key(int cx, int cy) => ((long)cx << 32) ^ (uint)cy;

            public void RemoveWhere(Func<float, float, bool> pred)
            {
                var emptyKeys = new List<long>();
                foreach (var kv in _cells)
                {
                    var arr = kv.Value;
                    for (int i = arr.Count - 1; i >= 0; i--)
                    {
                        if (pred(arr[i].x, arr[i].y)) arr.RemoveAt(i);
                    }
                    if (arr.Count == 0) emptyKeys.Add(kv.Key);
                }
                for (int i = 0; i < emptyKeys.Count; i++) _cells.Remove(emptyKeys[i]);
            }

            public void AddPoint(float x, float y, int streamId)
            {
                int cx = Mathf.FloorToInt(x / cellSize);
                int cy = Mathf.FloorToInt(y / cellSize);
                long k = Key(cx, cy);
                if (!_cells.TryGetValue(k, out var arr)) { arr = new List<GridPoint>(6); _cells[k] = arr; }
                arr.Add(new GridPoint { x = x, y = y, streamId = streamId });
            }

            public bool TryFindNearest(float x, float y, float radius, out GridPoint best, int excludeStreamId = -1)
            {
                float r2 = radius * radius;
                int cx0 = Mathf.FloorToInt((x - radius) / cellSize);
                int cx1 = Mathf.FloorToInt((x + radius) / cellSize);
                int cy0 = Mathf.FloorToInt((y - radius) / cellSize);
                int cy1 = Mathf.FloorToInt((y + radius) / cellSize);
                bool found = false;
                best = default;
                float bestD2 = r2;
                for (int cx = cx0; cx <= cx1; cx++)
                {
                    for (int cy = cy0; cy <= cy1; cy++)
                    {
                        if (!_cells.TryGetValue(Key(cx, cy), out var arr)) continue;
                        for (int i = 0; i < arr.Count; i++)
                        {
                            var p = arr[i];
                            if (p.streamId == excludeStreamId) continue;
                            float dx = p.x - x, dy = p.y - y;
                            float d2 = dx * dx + dy * dy;
                            if (d2 < bestD2) { bestD2 = d2; best = p; found = true; }
                        }
                    }
                }
                return found;
            }
        }

        public sealed class TierCfg
        {
            public string tier;
            public float dSep;
            public float dTest;
            public float stepLen;
            public int maxSteps;
            public int maxRoads;
            public float minDensity;
            public int fringeSteps;
            public bool snapToHigher;
        }

        struct SeedItem
        {
            public float x;
            public float y;
            public bool isMajor;
            public float priority;
        }

        public sealed class HorizonTip
        {
            public RoadLine road;
            public int sid;
            public string tier;
            public TierCfg cfg;
            public bool isMajor;
            public int sign;
            public float x, y, sx, sy;
            public Vec2 dir;
            public int step;
            public int graceSteps;
            public int maxSteps;
            public float personalBudget;
            public bool alive;
            public float distSinceSeed;
            public float distSinceArtSeed;
            public float distSinceMinorSeed;
        }

        sealed class GridPair
        {
            public SpatialGrid major;
            public SpatialGrid minor;
        }

        public readonly TensorField field;
        public WorldBounds bounds;
        public readonly List<RoadLine> majorRoads = new List<RoadLine>();
        public readonly List<RoadLine> arterialRoads = new List<RoadLine>();
        public readonly List<RoadLine> minorRoads = new List<RoadLine>();
        public int nextStreamId = 1;

        public readonly Dictionary<string, TierCfg> hCfgs = new Dictionary<string, TierCfg>();
        SpatialGrid _hAllGrid;
        readonly Dictionary<string, GridPair> _hGrids = new Dictionary<string, GridPair>();
        readonly Dictionary<string, int> _hCounts = new Dictionary<string, int>();
        readonly Dictionary<string, List<SeedItem>> _hQueues = new Dictionary<string, List<SeedItem>>();
        readonly Dictionary<string, Queue<HorizonTip>> _hTips = new Dictionary<string, Queue<HorizonTip>>();

        uint _runNonce;
        Func<float> _planRng;

        public StreamlineRoadGenerator(TensorField tensorField, WorldBounds bounds = null)
        {
            field = tensorField;
            this.bounds = bounds ?? new WorldBounds(3600f, 2700f);
        }

        public void SetRunNonce(uint nonce)
        {
            _runNonce = nonce != 0u ? nonce : 1u;
            uint a = unchecked(((uint)(field != null ? field.seed : 2026) * 2654435761u) ^ _runNonce);
            _planRng = TensorNoise.Mulberry32(a);
        }

        float PRand()
        {
            if (_planRng == null) SetRunNonce(_runNonce != 0u ? _runNonce : 1337u);
            return _planRng();
        }

        bool InBounds(float x, float y) => Mathf.Abs(x) <= bounds.halfW && Mathf.Abs(y) <= bounds.halfH;

        Vec2 SampleAlignedVec(float x, float y, bool isMajor, Vec2? prevDir)
        {
            var t = field.Sample(x, y);
            Vec2 v = isMajor ? t.GetMajor() : t.GetMinor();
            if (prevDir.HasValue && v.x * prevDir.Value.x + v.y * prevDir.Value.y < 0f)
                v = new Vec2(-v.x, -v.y);
            return v;
        }

        void Rk4Step(float x, float y, bool isMajor, Vec2 prevDir, float stepLen, out float nx, out float ny, out Vec2 outDir)
        {
            Vec2 k1 = SampleAlignedVec(x, y, isMajor, prevDir);
            Vec2 k2 = SampleAlignedVec(x + k1.x * stepLen * 0.5f, y + k1.y * stepLen * 0.5f, isMajor, k1);
            Vec2 k3 = SampleAlignedVec(x + k2.x * stepLen * 0.5f, y + k2.y * stepLen * 0.5f, isMajor, k2);
            Vec2 k4 = SampleAlignedVec(x + k3.x * stepLen, y + k3.y * stepLen, isMajor, k3);
            float dx = (k1.x + 2f * k2.x + 2f * k3.x + k4.x) / 6f;
            float dy = (k1.y + 2f * k2.y + 2f * k3.y + k4.y) / 6f;
            float len = Vec2.Hypot(dx, dy); if (len < 1e-6f) len = 1f;
            dx /= len; dy /= len;
            nx = x + dx * stepLen;
            ny = y + dy * stepLen;
            outDir = new Vec2(dx, dy);
        }

        public float GetWaveScore(float x, float y, string tier = "major", List<CorridorTarget> corridors = null)
        {
            if (field.isMedieval)
            {
                float a = field.GetAttraction(x, y);
                Vec2 mainHub = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
                float dx = x - mainHub.x, dy = y - mainHub.y;
                float dCore = Vec2.Hypot(dx, dy);
                float dNearestActive = dCore;
                if (corridors != null)
                {
                    for (int i = 0; i < corridors.Count; i++)
                    {
                        var c = corridors[i];
                        if (c.activatedHub && c.weight >= 0.9f)
                        {
                            float scaledDh = Vec2.Hypot(x - c.x, y - c.y) * 1.45f + 220f;
                            if (scaledDh < dNearestActive) dNearestActive = scaledDh;
                        }
                    }
                }
                float coreBias = Mathf.Min(0.42f, (dNearestActive / 1280f) * 0.42f);
                float attractT = Mathf.Clamp((1.0f - a) * 0.62f, 0f, 0.84f);
                float tierLag = tier == "major" ? 0f : (tier == "arterial" ? 0.022f : 0.044f);
                int bx = Mathf.FloorToInt((x + 9000f) / 95f), by = Mathf.FloorToInt((y + 9000f) / 95f);
                float cellNoise = (TensorNoise.Fbm2D(bx * 0.77f, by * 0.77f, field.seed + 313, 2) - 0.5f) * 0.16f;

                float dirShift = 0f;
                if (dCore > 90f && Mathf.Approximately(dNearestActive, dCore))
                {
                    float ang = Mathf.Atan2(dy, dx);
                    float ramp = Mathf.Min(1f, (dCore - 90f) / 220f);
                    float asymLobe = (Mathf.Sin(ang * 2f + field.seed * 0.7f) * 0.095f + Mathf.Cos(ang * 3f - field.seed * 0.45f) * 0.075f) * ramp;
                    float bestAlign = -1f, nearCorridor = 0f;
                    int cCount = corridors != null ? corridors.Count : 0;
                    for (int i = 0; i < cCount; i++)
                    {
                        var c = corridors[i];
                        if (c.weight <= 0.01f) continue;
                        float cx = c.x - mainHub.x, cy = c.y - mainHub.y;
                        float cl = Vec2.Hypot(cx, cy); if (cl < 1e-4f) cl = 1f;
                        float cosA = (dx * cx + dy * cy) / (dCore * cl);
                        if (cosA > bestAlign) bestAlign = cosA;
                        float segD = TensorPolyClip.DistToSegment(x, y, mainHub.x, mainHub.y, c.x, c.y).dist;
                        float belt = Mathf.Exp(-(segD * segD) / (2f * 180f * 180f)) * c.weight;
                        if (belt > nearCorridor) nearCorridor = belt;
                    }
                    float dirBonus = (Mathf.Max(0f, bestAlign) * 0.13f + nearCorridor * 0.12f) * ramp;
                    float barrenPenalty = (bestAlign < 0.18f ? (0.18f - bestAlign) * 0.14f : 0f) * ramp;
                    dirShift = barrenPenalty - dirBonus + asymLobe;
                }
                float minDistFloor = Mathf.Min(0.42f, (dNearestActive / 1180f) * 0.42f);
                float raw = 0.02f + Mathf.Max(minDistFloor, attractT * 0.58f + coreBias + dirShift) + tierLag + cellNoise * 0.75f;
                return Mathf.Clamp(raw, 0.02f, 0.98f);
            }

            {
                float a = field.GetAttraction(x, y);
                Vec2 mainHub = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
                float dx = x - mainHub.x, dy = y - mainHub.y;
                float dCore = Vec2.Hypot(dx, dy);

                float dNearestActive = dCore;
                if (corridors != null && field.hubs.Count > 0)
                {
                    for (int i = 0; i < corridors.Count; i++)
                    {
                        var c = corridors[i];
                        if (c.activatedHub && c.weight >= 0.95f)
                        {
                            float scaledDh = Vec2.Hypot(x - c.x, y - c.y) * 1.05f + 190f;
                            if (scaledDh < dNearestActive) dNearestActive = scaledDh;
                        }
                    }
                }

                float coreBias = Mathf.Min(0.36f, (dNearestActive / 4800f) * 0.36f);
                float attractT = Mathf.Clamp((1.0f - a) * 0.88f, 0f, 0.86f);
                var mpW = field.morphParams;
                float tierLag = tier == "major" ? 0f : (tier == "arterial" ? mpW.tierLagArt : mpW.tierLagMinor);
                int bx = Mathf.FloorToInt((x + 9000f) / 180f), by = Mathf.FloorToInt((y + 9000f) / 180f);
                float cellNoise = (TensorNoise.Fbm2D(bx * 0.73f, by * 0.73f, field.seed + 211, 2) - 0.5f) * 0.18f;

                float dirShift = 0f;
                if (dCore > 240f && corridors != null && corridors.Count > 0 && Mathf.Approximately(dNearestActive, dCore))
                {
                    float ramp = Mathf.Min(1f, (dCore - 240f) / 480f);
                    float bestAlign = -1f, nearCorridor = 0f;
                    bool hasActFar = false;
                    for (int i = 0; i < corridors.Count; i++)
                    {
                        var c = corridors[i];
                        if (c.activatedHub) hasActFar = true;
                        if (c.weight <= 0.01f) continue;
                        float cx = c.x - mainHub.x, cy = c.y - mainHub.y;
                        float cl = Vec2.Hypot(cx, cy); if (cl < 1e-4f) cl = 1f;
                        float cosA = (dx * cx + dy * cy) / (dCore * cl);
                        if (cosA > bestAlign) bestAlign = cosA;
                        float segD = TensorPolyClip.DistToSegment(x, y, mainHub.x, mainHub.y, c.x, c.y).dist;
                        float belt = Mathf.Exp(-(segD * segD) / (2f * 380f * 380f)) * c.weight;
                        if (belt > nearCorridor) nearCorridor = belt;
                    }
                    float fBias = mpW.funnelDirBias;
                    float bPen = mpW.barrenPenalty;
                    float dirBonus = (Mathf.Max(0f, bestAlign) * fBias + nearCorridor * (fBias * 0.55f)) * ramp;
                    float barrenPenalty = (hasActFar && bestAlign < 0.25f ? (0.25f - bestAlign) * bPen : 0f) * ramp;
                    dirShift = barrenPenalty - dirBonus;
                }

                float minDistFloor = Mathf.Min(0.40f, (dNearestActive / 4400f) * 0.40f);
                float raw = 0.02f + Mathf.Max(minDistFloor, attractT * 0.65f + coreBias + dirShift) + tierLag + cellNoise * 0.7f;
                return Mathf.Clamp(raw, 0.02f, 0.98f);
            }
        }

        public bool HasCrossRoadNear(float x, float y, int excludeId, float radius = 85f)
        {
            return _hAllGrid != null && _hAllGrid.TryFindNearest(x, y, radius, out _, excludeId);
        }

        public bool IsInsideHorizon(float x, float y, float waveT, List<CorridorTarget> corridors, string tier = "major")
        {
            return GetWaveScore(x, y, tier, corridors) <= waveT;
        }

        public void InitHorizonOnline(RoadParams p)
        {
            majorRoads.Clear();
            arterialRoads.Clear();
            minorRoads.Clear();
            nextStreamId = 1;

            bool isMed = field.isMedieval;
            float majorSep = isMed ? Mathf.Max(72f, p != null ? p.majorSep : 96f) : Mathf.Max(175f, p != null ? p.majorSep : 175f);
            float arterialSep = isMed ? Mathf.Max(42f, p != null ? p.arterialSep : 54f) : Mathf.Max(92f, p != null ? p.arterialSep : 92f);
            float minorSep = isMed ? Mathf.Max(24f, p != null ? p.minorSep : 28f) : Mathf.Max(50f, p != null ? p.minorSep : 50f);

            hCfgs.Clear();
            if (isMed)
            {
                hCfgs["major"] = new TierCfg { tier = "major", dSep = majorSep, dTest = majorSep * 0.58f, stepLen = 14f, maxSteps = 28, maxRoads = 200, minDensity = 0.28f, fringeSteps = 0, snapToHigher = false };
                hCfgs["arterial"] = new TierCfg { tier = "arterial", dSep = arterialSep, dTest = arterialSep * 0.56f, stepLen = 11f, maxSteps = 18, maxRoads = 240, minDensity = 0.32f, fringeSteps = 0, snapToHigher = false };
                hCfgs["minor"] = new TierCfg { tier = "minor", dSep = minorSep, dTest = minorSep * 0.58f, stepLen = 9f, maxSteps = 14, maxRoads = 340, minDensity = 0.55f, fringeSteps = 0, snapToHigher = true };
            }
            else
            {
                var mp = field.morphParams;
                hCfgs["major"] = new TierCfg { tier = "major", dSep = majorSep, dTest = majorSep * 0.58f, stepLen = 22f, maxSteps = 175, maxRoads = 620, minDensity = mp.majorMinD, fringeSteps = 0, snapToHigher = false };
                hCfgs["arterial"] = new TierCfg { tier = "arterial", dSep = arterialSep, dTest = arterialSep * 0.56f, stepLen = 16f, maxSteps = 80, maxRoads = 920, minDensity = mp.arterialMinD, fringeSteps = 0, snapToHigher = false };
                hCfgs["minor"] = new TierCfg { tier = "minor", dSep = minorSep, dTest = minorSep * 0.58f, stepLen = 14f, maxSteps = 36, maxRoads = 1850, minDensity = mp.minorMinD, fringeSteps = 0, snapToHigher = true };
            }

            _hAllGrid = new SpatialGrid(30f);
            _hGrids.Clear();
            _hGrids["major"] = new GridPair { major = new SpatialGrid(Mathf.Max(22f, majorSep * 0.5f)), minor = new SpatialGrid(Mathf.Max(22f, majorSep * 0.5f)) };
            _hGrids["arterial"] = new GridPair { major = new SpatialGrid(Mathf.Max(22f, arterialSep * 0.5f)), minor = new SpatialGrid(Mathf.Max(22f, arterialSep * 0.5f)) };
            _hGrids["minor"] = new GridPair { major = new SpatialGrid(Mathf.Max(20f, minorSep * 0.5f)), minor = new SpatialGrid(Mathf.Max(20f, minorSep * 0.5f)) };

            _hCounts["major"] = 0; _hCounts["arterial"] = 0; _hCounts["minor"] = 0;
            _hQueues["major"] = new List<SeedItem>(); _hQueues["arterial"] = new List<SeedItem>(); _hQueues["minor"] = new List<SeedItem>();
            _hTips["major"] = new Queue<HorizonTip>(); _hTips["arterial"] = new Queue<HorizonTip>(); _hTips["minor"] = new Queue<HorizonTip>();

            Vec2 mainHub = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            if (p == null || !p.skipMainHubSeed)
                ActivateHubHorizon(mainHub.x, mainHub.y);
            InjectPlayerPortalsHorizon();
        }

        public void ClearSpatialGridsInArea(Func<float, float, bool> pred)
        {
            _hAllGrid?.RemoveWhere(pred);
            foreach (var gp in _hGrids.Values)
            {
                gp.major?.RemoveWhere(pred);
                gp.minor?.RemoveWhere(pred);
            }
        }

        public void RegisterInheritedRoads(IList<List<RoadPoint>> roadPointLists, List<Vec2> wallVerts = null)
        {
            if (roadPointLists == null || roadPointLists.Count == 0 || _hAllGrid == null) return;
            var gMaj = _hGrids["major"];
            var gArt = _hGrids["arterial"];
            Vec2 mh0 = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);

            for (int ri = 0; ri < roadPointLists.Count; ri++)
            {
                var pts = roadPointLists[ri];
                if (pts == null || pts.Count < 2) continue;
                int sid = nextStreamId++;
                float accMinor = 35f, accArt = 70f;
                for (int i = 0; i < pts.Count; i++)
                {
                    var pt = pts[i];
                    _hAllGrid.AddPoint(pt.x, pt.y, sid);
                    gMaj.major.AddPoint(pt.x, pt.y, sid);
                    gMaj.minor.AddPoint(pt.x, pt.y, sid);
                    gArt.major.AddPoint(pt.x, pt.y, sid);
                    gArt.minor.AddPoint(pt.x, pt.y, sid);

                    if (i < pts.Count - 1)
                    {
                        var nxt = pts[i + 1];
                        float dx = nxt.x - pt.x, dy = nxt.y - pt.y;
                        float d = Vec2.Hypot(dx, dy);
                        int steps = Mathf.Min(20, Mathf.FloorToInt(d / 28f));
                        for (int k = 1; k < steps; k++)
                        {
                            float t = (float)k / steps;
                            float ix = pt.x + dx * t, iy = pt.y + dy * t;
                            _hAllGrid.AddPoint(ix, iy, sid);
                            gMaj.major.AddPoint(ix, iy, sid);
                            gMaj.minor.AddPoint(ix, iy, sid);
                            gArt.major.AddPoint(ix, iy, sid);
                            gArt.minor.AddPoint(ix, iy, sid);
                        }
                        if (d > 6f)
                        {
                            float nx = -dy / d, ny = dx / d;
                            float mx = (pt.x + nxt.x) * 0.5f, my = (pt.y + nxt.y) * 0.5f;
                            float distC = Vec2.Hypot(mx - mh0.x, my - mh0.y);
                            if (field.subcentersRef != null)
                            {
                                for (int si = 0; si < field.subcentersRef.Count; si++)
                                {
                                    if (field.subcentersRef[si].level == 1)
                                    {
                                        float ds1 = Vec2.Hypot(mx - field.subcentersRef[si].x, my - field.subcentersRef[si].y);
                                        if (ds1 < distC) distC = ds1;
                                    }
                                }
                            }
                            accMinor += d;
                            accArt += d;
                            bool inW = wallVerts != null && TensorPolyClip.PointInPoly(mx, my, wallVerts);
                            if (distC < 1250f && !inW)
                            {
                                if (accMinor >= 62f)
                                {
                                    accMinor = 0f;
                                    for (int side = -1; side <= 1; side += 2)
                                    {
                                        float sx = mx + nx * 28f * side, sy = my + ny * 28f * side;
                                        if ((wallVerts == null || !TensorPolyClip.PointInPoly(sx, sy, wallVerts)) && InBounds(sx, sy) && !field.InPlayerZone(sx, sy, 4f))
                                        {
                                            _hQueues["minor"].Add(new SeedItem { x = sx, y = sy, isMajor = true, priority = 0.03f });
                                            _hQueues["minor"].Add(new SeedItem { x = sx, y = sy, isMajor = false, priority = 0.03f });
                                        }
                                    }
                                }
                                if (accArt >= 135f)
                                {
                                    accArt = 0f;
                                    for (int side = -1; side <= 1; side += 2)
                                    {
                                        float sx = mx + nx * 46f * side, sy = my + ny * 46f * side;
                                        if ((wallVerts == null || !TensorPolyClip.PointInPoly(sx, sy, wallVerts)) && InBounds(sx, sy) && !field.InPlayerZone(sx, sy, 4f))
                                        {
                                            _hQueues["arterial"].Add(new SeedItem { x = sx, y = sy, isMajor = true, priority = 0.04f });
                                            _hQueues["arterial"].Add(new SeedItem { x = sx, y = sy, isMajor = false, priority = 0.04f });
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        public void ReleaseRoadQuota(string tier, int count = 1)
        {
            if (_hCounts.ContainsKey(tier))
                _hCounts[tier] = Mathf.Max(0, _hCounts[tier] - count);
        }

        public RoadLine SpawnOutwardContinuation(float sx, float sy, float dirX, float dirY, string tier = "major", bool bypassCap = false)
        {
            if (!hCfgs.TryGetValue(tier, out var cfg)) return null;
            if (!bypassCap && _hCounts[tier] >= cfg.maxRoads) return null;
            float len = Vec2.Hypot(dirX, dirY); if (len < 1e-4f) len = 1f;
            float ux = dirX / len, uy = dirY / len;
            float ox = sx + ux * 26f, oy = sy + uy * 26f;
            if (!InBounds(ox, oy) || field.InPlayerZone(ox, oy, 4f)) return null;

            var t0 = field.Sample(ox, oy);
            Vec2 vMaj = t0.GetMajor(), vMin = t0.GetMinor();
            bool isMajor = Mathf.Abs(ux * vMaj.x + uy * vMaj.y) >= Mathf.Abs(ux * vMin.x + uy * vMin.y);
            var targetGrid = isMajor ? _hGrids[tier].major : _hGrids[tier].minor;

            int sid = nextStreamId++;
            var p0 = new RoadPoint(sx, sy, 0f, "built");
            var p1 = new RoadPoint(ox, oy, 99f, "planned");
            var road = new RoadLine
            {
                id = sid, tier = tier, isMajor = isMajor, isStarter = true, priority = 0f,
                pts = new List<RoadPoint> { p0, p1 },
            };
            targetGrid.AddPoint(ox, oy, sid);
            _hAllGrid.AddPoint(ox, oy, sid);

            if (tier == "major") majorRoads.Add(road);
            else if (tier == "arterial") arterialRoads.Add(road);
            else minorRoads.Add(road);
            _hCounts[tier]++;

            var tipObj = new HorizonTip
            {
                road = road, sid = sid, tier = tier, cfg = cfg, isMajor = isMajor, sign = 1,
                x = ox, y = oy, sx = ox, sy = oy, dir = new Vec2(ux, uy),
                step = 1, graceSteps = 6,
                maxSteps = Mathf.Max(8, Mathf.RoundToInt(cfg.maxSteps * 1.15f)),
                personalBudget = 1.15f, alive = true,
            };
            _hTips[tier].Enqueue(tipObj);
            road.spawnedTip = tipObj;

            float cx = sx + ux * 190f, cy = sy + uy * 190f;
            if (InBounds(cx, cy) && !field.InPlayerZone(cx, cy, 4f))
                _hQueues["major"].Add(new SeedItem { x = cx, y = cy, isMajor = !isMajor, priority = 0.02f });

            return road;
        }

        public void ActivateHubHorizon(float hx, float hy)
        {
            SpawnHorizonStream(hx, hy, true, "major", true, 0f);
            SpawnHorizonStream(hx, hy, false, "major", true, 0f);
        }

        public void InjectPlayerPortalsHorizon()
        {
            if (_hQueues.Count == 0 || field.playerPlan == null || field.playerPlan.roads.Count == 0) return;
            var portals = field.playerPlan.GetRoadPortals();
            for (int i = 0; i < field.playerPlan.roads.Count; i++)
            {
                var pr = field.playerPlan.roads[i];
                if (pr.hRegistered) continue;
                pr.hRegistered = true;
                int pid = nextStreamId++;
                for (int k = 0; k < pr.pts.Count; k++) _hAllGrid.AddPoint(pr.pts[k].x, pr.pts[k].y, pid);
            }
            for (int i = 0; i < portals.Count; i++)
            {
                var pt = portals[i];
                if (!pt.outside) continue;
                float sx = pt.x + pt.dx * 14f, sy = pt.y + pt.dy * 14f;
                if (!field.InPlayerZone(sx, sy, 2f))
                {
                    _hQueues["major"].Add(new SeedItem { x = sx, y = sy, isMajor = true, priority = 0.01f });
                    _hQueues["major"].Add(new SeedItem { x = sx, y = sy, isMajor = false, priority = 0.01f });
                }
            }
        }

        public RoadLine SpawnHorizonStream(float sx, float sy, bool isMajor, string tier, bool isStarter, float priority)
        {
            if (!hCfgs.TryGetValue(tier, out var cfg)) return null;
            if (_hCounts[tier] >= (isStarter ? cfg.maxRoads + 32 : cfg.maxRoads)) return null;
            if (!InBounds(sx, sy)) return null;
            if (field.InInterchangeExclusion(sx, sy, -4f) || field.InPlayerZone(sx, sy, 4f)) return null;
            float d0 = field.UrbanDensity(sx, sy);
            if (!isStarter && d0 < cfg.minDensity) return null;

            var mpS = field.morphParams;
            float s3 = mpS.sparse3xScale;
            float s4 = mpS.sparse4xScale;
            float suburbanScale = 1.0f;
            if (!field.isMedieval && !isStarter)
            {
                if (d0 < 0.31f)
                    suburbanScale = s3 + Mathf.Min(s4 - s3 + 0.3f, ((0.31f - d0) / 0.09f) * (s4 - s3 + 0.3f));
                else if (d0 < 0.47f)
                    suburbanScale = 1.85f + ((0.47f - d0) / 0.16f) * (s3 - 1.85f);
                else if (d0 < 0.68f)
                    suburbanScale = 1.20f + ((0.68f - d0) / 0.21f) * 0.65f;
            }
            float effSep = cfg.dSep * suburbanScale;
            var targetGrid = isMajor ? _hGrids[tier].major : _hGrids[tier].minor;
            if (!isStarter && targetGrid.TryFindNearest(sx, sy, effSep * 0.90f, out _)) return null;

            int sid = nextStreamId++;
            float h = TensorNoise.HashSeed(sx, sy, sid + field.seed);
            float budgetFwd = isStarter ? 1.18f : (0.58f + h * 0.50f);
            float budgetBwd = isStarter ? 1.14f : (0.55f + ((h * 7.3f) % 1f) * 0.48f);

            var startPt = new RoadPoint(sx, sy, 99f, "planned");
            var road = new RoadLine
            {
                id = sid, tier = tier, isMajor = isMajor, isStarter = isStarter, priority = priority,
                pts = new List<RoadPoint> { startPt },
            };

            targetGrid.AddPoint(sx, sy, sid);
            _hAllGrid.AddPoint(sx, sy, sid);

            if (tier == "major") majorRoads.Add(road);
            else if (tier == "arterial") arterialRoads.Add(road);
            else minorRoads.Add(road);
            _hCounts[tier]++;

            var initT = field.Sample(sx, sy);
            Vec2 baseV = isMajor ? initT.GetMajor() : initT.GetMinor();

            for (int sign = 1; sign >= -1; sign -= 2)
            {
                float budget = sign == 1 ? budgetFwd : budgetBwd;
                float pBudget = !field.randConfig.stepJitter ? budget : budget * (0.88f + PRand() * 0.24f);
                _hTips[tier].Enqueue(new HorizonTip
                {
                    road = road, sid = sid, tier = tier, cfg = cfg, isMajor = isMajor, sign = sign,
                    x = sx, y = sy, sx = sx, sy = sy,
                    dir = new Vec2(baseV.x * sign, baseV.y * sign),
                    step = 0,
                    maxSteps = Mathf.Max(4, Mathf.RoundToInt(cfg.maxSteps * budget)),
                    personalBudget = pBudget,
                    alive = true,
                });
            }
            return road;
        }

        void PruneTipWhisker(HorizonTip tip)
        {
            var road = tip.road;
            if (road == null || road.pts.Count < 3) return;
            var pts = road.pts;
            float searchR = Mathf.Max(24f, tip.cfg.stepLen * 1.45f);
            if (tip.sign == 1)
            {
                int lastAnchorIdx = -1;
                for (int i = pts.Count - 1; i >= 1; i--)
                {
                    if (pts[i].state == "built" || _hAllGrid.TryFindNearest(pts[i].x, pts[i].y, searchR, out _, road.id))
                    {
                        lastAnchorIdx = i; break;
                    }
                }
                int keepEnd = lastAnchorIdx >= 0 ? Mathf.Min(pts.Count - 1, lastAnchorIdx + 1) : 1;
                if (pts.Count - 1 - keepEnd >= 1)
                {
                    for (int i = keepEnd + 1; i < pts.Count; i++)
                        if (pts[i].state != "built") pts[i].pruned = true;
                    int trimTo = pts.Count - 1;
                    while (trimTo > keepEnd && pts[trimTo].state != "built") trimTo--;
                    if (trimTo + 1 < pts.Count) pts.RemoveRange(trimTo + 1, pts.Count - (trimTo + 1));
                }
            }
            else
            {
                int firstAnchorIdx = -1;
                for (int i = 0; i <= pts.Count - 2; i++)
                {
                    if (pts[i].state == "built" || _hAllGrid.TryFindNearest(pts[i].x, pts[i].y, searchR, out _, road.id))
                    {
                        firstAnchorIdx = i; break;
                    }
                }
                int keepStart = firstAnchorIdx >= 0 ? Mathf.Max(0, firstAnchorIdx - 1) : Mathf.Max(0, pts.Count - 2);
                if (keepStart >= 1)
                {
                    int trimCount = 0;
                    while (trimCount < keepStart && pts[trimCount].state != "built")
                    {
                        pts[trimCount].pruned = true;
                        trimCount++;
                    }
                    if (trimCount > 0) pts.RemoveRange(0, trimCount);
                }
            }
        }

        /// <summary>
        /// v9.12 T10 局部外扩专用积分器：仅对新播撒的 2~3 个 tip 局部推进，绝不扫描旧队列和全图活跃端点。
        /// </summary>
        public List<PlannedSegment> ExpandSpecificTips(List<HorizonTip> tips, float waveT, List<CorridorTarget> corridors, int maxStepsPerTip = 22)
        {
            var newlyPlanned = new List<PlannedSegment>(64);
            if (tips == null || tips.Count == 0) return newlyPlanned;

            for (int ti = 0; ti < tips.Count; ti++)
            {
                var tip = tips[ti];
                if (tip == null || !tip.alive) continue;
                string tier = string.IsNullOrEmpty(tip.tier) ? "major" : tip.tier;
                var cfg = tip.cfg;
                if (cfg == null || !_hGrids.TryGetValue(tier, out var gp)) continue;
                var targetGrid = tip.isMajor ? gp.major : gp.minor;

                int steps = 0;
                while (tip.alive && steps < maxStepsPerTip)
                {
                    Rk4Step(tip.x, tip.y, tip.isMajor, tip.dir, cfg.stepLen, out float nextX, out float nextY, out Vec2 nextDir);
                    if (!IsInsideHorizon(nextX, nextY, waveT, corridors, tier)) break;

                    float density = field.UrbanDensity(nextX, nextY);
                    float localMinD = cfg.minDensity * (1.14f - tip.personalBudget * 0.32f);
                    if (density < localMinD) { tip.alive = false; break; }
                    if (!InBounds(nextX, nextY)) { tip.alive = false; break; }
                    if (field.InInterchangeExclusion(nextX, nextY, 6f) || field.InPlayerZone(nextX, nextY, 4f))
                    {
                        tip.alive = false; break;
                    }
                    if (field.terrain != null)
                    {
                        float m1x = tip.x + (nextX - tip.x) * 0.5f, m1y = tip.y + (nextY - tip.y) * 0.5f;
                        if (field.terrain.IsRoadBlocked(nextX, nextY, 6f) || field.terrain.IsRoadBlocked(m1x, m1y, 6f))
                        {
                            tip.alive = false; break;
                        }
                    }

                    if (tip.graceSteps <= 0)
                    {
                        float snapR = cfg.dTest * 1.15f;
                        if (targetGrid.TryFindNearest(nextX, nextY, snapR, out var hit, tip.sid))
                        {
                            var snapPt = new RoadPoint(hit.x, hit.y, 99f, "planned");
                            var prevSnap = tip.road.pts[tip.road.pts.Count - 1];
                            tip.road.pts.Add(snapPt);
                            newlyPlanned.Add(new PlannedSegment
                            {
                                road = tip.road, tier = tier, a = prevSnap, b = snapPt,
                                state = "planned", bldDone = false, hitCross = true,
                            });
                            tip.alive = false;
                            break;
                        }
                    }
                    else
                    {
                        tip.graceSteps--;
                    }

                    var newPt = new RoadPoint(nextX, nextY, 99f, "planned");
                    var prevPt = tip.road.pts[tip.road.pts.Count - 1];
                    tip.road.pts.Add(newPt);
                    newlyPlanned.Add(new PlannedSegment
                    {
                        road = tip.road, tier = tier, a = prevPt, b = newPt,
                        state = "planned", bldDone = false, hitCross = false,
                    });
                    targetGrid.AddPoint(nextX, nextY, tip.sid);
                    _hAllGrid.AddPoint(nextX, nextY, tip.sid);
                    tip.x = nextX; tip.y = nextY;
                    tip.dir = nextDir;
                    tip.step++;
                    steps++;
                    if (tip.step >= tip.maxSteps) { tip.alive = false; break; }
                }

                if (!tip.alive && !field.isMedieval)
                    PruneTipWhisker(tip);
            }
            return newlyPlanned;
        }

        public List<PlannedSegment> ExpandHorizonTo(float waveT, List<CorridorTarget> corridors)
        {
            var newlyPlanned = new List<PlannedSegment>();

            void RunTierInsideHorizon(string tier, int maxWork)
            {
                int work = 0;
                var pool = _hTips[tier];
                var q = _hQueues[tier];
                bool progressMade = true;
                int rounds = 0;

                while (progressMade && work < maxWork && rounds < 4)
                {
                    progressMade = false;
                    rounds++;
                    int launched = 0;
                    for (int qi = q.Count - 1; qi >= 0 && launched < 22 && work < maxWork; qi--)
                    {
                        var sd = q[qi];
                        if (!IsInsideHorizon(sd.x, sd.y, waveT, corridors, tier)) continue;
                        q.RemoveAt(qi);
                        if (SpawnHorizonStream(sd.x, sd.y, sd.isMajor, tier, false, sd.priority) != null)
                        {
                            launched++; progressMade = true;
                        }
                    }

                    int poolCount = pool.Count;
                    for (int pi2 = 0; pi2 < poolCount && work < maxWork; pi2++)
                    {
                        var tip = pool.Dequeue();
                        if (!tip.alive)
                        {
                            if (!field.isMedieval) PruneTipWhisker(tip);
                            continue;
                        }
                        var cfg = tip.cfg;
                        var targetGrid = tip.isMajor ? _hGrids[tier].major : _hGrids[tier].minor;
                        int tipWork = 0;

                        while (tip.alive && work < maxWork && tipWork < 6)
                        {
                            Rk4Step(tip.x, tip.y, tip.isMajor, tip.dir, cfg.stepLen, out float nextX, out float nextY, out Vec2 nextDir);
                            if (!IsInsideHorizon(nextX, nextY, waveT, corridors, tier)) break;

                            float density = field.UrbanDensity(nextX, nextY);
                            float localMinD = cfg.minDensity * (1.14f - tip.personalBudget * 0.32f);
                            if (density < localMinD) { tip.alive = false; break; }

                            if (!field.isMedieval)
                            {
                                if (tier == "minor")
                                {
                                    Vec2 mhM = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
                                    bool nearCenter = Vec2.Hypot(nextX - mhM.x, nextY - mhM.y) < 1450f;
                                    if (!nearCenter)
                                    {
                                        for (int hi = 1; hi < field.hubs.Count; hi++)
                                            if (Vec2.Hypot(nextX - field.hubs[hi].x, nextY - field.hubs[hi].y) < 320f) { nearCenter = true; break; }
                                    }
                                    if (!nearCenter && field.subcentersRef != null)
                                    {
                                        for (int si = 0; si < field.subcentersRef.Count; si++)
                                        {
                                            var scRef = field.subcentersRef[si];
                                            float limR = scRef.level == 1 ? 2400f : 440f;
                                            if (Vec2.Hypot(nextX - scRef.x, nextY - scRef.y) < limR) { nearCenter = true; break; }
                                        }
                                    }
                                    if (!nearCenter) { tip.alive = false; break; }
                                }
                                float localCheckR = density < 0.30f ? cfg.dSep * 3.5f : (density < 0.46f ? cfg.dSep * 2.5f : cfg.dSep * 1.6f);
                                if (tip.step >= 18 && density < 0.27f && !HasCrossRoadNear(nextX, nextY, tip.sid, localCheckR))
                                {
                                    tip.alive = false; break;
                                }
                            }
                            else
                            {
                                var mw = field.medievalWallRef;
                                if (mw != null && mw.innerPoly != null && mw.outerPoly != null)
                                {
                                    bool prevIn = TensorPolyClip.PointInConvexPoly(tip.x, tip.y, mw.innerPoly);
                                    bool nextIn = TensorPolyClip.PointInConvexPoly(nextX, nextY, mw.innerPoly);
                                    bool nextOut = TensorPolyClip.PointInConvexPoly(nextX, nextY, mw.outerPoly);
                                    if (prevIn && !nextIn) { tip.alive = false; break; }
                                    if (!prevIn && nextOut) { tip.alive = false; break; }
                                }
                                Vec2 mhC = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
                                float dCoreNext = Vec2.Hypot(nextX - mhC.x, nextY - mhC.y);
                                float dOuterHub = 1e9f;
                                for (int hi = 1; hi < field.hubs.Count; hi++)
                                {
                                    float dh = Vec2.Hypot(nextX - field.hubs[hi].x, nextY - field.hubs[hi].y);
                                    if (dh < dOuterHub) dOuterHub = dh;
                                }
                                bool inHeart = dCoreNext < 205f;
                                bool inMidCore = dCoreNext < 265f;
                                float angSk = Mathf.Atan2(nextY - mhC.y, nextX - mhC.x);
                                float skLim = 475f * (1f + 0.20f * Mathf.Sin(angSk * 2f + field.seed * 0.73f) + 0.13f * Mathf.Cos(angSk * 3f - field.seed * 0.41f));
                                bool inOuterSkirt = dCoreNext < skLim;
                                bool inOuterVillage = dOuterHub < 235f;
                                bool inGateSuburb = false;
                                if (mw?.gates != null)
                                {
                                    for (int gi = 0; gi < mw.gates.Count; gi++)
                                    {
                                        var g = mw.gates[gi];
                                        if (Vec2.Hypot(nextX - (g.x + g.nx * 90f), nextY - (g.y + g.ny * 90f)) < 165f)
                                        {
                                            inGateSuburb = true; break;
                                        }
                                    }
                                }
                                if (tier == "minor" && !inHeart) { tip.alive = false; break; }
                                if (tier == "arterial" && !inMidCore && !inOuterVillage && !inGateSuburb) { tip.alive = false; break; }
                                if (!inOuterSkirt && !inOuterVillage && dOuterHub > 260f) { tip.alive = false; break; }
                                if (tip.step >= 6 && !HasCrossRoadNear(nextX, nextY, tip.sid, cfg.dSep * 1.3f) && density < 0.38f)
                                {
                                    tip.alive = false; break;
                                }

                                var trs = field.medievalTradeRoadsRef;
                                if (trs != null && trs.Count > 0 && mw?.outerPoly != null && !TensorPolyClip.PointInConvexPoly(nextX, nextY, mw.outerPoly))
                                {
                                    bool hitsTrade = false;
                                    for (int ti2 = 0; ti2 < trs.Count && !hitsTrade; ti2++)
                                    {
                                        var tPts = trs[ti2].pts;
                                        for (int pi = 0; pi < tPts.Count - 1; pi++)
                                        {
                                            if (TensorPolyClip.DistToSegment(nextX, nextY, tPts[pi].x, tPts[pi].y, tPts[pi + 1].x, tPts[pi + 1].y).dist < 14f)
                                            {
                                                hitsTrade = true; break;
                                            }
                                        }
                                    }
                                    if (hitsTrade && tip.step >= 2) { tip.alive = false; break; }
                                }
                            }

                            var prevPt = tip.sign == 1 ? tip.road.pts[tip.road.pts.Count - 1] : tip.road.pts[0];
                            tip.x = nextX; tip.y = nextY; tip.dir = nextDir;
                            tip.step++; work++; tipWork++; progressMade = true;

                            bool terminate = false;
                            var finalPt = new RoadPoint(tip.x, tip.y, 99f, "planned");

                            if (!InBounds(tip.x, tip.y) || field.InInterchangeExclusion(tip.x, tip.y, -10f) || field.InPlayerZone(tip.x, tip.y, 4f))
                            {
                                tip.alive = false; break;
                            }
                            for (int k = 0; k < field.basisFields.Count; k++)
                            {
                                var bf = field.basisFields[k];
                                if (bf.type == "radial" && Vec2.Hypot(tip.x - bf.x, tip.y - bf.y) < 36f) { terminate = true; break; }
                            }
                            if (!terminate && tip.step > 6 && Vec2.Hypot(tip.x - tip.sx, tip.y - tip.sy) < cfg.stepLen * 1.6f)
                            {
                                finalPt = new RoadPoint(tip.sx, tip.sy, 99f, "planned");
                                terminate = true;
                            }
                            if (!terminate && tip.step >= 2)
                            {
                                if (!(tip.graceSteps > 0 && tip.step <= tip.graceSteps) &&
                                    targetGrid.TryFindNearest(tip.x, tip.y, cfg.dTest, out var hitOwn, tip.sid))
                                {
                                    finalPt = new RoadPoint(hitOwn.x, hitOwn.y, 99f, "planned");
                                    terminate = true;
                                }
                                else if (cfg.snapToHigher && _hAllGrid.TryFindNearest(tip.x, tip.y, cfg.stepLen * 1.15f, out var hitHigher, tip.sid))
                                {
                                    finalPt = new RoadPoint(hitHigher.x, hitHigher.y, 99f, "planned");
                                    terminate = true;
                                }
                            }

                            if (field.terrain != null)
                            {
                                bool segHitWater = false;
                                float pad = field.isMedieval ? 12f : 4f;
                                for (float sf = 0.25f; sf <= 0.76f; sf += 0.25f)
                                {
                                    float sxm = prevPt.x + (finalPt.x - prevPt.x) * sf;
                                    float sym = prevPt.y + (finalPt.y - prevPt.y) * sf;
                                    if (field.terrain.IsRoadBlocked(sxm, sym, pad)) { segHitWater = true; break; }
                                }
                                if (segHitWater) { tip.alive = false; break; }
                            }

                            if (tip.sign == 1) tip.road.pts.Add(finalPt);
                            else tip.road.pts.Insert(0, finalPt);

                            targetGrid.AddPoint(finalPt.x, finalPt.y, tip.sid);
                            _hAllGrid.AddPoint(finalPt.x, finalPt.y, tip.sid);

                            newlyPlanned.Add(new PlannedSegment
                            {
                                road = tip.road, a = prevPt, b = finalPt, tier = tier,
                                state = "planned", bldDone = false, hitCross = terminate,
                            });

                            tip.distSinceSeed += cfg.stepLen;
                            tip.distSinceArtSeed += cfg.stepLen;
                            tip.distSinceMinorSeed += cfg.stepLen;
                            float nx = -tip.dir.y, ny = tip.dir.x;
                            var mpD = field.morphParams;
                            float dynScale = (!field.isMedieval && tier == "major")
                                ? (density < 0.31f ? mpD.sparse4xScale : (density < 0.47f ? mpD.sparse3xScale : (density < 0.68f ? 1.65f : 1.0f)))
                                : 1.0f;
                            var rcS = field.randConfig;
                            bool doStepJit = rcS.stepJitter;
                            var dInfo = !field.isMedieval ? field.GetDistrictStyleAt(finalPt.x, finalPt.y)
                                : new TensorField.DistrictStyleInfo { style = "grid", aspect = 1.0f };
                            float superMul = (rcS.districtStyle && dInfo.style == "superblock") ? 1.62f : 1.0f;
                            float aspectMul = rcS.aspectRatio
                                ? (tip.isMajor ? Mathf.Max(0.5f, dInfo.aspect) : (1.0f / Mathf.Max(0.75f, dInfo.aspect)))
                                : 1.0f;
                            float jitterSep = doStepJit ? (0.86f + PRand() * 0.28f) : 1.0f;
                            float dynSep = cfg.dSep * dynScale * jitterSep * superMul * aspectMul;

                            if (tip.distSinceSeed >= dynSep)
                            {
                                tip.distSinceSeed = 0f;
                                float p0 = tip.road.priority;
                                float pN1 = doStepJit ? (PRand() - 0.5f) * 0.14f : 0f;
                                _hQueues[tier].Add(new SeedItem { x = finalPt.x, y = finalPt.y, isMajor = !tip.isMajor, priority = p0 + 0.12f + pN1 });
                                float sSign = (doStepJit && PRand() < 0.5f) ? -1f : 1f;
                                float sepA = dynSep * (doStepJit ? (0.94f + PRand() * 0.12f) : 1.0f);
                                float sepB = dynSep * (doStepJit ? (0.94f + PRand() * 0.12f) : 1.0f);
                                float pN2 = doStepJit ? (PRand() - 0.5f) * 0.14f : 0f;
                                float pN3 = doStepJit ? (PRand() - 0.5f) * 0.14f : 0f;
                                _hQueues[tier].Add(new SeedItem { x = finalPt.x + nx * sepA * sSign, y = finalPt.y + ny * sepA * sSign, isMajor = tip.isMajor, priority = p0 + 0.18f + pN2 });
                                _hQueues[tier].Add(new SeedItem { x = finalPt.x - nx * sepB * sSign, y = finalPt.y - ny * sepB * sSign, isMajor = tip.isMajor, priority = p0 + 0.18f + pN3 });
                            }
                            float artSepJit = hCfgs["arterial"].dSep * superMul * (doStepJit ? (0.86f + PRand() * 0.28f) : 1.0f);
                            if (tier == "major" && tip.distSinceArtSeed >= artSepJit)
                            {
                                tip.distSinceArtSeed = 0f;
                                float pNa = doStepJit ? (PRand() - 0.5f) * 0.14f : 0f;
                                _hQueues["arterial"].Add(new SeedItem { x = finalPt.x, y = finalPt.y, isMajor = !tip.isMajor, priority = tip.road.priority + 0.25f + pNa });
                            }
                            bool allowMinorHere = !(rcS.districtStyle && dInfo.style == "superblock");
                            float minSepJit = hCfgs["minor"].dSep * (doStepJit ? (0.86f + PRand() * 0.28f) : 1.0f);
                            if (allowMinorHere && (tier == "major" || tier == "arterial") && tip.distSinceMinorSeed >= minSepJit)
                            {
                                tip.distSinceMinorSeed = 0f;
                                float pNm = doStepJit ? (PRand() - 0.5f) * 0.14f : 0f;
                                _hQueues["minor"].Add(new SeedItem { x = finalPt.x, y = finalPt.y, isMajor = !tip.isMajor, priority = tip.road.priority + 0.45f + pNm });
                            }
                            if (terminate || tip.step >= tip.maxSteps) { tip.alive = false; break; }
                        }

                        if (tip.alive) pool.Enqueue(tip);
                        else if (!field.isMedieval) PruneTipWhisker(tip);
                    }
                }
            }

            RunTierInsideHorizon("major", 260);
            RunTierInsideHorizon("arterial", 280);
            RunTierInsideHorizon("minor", 360);
            return newlyPlanned;
        }
    }
}
