using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 ui/presets.js：
    /// 四大预设场景（era_evolution 中世纪→现代演进[纯平原/海湾山脉/内陆山水] · medieval · modern · harbor_city）。
    /// </summary>
    public static class RoadLabPresets
    {
        public sealed class PresetDef
        {
            public string key;
            public string displayName;
            public float noise;
            public WorldBounds bounds;
            public RoadParams roadParams;
            public float defaultZoom;
            public Action<TensorField> setup;
        }

        struct TownTpl { public string role; public string label; }

        static readonly TownTpl[] MedievalPool =
        {
            new TownTpl { role = "mining",   label = "采石工坊小村" },
            new TownTpl { role = "forestry", label = "伐木林村" },
            new TownTpl { role = "mixed",    label = "农贸集市小村" },
            new TownTpl { role = "mixed",    label = "河谷磨坊村" },
            new TownTpl { role = "mining",   label = "铁匠矿村" },
            new TownTpl { role = "forestry", label = "牧场庄园村" },
        };

        static readonly TownTpl[] ModernRequired =
        {
            new TownTpl { role = "mining",   label = "矿业小镇" },
            new TownTpl { role = "forestry", label = "林业小镇" },
            new TownTpl { role = "oil",      label = "石油小镇" },
        };

        static readonly TownTpl[] ModernExtraPool =
        {
            new TownTpl { role = "mixed",    label = "物流枢纽镇" },
            new TownTpl { role = "mining",   label = "重工冶炼镇" },
            new TownTpl { role = "forestry", label = "农垦加工镇" },
        };

        static List<float> PickNonUniformAngles(Func<float> rng, int count, float minGapRad)
        {
            var angles = new List<float>(count);
            int guard = 0;
            while (angles.Count < count && guard < 400)
            {
                guard++;
                float a = rng() * Mathf.PI * 2f - Mathf.PI;
                bool ok = true;
                for (int i = 0; i < angles.Count; i++)
                {
                    float diff = Mathf.Abs(a - angles[i]);
                    if (diff > Mathf.PI) diff = Mathf.PI * 2f - diff;
                    if (diff < minGapRad) { ok = false; break; }
                }
                if (ok) angles.Add(a);
            }
            while (angles.Count < count)
            {
                angles.Add(-Mathf.PI + ((float)angles.Count / count) * Mathf.PI * 2f + (rng() - 0.5f) * 0.25f);
            }
            return angles;
        }

        public static PresetDef Get(string key)
        {
            switch (key)
            {
                case "medieval": return CreateMedieval();
                case "modern": return CreateModern();
                case "harbor_city": return CreateHarborCity();
                default: return CreateEraEvolution();
            }
        }

        static PresetDef CreateEraEvolution()
        {
            return new PresetDef
            {
                key = "era_evolution",
                displayName = "中世纪→现代演进",
                noise = 0.28f,
                bounds = new WorldBounds(7500f, 7500f),
                roadParams = new RoadParams(92f, 52f, 28f),
                defaultZoom = 0.20f,
                setup = field =>
                {
                    var rng = TensorNoise.Mulberry32(field.seed * 251 + 89);
                    string terrainMode = string.IsNullOrEmpty(field.eraTerrainMode) ? "flat" : field.eraTerrainMode;
                    int ovCountSaved = field.morphParams.resourceCountOverride;
                    field.Clear();
                    field.morphParams.resourceCountOverride = ovCountSaved;
                    field.eraTerrainMode = terrainMode;
                    field.isMedieval = true;
                    field.isEraEvolution = true;

                    if ((terrainMode == "bay" || terrainMode == "inland_hills") && field.terrain?.bayField != null)
                    {
                        bool isBay = terrainMode == "bay";
                        field.noiseAmount = 0.12f;
                        field.eraInitNoise = 0.12f;
                        field.highwayPull = 0f;
                        field.archetypeName = isBay ? "海湾山脉双时代演进" : "内陆山水(山脉+湖泊)演进";

                        var bf = field.terrain.bayField;
                        bf.Generate(isBay ? "csl_peninsula" : "inland_hills", field.seed, isBay ? 30f : 24f, true);

                        Vec2 sp0 = (field.hasCustomStartSpot && !bf.IsRoadBlocked(field.customStartSpot.x, field.customStartSpot.y, 45f))
                            ? field.customStartSpot : new Vec2(0f, 0f);
                        if (sp0.x != 0f || sp0.y != 0f) bf.RebuildLandCorridorsFrom(sp0);

                        field.AddHub(sp0.x, sp0.y, 740f, 1.0f, "main", "main", isBay ? "历史海湾古城核" : "历史内陆古城核", 0f);

                        int medPlaced = 0;
                        for (int attempt = 0; attempt < 48 && medPlaced < 4; attempt++)
                        {
                            float a = (attempt / 12f) * Mathf.PI * 2f + (rng() - 0.5f) * 0.45f;
                            float dist = 820f + rng() * 440f;
                            float hx = Mathf.Round(sp0.x + Mathf.Cos(a) * dist);
                            float hy = Mathf.Round(sp0.y + Mathf.Sin(a) * dist);
                            if (bf.IsRoadBlocked(hx, hy, 45f)) continue;
                            bool tooClose = false;
                            for (int k = 1; k < field.hubs.Count; k++)
                                if (Vec2.Hypot(field.hubs[k].x - hx, field.hubs[k].y - hy) < 580f) { tooClose = true; break; }
                            if (tooClose) continue;
                            var tpl = MedievalPool[medPlaced % MedievalPool.Length];
                            field.AddHub(hx, hy, 270f + Mathf.Round(rng() * 50f), 0.82f, tpl.role, "medieval_near", tpl.label, 0.24f + medPlaced * 0.04f);
                            medPlaced++;
                        }

                        string[] inlandNames = { "内陆矿业镇", "平原重工镇", "谷地农垦镇" };
                        string[] roles = { "mining", "industry", "forestry" };
                        int inIdx = 0;
                        for (int i = 0; i < bf.satSpots.Count; i++)
                        {
                            bool isWater = bf.satSpots[i].kind == "coastal";
                            string lbl = isWater ? (isBay ? "滨海林木镇" : "滨湖林木镇") : inlandNames[(inIdx++) % inlandNames.Length];
                            field.AddHub(bf.satSpots[i].x, bf.satSpots[i].y, 960f, 0.92f, roles[i % 3], "modern_far", lbl, 0.30f + i * 0.05f);
                        }
                        field.resourceCount = bf.satSpots.Count;
                        field.eraBaseElementCount = field.basisFields.Count;
                        field.modernExpansionPlan = new ModernExpansionPlan
                        {
                            historicQuarterAngle = rng() * Mathf.PI * 2f,
                            modernNoise = 0.05f,
                            modernRoadParams = new RoadParams(158f, 86f, 46f),
                            modernMorphParams = new MorphParams
                            {
                                mainRadiusScale = 1.32f, mainFalloff = 0.96f,
                                satRadiusScale = 1.04f, satFalloff = 1.15f,
                                funnelStrength = 0.36f, funnelNearW = 880f, funnelFarW = 540f,
                                majorMinD = 0.12f, arterialMinD = 0.47f, minorMinD = 0.68f,
                                sparse3xScale = 2.8f, sparse4xScale = 4.0f,
                            },
                        };
                        var farHubs = field.hubs.FindAll(h => h.era == "modern_far");
                        field.terrain.GenerateUrbanGreenFeatures(new Vec2(0f, 0f), field.seed, bf, false, farHubs);
                        field.highwayNet.Clear();
                        field.interchanges.Clear();
                        return;
                    }

                    field.noiseAmount = Mathf.Round((0.24f + rng() * 0.10f) * 100f) / 100f;
                    field.eraInitNoise = field.noiseAmount;
                    field.highwayPull = 0f;

                    Vec2 spF = field.hasCustomStartSpot ? field.customStartSpot : new Vec2(0f, 0f);
                    field.AddHub(spF.x, spF.y, 760f, 1.0f, "main", "main", "历史主城核", 0f);

                    var medAngles = PickNonUniformAngles(rng, 4, 0.92f);
                    for (int i = 0; i < 4; i++)
                    {
                        var tpl = MedievalPool[i];
                        float dist = 920f + rng() * 320f;
                        float hx = Mathf.Round(spF.x + Mathf.Cos(medAngles[i]) * dist);
                        float hy = Mathf.Round(spF.y + Mathf.Sin(medAngles[i]) * dist);
                        field.AddHub(hx, hy, 280f + Mathf.Round(rng() * 60f), 0.82f, tpl.role, "medieval_near", tpl.label, 0.24f + i * 0.04f);
                        field.AddGrid(hx, hy, 310f, 1.5f, Mathf.Round((rng() - 0.5f) * 90f));
                    }

                    int ovCount = field.morphParams.resourceCountOverride;
                    int resCount = (ovCount >= 3 && ovCount <= 6) ? ovCount : (4 + Mathf.FloorToInt(rng() * 3f));
                    var modAngles = PickNonUniformAngles(rng, resCount, 0.78f);
                    var townList = new List<TownTpl>(ModernRequired);
                    var extraPool = new List<TownTpl>(ModernExtraPool);
                    while (townList.Count < resCount && extraPool.Count > 0)
                    {
                        int idx = Mathf.Min(extraPool.Count - 1, Mathf.FloorToInt(rng() * extraPool.Count));
                        townList.Add(extraPool[idx]);
                        extraPool.RemoveAt(idx);
                    }
                    for (int i = 0; i < resCount; i++)
                    {
                        var tpl = townList[i];
                        float dist = 4200f + rng() * 1400f;
                        float hx = Mathf.Round(Mathf.Cos(modAngles[i]) * dist);
                        float hy = Mathf.Round(Mathf.Sin(modAngles[i]) * dist);
                        float satDeg = Mathf.Round((rng() - 0.5f) * 90f);
                        field.AddHub(hx, hy, 820f + Mathf.Round(rng() * 140f), 0.92f, tpl.role, "modern_far", tpl.label, 0.34f + i * 0.05f);
                        field.AddGrid(hx, hy, 780f, 1.5f, satDeg);
                        field.AddGrid(hx + 160f, hy - 140f, 680f, 1.55f, satDeg + 28f);
                    }

                    float baseDeg = Mathf.Round((rng() - 0.5f) * 90f);
                    field.AddGrid(spF.x, spF.y, 480f, 1.38f, baseDeg);
                    field.AddRadial(spF.x + 120f + (rng() - 0.5f) * 60f, spF.y - 90f + (rng() - 0.5f) * 60f, 560f, 1.45f);
                    for (int i = 0; i < 4; i++)
                    {
                        float a = (i / 4f) * Mathf.PI * 2f + (rng() - 0.5f) * 0.55f;
                        float r = 420f + rng() * 320f;
                        field.AddGrid(Mathf.Round(spF.x + Mathf.Cos(a) * r), Mathf.Round(spF.y + Mathf.Sin(a) * r), 460f, 1.45f, baseDeg + Mathf.Round((rng() - 0.5f) * 75f));
                    }
                    field.eraBaseElementCount = field.basisFields.Count;

                    var outerGrids = new List<OuterGridSpec>(12);
                    for (int i = 0; i < 8; i++)
                    {
                        float a = (i / 8f) * Mathf.PI * 2f + (rng() - 0.5f) * 0.24f;
                        float r = 1580f + rng() * 680f;
                        outerGrids.Add(new OuterGridSpec
                        {
                            x = Mathf.Round(Mathf.Cos(a) * r), y = Mathf.Round(Mathf.Sin(a) * r),
                            radius = 1180f + Mathf.Round(rng() * 260f), decay = 1.35f,
                            deg = Mathf.Round((i * 23f + (rng() - 0.5f) * 35f) % 90f - 45f),
                        });
                    }
                    for (int i = 0; i < 4; i++)
                    {
                        float a = (i / 4f) * Mathf.PI * 2f + 0.4f + (rng() - 0.5f) * 0.35f;
                        float r = 3050f + rng() * 950f;
                        outerGrids.Add(new OuterGridSpec
                        {
                            x = Mathf.Round(Mathf.Cos(a) * r), y = Mathf.Round(Mathf.Sin(a) * r),
                            radius = 1550f + Mathf.Round(rng() * 350f), decay = 1.32f,
                            deg = Mathf.Round((rng() - 0.5f) * 85f),
                        });
                    }
                    field.resourceCount = resCount;
                    field.archetypeName = "单地图双时代演进";
                    field.modernExpansionPlan = new ModernExpansionPlan
                    {
                        outerGrids = outerGrids,
                        historicQuarterAngle = rng() * Mathf.PI * 2f,
                        modernNoise = Mathf.Round((0.14f + rng() * 0.04f) * 100f) / 100f,
                    };
                    var farH = field.hubs.FindAll(h => h.era == "modern_far");
                    field.terrain.GenerateUrbanGreenFeatures(new Vec2(0f, 0f), field.seed, null, false, farH);
                },
            };
        }

        static PresetDef CreateMedieval()
        {
            return new PresetDef
            {
                key = "medieval",
                displayName = "纯中世纪古城",
                noise = 0.44f,
                bounds = new WorldBounds(2150f, 1800f),
                roadParams = new RoadParams(96f, 54f, 28f),
                defaultZoom = 0.50f,
                setup = field =>
                {
                    var rng = TensorNoise.Mulberry32(field.seed * 131 + 17);
                    int ovCountSaved = field.morphParams.resourceCountOverride;
                    field.Clear();
                    field.morphParams.resourceCountOverride = ovCountSaved;
                    field.isMedieval = true;
                    field.isEraEvolution = false;
                    field.highwayPull = 0f;

                    field.noiseAmount = Mathf.Round((0.36f + rng() * 0.14f) * 100f) / 100f;
                    field.wallAxisAngle = rng() * Mathf.PI;
                    field.wallSidesCount = 8 + Mathf.FloorToInt(rng() * 5f);

                    field.AddHub(0f, 0f, 580f, 1.0f, "main", null, "古城核心", 0f);

                    int ovCount = field.morphParams.resourceCountOverride;
                    int resCount = (ovCount >= 3 && ovCount <= 6) ? ovCount : (3 + Mathf.FloorToInt(rng() * 4f));
                    var angles = PickNonUniformAngles(rng, resCount, 0.76f);
                    var pool = new List<TownTpl>(MedievalPool);
                    for (int i = 0; i < resCount; i++)
                    {
                        TownTpl tpl;
                        if (pool.Count > 0)
                        {
                            int pickIdx = Mathf.Min(pool.Count - 1, Mathf.FloorToInt(rng() * pool.Count));
                            tpl = pool[pickIdx];
                            pool.RemoveAt(pickIdx);
                        }
                        else tpl = MedievalPool[i % MedievalPool.Length];
                        float dist = 740f + rng() * 440f;
                        float hx = Mathf.Round(Mathf.Cos(angles[i]) * dist);
                        float hy = Mathf.Round(Mathf.Sin(angles[i]) * dist);
                        field.AddHub(hx, hy, 225f + Mathf.Round(rng() * 45f), 0.86f, tpl.role, null, tpl.label, 0.28f + i * 0.05f);
                        field.AddGrid(hx, hy, 310f + rng() * 60f, 1.55f, (rng() - 0.5f) * 90f);
                    }
                    field.resourceCount = resCount;

                    bool useRadialCore = rng() < 0.42f;
                    field.archetypeName = useRadialCore ? "偏心放射广场 + 有机窄巷" : "多朝向有机古街拼贴";
                    if (useRadialCore)
                        field.AddRadial((rng() - 0.5f) * 140f, (rng() - 0.5f) * 140f, 280f + rng() * 80f, 1.8f);

                    int coreGrids = 4 + Mathf.FloorToInt(rng() * 3f);
                    for (int i = 0; i < coreGrids; i++)
                    {
                        float a = ((float)i / coreGrids) * Mathf.PI * 2f + (rng() - 0.5f) * 0.55f;
                        float r = 130f + rng() * 220f;
                        field.AddGrid(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r),
                            300f + Mathf.Round(rng() * 110f), 1.5f + rng() * 0.25f, Mathf.Round((rng() - 0.5f) * 90f));
                    }
                },
            };
        }

        static PresetDef CreateModern()
        {
            return new PresetDef
            {
                key = "modern",
                displayName = "现代多中心路网",
                noise = 0.12f,
                bounds = new WorldBounds(7500f, 7500f),
                roadParams = new RoadParams(175f, 92f, 50f),
                defaultZoom = 0.14f,
                setup = field =>
                {
                    var rng = TensorNoise.Mulberry32(field.seed * 197 + 53);
                    int ovCountSaved = field.morphParams.resourceCountOverride;
                    field.Clear();
                    field.morphParams.resourceCountOverride = ovCountSaved;
                    field.isMedieval = false;
                    field.isEraEvolution = false;

                    field.noiseAmount = Mathf.Round((0.08f + rng() * 0.10f) * 100f) / 100f;
                    field.AddHub(0f, 0f, 1950f, 1.0f, "main", null, "主城核心（最大中心）", 0f);

                    int ovCount = field.morphParams.resourceCountOverride;
                    int resCount = (ovCount >= 3 && ovCount <= 6) ? ovCount : (3 + Mathf.FloorToInt(rng() * 4f));
                    var angles = PickNonUniformAngles(rng, resCount, 0.78f);
                    var townList = new List<TownTpl>(ModernRequired);
                    var extraPool = new List<TownTpl>(ModernExtraPool);
                    while (townList.Count < resCount && extraPool.Count > 0)
                    {
                        int idx = Mathf.Min(extraPool.Count - 1, Mathf.FloorToInt(rng() * extraPool.Count));
                        townList.Add(extraPool[idx]);
                        extraPool.RemoveAt(idx);
                    }
                    for (int i = townList.Count - 1; i > 0; i--)
                    {
                        int j = Mathf.Min(i, Mathf.FloorToInt(rng() * (i + 1)));
                        var tmp = townList[i]; townList[i] = townList[j]; townList[j] = tmp;
                    }

                    for (int i = 0; i < resCount; i++)
                    {
                        var tpl = townList[i];
                        float dist = 4150f + rng() * 1550f;
                        float hx = Mathf.Round(Mathf.Cos(angles[i]) * dist);
                        float hy = Mathf.Round(Mathf.Sin(angles[i]) * dist);
                        field.AddHub(hx, hy, 820f + Mathf.Round(rng() * 140f), 0.92f, tpl.role, null, tpl.label, 0.34f + i * 0.05f);
                        float satDeg = Mathf.Round((rng() - 0.5f) * 90f);
                        field.AddGrid(hx, hy, 780f + Mathf.Round(rng() * 180f), 1.5f, satDeg);
                        field.AddGrid(hx + Mathf.Round((rng() - 0.5f) * 320f), hy + Mathf.Round((rng() - 0.5f) * 320f),
                            680f, 1.55f, satDeg + Mathf.Round((rng() < 0.5f ? 1f : -1f) * (18f + rng() * 24f)));
                    }
                    field.resourceCount = resCount;

                    float archRoll = rng();
                    float baseDeg = Mathf.Round((rng() - 0.5f) * 90f);
                    if (archRoll < 0.36f)
                    {
                        field.archetypeName = "狂热运输2多轴斜交拼贴";
                        field.AddGrid(0f, 0f, 1450f, 1.35f, baseDeg);
                        int ringGrids = 5 + Mathf.FloorToInt(rng() * 3f);
                        for (int i = 0; i < ringGrids; i++)
                        {
                            float a = ((float)i / ringGrids) * Mathf.PI * 2f + (rng() - 0.5f) * 0.48f;
                            float r = 1350f + rng() * 1150f;
                            field.AddGrid(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r),
                                1150f + Mathf.Round(rng() * 350f), 1.35f + rng() * 0.18f, Mathf.Round((rng() - 0.5f) * 90f));
                        }
                    }
                    else if (archRoll < 0.68f)
                    {
                        field.archetypeName = "放射环城 + 外围多向网格";
                        field.AddRadial((rng() - 0.5f) * 280f, (rng() - 0.5f) * 280f, 1250f + Mathf.Round(rng() * 300f), 1.55f);
                        int ringGrids = 5 + Mathf.FloorToInt(rng() * 3f);
                        for (int i = 0; i < ringGrids; i++)
                        {
                            float a = ((float)i / ringGrids) * Mathf.PI * 2f + (rng() - 0.5f) * 0.45f;
                            float r = 1550f + rng() * 1100f;
                            field.AddGrid(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r),
                                1200f + Mathf.Round(rng() * 320f), 1.4f, Mathf.Round((rng() - 0.5f) * 90f));
                        }
                    }
                    else
                    {
                        field.archetypeName = "资源走廊轴带 + 拼贴网格";
                        float axisDeg = Mathf.Round(angles[0] * Mathf.Rad2Deg);
                        field.AddGrid(0f, 0f, 1550f, 1.32f, axisDeg);
                        for (int i = 0; i < Mathf.Min(4, resCount); i++)
                        {
                            float a = angles[i];
                            float r = 1500f + rng() * 850f;
                            field.AddGrid(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r),
                                1280f + Mathf.Round(rng() * 260f), 1.38f, Mathf.Round(a * Mathf.Rad2Deg + (rng() - 0.5f) * 30f));
                        }
                        for (int k = 0; k < 2; k++)
                        {
                            float a = angles[0] + Mathf.PI * 0.5f + k * Mathf.PI + (rng() - 0.5f) * 0.4f;
                            float r = 1600f + rng() * 650f;
                            field.AddGrid(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r), 1250f, 1.4f, Mathf.Round((rng() - 0.5f) * 90f));
                        }
                    }

                    var satHubs = field.hubs.Count > 1 ? field.hubs.GetRange(1, field.hubs.Count - 1) : new List<HubInfo>();
                    field.terrain.GenerateUrbanGreenFeatures(new Vec2(0f, 0f), field.seed, null, false, satHubs);
                    field.highwayNet.Clear();
                    field.interchanges.Clear();
                },
            };
        }

        static PresetDef CreateHarborCity()
        {
            return new PresetDef
            {
                key = "harbor_city",
                displayName = "海港城市",
                noise = 0.05f,
                bounds = new WorldBounds(6600f, 6600f),
                roadParams = new RoadParams(158f, 86f, 46f),
                defaultZoom = 0.135f,
                setup = field =>
                {
                    field.Clear();
                    field.isMedieval = false;
                    field.isEraEvolution = false;
                    field.cityScale = 1.0f;
                    field.highwayPull = 0.0f;
                    field.archetypeName = "地形主导张量海湾";

                    var mp = field.morphParams;
                    mp.mainRadiusScale = 1.32f; mp.mainFalloff = 0.96f;
                    mp.satRadiusScale = 1.04f; mp.satFalloff = 1.16f;
                    mp.funnelStrength = 0.36f; mp.funnelNearW = 860f; mp.funnelFarW = 520f;
                    mp.majorMinD = 0.12f; mp.arterialMinD = 0.47f; mp.minorMinD = 0.68f;
                    mp.sparse3xScale = 2.8f; mp.sparse4xScale = 4.0f;

                    var bf = field.terrain.bayField;
                    bf.Generate("csl_peninsula", field.seed, 30f, false);
                    Vec2 mainSpot = bf.mainCitySpot;

                    Vec2 spH = (field.hasCustomStartSpot && !bf.IsRoadBlocked(field.customStartSpot.x, field.customStartSpot.y, 45f))
                        ? field.customStartSpot : mainSpot;
                    if (field.hasCustomStartSpot) bf.RebuildLandCorridorsFrom(spH);

                    field.AddHub(spH.x, spH.y, 2300f, 1.0f, "main", null, "滨海主城核", 0f);
                    string[] inlandNames = { "内陆矿业镇", "平原重工镇" };
                    string[] roles = { "mining", "industry", "forestry" };
                    int inIdx = 0;
                    for (int i = 0; i < bf.satSpots.Count; i++)
                    {
                        bool isCoastal = bf.satSpots[i].kind == "coastal";
                        string lbl = isCoastal ? "滨海林木镇" : inlandNames[(inIdx++) % inlandNames.Length];
                        field.AddHub(bf.satSpots[i].x, bf.satSpots[i].y, 980f, 0.92f, roles[i % 3], null, lbl, 0.28f + i * 0.05f);
                    }
                    field.resourceCount = bf.satSpots.Count;
                    var satHubs = field.hubs.Count > 1 ? field.hubs.GetRange(1, field.hubs.Count - 1) : new List<HubInfo>();
                    field.terrain.GenerateUrbanGreenFeatures(mainSpot, field.seed, bf, false, satHubs);
                    field.highwayNet.Clear();
                    field.interchanges.Clear();
                },
            };
        }
    }
}
