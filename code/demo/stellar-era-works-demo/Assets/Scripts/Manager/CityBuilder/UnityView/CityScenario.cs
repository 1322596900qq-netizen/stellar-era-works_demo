using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 演示场景脚本：铺出三条一级土路构成的主干 + 跨街连接，
    /// 再确认一块树木采集区与一块住宅区。交互演示与离屏录制共用同一套数据。
    /// 另提供「五种风格对比」布局：一级主干道两侧 5 块独立住宅区，不把主干道包进区内。
    /// </summary>
    public static class CityScenario
    {
        /// <summary>一段待铺设的一级土路。</summary>
        public struct RoadSpec
        {
            public Vector2 A, B;
            public RoadSpec(Vector2 a, Vector2 b) { A = a; B = b; }
        }

        /// <summary>一块带风格的独立住宅区（用于五种风格对比录制）。</summary>
        public struct StyledZone
        {
            public string Name;
            public TownRoadStyle Style;
            public Vector2[] Pts;
            public Vector3 LookAt;
            public StyledZone(string name, TownRoadStyle style, Vector2[] pts, Vector3 lookAt)
            {
                Name = name;
                Style = style;
                Pts = pts;
                LookAt = lookAt;
            }
        }

        // 主干：南侧东西向一级路（分两段，便于演示吸附拆分路口）
        public static readonly Vector2 R_A = new Vector2(-235f, -45f);
        public static readonly Vector2 R_B = new Vector2(-140f, -45f);
        public static readonly Vector2 R_C = new Vector2(-30f, -45f);
        public static readonly Vector2 R_D = new Vector2(-30f, 150f);
        public static readonly Vector2 R_E = new Vector2(-30f, 100f);
        public static readonly Vector2 R_F = new Vector2(-140f, 100f);
        // 仓库连接段 + 通往林区的作业路
        public static readonly Vector2 R_G = new Vector2(0f, 8f);
        public static readonly Vector2 R_H = new Vector2(110f, 8f);
        public static readonly Vector2 R_I = new Vector2(210f, 8f);

        /// <summary>跨街连接：一端吸附在竖向主干中段，用于演示「吸附打点 → 拆分既有路段 → 建路口」。</summary>
        public static readonly RoadSpec CrossStreet = new RoadSpec(R_E, R_F);

        /// <summary>铺跨街前的三段主干。</summary>
        public static readonly RoadSpec[] TrunkBefore =
        {
            new RoadSpec(R_A, R_B),
            new RoadSpec(R_B, R_C),
            new RoadSpec(R_C, R_D),
        };

        /// <summary>跨街之后补的四段（含仓库连接与林区作业路）。</summary>
        public static readonly RoadSpec[] TrunkAfter =
        {
            new RoadSpec(R_F, R_B),
            new RoadSpec(R_G, R_H),
            new RoadSpec(R_H, R_I),
        };

        public static readonly Vector2[] TreeZone =
        {
            new Vector2(35f, -70f), new Vector2(215f, -70f),
            new Vector2(215f, 140f), new Vector2(35f, 140f),
        };

        public static readonly Vector2[] ResZone =
        {
            new Vector2(-245f, -58f), new Vector2(-18f, -58f),
            new Vector2(-18f, 158f), new Vector2(-245f, 158f),
        };

        // 横穿演示：这两条都会与既有路正交穿透，必须被拒
        public static readonly RoadSpec BadCrossA = new RoadSpec(new Vector2(-170f, -20f), new Vector2(-170f, -70f));
        public static readonly RoadSpec BadCrossB = new RoadSpec(new Vector2(-10f, -25f), new Vector2(-60f, -25f));
        // 合法接驳：终点落在竖向主干路面上（吸附打点）
        public static readonly RoadSpec GoodJoin = new RoadSpec(new Vector2(-60f, 20f), new Vector2(-30f, 20f));

        // ------------------------------------------------------------------
        // 五种风格对比布局：一条东西向一级主干道两侧 5 块独立住宅区。
        // 住宅区边缘距路面约 12m，不把一级主干道包进区内；质心距主干 ~60m，可在 65m 内接入二级路。
        // ------------------------------------------------------------------
        public static readonly RoadSpec[] StyleTrunk =
        {
            new RoadSpec(new Vector2(-310f, 0f), new Vector2(-100f, 0f)),
            new RoadSpec(new Vector2(-100f, 0f), new Vector2(100f, 0f)),
            new RoadSpec(new Vector2(100f, 0f), new Vector2(310f, 0f)),
            // 仓库接到主干（仓库在 (-14, 8)）
            new RoadSpec(new Vector2(-14f, 8f), new Vector2(-14f, 0f)),
        };

        public static readonly Vector2[] StyleTreeZone =
        {
            new Vector2(110f, 16f), new Vector2(300f, 16f),
            new Vector2(300f, 150f), new Vector2(110f, 150f),
        };

        public static readonly StyledZone[] StyleZones =
        {
            new StyledZone("纽约网格", TownRoadStyle.Manhattan,
                Rect(-300f, 8f, -110f, 100f), new Vector3(-205f, 0f, 54f)),
            new StyledZone("欧洲老城", TownRoadStyle.European,
                Rect(-90f, 8f, 90f, 100f), new Vector3(0f, 0f, 54f)),
            new StyledZone("美式郊区", TownRoadStyle.Suburban,
                Rect(-300f, -100f, -110f, -8f), new Vector3(-205f, 0f, -54f)),
            new StyledZone("巴黎放射环", TownRoadStyle.Parisian,
                Rect(-90f, -100f, 90f, -8f), new Vector3(0f, 0f, -54f)),
            new StyledZone("东方里坊", TownRoadStyle.Courtyard,
                Rect(110f, -100f, 300f, -8f), new Vector3(205f, 0f, -54f)),
        };

        /// <summary>升石路拆迁演示用的独立 3.5m 一级土路（远离五风格街区）。</summary>
        public static readonly RoadSpec DemolishRoad =
            new RoadSpec(new Vector2(-280f, 200f), new Vector2(-180f, 200f));

        static Vector2[] Rect(float x0, float y0, float x1, float y1)
        {
            return new[]
            {
                new Vector2(x0, y0), new Vector2(x1, y0),
                new Vector2(x1, y1), new Vector2(x0, y1),
            };
        }

        /// <summary>铺主干路网（全部为已建成一级土路 3.5m）。</summary>
        public static int BuildRoads(CityBuilderDirector d)
        {
            int ok = 0;
            for (int i = 0; i < TrunkBefore.Length; i++) ok += Road(d, TrunkBefore[i]) ? 1 : 0;
            ok += Road(d, CrossStreet) ? 1 : 0;
            for (int i = 0; i < TrunkAfter.Length; i++) ok += Road(d, TrunkAfter[i]) ? 1 : 0;
            return ok;
        }

        /// <summary>一键演示：路网 + 两个分区确认 + 5× 起步。</summary>
        public static void BuildBase(CityBuilderDirector d)
        {
            int roads = BuildRoads(d);
            bool tree = BuildTreeZone(d);
            bool res = BuildResidentialZone(d, TownRoadStyle.Manhattan);
            d.SetSpeed(5f);
            d.SetTool(CityTool.RoadDirt);
            Debug.Log(string.Format("[CityScenario] 主干 {0} 段 · 林区 {1} · 住宅区 {2} · 风格 {3}",
                roads, tree, res, CityConfig.StyleName(d.Style)));
        }

        public static int BuildStyleTrunk(CityBuilderDirector d)
        {
            int ok = 0;
            for (int i = 0; i < StyleTrunk.Length; i++) ok += Road(d, StyleTrunk[i]) ? 1 : 0;
            return ok;
        }

        public static bool BuildStyleZone(CityBuilderDirector d, StyledZone z, out int zoneId)
        {
            zoneId = -1;
            // 先取消选中，避免 Director.SetStyle 把上一块已确认住宅区的风格改掉
            d.Sim.Zones.SelectedId = -1;
            d.SetStyle(z.Style);
            d.ScriptBeginZone(ZoneKind.Residential);
            for (int i = 0; i < z.Pts.Length; i++)
            {
                if (!d.ScriptAddZonePoint(z.Pts[i]))
                {
                    Debug.LogWarning("[CityScenario] " + z.Name + " 第 " + (i + 1) + " 个点被拒");
                }
            }
            bool ok = d.ScriptConfirmZone();
            if (ok) zoneId = d.Sim.Zones.SelectedId;
            d.Sim.Zones.SelectedId = -1;
            return ok;
        }

        public static bool BuildStyleTreeZone(CityBuilderDirector d)
        {
            d.ScriptBeginZone(ZoneKind.Tree);
            for (int i = 0; i < StyleTreeZone.Length; i++)
            {
                if (!d.ScriptAddZonePoint(StyleTreeZone[i]))
                {
                    Debug.LogWarning("[CityScenario] 风格对比林区第 " + (i + 1) + " 个点被拒");
                }
            }
            return d.ScriptConfirmZone();
        }

        public static bool BuildTreeZone(CityBuilderDirector d)
        {
            d.ScriptBeginZone(ZoneKind.Tree);
            for (int i = 0; i < TreeZone.Length; i++)
            {
                if (!d.ScriptAddZonePoint(TreeZone[i]))
                {
                    Debug.LogWarning("[CityScenario] 林区第 " + (i + 1) + " 个点被拒");
                }
            }
            return d.ScriptConfirmZone();
        }

        public static bool BuildResidentialZone(CityBuilderDirector d, TownRoadStyle style)
        {
            d.SetStyle(style);
            d.ScriptBeginZone(ZoneKind.Residential);
            for (int i = 0; i < ResZone.Length; i++)
            {
                if (!d.ScriptAddZonePoint(ResZone[i]))
                {
                    Debug.LogWarning("[CityScenario] 住宅区第 " + (i + 1) + " 个点被拒");
                }
            }
            return d.ScriptConfirmZone();
        }

        static bool Road(CityBuilderDirector d, RoadSpec r)
        {
            bool ok = d.ScriptRoad(r.A, r.B);
            if (!ok) Debug.LogWarning("[CityScenario] 建路失败 " + r.A + " → " + r.B);
            return ok;
        }
    }
}
