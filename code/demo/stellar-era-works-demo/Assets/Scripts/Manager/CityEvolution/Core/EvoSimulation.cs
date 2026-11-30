using System;
using System.Collections.Generic;
using UnityEngine;

namespace CityEvolution.Core
{
    /// <summary>
    /// 1:1 复刻 Web 原型 /城市演化IDemo/js/sim.js 与 main.js 帧推进逻辑；
    /// 同时提供与 3D 城镇道路与分区规划一致的手动铺路/升石路/多边形规划交互接口。
    /// </summary>
    public sealed class EvoSimulation
    {
        public readonly EvoRng Rng = new EvoRng(20261130u);

        public float Day = 1f + 8f / 24f;
        public float Speed = 10f;
        public bool Paused;
        public EvoL1Style L1Style = EvoL1Style.Radial;
        public EvoAlleyStyle AlleyStyle = EvoAlleyStyle.Organic;

        public EvoRoadNet RoadNet = new EvoRoadNet();
        public readonly List<EvoSpoke> Spokes = new List<EvoSpoke>();
        public float CurrentUrbanRadius = 90f;
        public int RingsCompleted;

        public readonly List<EvoForest> Forests = new List<EvoForest>();
        public readonly List<EvoQuarry> Quarries = new List<EvoQuarry>();
        public Vector2 Hub = Vector2.zero;

        public readonly List<EvoZone> Zones = new List<EvoZone>();
        public EvoZone DraftZone;
        public bool ZonesDirty = true;

        public readonly List<EvoGranary> Granaries = new List<EvoGranary>();
        public readonly List<EvoHouse> Houses = new List<EvoHouse>();
        public readonly List<EvoShop> Shops = new List<EvoShop>();
        public readonly List<EvoCraft> Crafts = new List<EvoCraft>();
        public readonly List<EvoFarm> Farms = new List<EvoFarm>();
        public bool FarmsDirty = true;

        public readonly List<EvoIndustry> Industries = new List<EvoIndustry>();
        public readonly List<EvoCart> Carts = new List<EvoCart>();
        public readonly List<EvoTent> Tents = new List<EvoTent>();
        public readonly List<EvoDemolishFlash> DemolishFlashes = new List<EvoDemolishFlash>();
        public int DemolishedCount;

        public readonly List<EvoWalker> Walkers = new List<EvoWalker>();
        public EvoPop Pop = new EvoPop();
        public EvoResources Resources = new EvoResources();
        public EvoRates Rates = new EvoRates();
        public EvoEmployment Employment = new EvoEmployment();

        public float ShockFreezeDays;
        public float ShockFactor = 1f;
        public float AiTimer;
        public float GrowthTimer;
        public int NextId = 100;
        public int MaxLandValue = 35;
        public bool IsNight;
        public readonly List<string> Logs = new List<string>();

        public event Action<string, bool> OnNotice;

        public void Init(EvoL1Style l1Style, EvoAlleyStyle alleyStyle)
        {
            Rng.Reset(20261130u);
            L1Style = l1Style;
            AlleyStyle = alleyStyle;
            RoadNet = new EvoRoadNet();
            Spokes.Clear();
            Forests.Clear();
            Quarries.Clear();
            Zones.Clear();
            DraftZone = null;
            Granaries.Clear();
            Houses.Clear();
            Shops.Clear();
            Crafts.Clear();
            Farms.Clear();
            Industries.Clear();
            Carts.Clear();
            Tents.Clear();
            DemolishFlashes.Clear();
            Walkers.Clear();
            Logs.Clear();

            Day = 1f + 8f / 24f;
            Paused = false;
            CurrentUrbanRadius = 90f;
            RingsCompleted = 0;
            DemolishedCount = 0;
            Pop = new EvoPop { Babies = 0f, Adults = 100f, Elders = 0f, AnnualRate = 0.50f, StageLabel = "拓荒 +50%/年" };
            Resources = new EvoResources { Food = 140f, Wood = 90f, RawStone = 0f, CutStone = 0f, Goods = 25f };
            Rates = new EvoRates();
            Employment = new EvoEmployment { Unemployed = 100 };
            ShockFreezeDays = 0f;
            ShockFactor = 1f;
            AiTimer = 0f;
            GrowthTimer = 0f;
            NextId = 100;
            MaxLandValue = 35;
            IsNight = false;

            Forests.Add(new EvoForest { Id = 1, Name = "东北冷杉林", X = 560f, Y = -400f, R = 125f });
            Forests.Add(new EvoForest { Id = 2, Name = "西北橡木林", X = -580f, Y = -330f, R = 120f });
            Forests.Add(new EvoForest { Id = 3, Name = "东南松木林", X = 510f, Y = 460f, R = 125f });
            for (int fi = 0; fi < Forests.Count; fi++)
            {
                EvoForest f = Forests[fi];
                for (int i = 0; i < 34; i++)
                {
                    float a = Rng.Next() * Mathf.PI * 2f;
                    float r = Mathf.Sqrt(Rng.Next()) * (f.R - 14f);
                    f.Trees.Add(new EvoPropScatter
                    {
                        X = f.X + Mathf.Cos(a) * r,
                        Y = f.Y + Mathf.Sin(a) * r,
                        Size = Rng.Range(7f, 13f),
                        Variant = (fi * 3 + i) % 10
                    });
                }
            }

            Quarries.Add(new EvoQuarry { Id = 1, Name = "北麓玄武石矿", X = 30f, Y = -560f, R = 95f });
            Quarries.Add(new EvoQuarry { Id = 2, Name = "西坡石灰石矿", X = -560f, Y = 210f, R = 95f });
            Quarries.Add(new EvoQuarry { Id = 3, Name = "南原花岗石矿", X = -50f, Y = 580f, R = 95f });
            for (int qi = 0; qi < Quarries.Count; qi++)
            {
                EvoQuarry q = Quarries[qi];
                for (int i = 0; i < 20; i++)
                {
                    float a = Rng.Next() * Mathf.PI * 2f;
                    float r = Mathf.Sqrt(Rng.Next()) * (q.R - 14f);
                    q.Rocks.Add(new EvoPropScatter
                    {
                        X = q.X + Mathf.Cos(a) * r,
                        Y = q.Y + Mathf.Sin(a) * r,
                        Size = Rng.Range(7f, 14f),
                        Variant = i
                    });
                }
            }

            for (int i = 0; i < 55; i++)
            {
                Walkers.Add(new EvoWalker
                {
                    Id = i + 1,
                    X = Rng.Range(-16f, 16f),
                    Y = Rng.Range(-16f, 16f),
                    HomeIdx = i,
                    Pause = Rng.Range(0f, 1f),
                    Sleeping = false
                });
            }

            float[] spokeAngles = l1Style == EvoL1Style.Radial
                ? new[] { 0f, Mathf.PI * 0.5f, Mathf.PI, Mathf.PI * 1.5f, Mathf.PI * 0.25f, Mathf.PI * 0.75f, Mathf.PI * 1.25f, Mathf.PI * 1.75f }
                : new[] { 0f, Mathf.PI * 0.5f, Mathf.PI, Mathf.PI * 1.5f };

            for (int i = 0; i < spokeAngles.Length; i++)
                Spokes.Add(new EvoSpoke { Ang = spokeAngles[i], Len = i < 4 ? 85f : 0f, Active = i < 4 });

            for (int i = 0; i < 4; i++)
            {
                EvoSpoke sp = Spokes[i];
                EvoRoadNetOps.PlanRoadChain(
                    RoadNet, Vector2.zero,
                    new Vector2(Mathf.Cos(sp.Ang) * sp.Len, Mathf.Sin(sp.Ang) * sp.Len),
                    EvoRoadKind.L1Dirt, "urban", 42f);
            }

            CarveUrbanWedgeZones(18f, 95f, "核心");
            PlanFarmlandZone(175f, 195f);

            RoadNet.Dirty = true;
            ZonesDirty = true;
            FarmsDirty = true;

            PushAiLog("文明起家：中心仓库 + 4 条 85m 短干道（零预设空环，先沿路填满发散，再切向成环！）");
        }

        public void Tick(float rawDt)
        {
            if (Paused) return;
            rawDt = Mathf.Min(0.05f, rawDt);

            float simSec = rawDt * Speed;
            float reviewBoost = Speed >= 100f ? 110f : (Speed >= 30f ? 45f : (Speed >= 20f ? 28f : (Speed >= 10f ? 14f : 1f)));
            float dtDays = (simSec / 1800f) * reviewBoost;
            Day += dtDays;

            float hour = (Day - Mathf.Floor(Day)) * 24f;
            IsNight = (hour >= EvoConfig.NightStartHour || hour < EvoConfig.NightEndHour);
            bool workActive = Speed >= 30f ? true : !IsNight;

            RunCivilizationAI(dtDays);
            StepConstructionAndDenseGrowth(dtDays, workActive);
            StepLandValueAndDensityCaps(dtDays);
            StepEconomyAndPopulation(dtDays, workActive);
            StepMovement(Mathf.Min(0.35f, rawDt * Mathf.Min(Speed, 18f)), Speed <= 20f && IsNight);
        }

        void RelocateEncroachedFarms()
        {
            var toRelocateClusters = new HashSet<int>();
            for (int i = 0; i < Farms.Count; i++)
            {
                EvoFarm fm = Farms[i];
                if (fm.Kind != "commercial") continue;
                if (EvoRoadNetOps.Hypot(fm.X, fm.Y) > 350f) continue;
                Vector2 fp = new Vector2(fm.X, fm.Y);
                for (int si = 0; si < RoadNet.Segs.Count; si++)
                {
                    EvoSeg s = RoadNet.Segs[si];
                    if (s.Kind == EvoRoadKind.L2Dirt) continue;
                    EvoNode a = EvoRoadNetOps.GetNode(RoadNet, s.A);
                    EvoNode b = EvoRoadNetOps.GetNode(RoadNet, s.B);
                    if (a == null || b == null) continue;
                    if (EvoRoadNetOps.ProjectPointToSeg(fp, a.Pos, b.Pos).D < fm.BoundR + 10f)
                    {
                        toRelocateClusters.Add(fm.ClusterId);
                        break;
                    }
                }
            }
            if (toRelocateClusters.Count == 0) return;

            foreach (int cid in toRelocateClusters)
            {
                var oldFarms = new List<EvoFarm>();
                for (int i = 0; i < Farms.Count; i++)
                    if (Farms[i].ClusterId == cid && !Farms[i].Migrating) oldFarms.Add(Farms[i]);
                if (oldFarms.Count == 0) continue;

                for (int idx = 0; idx < oldFarms.Count; idx++)
                {
                    oldFarms[idx].Migrating = true;
                    oldFarms[idx].HarvestLeft = 100f + idx * 55f;
                }
                for (int i = 0; i < Zones.Count; i++)
                    if (Zones[i].Id == cid) { Zones[i].Migrating = true; ZonesDirty = true; }

                float avgAng = Mathf.Atan2(oldFarms[0].Y, oldFarms[0].X);
                for (int k = 0; k < 28; k++)
                {
                    float ang = avgAng + Rng.Range(-0.7f, 0.7f);
                    float r = Mathf.Max(CurrentUrbanRadius + 125f, 395f) + Rng.Range(0f, 85f);
                    float nx = Mathf.Cos(ang) * r, ny = Mathf.Sin(ang) * r;
                    if (OverlapsForestOrQuarry(nx, ny, 100f)) continue;
                    if (!PlanFarmlandZone(nx, ny)) continue;
                    PushAiLog("农田有序外迁：近郊农田进入末季抢收进仓，同步在远郊开垦新田（绝不瞬移/不压路）");
                    break;
                }
            }
        }

        bool OverlapsForestOrQuarry(float x, float y, float pad)
        {
            for (int i = 0; i < Forests.Count; i++)
                if (EvoRoadNetOps.Hypot(x - Forests[i].X, y - Forests[i].Y) < Forests[i].R + pad) return true;
            for (int i = 0; i < Quarries.Count; i++)
                if (EvoRoadNetOps.Hypot(x - Quarries[i].X, y - Quarries[i].Y) < Quarries[i].R + pad) return true;
            return false;
        }

        List<Vector2> MakeRegularPoly(float cx, float cy, float r, int sides, float rot = 0f)
        {
            var pts = new List<Vector2>(sides);
            for (int i = 0; i < sides; i++)
            {
                float a = rot + (i / (float)sides) * Mathf.PI * 2f;
                pts.Add(new Vector2(cx + Mathf.Cos(a) * r, cy + Mathf.Sin(a) * r));
            }
            return pts;
        }

        void CarveUrbanWedgeZones(float rInner, float rOuter, string ringLabel)
        {
            int n = L1Style == EvoL1Style.Radial ? 8 : 4;
            float step = (Mathf.PI * 2f) / n;
            for (int i = 0; i < n; i++)
            {
                float a0 = i * step + 0.04f;
                float a1 = (i + 1) * step - 0.04f;
                float midA = (a0 + a1) * 0.5f;
                float cx = Mathf.Cos(midA) * ((rInner + rOuter) * 0.5f);
                float cy = Mathf.Sin(midA) * ((rInner + rOuter) * 0.5f);

                bool dup = false;
                for (int zi = 0; zi < Zones.Count; zi++)
                    if (Zones[zi].Kind == EvoZoneKind.ResidentialMixed && EvoRoadNetOps.PointInPoly(cx, cy, Zones[zi].Pts))
                    { dup = true; break; }
                if (dup) continue;
                if (OverlapsForestOrQuarry(cx, cy, 30f)) continue;

                var z = new EvoZone
                {
                    Id = NextId++,
                    Kind = EvoZoneKind.ResidentialMixed,
                    Label = string.Format("{0}商住区#{1}", ringLabel, i + 1),
                    Confirmed = true,
                    Style = AlleyStyle
                };

                if (L1Style == EvoL1Style.Radial)
                {
                    z.Pts.Add(new Vector2(Mathf.Cos(a0) * rInner, Mathf.Sin(a0) * rInner));
                    z.Pts.Add(new Vector2(Mathf.Cos(a0) * rOuter, Mathf.Sin(a0) * rOuter));
                    z.Pts.Add(new Vector2(Mathf.Cos(midA) * rOuter, Mathf.Sin(midA) * rOuter));
                    z.Pts.Add(new Vector2(Mathf.Cos(a1) * rOuter, Mathf.Sin(a1) * rOuter));
                    z.Pts.Add(new Vector2(Mathf.Cos(a1) * rInner, Mathf.Sin(a1) * rInner));
                }
                else
                {
                    float sx = Mathf.Cos(midA) >= 0f ? 1f : -1f;
                    float sy = Mathf.Sin(midA) >= 0f ? 1f : -1f;
                    float b0 = Mathf.Max(8f, rInner * 0.72f);
                    float b1 = rOuter * 0.92f;
                    z.Pts.Add(new Vector2(sx * b0, sy * b0));
                    z.Pts.Add(new Vector2(sx * b1, sy * b0));
                    z.Pts.Add(new Vector2(sx * b1, sy * b1));
                    z.Pts.Add(new Vector2(sx * b0, sy * b1));
                }

                z.Area = Mathf.RoundToInt(EvoRoadNetOps.PolyArea(z.Pts));
                Zones.Add(z);
                ZonesDirty = true;
            }
        }

        public bool PlanFarmlandZone(float cx, float cy)
        {
            Vector2 center = new Vector2(cx, cy);
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                EvoNode a = EvoRoadNetOps.GetNode(RoadNet, s.A);
                EvoNode b = EvoRoadNetOps.GetNode(RoadNet, s.B);
                if (a == null || b == null) continue;
                if (EvoRoadNetOps.ProjectPointToSeg(center, a.Pos, b.Pos).D < 92f) return false;
            }
            for (int i = 0; i < Zones.Count; i++)
            {
                if (Zones[i].Kind == EvoZoneKind.Farmland)
                {
                    Vector2 c = EvoRoadNetOps.PolyCentroid(Zones[i].Pts);
                    if (EvoRoadNetOps.Hypot(c.x - cx, c.y - cy) < 155f) return false;
                }
            }

            float ang = Mathf.Atan2(cy, cx) + Rng.Range(-0.22f, 0.22f);
            float cos = Mathf.Cos(ang), sin = Mathf.Sin(ang);
            Vector2 ToW(float lx, float ly) => new Vector2(cx + lx * cos - ly * sin, cy + lx * sin + ly * cos);

            float hw = Rng.Range(72f, 92f);
            float hh = Rng.Range(54f, 70f);
            var pts = new List<Vector2>
            {
                ToW(-hw, -hh),
                ToW(hw, -hh + Rng.Range(-10f, 10f)),
                ToW(hw + Rng.Range(-8f, 8f), hh),
                ToW(-hw, hh + Rng.Range(-8f, 8f)),
            };

            var rects = new Queue<EvoFarmLeaf>();
            rects.Enqueue(new EvoFarmLeaf { X0 = -hw + 4f, Y0 = -hh + 4f, X1 = hw - 4f, Y1 = hh - 4f, Depth = 0 });
            var leaves = new List<EvoFarmLeaf>();
            while (rects.Count > 0)
            {
                EvoFarmLeaf r = rects.Dequeue();
                float w = r.X1 - r.X0, h = r.Y1 - r.Y0;
                if (r.Depth >= 3 || (w < 40f && h < 36f) || leaves.Count + rects.Count >= 9)
                {
                    leaves.Add(r);
                    continue;
                }
                bool splitV = w > h * 1.1f ? true : (h > w * 1.1f ? false : Rng.Next() < 0.5f);
                float ratio = Rng.Range(0.32f, 0.68f);
                if (splitV)
                {
                    float mx = r.X0 + w * ratio;
                    rects.Enqueue(new EvoFarmLeaf { X0 = r.X0, Y0 = r.Y0, X1 = mx, Y1 = r.Y1, Depth = r.Depth + 1 });
                    rects.Enqueue(new EvoFarmLeaf { X0 = mx, Y0 = r.Y0, X1 = r.X1, Y1 = r.Y1, Depth = r.Depth + 1 });
                }
                else
                {
                    float my = r.Y0 + h * ratio;
                    rects.Enqueue(new EvoFarmLeaf { X0 = r.X0, Y0 = r.Y0, X1 = r.X1, Y1 = my, Depth = r.Depth + 1 });
                    rects.Enqueue(new EvoFarmLeaf { X0 = r.X0, Y0 = my, X1 = r.X1, Y1 = r.Y1, Depth = r.Depth + 1 });
                }
            }

            int farmZoneIdx = 1;
            for (int i = 0; i < Zones.Count; i++) if (Zones[i].Kind == EvoZoneKind.Farmland) farmZoneIdx++;

            var zone = new EvoZone
            {
                Id = NextId++,
                Kind = EvoZoneKind.Farmland,
                Label = "农田规划区 #" + farmZoneIdx,
                Area = Mathf.RoundToInt(EvoRoadNetOps.PolyArea(pts)),
                Confirmed = true,
                Ang = ang, Cx = cx, Cy = cy, NextLeafIdx = 0, Migrating = false
            };
            zone.Pts.AddRange(pts);
            zone.Leaves.AddRange(leaves);
            Zones.Add(zone);
            ZonesDirty = true;

            Vector2 edgePt = ToW(-hw - 10f, 0f);
            Vector2 anchor = FindNearestRoadAnchor(edgePt);
            EvoRoadNetOps.PlanL1ToTarget(this, anchor, edgePt, "farm_access");

            var gran = new EvoGranary { Id = NextId++, ZoneId = zone.Id, X = edgePt.x, Y = edgePt.y, W = 14f, H = 11f, Stock = 0f, Built = true };
            Granaries.Add(gran);
            Carts.Add(new EvoCart { Id = NextId++, GranaryId = gran.Id, Cargo = "food", ToHub = true, X = gran.X, Y = gran.Y, DirX = 1f, DirY = 0f });

            PlowNextPlotInFarmZone(zone);
            return true;
        }

        static readonly Color[] CropFills =
        {
            new Color(0.77f, 0.60f, 0.22f, 1f),
            new Color(0.53f, 0.62f, 0.24f, 1f),
            new Color(0.71f, 0.50f, 0.20f, 1f),
            new Color(0.48f, 0.36f, 0.23f, 1f),
        };

        static readonly Color[] CropFurrows =
        {
            new Color(0.99f, 0.94f, 0.54f, 0.45f),
            new Color(0.85f, 0.98f, 0.62f, 0.40f),
            new Color(0.99f, 0.90f, 0.54f, 0.40f),
            new Color(0.71f, 0.59f, 0.43f, 0.38f),
        };

        bool PlowNextPlotInFarmZone(EvoZone zone)
        {
            if (zone == null || zone.Migrating || zone.NextLeafIdx >= zone.Leaves.Count) return false;
            EvoFarmLeaf lf = zone.Leaves[zone.NextLeafIdx++];
            float cos = Mathf.Cos(zone.Ang), sin = Mathf.Sin(zone.Ang);
            Vector2 ToW(float lx, float ly) => new Vector2(zone.Cx + lx * cos - ly * sin, zone.Cy + lx * sin + ly * cos);
            const float pad = 1.2f;
            float jit = Rng.Range(-2.5f, 2.5f);
            var pts = new List<Vector2>
            {
                ToW(lf.X0 + pad, lf.Y0 + pad),
                ToW(lf.X1 - pad, lf.Y0 + pad + jit),
                ToW(lf.X1 - pad, lf.Y1 - pad),
                ToW(lf.X0 + pad, lf.Y1 - pad - jit),
            };
            float mx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25f;
            float my = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25f;
            float boundR = 0f;
            for (int i = 0; i < pts.Count; i++)
                boundR = Mathf.Max(boundR, EvoRoadNetOps.Hypot(pts[i].x - mx, pts[i].y - my));

            Vector2 mp = new Vector2(mx, my);
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                EvoNode a = EvoRoadNetOps.GetNode(RoadNet, s.A);
                EvoNode b = EvoRoadNetOps.GetNode(RoadNet, s.B);
                if (a == null || b == null) continue;
                if (EvoRoadNetOps.ProjectPointToSeg(mp, a.Pos, b.Pos).D < boundR + 5f) return false;
            }

            int areaM2 = Mathf.RoundToInt(EvoRoadNetOps.PolyArea(pts));
            int palIdx = Mathf.Abs(zone.NextLeafIdx + zone.Id) % CropFills.Length;
            var farm = new EvoFarm
            {
                Id = NextId++, ClusterId = zone.Id, Kind = "commercial",
                X = mx, Y = my, W = lf.X1 - lf.X0, H = lf.Y1 - lf.Y0, BoundR = boundR, AreaM2 = areaM2,
                FurrowAng = zone.Ang + (zone.NextLeafIdx % 2 == 0 ? 0f : Mathf.PI * 0.5f),
                FillColor = CropFills[palIdx], FurrowColor = CropFurrows[palIdx],
                WorkerCap = Mathf.Max(3, Mathf.RoundToInt(areaM2 / 260f)),
                YieldWeight = areaM2 / 1200f, PlowProgress = 8f, Migrating = false, HarvestLeft = 100f
            };
            farm.Pts.AddRange(pts);
            Farms.Add(farm);
            FarmsDirty = true;

            int zoneArea = 0;
            for (int i = 0; i < Farms.Count; i++)
                if (Farms[i].ClusterId == zone.Id) zoneArea += Farms[i].AreaM2 > 0 ? Farms[i].AreaM2 : 1000;
            int curGrans = 0;
            EvoGranary refG = null;
            for (int i = 0; i < Granaries.Count; i++)
            {
                if (Granaries[i].ZoneId == zone.Id)
                {
                    curGrans++;
                    if (refG == null) refG = Granaries[i];
                }
            }
            int needGrans = Mathf.Max(1, zoneArea / 3600 + 1);
            if (curGrans < needGrans)
            {
                float gx = (refG != null ? refG.X : zone.Cx) + Rng.Range(-16f, 16f);
                float gy = (refG != null ? refG.Y : zone.Cy) + Rng.Range(-16f, 16f);
                var ng = new EvoGranary { Id = NextId++, ZoneId = zone.Id, X = gx, Y = gy, W = 14f, H = 11f, Stock = 0f, Built = true };
                Granaries.Add(ng);
                Carts.Add(new EvoCart { Id = NextId++, GranaryId = ng.Id, Cargo = "food", ToHub = true, X = ng.X, Y = ng.Y, DirX = 1f, DirY = 0f });
                PushAiLog(string.Format("农田扩大({0}㎡)：增建第 {1} 座粮仓并增派运粮马车！", zoneArea, needGrans));
            }
            return true;
        }

        Vector2 FindNearestRoadAnchor(Vector2 pt)
        {
            Vector2 best = Vector2.zero;
            float bestD = pt.magnitude;
            for (int i = 0; i < RoadNet.Nodes.Count; i++)
            {
                EvoNode n = RoadNet.Nodes[i];
                float d = EvoRoadNetOps.Dist(n.Pos, pt);
                if (d < bestD) { bestD = d; best = n.Pos; }
            }
            return best;
        }

        bool ExtendOneUrbanSpoke()
        {
            if (L1Style == EvoL1Style.Radial && CurrentUrbanRadius >= 120f)
            {
                for (int i = 0; i < Spokes.Count; i++)
                {
                    if (!Spokes[i].Active)
                    {
                        EvoSpoke inactive = Spokes[i];
                        inactive.Active = true;
                        inactive.Len = 95f;
                        EvoRoadNetOps.PlanRoadChain(
                            RoadNet, Vector2.zero,
                            new Vector2(Mathf.Cos(inactive.Ang) * inactive.Len, Mathf.Sin(inactive.Ang) * inactive.Len),
                            EvoRoadKind.L1Dirt, "urban", 46f);
                        PushAiLog("发散延伸：内城渐满，从中心新拉出一条斜向放射主干道");
                        return true;
                    }
                }
            }

            EvoSpoke sp = null;
            for (int i = 0; i < Spokes.Count; i++)
                if (Spokes[i].Active && (sp == null || Spokes[i].Len < sp.Len)) sp = Spokes[i];
            if (sp == null || sp.Len >= 460f) return false;

            Vector2 prevPt = new Vector2(Mathf.Cos(sp.Ang) * sp.Len, Mathf.Sin(sp.Ang) * sp.Len);
            sp.Len += 70f;
            Vector2 nextPt = new Vector2(Mathf.Cos(sp.Ang) * sp.Len, Mathf.Sin(sp.Ang) * sp.Len);
            EvoRoadNetOps.PlanRoadChain(RoadNet, prevPt, nextPt, EvoRoadKind.L1Dirt, "urban", 48f);

            float prevR = CurrentUrbanRadius;
            CurrentUrbanRadius = Mathf.Max(CurrentUrbanRadius, sp.Len);
            if (CurrentUrbanRadius > prevR + 30f)
                CarveUrbanWedgeZones(Mathf.Max(18f, prevR - 8f), CurrentUrbanRadius + 6f, string.Format("外延{0}m", Mathf.RoundToInt(CurrentUrbanRadius)));
            PushAiLog(string.Format("按需发散：内城临街饱和，主干道向外延伸至 {0}m", Mathf.RoundToInt(sp.Len)));
            return true;
        }

        void BuildRingChordWithDemolition(float radius, int ringNum)
        {
            var addedSegs = new List<EvoSeg>();
            if (L1Style == EvoL1Style.Radial)
            {
                int n = ringNum == 1 ? 8 : 12;
                var pts = new Vector2[n];
                for (int i = 0; i < n; i++)
                {
                    float a = (i / (float)n) * Mathf.PI * 2f;
                    pts[i] = new Vector2(Mathf.Cos(a) * radius, Mathf.Sin(a) * radius);
                }
                for (int i = 0; i < n; i++)
                    addedSegs.AddRange(EvoRoadNetOps.PlanRoadChain(RoadNet, pts[i], pts[(i + 1) % n], EvoRoadKind.L1Dirt, "urban", 52f));
            }
            else
            {
                Vector2[] c =
                {
                    new Vector2(-radius, -radius), new Vector2(radius, -radius),
                    new Vector2(radius, radius), new Vector2(-radius, radius),
                };
                for (int i = 0; i < 4; i++)
                    addedSegs.AddRange(EvoRoadNetOps.PlanRoadChain(RoadNet, c[i], c[(i + 1) % 4], EvoRoadKind.L1Dirt, "urban", 54f));
            }

            int totalDem = 0;
            for (int i = 0; i < addedSegs.Count; i++)
                totalDem += EvoRoadNetOps.DemolishAlongRoadSeg(this, addedSegs[i], EvoConfig.RingCutDemolishDist, string.Format("第{0}环成环拆迁", ringNum));
            RingsCompleted = ringNum;
            PushAiLog(string.Format("先发散后成环：内城建筑已致密，拉通【第 {0} 环联络干道】（半径 {1}m{2}）",
                ringNum, Mathf.RoundToInt(radius), totalDem > 0 ? string.Format("，拆迁 {0} 栋", totalDem) : ""));
        }

        bool PlanForestOrQuarry(bool isQuarry)
        {
            float tx, ty, tr;
            string tName;
            if (isQuarry)
            {
                EvoQuarry q = null;
                for (int i = 0; i < Quarries.Count; i++) if (!Quarries[i].Tapped) { q = Quarries[i]; break; }
                if (q == null) return false;
                q.Tapped = true;
                tx = q.X; ty = q.Y; tr = q.R; tName = q.Name;
            }
            else
            {
                EvoForest f = null;
                for (int i = 0; i < Forests.Count; i++) if (!Forests[i].Tapped) { f = Forests[i]; break; }
                if (f == null) return false;
                f.Tapped = true;
                tx = f.X; ty = f.Y; tr = f.R; tName = f.Name;
            }

            Vector2 targetPt = new Vector2(tx, ty);
            Vector2 anchor = FindNearestRoadAnchor(targetPt);
            Vector2 stPt = new Vector2(tx + (anchor.x - tx) * 0.26f, ty + (anchor.y - ty) * 0.26f);
            EvoRoadNetOps.PlanL1ToTarget(this, anchor, stPt, "resource");
            EvoRoadNetOps.PlanRoadChain(RoadNet, stPt, targetPt, EvoRoadKind.L1Dirt, "resource", 54f);

            var station = new EvoIndustry
            {
                Id = NextId++, Kind = "freight", Label = tName + "货栈",
                X = stPt.x, Y = stPt.y, W = 18f, H = 13f, Built = false, Progress = 0f,
                WorkerCap = 4, CargoKind = isQuarry ? "cutStone" : "wood"
            };

            if (isQuarry)
            {
                Industries.Add(station);
                Industries.Add(new EvoIndustry { Id = NextId++, Kind = "quarry", Label = tName + "采石场", X = tx - 16f, Y = ty - 10f, W = 16f, H = 13f, WorkerCap = 12 });
                Industries.Add(new EvoIndustry { Id = NextId++, Kind = "kiln", Label = tName + "煅烧窑", X = tx + 22f, Y = ty + 12f, W = 15f, H = 13f, WorkerCap = 10 });
                var qz = new EvoZone { Id = NextId++, Kind = EvoZoneKind.Quarry, Label = tName + "采矿区", Area = Mathf.RoundToInt(Mathf.PI * tr * tr), Confirmed = true };
                qz.Pts.AddRange(MakeRegularPoly(tx, ty, tr, 7, 0.3f));
                var rtz = new EvoZone { Id = NextId++, Kind = EvoZoneKind.ResourceTown, Label = tName + "矿石小镇区", Area = 15000, Confirmed = true, Style = EvoAlleyStyle.Organic };
                rtz.Pts.AddRange(MakeRegularPoly(stPt.x, stPt.y, 76f, 6, 0.2f));
                Zones.Add(qz); Zones.Add(rtz); ZonesDirty = true;
                PushAiLog(string.Format("按需开矿：划定【{0}采矿区】与【矿石小镇多边形规划区】", tName));
            }
            else
            {
                Industries.Add(station);
                Industries.Add(new EvoIndustry { Id = NextId++, Kind = "logging", Label = tName + "伐木营", X = tx - 18f, Y = ty - 12f, W = 14f, H = 11f, WorkerCap = 10 });
                Industries.Add(new EvoIndustry { Id = NextId++, Kind = "logging", Label = tName + "护林站", X = tx + 20f, Y = ty + 14f, W = 13f, H = 11f, WorkerCap = 8 });
                var fz = new EvoZone { Id = NextId++, Kind = EvoZoneKind.Forestry, Label = tName + "伐木区", Area = Mathf.RoundToInt(Mathf.PI * tr * tr), Confirmed = true };
                fz.Pts.AddRange(MakeRegularPoly(tx, ty, tr, 7, 0.4f));
                var rtz = new EvoZone { Id = NextId++, Kind = EvoZoneKind.ResourceTown, Label = tName + "伐木小镇区", Area = 15000, Confirmed = true, Style = EvoAlleyStyle.Organic };
                rtz.Pts.AddRange(MakeRegularPoly(stPt.x, stPt.y, 76f, 6, 0.2f));
                Zones.Add(fz); Zones.Add(rtz); ZonesDirty = true;
                PushAiLog(string.Format("按需伐木：划定【{0}伐木区】与【伐木小镇多边形规划区】", tName));
            }
            return true;
        }

        struct BuiltUrbanStats
        {
            public float P90;
            public List<Vector2> MainBldgs;
            public List<float> Dists;

            public int CountInBand(float r, float half)
            {
                if (Dists == null) return 0;
                int c = 0;
                for (int i = 0; i < Dists.Count; i++)
                    if (Dists[i] >= r - half && Dists[i] <= r + half) c++;
                return c;
            }

            public bool AllQuadsBeyond(float r, int minPerQuad)
            {
                if (MainBldgs == null) return false;
                int q0 = 0, q1 = 0, q2 = 0, q3 = 0;
                for (int i = 0; i < MainBldgs.Count; i++)
                {
                    Vector2 p = MainBldgs[i];
                    if (p.magnitude < r) continue;
                    int idx = (p.x >= 0f ? 0 : 1) + (p.y >= 0f ? 0 : 2);
                    if (idx == 0) q0++;
                    else if (idx == 1) q1++;
                    else if (idx == 2) q2++;
                    else q3++;
                }
                return q0 >= minPerQuad && q1 >= minPerQuad && q2 >= minPerQuad && q3 >= minPerQuad;
            }
        }

        BuiltUrbanStats GetBuiltUrbanStats()
        {
            float maxMainR = CurrentUrbanRadius + 60f;
            var mainBldgs = new List<Vector2>();
            var dists = new List<float>();
            for (int i = 0; i < Houses.Count; i++)
            {
                float d = EvoRoadNetOps.Hypot(Houses[i].X, Houses[i].Y);
                if (d <= maxMainR) { mainBldgs.Add(new Vector2(Houses[i].X, Houses[i].Y)); dists.Add(d); }
            }
            for (int i = 0; i < Shops.Count; i++)
            {
                float d = EvoRoadNetOps.Hypot(Shops[i].X, Shops[i].Y);
                if (d <= maxMainR) { mainBldgs.Add(new Vector2(Shops[i].X, Shops[i].Y)); dists.Add(d); }
            }
            if (dists.Count == 0) return new BuiltUrbanStats { P90 = 0f, MainBldgs = mainBldgs, Dists = dists };
            dists.Sort();
            float p90 = dists[Mathf.Min(dists.Count - 1, Mathf.FloorToInt(dists.Count * 0.90f))];
            return new BuiltUrbanStats { P90 = p90, MainBldgs = mainBldgs, Dists = dists };
        }

        void RunCivilizationAI(float dtDays)
        {
            AiTimer += dtDays;
            if (AiTimer < 0.28f) return;
            AiTimer = 0f;

            int totalPop = Pop.Total;
            int housingCap = GetHousingCapacity();
            int pendingUrbanL1 = 0;
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.RoleTag == "urban" && s.Kind != EvoRoadKind.L2Dirt && s.State != EvoRoadState.Built) pendingUrbanL1++;
            }

            int desiredCrafts = Mathf.Min(10, Mathf.Max(2, totalPop / 85));
            if (Crafts.Count < desiredCrafts && Day >= 1.5f)
            {
                string[] kinds = { "carpenter", "mason", "mill" };
                string[] labels = { "木工坊", "石匠坊", "磨坊" };
                Color[] cols = { new Color(0.85f, 0.47f, 0.02f), new Color(0.39f, 0.45f, 0.55f), new Color(0.92f, 0.70f, 0.03f) };
                int idx = Crafts.Count % 3;
                for (int k = 0; k < 20; k++)
                {
                    float a = Rng.Next() * Mathf.PI * 2f;
                    float r = Rng.Range(24f, 72f);
                    float cx = Mathf.Cos(a) * r, cy = Mathf.Sin(a) * r;
                    if (EvoRoadNetOps.IsSpotClearForBuilding(this, cx, cy, 10f))
                    {
                        Crafts.Add(new EvoCraft
                        {
                            Id = NextId++, Kind = kinds[idx], Label = labels[idx], Tint = cols[idx],
                            X = cx, Y = cy, W = 11f, H = 9f, WorkerCap = 8
                        });
                        break;
                    }
                }
            }

            RelocateEncroachedFarms();
            BuiltUrbanStats urbanStats = GetBuiltUrbanStats();
            float shortestSpokeLen = 9999f;
            for (int i = 0; i < Spokes.Count; i++)
                if (Spokes[i].Active && Spokes[i].Len < shortestSpokeLen) shortestSpokeLen = Spokes[i].Len;

            if (pendingUrbanL1 == 0 && housingCap < totalPop * 1.08f && urbanStats.P90 >= shortestSpokeLen - 32f)
            {
                if (ExtendOneUrbanSpoke()) return;
            }

            if (pendingUrbanL1 == 0)
            {
                if (RingsCompleted == 0 && urbanStats.AllQuadsBeyond(118f, 5) && urbanStats.CountInBand(96f, 32f) >= 28)
                { BuildRingChordWithDemolition(96f, 1); return; }
                if (RingsCompleted == 1 && urbanStats.AllQuadsBeyond(215f, 7) && urbanStats.CountInBand(185f, 36f) >= 36)
                { BuildRingChordWithDemolition(185f, 2); return; }
                if (RingsCompleted == 2 && urbanStats.AllQuadsBeyond(315f, 9) && urbanStats.CountInBand(280f, 40f) >= 44)
                { BuildRingChordWithDemolition(280f, 3); return; }
            }

            int tappedF = 0, tappedQ = 0;
            for (int i = 0; i < Forests.Count; i++) if (Forests[i].Tapped) tappedF++;
            for (int i = 0; i < Quarries.Count; i++) if (Quarries[i].Tapped) tappedQ++;

            if ((tappedF == 0 && Resources.Wood < 110f) || (tappedF < 3 && Resources.Wood < 180f && totalPop >= 260))
            { PlanForestOrQuarry(false); return; }
            if ((tappedQ == 0 && totalPop >= 120) || (tappedQ < 3 && Resources.CutStone < 90f && Resources.RawStone < 120f && totalPop >= 320))
            { PlanForestOrQuarry(true); return; }

            bool needMoreFood = (Resources.Food < Mathf.Max(240f, totalPop * 0.72f) || Rates.FoodNet < 2f);
            if (needMoreFood)
            {
                EvoZone expandable = null;
                int activeFarmZones = 0;
                for (int i = 0; i < Zones.Count; i++)
                {
                    EvoZone z = Zones[i];
                    if (z.Kind == EvoZoneKind.Farmland && !z.Migrating)
                    {
                        activeFarmZones++;
                        if (expandable == null && z.NextLeafIdx < z.Leaves.Count) expandable = z;
                    }
                }
                if (expandable != null)
                {
                    if (PlowNextPlotInFarmZone(expandable)) return;
                }
                else if (activeFarmZones < 6)
                {
                    for (int k = 0; k < 16; k++)
                    {
                        float ang = Rng.Next() * Mathf.PI * 2f;
                        float r = Mathf.Max(CurrentUrbanRadius + 145f, 265f) + Rng.Range(0f, 90f);
                        float fx = Mathf.Cos(ang) * r, fy = Mathf.Sin(ang) * r;
                        if (OverlapsForestOrQuarry(fx, fy, 100f)) continue;
                        if (PlanFarmlandZone(fx, fy))
                        {
                            PushAiLog("农田规划：划定新农田多边形区 + 配套粮仓与运粮马车，农民开始逐块开垦");
                            return;
                        }
                    }
                }
            }

            if (Resources.CutStone >= 6f)
            {
                EvoSeg bestSeg = null;
                float bestScore = -99999f;
                for (int i = 0; i < RoadNet.Segs.Count; i++)
                {
                    EvoSeg s = RoadNet.Segs[i];
                    if (s.Kind != EvoRoadKind.L1Dirt || s.RoleTag != "urban" || s.State != EvoRoadState.Built || s.UpgradeState != EvoUpgradeState.None)
                        continue;
                    Vector2 m = EvoRoadNetOps.SegMid(RoadNet, s);
                    float d = m.magnitude;
                    if (d > urbanStats.P90 + 15f) continue;
                    float lv = ComputeLandValueAt(m.x, m.y);
                    float score = lv * 2.5f - d * 0.25f;
                    if (score > bestScore) { bestScore = score; bestSeg = s; }
                }
                if (bestSeg != null)
                {
                    bestSeg.UpgradeState = EvoUpgradeState.Planned;
                    Resources.CutStone -= 6f;
                    RoadNet.Dirty = true;
                    int cnt = 0;
                    for (int i = 0; i < RoadNet.Segs.Count; i++)
                        if (RoadNet.Segs[i].Kind == EvoRoadKind.L1Stone || RoadNet.Segs[i].UpgradeState != EvoUpgradeState.None) cnt++;
                    if (cnt == 1 || cnt % 6 == 0)
                        PushAiLog(string.Format("繁荣主干道升级：中心十字路段拓宽为 7m 双车道石路（第 {0} 段）", cnt));
                }
            }
        }

        void StepConstructionAndDenseGrowth(float dtDays, bool workActive)
        {
            if (!workActive) return;

            int builders = Mathf.Max(10, Mathf.Min(60, Mathf.RoundToInt(Pop.Adults * 0.28f)));
            float roadBudget = builders * dtDays * 40f;

            for (int i = 0; i < RoadNet.Segs.Count && roadBudget > 0f; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.State == EvoRoadState.Built) continue;
                if (!EvoRoadNetOps.IsSegConnectedToBuiltOrHub(RoadNet, s)) continue;
                s.State = EvoRoadState.Building;
                float step = Mathf.Min(roadBudget, 100f - s.Progress);
                s.Progress += step;
                roadBudget -= step * 0.32f;
                RoadNet.Dirty = true;
                if (s.Progress >= 100f) { s.Progress = 100f; s.State = EvoRoadState.Built; }
            }

            float upgBudget = builders * dtDays * 30f;
            for (int i = 0; i < RoadNet.Segs.Count && upgBudget > 0f; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.UpgradeState == EvoUpgradeState.Planned || s.UpgradeState == EvoUpgradeState.Building)
                {
                    s.UpgradeState = EvoUpgradeState.Building;
                    float step = Mathf.Min(upgBudget, 100f - s.UpgradeProgress);
                    s.UpgradeProgress += step;
                    upgBudget -= step * 0.40f;
                    RoadNet.Dirty = true;
                    if (s.UpgradeProgress >= 100f)
                    {
                        s.UpgradeProgress = 100f;
                        s.UpgradeState = EvoUpgradeState.Done;
                        s.Kind = EvoRoadKind.L1Stone;
                        s.Width = EvoConfig.RoadL1StoneW;
                        EvoRoadNetOps.DemolishAlongRoadSeg(this, s, EvoConfig.UpgradeDemolishDist, "7m石路拓宽拆迁");
                    }
                }
            }

            for (int i = 0; i < Industries.Count; i++)
            {
                EvoIndustry ind = Industries[i];
                if (ind.Built) continue;
                EvoNearestSeg near = EvoRoadNetOps.FindNearestBuiltSeg(RoadNet, new Vector2(ind.X, ind.Y), true);
                if (near == null || near.D > 95f) continue;
                ind.Progress += dtDays * 82f;
                if (ind.Progress >= 100f)
                {
                    ind.Progress = 100f;
                    ind.Built = true;
                    if (ind.Kind == "freight")
                    {
                        Carts.Add(new EvoCart
                        {
                            Id = NextId++, StationId = ind.Id, Cargo = ind.CargoKind,
                            ToHub = true, X = ind.X, Y = ind.Y, DirX = 1f, DirY = 0f
                        });
                    }
                }
            }

            for (int i = Farms.Count - 1; i >= 0; i--)
            {
                EvoFarm fm = Farms[i];
                if (fm.Migrating)
                {
                    fm.HarvestLeft -= dtDays * 28f;
                    Resources.Food = Mathf.Min(2500f, Resources.Food + dtDays * 3.5f);
                    if (fm.HarvestLeft <= 0f) { Farms.RemoveAt(i); FarmsDirty = true; }
                }
                else if (fm.PlowProgress < 100f)
                {
                    fm.PlowProgress = Mathf.Min(100f, fm.PlowProgress + dtDays * 26f);
                    FarmsDirty = true;
                }
            }

            GrowthTimer += dtDays;
            int steps = Mathf.Min(10, Mathf.FloorToInt(GrowthTimer / 0.10f));
            if (steps > 0)
            {
                GrowthTimer -= steps * 0.10f;
                float totalPop = Pop.Babies + Pop.Adults + Pop.Elders;

                for (int k = 0; k < steps; k++)
                {
                    int housingCap = GetHousingCapacity();
                    int desiredShops = Mathf.Max(4, Mathf.FloorToInt(Houses.Count / 3.2f));
                    if (Shops.Count < desiredShops)
                        EvoRoadNetOps.TryPlaceBuildingAlongRoad(this, true);

                    if (housingCap < totalPop * 1.14f && Resources.Wood >= 1.5f)
                    {
                        bool placed = EvoRoadNetOps.TryPlaceBuildingAlongRoad(this, false);
                        if (placed) Resources.Wood = Mathf.Max(0f, Resources.Wood - 1.5f);
                        else EvoRoadNetOps.TryBranchInfillL2Alley(this);
                    }
                    else
                    {
                        int l2Count = 0;
                        for (int si = 0; si < RoadNet.Segs.Count; si++)
                            if (RoadNet.Segs[si].Kind == EvoRoadKind.L2Dirt) l2Count++;
                        if (l2Count < Mathf.FloorToInt(Houses.Count * 0.45f) + 4)
                            EvoRoadNetOps.TryBranchInfillL2Alley(this);
                    }
                }
            }
        }

        public int ComputeLandValueAt(float x, float y)
        {
            float dHub = EvoRoadNetOps.Hypot(x, y);
            float commBoost = 0f;
            for (int i = 0; i < Shops.Count; i++)
            {
                EvoShop sh = Shops[i];
                float d = EvoRoadNetOps.Hypot(x - sh.X, y - sh.Y);
                if (d < 140f)
                {
                    float w = sh.Density == EvoDensity.High ? 24f : (sh.Density == EvoDensity.Mid ? 16f : 10f);
                    commBoost += (1f - d / 140f) * w;
                }
            }
            commBoost = Mathf.Min(42f, commBoost);
            float hubConv = Mathf.Max(0f, 26f * (1f - dHub / 380f));
            float supplyScore = (Resources.Food > 30f ? 12f : 3f) + (Resources.Goods > 15f ? 10f : 2f);

            float nuisance = 0f;
            for (int i = 0; i < Industries.Count; i++)
            {
                EvoIndustry ind = Industries[i];
                if (ind.Kind == "freight") continue;
                float d = EvoRoadNetOps.Hypot(x - ind.X, y - ind.Y);
                if (d < 210f) nuisance += (1f - d / 210f) * 35f;
            }

            float stoneBonus = 0f;
            Vector2 pt = new Vector2(x, y);
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.Kind != EvoRoadKind.L1Stone || s.State != EvoRoadState.Built) continue;
                EvoNode a = EvoRoadNetOps.GetNode(RoadNet, s.A);
                EvoNode b = EvoRoadNetOps.GetNode(RoadNet, s.B);
                if (a != null && b != null && EvoRoadNetOps.ProjectPointToSeg(pt, a.Pos, b.Pos).D < 145f)
                { stoneBonus = 18f; break; }
            }
            return Mathf.Clamp(Mathf.RoundToInt(hubConv + commBoost + supplyScore + stoneBonus - nuisance), 5, 100);
        }

        void StepLandValueAndDensityCaps(float dtDays)
        {
            var stoneSegs = new List<EvoSeg>();
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.Kind == EvoRoadKind.L1Stone && s.State == EvoRoadState.Built) stoneSegs.Add(s);
            }

            float maxLV = 0f;
            float lerpT = Mathf.Min(1f, dtDays * 0.85f);
            for (int i = 0; i < Houses.Count; i++)
            {
                EvoHouse h = Houses[i];
                h.LandValue += (ComputeLandValueAt(h.X, h.Y) - h.LandValue) * lerpT;
                h.NearStoneRoad = IsNearAnyStoneSeg(stoneSegs, h.X, h.Y, 145f);
                if (h.LandValue > maxLV) maxLV = h.LandValue;
            }
            MaxLandValue = Mathf.RoundToInt(maxLV);

            int totalH = Houses.Count;
            if (totalH >= 6 && stoneSegs.Count > 0)
            {
                int curMid = 0, curHigh = 0;
                for (int i = 0; i < Houses.Count; i++)
                {
                    if (Houses[i].Density == EvoDensity.Mid) curMid++;
                    else if (Houses[i].Density == EvoDensity.High) curHigh++;
                }

                if (curMid < Mathf.FloorToInt(totalH * EvoConfig.MaxMidRatio) && Resources.CutStone >= 4f && Rng.Next() < dtDays * 1.5f)
                {
                    EvoHouse best = null;
                    for (int i = 0; i < Houses.Count; i++)
                    {
                        EvoHouse h = Houses[i];
                        if (h.Density == EvoDensity.Low && h.NearStoneRoad && h.LandValue >= 56f)
                            if (best == null || h.LandValue > best.LandValue) best = h;
                    }
                    if (best != null)
                    {
                        best.Density = EvoDensity.Mid;
                        Resources.CutStone -= 4f;
                        if (curMid == 0) PushAiLog("商业沿街背后率先演化出【深绿中密度住宅】（上限30%）");
                    }
                }

                if (curHigh < Mathf.FloorToInt(totalH * EvoConfig.MaxHighRatio) && curMid >= 2 && Resources.CutStone >= 6f && Rng.Next() < dtDays * 1.0f)
                {
                    EvoHouse best = null;
                    for (int i = 0; i < Houses.Count; i++)
                    {
                        EvoHouse h = Houses[i];
                        if (h.Density == EvoDensity.Mid && h.NearStoneRoad && h.LandValue >= 72f)
                            if (best == null || h.LandValue > best.LandValue) best = h;
                    }
                    if (best != null)
                    {
                        best.Density = EvoDensity.High;
                        Resources.CutStone -= 6f;
                        if (curHigh == 0) PushAiLog("市中心枢纽核心演化出【墨绿高密度住宅】（上限20%）");
                    }
                }
            }

            int totalS = Shops.Count;
            if (totalS >= 3 && stoneSegs.Count > 0)
            {
                int curMidS = 0, curHighS = 0;
                for (int i = 0; i < Shops.Count; i++)
                {
                    EvoShop sh = Shops[i];
                    sh.LandValue = ComputeLandValueAt(sh.X, sh.Y);
                    sh.NearStoneRoad = IsNearAnyStoneSeg(stoneSegs, sh.X, sh.Y, 145f);
                    if (sh.Density == EvoDensity.Mid) curMidS++;
                    else if (sh.Density == EvoDensity.High) curHighS++;
                }

                if (curMidS < Mathf.Max(1, Mathf.FloorToInt(totalS * 0.30f)) && Resources.CutStone >= 4f && Rng.Next() < dtDays * 1.2f)
                {
                    EvoShop best = null;
                    for (int i = 0; i < Shops.Count; i++)
                    {
                        EvoShop sh = Shops[i];
                        if (sh.Density == EvoDensity.Low && sh.NearStoneRoad && sh.LandValue >= 58f)
                            if (best == null || sh.LandValue > best.LandValue) best = sh;
                    }
                    if (best != null) { best.Density = EvoDensity.Mid; best.WorkerCap = 12; Resources.CutStone -= 4f; }
                }

                if (curHighS < Mathf.FloorToInt(totalS * 0.20f) && curMidS >= 1 && Resources.CutStone >= 6f && Rng.Next() < dtDays * 0.8f)
                {
                    EvoShop best = null;
                    for (int i = 0; i < Shops.Count; i++)
                    {
                        EvoShop sh = Shops[i];
                        if (sh.Density == EvoDensity.Mid && sh.NearStoneRoad && sh.LandValue >= 74f)
                            if (best == null || sh.LandValue > best.LandValue) best = sh;
                    }
                    if (best != null)
                    {
                        best.Density = EvoDensity.High;
                        best.WorkerCap = 20;
                        Resources.CutStone -= 6f;
                        PushAiLog("十字枢纽形成【高密度商业CBD（银座/春熙路效应）】！");
                    }
                }
            }
        }

        bool IsNearAnyStoneSeg(List<EvoSeg> stoneSegs, float x, float y, float maxD)
        {
            Vector2 p = new Vector2(x, y);
            for (int i = 0; i < stoneSegs.Count; i++)
            {
                EvoNode a = EvoRoadNetOps.GetNode(RoadNet, stoneSegs[i].A);
                EvoNode b = EvoRoadNetOps.GetNode(RoadNet, stoneSegs[i].B);
                if (a != null && b != null && EvoRoadNetOps.ProjectPointToSeg(p, a.Pos, b.Pos).D < maxD) return true;
            }
            return false;
        }

        void StepEconomyAndPopulation(float dtDays, bool workActive)
        {
            if (ShockFreezeDays > 0f)
            {
                ShockFreezeDays = Mathf.Max(0f, ShockFreezeDays - dtDays);
                if (ShockFreezeDays <= 0f) { ShockFactor = 1f; PushAiLog("市场恢复：正式岗位重新开放"); }
            }

            int adults = Mathf.Max(1, Mathf.RoundToInt(Pop.Adults));
            int totalPop = Mathf.Max(1, Pop.Total);
            float eff = ShockFreezeDays > 0f ? ShockFactor : 1f;

            int shopCap = 0, craftCap = 0, commFarmCap = 0, logCap = 0, mineCap = 0, kilnCap = 0, freightCap = 0;
            for (int i = 0; i < Shops.Count; i++) shopCap += Shops[i].WorkerCap;
            for (int i = 0; i < Crafts.Count; i++) craftCap += Crafts[i].WorkerCap;
            for (int i = 0; i < Farms.Count; i++) if (Farms[i].Kind == "commercial") commFarmCap += Farms[i].WorkerCap;
            for (int i = 0; i < Industries.Count; i++)
            {
                EvoIndustry ind = Industries[i];
                if (!ind.Built) continue;
                if (ind.Kind == "logging") logCap += ind.WorkerCap;
                else if (ind.Kind == "quarry") mineCap += ind.WorkerCap;
                else if (ind.Kind == "kiln") kilnCap += ind.WorkerCap;
                else if (ind.Kind == "freight") freightCap += ind.WorkerCap;
            }
            int builderCap = Mathf.FloorToInt(Mathf.Min(48f, Mathf.Max(12f, adults * 0.20f)) * eff);
            shopCap = Mathf.FloorToInt(shopCap * eff);
            craftCap = Mathf.FloorToInt(craftCap * eff);
            commFarmCap = Mathf.FloorToInt(commFarmCap * eff);
            logCap = Mathf.FloorToInt(logCap * eff);
            mineCap = Mathf.FloorToInt(mineCap * eff);
            kilnCap = Mathf.FloorToInt(kilnCap * eff);
            freightCap = Mathf.FloorToInt(freightCap * eff);

            int rem = adults;
            int Take(int cap) { int n = Mathf.Min(rem, Mathf.Max(0, cap)); rem -= n; return n; }

            int commFarmers = Take(commFarmCap), loggers = Take(logCap), miners = Take(mineCap), kilnWorkers = Take(kilnCap);
            int commerce = Take(shopCap), craftWorkers = Take(craftCap), builders = Take(builderCap), logistics = Take(freightCap);

            int subCount = 0;
            for (int i = 0; i < Farms.Count; i++) if (Farms[i].Kind == "subsistence") subCount++;

            int subFarmers = 0;
            if (rem > 0)
            {
                if (rem > subCount * 4 && subCount < 30 && Rng.Next() < dtDays * 2.0f)
                {
                    float a = Rng.Next() * Mathf.PI * 2f;
                    float r = CurrentUrbanRadius + Rng.Range(50f, 120f);
                    float fx = Mathf.Cos(a) * r, fy = Mathf.Sin(a) * r;
                    bool overlap = false;
                    for (int i = 0; i < Farms.Count; i++)
                        if (EvoRoadNetOps.Hypot(Farms[i].X - fx, Farms[i].Y - fy) < 28f) { overlap = true; break; }
                    if (!overlap)
                    {
                        var sub = new EvoFarm
                        {
                            Id = NextId++, Kind = "subsistence",
                            X = fx, Y = fy, W = 26f, H = 18f, BoundR = 18f, FurrowAng = 0f,
                            FillColor = new Color(0.46f, 0.39f, 0.22f, 1f),
                            FurrowColor = new Color(0.64f, 0.90f, 0.21f, 0.40f),
                            WorkerCap = 4, PlowProgress = 100f
                        };
                        sub.Pts.Add(new Vector2(fx - 13f, fy - 9f));
                        sub.Pts.Add(new Vector2(fx + 13f, fy - 8f));
                        sub.Pts.Add(new Vector2(fx + 12f, fy + 9f));
                        sub.Pts.Add(new Vector2(fx - 13f, fy + 8f));
                        Farms.Add(sub); FarmsDirty = true; subCount++;
                    }
                }
                subFarmers = Take(subCount * 4);
            }
            else if (subCount > 0 && Rng.Next() < dtDays * 0.25f)
            {
                for (int i = Farms.Count - 1; i >= 0; i--)
                    if (Farms[i].Kind == "subsistence") { Farms.RemoveAt(i); FarmsDirty = true; break; }
            }

            int employed = commerce + craftWorkers + commFarmers + builders + loggers + miners + kilnWorkers + logistics + subFarmers;
            Employment.Employed = employed;
            Employment.Unemployed = Mathf.Max(0, adults - employed);
            Employment.Builders = builders;
            Employment.CommFarmers = commFarmers;
            Employment.SubFarmers = subFarmers;
            Employment.CraftWorkers = craftWorkers;
            Employment.Loggers = loggers;
            Employment.Miners = miners;
            Employment.KilnWorkers = kilnWorkers;
            Employment.Commerce = commerce;
            Employment.Logistics = logistics;

            float prodMul = workActive ? 1.5f : 0f;
            float totalYieldW = 0f;
            for (int i = 0; i < Farms.Count; i++)
                if (Farms[i].Kind == "commercial" && Farms[i].PlowProgress > 40f) totalYieldW += Farms[i].YieldWeight;

            Rates.FoodNet = (Mathf.Min(commFarmers * 2.1f, totalYieldW * 8.5f + 10f) + subFarmers * 0.85f + craftWorkers * 0.3f) * prodMul - totalPop * 0.095f;
            Resources.Food = Mathf.Clamp(Resources.Food + Rates.FoodNet * dtDays, 0f, 2500f);
            Resources.Wood = Mathf.Clamp(Resources.Wood + (loggers * 1.45f + builders * 0.14f) * dtDays * prodMul, 0f, 2500f);
            Resources.RawStone = Mathf.Clamp(Resources.RawStone + miners * 1.65f * dtDays * prodMul, 0f, 2500f);

            float kilnIn = Mathf.Min(Resources.RawStone, kilnWorkers * 1.45f * dtDays * prodMul);
            if (kilnIn > 0f && Resources.Wood >= kilnIn * 0.25f)
            {
                Resources.RawStone -= kilnIn;
                Resources.Wood -= kilnIn * 0.25f;
                Resources.CutStone = Mathf.Min(2500f, Resources.CutStone + kilnIn);
            }
            Resources.Goods = Mathf.Clamp(Resources.Goods + (craftWorkers * 0.8f + commerce * 0.25f) * dtDays * prodMul - totalPop * 0.025f * dtDays, 0f, 2500f);

            int housingCap = GetHousingCapacity();
            int homeless = Mathf.Max(0, totalPop - housingCap - (Day < 5f ? 100 : 0));
            int targetTents = Mathf.Min(18, homeless / 10);
            while (Tents.Count < targetTents)
            {
                float a = Rng.Next() * Mathf.PI * 2f;
                float r = Rng.Range(25f, 55f);
                Tents.Add(new EvoTent { Id = NextId++, X = Mathf.Cos(a) * r, Y = Mathf.Sin(a) * r });
            }
            while (Tents.Count > targetTents) Tents.RemoveAt(Tents.Count - 1);

            float dtYears = dtDays / EvoConfig.DaysPerYear;
            float empRatio = adults > 0 ? employed / (float)adults : 1f;
            float foodFactor = Resources.Food > 10f ? 1.0f : 0.45f;
            float annualRate;
            string stageLabel;
            if (totalPop < 500) { annualRate = 0.50f * foodFactor; stageLabel = string.Format("拓荒 +{0:0}%/年", annualRate * 100f); }
            else if (totalPop < 1500) { annualRate = 0.25f * foodFactor; stageLabel = string.Format("成长 +{0:0}%/年", annualRate * 100f); }
            else
            {
                annualRate = Mathf.Clamp((empRatio - 0.55f) * 0.32f + (foodFactor - 0.8f) * 0.20f, -0.10f, 0.10f);
                stageLabel = string.Format("成熟 {0}{1:0.0}%/年", annualRate >= 0f ? "+" : "", annualRate * 100f);
            }
            Pop.AnnualRate = annualRate;
            Pop.StageLabel = stageLabel;

            float deltaPop = totalPop * annualRate * dtYears;
            if (deltaPop >= 0f) Pop.Babies += deltaPop;
            else
            {
                float loss = -deltaPop;
                float el = Mathf.Min(Pop.Elders, loss * 0.5f);
                Pop.Elders -= el;
                Pop.Adults = Mathf.Max(20f, Pop.Adults - (loss - el));
            }
            float growUp = Pop.Babies * (dtYears / 8.0f);
            Pop.Babies = Mathf.Max(0f, Pop.Babies - growUp);
            Pop.Adults += growUp;
            float retire = Pop.Adults * (dtYears / 42.0f);
            Pop.Adults = Mathf.Max(20f, Pop.Adults - retire);
            Pop.Elders += retire;
            Pop.Elders = Mathf.Max(0f, Pop.Elders - Pop.Elders * (dtYears / 12.0f));

            int targetVisual = Mathf.Min(EvoConfig.MaxVisualWalkers, Mathf.Max(45, Mathf.RoundToInt(totalPop * 0.14f)));
            while (Walkers.Count < targetVisual)
            {
                Vector2 refP = Houses.Count > 0 ? new Vector2(Houses[Rng.Int(Houses.Count)].X, Houses[Rng.Int(Houses.Count)].Y) : Vector2.zero;
                Walkers.Add(new EvoWalker
                {
                    Id = NextId++, X = refP.x + Rng.Range(-5f, 5f), Y = refP.y + Rng.Range(-5f, 5f),
                    HomeIdx = Walkers.Count, Pause = Rng.Range(0f, 1f), Sleeping = false
                });
            }
            while (Walkers.Count > targetVisual) Walkers.RemoveAt(Walkers.Count - 1);
        }

        void StepMovement(float simSec, bool isNight)
        {
            if (!isNight)
            {
                float cartStep = EvoConfig.CartSpeed * simSec;
                for (int i = 0; i < Carts.Count; i++)
                {
                    EvoCart c = Carts[i];
                    if (!TryFindCartEndpoint(c, out Vector2 stPos)) continue;
                    if (c.Path.Count < 2 || c.PathIdx >= c.Path.Count - 1)
                    {
                        c.Path.Clear();
                        c.Path.AddRange(EvoRoadNetOps.BuildRoadFirstPath(RoadNet, c.ToHub ? stPos : Vector2.zero, c.ToHub ? Vector2.zero : stPos, true));
                        c.PathIdx = 0;
                        c.X = c.Path[0].x;
                        c.Y = c.Path[0].y;
                    }
                    Vector2 target = c.Path[c.PathIdx + 1];
                    float dx = target.x - c.X, dy = target.y - c.Y;
                    float d = EvoRoadNetOps.Hypot(dx, dy);
                    if (d <= cartStep + 0.5f)
                    {
                        c.X = target.x; c.Y = target.y; c.PathIdx++;
                        if (c.PathIdx >= c.Path.Count - 1) { c.ToHub = !c.ToHub; c.Path.Clear(); }
                    }
                    else
                    {
                        c.DirX = dx / d; c.DirY = dy / d;
                        c.X += c.DirX * cartStep;
                        c.Y += c.DirY * cartStep;
                    }
                }
            }

            var buildingSegs = new List<EvoSeg>();
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.State == EvoRoadState.Building || s.UpgradeState == EvoUpgradeState.Building) buildingSegs.Add(s);
            }

            for (int i = 0; i < Walkers.Count; i++)
            {
                EvoWalker w = Walkers[i];
                if (isNight)
                {
                    Vector2 home = Houses.Count > 0 ? new Vector2(Houses[w.HomeIdx % Houses.Count].X, Houses[w.HomeIdx % Houses.Count].Y) : Vector2.zero;
                    float dx = home.x - w.X, dy = home.y - w.Y;
                    float dHome = EvoRoadNetOps.Hypot(dx, dy);
                    if (dHome < 5f) { w.Sleeping = true; w.GaitWeight = 0f; continue; }
                    float move = Mathf.Min(EvoConfig.RoadWalkSpeed * simSec, dHome);
                    w.X += (dx / dHome) * move; w.Y += (dy / dHome) * move;
                    w.Yaw = Mathf.Atan2(dx, dy) * Mathf.Rad2Deg;
                    w.GaitPhase += move * 2.1f; w.GaitWeight = 1f;
                    continue;
                }

                w.Sleeping = false;
                if (w.Pause > 0f) { w.Pause -= simSec; w.GaitWeight = 0f; continue; }
                if (w.Path.Count < 2 || w.PathIdx >= w.Path.Count - 1)
                {
                    Vector2 dest = new Vector2(Rng.Range(-14f, 14f), Rng.Range(-14f, 14f));
                    if (buildingSegs.Count > 0 && Rng.Next() < 0.34f)
                        dest = EvoRoadNetOps.SegMid(RoadNet, buildingSegs[Rng.Int(buildingSegs.Count)]);
                    else
                    {
                        int poolCount = Crafts.Count + Shops.Count + (Houses.Count > 0 ? 1 : 0);
                        if (poolCount > 0)
                        {
                            int pick = Rng.Int(poolCount);
                            if (pick < Crafts.Count) dest = new Vector2(Crafts[pick].X, Crafts[pick].Y);
                            else if (pick < Crafts.Count + Shops.Count) { EvoShop sh = Shops[pick - Crafts.Count]; dest = new Vector2(sh.X, sh.Y); }
                            else { EvoHouse h = Houses[Rng.Int(Houses.Count)]; dest = new Vector2(h.X, h.Y); }
                        }
                    }
                    w.Path.Clear();
                    w.Path.AddRange(EvoRoadNetOps.BuildRoadFirstPath(RoadNet, new Vector2(w.X, w.Y), dest, false));
                    w.PathIdx = 0; w.Pause = Rng.Range(0.15f, 0.7f);
                    continue;
                }

                bool onRoad = w.Path.Count >= 4 && w.PathIdx >= 1 && w.PathIdx <= w.Path.Count - 3;
                float stepW = (onRoad ? EvoConfig.RoadWalkSpeed : EvoConfig.GrassWalkSpeed) * simSec;
                Vector2 targetW = w.Path[w.PathIdx + 1];
                float dxW = targetW.x - w.X, dyW = targetW.y - w.Y;
                float dW = EvoRoadNetOps.Hypot(dxW, dyW);
                if (dW <= stepW + 0.5f) { w.X = targetW.x; w.Y = targetW.y; w.PathIdx++; }
                else
                {
                    w.X += (dxW / dW) * stepW; w.Y += (dyW / dW) * stepW;
                    w.Yaw = Mathf.Atan2(dxW, dyW) * Mathf.Rad2Deg;
                    w.GaitPhase += stepW * 1.4f; w.GaitWeight = 1f;
                }
            }

            for (int i = DemolishFlashes.Count - 1; i >= 0; i--)
            {
                DemolishFlashes[i].Ttl -= simSec;
                if (DemolishFlashes[i].Ttl <= 0f) DemolishFlashes.RemoveAt(i);
            }
        }

        bool TryFindCartEndpoint(EvoCart c, out Vector2 pos)
        {
            if (c.GranaryId > 0)
            {
                for (int i = 0; i < Granaries.Count; i++)
                    if (Granaries[i].Id == c.GranaryId) { pos = new Vector2(Granaries[i].X, Granaries[i].Y); return true; }
            }
            else
            {
                for (int i = 0; i < Industries.Count; i++)
                    if (Industries[i].Id == c.StationId) { pos = new Vector2(Industries[i].X, Industries[i].Y); return true; }
            }
            pos = Vector2.zero;
            return false;
        }

        public bool ManualPlanDirtRoad(Vector2 from, Vector2 to)
        {
            if (Vector2.Distance(from, to) < 8f) return false;
            var added = EvoRoadNetOps.PlanRoadChain(RoadNet, from, to, EvoRoadKind.L1Dirt, "urban", 48f);
            if (added.Count == 0) return false;
            for (int i = 0; i < added.Count; i++) { added[i].State = EvoRoadState.Built; added[i].Progress = 100f; }
            float maxR = Mathf.Max(from.magnitude, to.magnitude);
            if (maxR > CurrentUrbanRadius) CurrentUrbanRadius = Mathf.Min(900f, maxR);
            RoadNet.Dirty = true;
            PushAiLog(string.Format("手动铺路：新建 {0} 段 3.5m 一级土路", added.Count));
            return true;
        }

        public bool ManualUpgradeStoneAt(Vector2 p, out int demolished)
        {
            demolished = 0;
            EvoNearestSeg near = EvoRoadNetOps.FindNearestBuiltSeg(RoadNet, p, true);
            if (near == null || near.D > 16f || near.Seg.Kind != EvoRoadKind.L1Dirt) return false;
            near.Seg.Kind = EvoRoadKind.L1Stone;
            near.Seg.Width = EvoConfig.RoadL1StoneW;
            near.Seg.UpgradeState = EvoUpgradeState.Done;
            near.Seg.UpgradeProgress = 100f;
            demolished = EvoRoadNetOps.DemolishAlongRoadSeg(this, near.Seg, EvoConfig.UpgradeDemolishDist, "手动升7m石路拆迁");
            RoadNet.Dirty = true;
            return true;
        }

        public void BeginZoneDraft(EvoZoneKind kind)
        {
            DraftZone = new EvoZone
            {
                Id = -1, Kind = kind,
                Label = kind == EvoZoneKind.Farmland ? "农田草稿" : "商住规划草稿",
                IsDraft = true, Confirmed = false, Style = AlleyStyle
            };
            ZonesDirty = true;
        }

        public void AddDraftPoint(Vector2 p)
        {
            if (DraftZone == null) return;
            DraftZone.Pts.Add(p);
            ZonesDirty = true;
        }

        public bool ConfirmZoneDraft()
        {
            if (DraftZone == null || DraftZone.Pts.Count < 3) return false;
            if (DraftZone.Kind == EvoZoneKind.Farmland)
            {
                Vector2 c = EvoRoadNetOps.PolyCentroid(DraftZone.Pts);
                DraftZone = null; ZonesDirty = true;
                bool ok = PlanFarmlandZone(c.x, c.y);
                if (ok) PushAiLog("手动划定农田规划区 + 配套粮仓与运粮马车");
                return ok;
            }
            DraftZone.Id = NextId++;
            DraftZone.IsDraft = false;
            DraftZone.Confirmed = true;
            DraftZone.Label = "手动商住区 #" + DraftZone.Id;
            DraftZone.Area = Mathf.RoundToInt(EvoRoadNetOps.PolyArea(DraftZone.Pts));
            Zones.Add(DraftZone);
            Vector2 ctr = EvoRoadNetOps.PolyCentroid(DraftZone.Pts);
            if (ctr.magnitude > CurrentUrbanRadius) CurrentUrbanRadius = Mathf.Min(900f, ctr.magnitude + 35f);
            DraftZone = null; ZonesDirty = true;
            PushAiLog("手动确认贴路商住规划区，AI 与居民将在区内建巷盖房");
            return true;
        }

        public void CancelZoneDraft() { DraftZone = null; ZonesDirty = true; }

        public void Trigger50PercentUnemployment()
        {
            ShockFreezeDays = 15f;
            ShockFactor = 0.5f;
            PushAiLog("压力测试：触发 50% 人口失业冲击（持续 15 天）");
            OnNotice?.Invoke("已触发 50% 人口失业测试！（持续 15 天）", true);
        }

        public int GetHousingCapacity()
        {
            int cap = 0;
            for (int i = 0; i < Houses.Count; i++) cap += EvoConfig.CapOf(Houses[i].Density);
            return cap;
        }

        public void GetDateClock(out int year, out int dayOfYear, out string hhmm)
        {
            int d0 = Mathf.Max(0, Mathf.FloorToInt(Day - 1f));
            year = d0 / Mathf.RoundToInt(EvoConfig.DaysPerYear) + 1;
            dayOfYear = d0 % Mathf.RoundToInt(EvoConfig.DaysPerYear) + 1;
            float frac = Day - Mathf.Floor(Day);
            int hr = Mathf.FloorToInt(frac * 24f);
            int mn = Mathf.FloorToInt((frac * 24f - hr) * 60f);
            hhmm = string.Format("{0:00}:{1:00}", hr, mn);
        }

        public void GetDensityCounts(out int rLow, out int rMid, out int rHigh, out int sLow, out int sMid, out int sHigh)
        {
            rLow = rMid = rHigh = sLow = sMid = sHigh = 0;
            for (int i = 0; i < Houses.Count; i++)
            {
                if (Houses[i].Density == EvoDensity.Low) rLow++;
                else if (Houses[i].Density == EvoDensity.Mid) rMid++;
                else rHigh++;
            }
            for (int i = 0; i < Shops.Count; i++)
            {
                if (Shops[i].Density == EvoDensity.Low) sLow++;
                else if (Shops[i].Density == EvoDensity.Mid) sMid++;
                else sHigh++;
            }
        }

        public void GetRoadCounts(out int l1Built, out int l1Plan, out int l2Built, out int l2Plan, out int stoneBuilt)
        {
            l1Built = l1Plan = l2Built = l2Plan = stoneBuilt = 0;
            for (int i = 0; i < RoadNet.Segs.Count; i++)
            {
                EvoSeg s = RoadNet.Segs[i];
                if (s.Kind == EvoRoadKind.L2Dirt)
                {
                    if (s.State == EvoRoadState.Built) l2Built++; else l2Plan++;
                }
                else
                {
                    if (s.State == EvoRoadState.Built) l1Built++; else l1Plan++;
                    if (s.Kind == EvoRoadKind.L1Stone && s.State == EvoRoadState.Built) stoneBuilt++;
                }
            }
        }

        public void PushAiLog(string msg)
        {
            GetDateClock(out int yr, out int dy, out _);
            Logs.Insert(0, string.Format("[Y{0}D{1}] {2}", yr, dy, msg));
            if (Logs.Count > 20) Logs.RemoveAt(Logs.Count - 1);
        }
    }
}
