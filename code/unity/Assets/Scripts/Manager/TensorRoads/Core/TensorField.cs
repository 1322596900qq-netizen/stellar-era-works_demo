using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 field/tensor_field.js：
    /// 统一张量场与城市发展吸引/排斥势场 A(x,y) ∈ [-1, +1] 管理器。
    /// 支持 v9.2 随机演化配置、片区蓝图多风格、两级多中心辐射与一级走廊、喇叭口稀疏廊道、海湾地形张量主导与城市公园微地貌切向引导。
    /// </summary>
    public sealed class TensorField
    {
        public sealed class BoomZone
        {
            public float x, y, r, strength;
        }

        public sealed class DistrictZone
        {
            public float x, y, r;
            public string style; // "grid" | "rotated_grid" | "radial" | "organic" | "superblock"
            public float rotRad;
            public float aspect;
        }

        public struct DistrictStyleInfo
        {
            public string style;
            public float aspect;
            public float rotRad;
            public float cx;
            public float cy;
            public float weight;
        }

        public sealed class RunStochasticity
        {
            public float fbmOffX;
            public float fbmOffY;
            public float lobePhase1;
            public float lobePhase2;
            public List<BoomZone> boomZones = new List<BoomZone>();
            public List<DistrictZone> districts = new List<DistrictZone>();
            public float globalAspect = 1.0f;
            public int primaryExtraTarget;
            public int secondaryTarget;
            public int subcenterTarget;
            public string hwStyleName = "均衡高速网";
        }

        public int seed = 2026;
        public readonly List<BasisField> basisFields = new List<BasisField>();
        public readonly HighwayNetwork highwayNet = new HighwayNetwork();
        public List<HighwayNetwork.HighwayEdge> Highways => highwayNet.edges;
        public List<HighwayNetwork.HighwayNode> interchanges = new List<HighwayNetwork.HighwayNode>();
        public readonly List<HubInfo> hubs = new List<HubInfo>();
        public readonly List<RepulsionZone> repulsionZones = new List<RepulsionZone>();

        public float noiseAmount = 0.12f;
        public float noiseScale = 0.0012f;
        public float cityScale = 1.0f;
        public float highwayPull = 0.0f;

        public PlayerZoneManager playerPlan;
        public readonly TerrainManager terrain = new TerrainManager();
        public ReconstructionManager recon;

        public bool isMedieval;
        public bool isEraEvolution;
        public string eraTerrainMode = "flat"; // "flat" | "bay" | "inland_hills"
        public string archetypeName = "";
        public int resourceCount;

        public bool hasCustomStartSpot;
        public Vec2 customStartSpot;

        public float eraInitNoise = 0.12f;
        public int eraBaseElementCount;
        public ModernExpansionPlan modernExpansionPlan;

        public float wallAxisAngle = 0.65f;
        public int wallSidesCount = 10;

        public MedievalWall medievalWallRef;
        public List<TradeRoad> medievalTradeRoadsRef = new List<TradeRoad>();
        public List<SubcenterInfo> subcentersRef = new List<SubcenterInfo>();

        public readonly MorphParams morphParams = new MorphParams();
        public readonly EraParams eraParams = new EraParams();
        public readonly RandConfig randConfig = new RandConfig();

        public RunStochasticity runStoch;
        public float matureOuterBoost;

        // v9.12 解耦式静态基础场 160×160 LUT + 40×40 高速线段空间哈希
        const int LutDim = 160;
        float _lutHalfSpan = 7000f;
        float[] _baseAttrLut;   // 3 通道: [baseNode, repulse, noiseDelta]
        float[] _baseTensorLut; // 2 通道: [m0, m1]
        bool _lutDirty = true;
        int _lutStateKey0 = int.MinValue, _lutStateKey1 = int.MinValue, _lutStateKey2 = int.MinValue;
        public int FieldVersion { get; private set; }
        public long FieldLookups { get; private set; }
        public long LutHits { get; private set; }
        public int LutBakes { get; private set; }
        public long HwHashQueries { get; private set; }

        struct HwSeg { public float ax, ay, bx, by, ang; }
        const int HwGridDim = 40;
        const float HwGridCell = 400f;
        const float HwGridHalf = 8000f;
        List<HwSeg>[] _hwBuckets;
        int _hwGridVer = -1;
        int _hwGridEdgeCount = -1;

        public void InvalidateFieldCache()
        {
            _lutDirty = true;
            FieldVersion++;
        }

        public void ResetTelemetry()
        {
            FieldLookups = 0;
            LutHits = 0;
            LutBakes = 0;
            HwHashQueries = 0;
        }

        public TensorField(int seed = 2026)
        {
            this.seed = seed;
        }

        public RunStochasticity InitRunStochasticity(uint runNonce)
        {
            var rc = randConfig;
            uint a = unchecked(((uint)(seed != 0 ? seed : 2026) * 2654435761u) ^ runNonce);
            var rng = TensorNoise.Mulberry32(a);

            var st = new RunStochasticity();

            if (rc.devBias)
            {
                st.fbmOffX = Mathf.Round((rng() - 0.5f) * 14000f);
                st.fbmOffY = Mathf.Round((rng() - 0.5f) * 14000f);
                st.lobePhase1 = rng() * Mathf.PI * 2f;
                st.lobePhase2 = rng() * Mathf.PI * 2f;
                int boomCnt = 2 + (rng() < 0.55f ? 1 : 0);
                float baseA = rng() * Mathf.PI * 2f;
                Vec2 hb0 = hubs.Count > 0 ? new Vec2(hubs[0].x, hubs[0].y) : new Vec2(0f, 0f);
                for (int i = 0; i < boomCnt; i++)
                {
                    float ang = baseA + ((float)i / boomCnt) * Mathf.PI * 2f + (rng() - 0.5f) * 0.85f;
                    float dist = 1350f + rng() * 1450f;
                    st.boomZones.Add(new BoomZone
                    {
                        x = hb0.x + Mathf.Cos(ang) * dist,
                        y = hb0.y + Mathf.Sin(ang) * dist,
                        r = 850f + rng() * 480f,
                        strength = 0.28f + rng() * 0.16f,
                    });
                }
            }

            if (rc.districtStyle)
            {
                string[] styles = { "grid", "rotated_grid", "radial", "organic", "superblock" };
                const int dCnt = 6;
                float baseA = rng() * Mathf.PI * 2f;
                Vec2 hb0 = hubs.Count > 0 ? new Vec2(hubs[0].x, hubs[0].y) : new Vec2(0f, 0f);
                for (int i = 0; i < dCnt; i++)
                {
                    float ang = baseA + ((float)i / dCnt) * Mathf.PI * 2f + (rng() - 0.5f) * 0.45f;
                    float dist = 1150f + rng() * 1650f;
                    string style = styles[Mathf.Min(styles.Length - 1, Mathf.FloorToInt(rng() * styles.Length))];
                    st.districts.Add(new DistrictZone
                    {
                        x = hb0.x + Mathf.Cos(ang) * dist,
                        y = hb0.y + Mathf.Sin(ang) * dist,
                        r = 950f + rng() * 550f,
                        style = style,
                        rotRad = ((rng() < 0.5f ? 1f : -1f) * (15f + rng() * 30f)) * Mathf.Deg2Rad,
                        aspect = rc.aspectRatio ? (0.82f + rng() * 0.68f) : 1.0f,
                    });
                }
            }

            if (rc.aspectRatio)
            {
                st.globalAspect = 0.85f + rng() * 0.55f;
            }

            if (rc.subcenterPersona)
            {
                st.primaryExtraTarget = rng() < 0.65f ? 1 : 2;
                st.secondaryTarget = 5 + Mathf.FloorToInt(rng() * 6f);
                st.subcenterTarget = st.primaryExtraTarget + st.secondaryTarget;
            }

            if (rc.highwayStyle && highwayNet != null && highwayNet.hwParams != null)
            {
                float roll = rng();
                if (roll < 0.36f)
                {
                    st.hwStyleName = "大外环绕城倾向";
                    highwayNet.hwParams.coreDemolitionCost = Mathf.Round((3.4f + rng() * 1.4f) * 10f) / 10f;
                    highwayNet.hwParams.ringDetourThreshold = Mathf.Round((1.8f + rng() * 0.3f) * 10f) / 10f;
                }
                else if (roll < 0.70f)
                {
                    st.hwStyleName = "穿城高架动脉倾向";
                    highwayNet.hwParams.coreDemolitionCost = Mathf.Round((1.4f + rng() * 1.0f) * 10f) / 10f;
                    highwayNet.hwParams.ringDetourThreshold = Mathf.Round((2.4f + rng() * 0.5f) * 10f) / 10f;
                }
                else
                {
                    st.hwStyleName = "均衡环放高速网";
                    highwayNet.hwParams.coreDemolitionCost = Mathf.Round((2.3f + rng() * 0.8f) * 10f) / 10f;
                    highwayNet.hwParams.ringDetourThreshold = Mathf.Round((2.1f + rng() * 0.3f) * 10f) / 10f;
                }
            }

            runStoch = st;
            InvalidateFieldCache();
            return st;
        }

        public DistrictStyleInfo GetDistrictStyleAt(float x, float y)
        {
            var st = runStoch;
            if (st == null)
                return new DistrictStyleInfo { style = "grid", aspect = 1.0f, rotRad = 0f, weight = 0f };

            DistrictZone best = null;
            float bestW = 0.25f;
            for (int i = 0; i < st.districts.Count; i++)
            {
                var d = st.districts[i];
                float dist = Vec2.Hypot(x - d.x, y - d.y);
                if (dist < d.r)
                {
                    float w = 1f - dist / d.r;
                    if (w > bestW) { bestW = w; best = d; }
                }
            }
            if (best != null)
            {
                return new DistrictStyleInfo
                {
                    style = best.style,
                    aspect = best.aspect,
                    rotRad = best.rotRad,
                    cx = best.x,
                    cy = best.y,
                    weight = bestW,
                };
            }
            return new DistrictStyleInfo
            {
                style = "grid",
                aspect = st.globalAspect > 0f ? st.globalAspect : 1.0f,
                rotRad = 0f,
                weight = 0f,
            };
        }

        public void Clear()
        {
            basisFields.Clear();
            highwayNet.Clear();
            interchanges.Clear();
            hubs.Clear();
            repulsionZones.Clear();
            terrain?.Clear();
            isMedieval = false;
            highwayPull = 0.68f;
            matureOuterBoost = 0f;
            morphParams.ResetDefaults();
            InvalidateFieldCache();
        }

        public BasisField AddGrid(float x, float y, float size, float decay, float angleDeg)
        {
            var f = new BasisField("grid", x, y, size, decay, angleDeg * Mathf.Deg2Rad);
            basisFields.Add(f);
            return f;
        }

        public BasisField AddRadial(float x, float y, float size, float decay)
        {
            var f = new BasisField("radial", x, y, size, decay, 0f);
            basisFields.Add(f);
            return f;
        }

        public void AddHub(float x, float y, float radius, float weight = 1.0f,
            string role = "main", string era = null, string label = "", float startT = 0f)
        {
            hubs.Add(new HubInfo
            {
                x = x, y = y, radius = radius, weight = weight,
                role = string.IsNullOrEmpty(role) ? "main" : role,
                era = era,
                label = label ?? "",
                startT = startT,
            });
        }

        public void DetectInterchanges()
        {
            highwayNet.BuildTopology(null);
            interchanges = highwayNet.GetInterchanges();
        }

        public bool InPlayerZone(float x, float y, float pad = 0f)
        {
            if (playerPlan != null && playerPlan.InPlayerZone(x, y, pad)) return true;
            if (terrain != null && terrain.IsRoadBlocked(x, y, pad)) return true;
            if (recon != null && recon.IsInCooldownProtection(x, y)) return true;
            return false;
        }

        public bool InInterchangeExclusion(float px, float py, float extraMargin = 0f)
        {
            for (int i = 0; i < interchanges.Count; i++)
            {
                var ic = interchanges[i];
                float r = ic.exclusionRadius + extraMargin;
                float dx = px - ic.x, dy = py - ic.y;
                if (dx * dx + dy * dy < r * r) return true;
            }
            return false;
        }

        void EnsureHighwayHash()
        {
            var hws = highwayNet.edges;
            int ver = highwayNet.edgesVersion;
            int cnt = hws.Count;
            if (_hwBuckets != null && _hwGridVer == ver && _hwGridEdgeCount == cnt) return;

            int total = HwGridDim * HwGridDim;
            if (_hwBuckets == null)
            {
                _hwBuckets = new List<HwSeg>[total];
                for (int i = 0; i < total; i++) _hwBuckets[i] = new List<HwSeg>(4);
            }
            else
            {
                for (int i = 0; i < total; i++) _hwBuckets[i].Clear();
            }

            const float invCell = 1f / HwGridCell;
            for (int h = 0; h < cnt; h++)
            {
                var pts = hws[h].pts;
                if (pts == null || pts.Count < 2) continue;
                for (int i = 0; i < pts.Count - 1; i++)
                {
                    float ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
                    var seg = new HwSeg { ax = ax, ay = ay, bx = bx, by = by, ang = Mathf.Atan2(by - ay, bx - ax) };
                    int gx0 = Mathf.Clamp(Mathf.FloorToInt((Mathf.Min(ax, bx) + HwGridHalf) * invCell), 0, HwGridDim - 1);
                    int gx1 = Mathf.Clamp(Mathf.FloorToInt((Mathf.Max(ax, bx) + HwGridHalf) * invCell), 0, HwGridDim - 1);
                    int gy0 = Mathf.Clamp(Mathf.FloorToInt((Mathf.Min(ay, by) + HwGridHalf) * invCell), 0, HwGridDim - 1);
                    int gy1 = Mathf.Clamp(Mathf.FloorToInt((Mathf.Max(ay, by) + HwGridHalf) * invCell), 0, HwGridDim - 1);
                    for (int gy = gy0; gy <= gy1; gy++)
                    {
                        int row = gy * HwGridDim;
                        for (int gx = gx0; gx <= gx1; gx++)
                            _hwBuckets[row + gx].Add(seg);
                    }
                }
            }
            _hwGridVer = ver;
            _hwGridEdgeCount = cnt;
        }

        public void NearestHighway(float px, float py, out float bestDist, out float bestAngle, float maxRange = 640f)
        {
            bestDist = 1e9f;
            bestAngle = 0f;
            var hws = highwayNet.edges;
            if (hws.Count == 0) return;
            HwHashQueries++;
            EnsureHighwayHash();
            const float invCell = 1f / HwGridCell;
            int gx0 = Mathf.Clamp(Mathf.FloorToInt((px - maxRange + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gx1 = Mathf.Clamp(Mathf.FloorToInt((px + maxRange + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gy0 = Mathf.Clamp(Mathf.FloorToInt((py - maxRange + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gy1 = Mathf.Clamp(Mathf.FloorToInt((py + maxRange + HwGridHalf) * invCell), 0, HwGridDim - 1);
            float bestD2 = maxRange * maxRange;
            bool found = false;
            for (int gy = gy0; gy <= gy1; gy++)
            {
                int row = gy * HwGridDim;
                for (int gx = gx0; gx <= gx1; gx++)
                {
                    var list = _hwBuckets[row + gx];
                    for (int i = 0; i < list.Count; i++)
                    {
                        var s = list[i];
                        float dx = s.bx - s.ax, dy = s.by - s.ay;
                        float l2 = dx * dx + dy * dy;
                        float t = l2 > 1e-6f ? ((px - s.ax) * dx + (py - s.ay) * dy) / l2 : 0f;
                        if (t < 0f) t = 0f; else if (t > 1f) t = 1f;
                        float ex = px - (s.ax + t * dx), ey = py - (s.ay + t * dy);
                        float d2 = ex * ex + ey * ey;
                        if (d2 < bestD2)
                        {
                            bestD2 = d2;
                            bestAngle = s.ang;
                            found = true;
                        }
                    }
                }
            }
            if (found) bestDist = Mathf.Sqrt(bestD2);
        }

        public bool IsNearHighway(float px, float py, float radius)
        {
            if (highwayNet.edges.Count == 0) return false;
            EnsureHighwayHash();
            const float invCell = 1f / HwGridCell;
            int gx0 = Mathf.Clamp(Mathf.FloorToInt((px - radius + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gx1 = Mathf.Clamp(Mathf.FloorToInt((px + radius + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gy0 = Mathf.Clamp(Mathf.FloorToInt((py - radius + HwGridHalf) * invCell), 0, HwGridDim - 1);
            int gy1 = Mathf.Clamp(Mathf.FloorToInt((py + radius + HwGridHalf) * invCell), 0, HwGridDim - 1);
            float r2 = radius * radius;
            for (int gy = gy0; gy <= gy1; gy++)
            {
                int row = gy * HwGridDim;
                for (int gx = gx0; gx <= gx1; gx++)
                {
                    var list = _hwBuckets[row + gx];
                    for (int i = 0; i < list.Count; i++)
                    {
                        var s = list[i];
                        float dx = s.bx - s.ax, dy = s.by - s.ay;
                        float l2 = dx * dx + dy * dy;
                        float t = l2 > 1e-6f ? ((px - s.ax) * dx + (py - s.ay) * dy) / l2 : 0f;
                        if (t < 0f) t = 0f; else if (t > 1f) t = 1f;
                        float ex = px - (s.ax + t * dx), ey = py - (s.ay + t * dy);
                        if (ex * ex + ey * ey < r2) return true;
                    }
                }
            }
            return false;
        }

        void PrepareBayCorridorBounds()
        {
            var bayFld = (terrain != null && terrain.bayField != null && terrain.bayField.active) ? terrain.bayField : null;
            if (bayFld == null) return;
            for (int c = 0; c < bayFld.landCorridors.Count; c++)
            {
                var corr = bayFld.landCorridors[c];
                if (corr.aabbReady && corr.aabbLen == corr.pts.Count) continue;
                float minX = 1e9f, minY = 1e9f, maxX = -1e9f, maxY = -1e9f;
                for (int i = 0; i < corr.pts.Count; i++)
                {
                    var p = corr.pts[i];
                    if (p.x < minX) minX = p.x;
                    if (p.y < minY) minY = p.y;
                    if (p.x > maxX) maxX = p.x;
                    if (p.y > maxY) maxY = p.y;
                }
                corr.minX = minX; corr.minY = minY; corr.maxX = maxX; corr.maxY = maxY;
                corr.aabbLen = corr.pts.Count;
                corr.aabbReady = true;
            }
        }

        void CheckBaseStateDirty()
        {
            int scLen = subcentersRef != null ? subcentersRef.Count : 0;
            int ftLen = terrain != null ? terrain.features.Count : 0;
            int bayOn = (terrain != null && terrain.bayField != null && terrain.bayField.active) ? 1 : 0;
            var mp = morphParams;
            int k0 = ((isMedieval ? 1 : 0) | (bayOn << 1) | ((hubs.Count & 31) << 2) | ((basisFields.Count & 63) << 7) | ((scLen & 63) << 13) | ((ftLen & 63) << 19)) ^ (seed * 31);
            int k1 = Mathf.RoundToInt(noiseAmount * 1000f) * 1000003 + Mathf.RoundToInt(mp.mainRadiusScale * 1000f) * 1009 + Mathf.RoundToInt(mp.funnelStrength * 1000f) * 37 + Mathf.RoundToInt(mp.mainFalloff * 100f);
            int k2 = hubs.Count > 0 ? (Mathf.RoundToInt(hubs[0].x) * 73856093) ^ (Mathf.RoundToInt(hubs[0].y) * 19349663) : 0;
            if (k0 != _lutStateKey0 || k1 != _lutStateKey1 || k2 != _lutStateKey2)
            {
                _lutStateKey0 = k0; _lutStateKey1 = k1; _lutStateKey2 = k2;
                _lutDirty = true;
            }
        }

        void EnsureFieldLut()
        {
            CheckBaseStateDirty();
            if (!_lutDirty && _baseAttrLut != null && _baseTensorLut != null) return;
            _lutHalfSpan = isMedieval ? 2400f : 7000f;
            float half = _lutHalfSpan;
            float step = (half * 2f) / (LutDim - 1);
            if (_baseAttrLut == null) _baseAttrLut = new float[LutDim * LutDim * 3];
            if (_baseTensorLut == null) _baseTensorLut = new float[LutDim * LutDim * 2];
            PrepareBayCorridorBounds();
            for (int gy = 0; gy < LutDim; gy++)
            {
                float wy = -half + gy * step;
                int rowOff = gy * LutDim;
                for (int gx = 0; gx < LutDim; gx++)
                {
                    float wx = -half + gx * step;
                    int idx = rowOff + gx;
                    EvalBaseAttractionRaw(wx, wy, out float bn, out float rp, out float nd);
                    int ai = idx * 3;
                    _baseAttrLut[ai] = bn;
                    _baseAttrLut[ai + 1] = rp;
                    _baseAttrLut[ai + 2] = nd;
                    EvalBaseSampleRaw(wx, wy, out float m0, out float m1);
                    int ti = idx * 2;
                    _baseTensorLut[ti] = m0;
                    _baseTensorLut[ti + 1] = m1;
                }
            }
            _lutDirty = false;
            FieldVersion++;
            LutBakes++;
        }

        public void InvalidateFieldRegion(float cx, float cy, float radius)
        {
            if (_lutDirty || _baseAttrLut == null || _baseTensorLut == null)
            {
                _lutDirty = true;
                FieldVersion++;
                return;
            }
            CheckBaseStateDirty();
            _lutDirty = false;
            float half = _lutHalfSpan;
            float step = (half * 2f) / (LutDim - 1);
            int gx0 = Mathf.Clamp(Mathf.FloorToInt((cx - radius + half) / step), 0, LutDim - 1);
            int gx1 = Mathf.Clamp(Mathf.CeilToInt((cx + radius + half) / step), 0, LutDim - 1);
            int gy0 = Mathf.Clamp(Mathf.FloorToInt((cy - radius + half) / step), 0, LutDim - 1);
            int gy1 = Mathf.Clamp(Mathf.CeilToInt((cy + radius + half) / step), 0, LutDim - 1);
            PrepareBayCorridorBounds();
            for (int gy = gy0; gy <= gy1; gy++)
            {
                float wy = -half + gy * step;
                int rowOff = gy * LutDim;
                for (int gx = gx0; gx <= gx1; gx++)
                {
                    float wx = -half + gx * step;
                    int idx = rowOff + gx;
                    EvalBaseAttractionRaw(wx, wy, out float bn, out float rp, out float nd);
                    int ai = idx * 3;
                    _baseAttrLut[ai] = bn;
                    _baseAttrLut[ai + 1] = rp;
                    _baseAttrLut[ai + 2] = nd;
                    EvalBaseSampleRaw(wx, wy, out float m0, out float m1);
                    int ti = idx * 2;
                    _baseTensorLut[ti] = m0;
                    _baseTensorLut[ti + 1] = m1;
                }
            }
            FieldVersion++;
            LutBakes++;
        }

        public float GetAttraction(float px, float py)
        {
            FieldLookups++;
            if (InInterchangeExclusion(px, py, 0f)) return -1.0f;
            if (InPlayerZone(px, py, 4f)) return -0.95f;

            EnsureFieldLut();
            float half = _lutHalfSpan;
            float fx = ((px + half) / (half * 2f)) * (LutDim - 1);
            float fy = ((py + half) / (half * 2f)) * (LutDim - 1);
            int x0 = Mathf.Clamp((int)fx, 0, LutDim - 2);
            int y0 = Mathf.Clamp((int)fy, 0, LutDim - 2);
            float tx = Mathf.Clamp01(fx - x0);
            float ty = Mathf.Clamp01(fy - y0);

            int i00 = (y0 * LutDim + x0) * 3;
            int i10 = i00 + 3;
            int i01 = i00 + LutDim * 3;
            int i11 = i01 + 3;

            float bn0 = _baseAttrLut[i00] + (_baseAttrLut[i10] - _baseAttrLut[i00]) * tx;
            float bn1 = _baseAttrLut[i01] + (_baseAttrLut[i11] - _baseAttrLut[i01]) * tx;
            float baseVal = bn0 + (bn1 - bn0) * ty;

            float rp0 = _baseAttrLut[i00 + 1] + (_baseAttrLut[i10 + 1] - _baseAttrLut[i00 + 1]) * tx;
            float rp1 = _baseAttrLut[i01 + 1] + (_baseAttrLut[i11 + 1] - _baseAttrLut[i01 + 1]) * tx;
            float repulse = rp0 + (rp1 - rp0) * ty;

            float nd0 = _baseAttrLut[i00 + 2] + (_baseAttrLut[i10 + 2] - _baseAttrLut[i00 + 2]) * tx;
            float nd1 = _baseAttrLut[i01 + 2] + (_baseAttrLut[i11 + 2] - _baseAttrLut[i01 + 2]) * tx;
            float noiseDelta = nd0 + (nd1 - nd0) * ty;

            if (!isMedieval && matureOuterBoost > 0.001f)
            {
                float dx0 = hubs.Count > 0 ? px - hubs[0].x : px;
                float dy0 = hubs.Count > 0 ? py - hubs[0].y : py;
                float matureBonus = Mathf.Min(0.18f, matureOuterBoost) * Mathf.Exp(-(dx0 * dx0 + dy0 * dy0) / (6400f * 6400f));
                float boosted = Mathf.Min(0.32f, baseVal + matureBonus);
                if (boosted > baseVal) baseVal = boosted;
            }

            float hwAttract = 0f;
            if (!isMedieval && highwayNet.edges.Count > 0)
            {
                float dMain2 = px * px + py * py;
                if (dMain2 < 2450f * 2450f)
                {
                    NearestHighway(px, py, out float nhDist, out _, 600f);
                    if (nhDist < 600f)
                    {
                        float nearCoreFade = Mathf.Max(0f, 1f - Mathf.Sqrt(dMain2) / 2450f);
                        float ndr = nhDist / 240f;
                        hwAttract = 0.12f * Mathf.Exp(-(ndr * ndr)) * nearCoreFade;
                    }
                }
            }

            LutHits++;
            float raw = Mathf.Min(1.0f, baseVal + hwAttract) - repulse * (1.0f - hwAttract * 0.65f) + noiseDelta;
            return Mathf.Clamp(raw, -1.0f, 1.0f);
        }

        void EvalBaseAttractionRaw(float px, float py, out float baseNodeOut, out float repulseOut, out float noiseDeltaOut)
        {
            float nodeAttract = 0f;

            if (!isMedieval)
            {
                var mp = morphParams;
                float mainScale = mp.mainRadiusScale;
                float mainFalloff = mp.mainFalloff;
                float satScale = mp.satRadiusScale;
                float satFalloff = mp.satFalloff;
                float funnelStr = mp.funnelStrength;
                float funnelNearW = mp.funnelNearW;
                float funnelFarW = mp.funnelFarW;

                for (int i = 0; i < hubs.Count; i++)
                {
                    var hb = hubs[i];
                    if (hb.era == "medieval_near") continue;
                    bool isMain = hb.role == "main";
                    float rad = isMain ? (hb.radius > 0f ? hb.radius : 1950f) * mainScale
                                       : (hb.radius > 0f ? hb.radius : 840f) * satScale;
                    float w = isMain ? 1.0f : 0.80f;
                    float d = Vec2.Hypot(px - hb.x, py - hb.y) / Mathf.Max(1f, rad);
                    float ang = Mathf.Atan2(py - hb.y, px - hb.x);
                    var stR = runStoch;
                    float lp1 = (stR != null && randConfig.devBias) ? stR.lobePhase1 : (seed * 0.3f);
                    float lp2 = (stR != null && randConfig.devBias) ? stR.lobePhase2 : (-seed * 0.5f);
                    float lobeAmp = (stR != null && randConfig.devBias) ? 0.16f : 0.08f;
                    float lobe = isMain
                        ? (1f + lobeAmp * Mathf.Sin(ang * 2f + lp1) + (lobeAmp * 0.65f) * Mathf.Cos(ang * 3f + lp2))
                        : (1f + 0.18f * Mathf.Sin(ang * 2f + i * 1.7f + lp1) + 0.12f * Mathf.Cos(ang * 3f - i * 2.1f));
                    float falloff = isMain ? mainFalloff : satFalloff;
                    float ratio = d / lobe;
                    float v = w * Mathf.Exp(-falloff * ratio * ratio);
                    if (v > nodeAttract) nodeAttract = v;
                }

                Vec2 hbMain0 = hubs.Count > 0 ? new Vec2(hubs[0].x, hubs[0].y) : new Vec2(0f, 0f);
                if (subcentersRef != null)
                {
                    for (int i = 0; i < subcentersRef.Count; i++)
                    {
                        var sc = subcentersRef[i];
                        bool isPrimary = sc.level == 1;
                        float radS = isPrimary ? (3375f * mainScale) : 580f;
                        float wS = isPrimary ? 1.0f : 0.84f;
                        float fallS = isPrimary ? 0.96f : 1.48f;
                        float d = Vec2.Hypot(px - sc.x, py - sc.y) / radS;
                        float v = wS * Mathf.Exp(-fallS * d * d);
                        if (v > nodeAttract) nodeAttract = v;

                        if (isPrimary)
                        {
                            float dx = sc.x - hbMain0.x, dy = sc.y - hbMain0.y;
                            float l2 = dx * dx + dy * dy;
                            if (l2 < 1e-6f) l2 = 1f;
                            float tt = Mathf.Clamp01(((px - hbMain0.x) * dx + (py - hbMain0.y) * dy) / l2);
                            float ds = Vec2.Hypot(px - (hbMain0.x + tt * dx), py - (hbMain0.y + tt * dy));
                            float corrV = 0.42f * Mathf.Exp(-Mathf.Pow(ds / 520f, 2f));
                            if (corrV > nodeAttract) nodeAttract = corrV;
                        }
                    }
                }

                var bayFld = (terrain != null && terrain.bayField != null && terrain.bayField.active) ? terrain.bayField : null;
                if (funnelStr > 0.01f)
                {
                    if (bayFld != null && bayFld.landCorridors.Count > 0)
                    {
                        if (hubs.Count > 0)
                        {
                            var ha0 = hubs[0];
                            float dInland = Vec2.Hypot(px - ha0.x, py - ha0.y);
                            float skirt = 0.27f * Mathf.Exp(-Mathf.Pow(dInland / 6000f, 2f));
                            if (skirt > nodeAttract) nodeAttract = skirt;
                        }
                        for (int c = 0; c < bayFld.landCorridors.Count; c++)
                        {
                            var corr = bayFld.landCorridors[c];
                            float maxW = Mathf.Max(funnelNearW, funnelFarW) * 2.2f;
                            if (corr.aabbReady && (px < corr.minX - maxW || px > corr.maxX + maxW || py < corr.minY - maxW || py > corr.maxY + maxW))
                                continue;
                            var pts = corr.pts;
                            float strC = corr.kind == "main_sat" ? funnelStr : funnelStr * 0.86f;
                            float minDs2 = 1e18f, bestFrac = 0.5f;
                            int segCount = pts.Count - 1;
                            for (int s = 0; s < segCount; s++)
                            {
                                Vec2 a = pts[s], b = pts[s + 1];
                                float dx = b.x - a.x, dy = b.y - a.y;
                                float l2 = dx * dx + dy * dy;
                                if (l2 < 1e-6f) l2 = 1f;
                                float tt = Mathf.Clamp01(((px - a.x) * dx + (py - a.y) * dy) / l2);
                                float ex = px - (a.x + tt * dx), ey = py - (a.y + tt * dy);
                                float ds2 = ex * ex + ey * ey;
                                if (ds2 < minDs2) { minDs2 = ds2; bestFrac = (s + tt) / Mathf.Max(1, segCount); }
                            }
                            float localW = corr.kind == "main_sat"
                                ? (funnelNearW * (1f - bestFrac) + funnelFarW * bestFrac)
                                : (funnelFarW * 0.92f);
                            float lw = Mathf.Max(160f, localW);
                            float tv = strC * Mathf.Exp(-minDs2 / (lw * lw));
                            if (tv > nodeAttract) nodeAttract = tv;
                        }
                    }
                    else if (hubs.Count > 1)
                    {
                        var ha = hubs[0];
                        for (int j = 1; j < hubs.Count; j++)
                        {
                            var hb2 = hubs[j];
                            if (hb2.era == "medieval_near") continue;
                            float pairDist = Vec2.Hypot(hb2.x - ha.x, hb2.y - ha.y);
                            if (pairDist > 6400f || pairDist < 600f) continue;
                            float dx = hb2.x - ha.x, dy = hb2.y - ha.y;
                            float l2 = dx * dx + dy * dy;
                            float tt = Mathf.Clamp01(((px - ha.x) * dx + (py - ha.y) * dy) / l2);
                            float localW = funnelNearW * (1f - tt) + funnelFarW * tt;
                            float ds = Vec2.Hypot(px - (ha.x + tt * dx), py - (ha.y + tt * dy));
                            float tv = funnelStr * Mathf.Exp(-Mathf.Pow(ds / Mathf.Max(120f, localW), 2f));
                            if (tv > nodeAttract) nodeAttract = tv;
                        }
                    }
                }
            }

            if (isMedieval && hubs.Count > 0)
            {
                for (int i = 0; i < hubs.Count; i++)
                {
                    var hb = hubs[i];
                    if (hb.era == "modern_far") continue;
                    bool isMain = hb.role == "main";
                    float ang = Mathf.Atan2(py - hb.y, px - hb.x);
                    float medLobe = isMain
                        ? (1f + 0.21f * Mathf.Sin(ang * 2f + seed * 0.73f) + 0.14f * Mathf.Cos(ang * 3f - seed * 0.41f))
                        : (1f + 0.14f * Mathf.Sin(ang * 2f + i * 1.9f));
                    float rad = isMain ? (hb.radius > 0f ? hb.radius : 500f) * (cityScale > 0f ? cityScale : 1f) * 0.96f * medLobe : 275f * medLobe;
                    float w = isMain ? 0.95f : 0.66f;
                    float d = Vec2.Hypot(px - hb.x, py - hb.y) / Mathf.Max(1f, rad);
                    float v = w * Mathf.Exp(-1.55f * d * d);
                    if (v > nodeAttract) nodeAttract = v;
                }
            }

            float repulse = 0f;
            for (int i = 0; i < repulsionZones.Count; i++)
            {
                var rz = repulsionZones[i];
                float d = Vec2.Hypot(px - rz.x, py - rz.y) / rz.r;
                float v = rz.strength * Mathf.Exp(-1.5f * d * d);
                if (v > repulse) repulse = v;
            }

            var stB = runStoch;
            if (!isMedieval && stB != null && stB.boomZones.Count > 0 && randConfig.devBias)
            {
                for (int bzi = 0; bzi < stB.boomZones.Count; bzi++)
                {
                    var bz = stB.boomZones[bzi];
                    float db = Vec2.Hypot(px - bz.x, py - bz.y) / bz.r;
                    float bv = bz.strength * Mathf.Exp(-1.25f * db * db);
                    if (bv > nodeAttract) nodeAttract = Mathf.Min(0.86f, nodeAttract + bv * 0.65f);
                }
            }

            float fbx = (stB != null && randConfig.devBias) ? stB.fbmOffX : 0f;
            float fby = (stB != null && randConfig.devBias) ? stB.fbmOffY : 0f;
            float fn = TensorNoise.Fbm2D((px + 9000f + fbx) * 0.0014f, (py + 9000f + fby) * 0.0014f, seed + 53, 3);
            float fn2 = TensorNoise.Fbm2D((px + 3000f + fbx) * 0.0034f, (py + 3000f + fby) * 0.0034f, seed + 137, 2);
            float nScale = isMedieval ? 1.0f : 0.48f;
            float noiseDelta = ((fn - 0.50f) * 0.44f + (fn2 - 0.50f) * 0.22f) * nScale;

            baseNodeOut = isMedieval ? nodeAttract * 0.85f : nodeAttract * 0.94f;
            repulseOut = repulse;
            noiseDeltaOut = noiseDelta;
        }

        public float UrbanDensity(float px, float py)
        {
            float a = GetAttraction(px, py);
            return Mathf.Clamp01((a + 0.15f) / 1.15f);
        }

        public Tensor2D Sample(float x, float y)
        {
            FieldLookups++;
            EnsureFieldLut();
            float half = _lutHalfSpan;
            float fx = ((x + half) / (half * 2f)) * (LutDim - 1);
            float fy = ((y + half) / (half * 2f)) * (LutDim - 1);
            int x0 = Mathf.Clamp((int)fx, 0, LutDim - 2);
            int y0 = Mathf.Clamp((int)fy, 0, LutDim - 2);
            float tx = Mathf.Clamp01(fx - x0);
            float ty = Mathf.Clamp01(fy - y0);

            int i00 = (y0 * LutDim + x0) * 2;
            int i10 = i00 + 2;
            int i01 = i00 + LutDim * 2;
            int i11 = i01 + 2;

            float m0_0 = _baseTensorLut[i00] + (_baseTensorLut[i10] - _baseTensorLut[i00]) * tx;
            float m0_1 = _baseTensorLut[i01] + (_baseTensorLut[i11] - _baseTensorLut[i01]) * tx;
            float m0 = m0_0 + (m0_1 - m0_0) * ty;

            float m1_0 = _baseTensorLut[i00 + 1] + (_baseTensorLut[i10 + 1] - _baseTensorLut[i00 + 1]) * tx;
            float m1_1 = _baseTensorLut[i01 + 1] + (_baseTensorLut[i11 + 1] - _baseTensorLut[i01 + 1]) * tx;
            float m1 = m1_0 + (m1_1 - m1_0) * ty;

            if (highwayNet.edges.Count > 0 && highwayPull > 0.01f)
            {
                NearestHighway(x, y, out float nhDist, out float nhAng, 320f);
                if (nhDist < 320f)
                {
                    float ndr = nhDist / 150f;
                    float hwWeight = highwayPull * Mathf.Exp(-(ndr * ndr));
                    float a2 = nhAng * 2f;
                    m0 += Mathf.Cos(a2) * hwWeight;
                    m1 += Mathf.Sin(a2) * hwWeight;
                }
            }

            LutHits++;
            return new Tensor2D(Mathf.Sqrt(m0 * m0 + m1 * m1), m0, m1);
        }

        void EvalBaseSampleRaw(float x, float y, out float outM0, out float outM1)
        {
            var acc = Tensor2D.Zero;
            bool bayActive = terrain != null && terrain.bayField != null && terrain.bayField.active;

            if (bayActive)
            {
                var tt = terrain.bayField.SampleTerrainTensor(x, y);
                if (tt.valid) acc.Add(Tensor2D.FromAngle(tt.angle), tt.totalWeight);
                for (int i = 0; i < basisFields.Count; i++)
                {
                    var bf = basisFields[i];
                    float w = bf.GetWeight(x, y) * 0.22f;
                    if (w > 1e-4f) acc.Add(bf.GetTensor(x, y), w);
                }
                if (terrain.features.Count > 0)
                {
                    var tb = terrain.SampleFeatureBoundaryTensor(x, y);
                    if (tb.valid) acc.Add(Tensor2D.FromAngle(Mathf.Atan2(tb.ty, tb.tx)), tb.weight);
                }
            }
            else
            {
                for (int i = 0; i < basisFields.Count; i++)
                {
                    var bf = basisFields[i];
                    float w = bf.GetWeight(x, y);
                    if (w > 1e-4f) acc.Add(bf.GetTensor(x, y), w);
                }
                if (acc.r < 1e-5f) acc.Add(Tensor2D.FromAngle(0f), 0.5f);
                if (terrain != null)
                {
                    var tb = terrain.SampleBoundaryTensor(x, y);
                    if (tb.valid) acc.Add(Tensor2D.FromAngle(Mathf.Atan2(tb.ty, tb.tx)), tb.weight);
                }
            }

            if (!isMedieval && randConfig.districtStyle && runStoch != null)
            {
                var ds = GetDistrictStyleAt(x, y);
                if (ds.weight > 0.15f)
                {
                    float wD = ds.weight * (bayActive ? 0.45f : 1.15f);
                    if (ds.style == "rotated_grid")
                    {
                        acc.Add(Tensor2D.FromAngle(ds.rotRad), wD);
                    }
                    else if (ds.style == "radial")
                    {
                        float radAng = Mathf.Atan2(y - ds.cy, x - ds.cx);
                        acc.Add(Tensor2D.FromAngle(radAng), wD * 0.95f);
                    }
                    else if (ds.style == "organic")
                    {
                        float nOrg = TensorNoise.Fbm2D((x + 4100f) * 0.0024f, (y + 4100f) * 0.0024f, seed + 311, 3);
                        acc.Rotate((nOrg - 0.5f) * 0.55f * ds.weight);
                    }
                }
            }

            if (noiseAmount > 0.001f)
            {
                float n = TensorNoise.Fbm2D((x + 9000f) * noiseScale, (y + 9000f) * noiseScale, seed, 3);
                acc.Rotate((n - 0.5f) * 2f * noiseAmount);
            }
            outM0 = acc.m0;
            outM1 = acc.m1;
        }
    }
}
