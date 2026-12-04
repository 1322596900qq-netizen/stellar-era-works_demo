using System;
using UnityEngine;

namespace SteamTrain.Core
{
    public enum CargoKind
    {
        Coal,
        Ore,
        Timber,
        Grain,
        Container
    }

    public sealed class StationDef
    {
        public string Id;
        public string Name;
        public string Subtitle;
        public float X;
        public float Z;
        public float AngleRad; // 与 JS 端一致（弧度）
        public int TrackCount;
        public float PlatformLen;
        public CargoKind[] Produces;
        public CargoKind[] Demands;
        public Color Accent;
    }

    /// <summary>
    /// 蒸汽火车 Demo 全局参数与 Unity Linear 真值调色盘（1:1 映射自 js_demo/蒸汽火车v1.4/js/config.js）。
    /// </summary>
    public static class SteamTrainConfig
    {
        public const float WorldSize = 480f;
        public const int TerrainSegments = 140;
        public const float WaterLevel = 0.0f;
        public const float StationPadHeight = 2.4f;
        public const float RailYOffset = 0.28f;

        // 现实铁路铺设约束参数
        public const float MinCurveRadius = 24.0f;
        public const float MaxGrade = 0.085f;
        public const float MinSegmentLen = 10.0f;
        public const float MaxSegmentLen = 150.0f;
        public const float MaxStraightDeflectDeg = 22.0f;
        public const float TrackGauge = 1.55f;
        public const float DoubleTrackSpacing = 5.2f;
        public const float PlatformTrackSpacing = 5.2f;

        // 火车参数
        public const float TrainBaseSpeed = 16.5f;
        public const float TrainApproachSpeed = 9.0f;
        public const float LoadDuration = 3.6f;

        // 1:1 真值调色盘（Hex 来自定稿 Web v1.4）
        public static readonly Color SkyBg          = Hex("#cce2ef");
        public static readonly Color GrassPlain     = Hex("#b3d68c");
        public static readonly Color GrassHigh      = Hex("#9ac277");
        public static readonly Color SandShore      = Hex("#dfd3b4");
        public static readonly Color RockSlope      = Hex("#b6b4aa");
        public static readonly Color MountainSnow   = Hex("#f0f2f4");
        public static readonly Color WaterSurface   = Hex("#5ea9c4");
        public static readonly Color WaterBed       = Hex("#6e857a");

        public static readonly Color PlasterIvory   = Hex("#eae5d8");
        public static readonly Color TimberWarm     = Hex("#9c7853");
        public static readonly Color StoneCool      = Hex("#b6b4aa");
        public static readonly Color CanopyRoof     = Hex("#52677a");
        public static readonly Color WarehouseRoof  = Hex("#b86b52");
        public static readonly Color PlatformDeck   = Hex("#d5d2c8");
        public static readonly Color DoorWood       = Hex("#4b3b2f");

        public static readonly Color Ballast        = Hex("#8d8b84");
        public static readonly Color Sleeper        = Hex("#6f533b");
        public static readonly Color SteelRail      = Hex("#4b5560");
        public static readonly Color LightRailCyan  = Hex("#2be0ff");
        public static readonly Color LightRailAmber = Hex("#ffb338");
        public static readonly Color SignalGreen    = Hex("#2ee67a");
        public static readonly Color SignalRed      = Hex("#ff465a");

        public static readonly Color LocoBody       = Hex("#2d343c");
        public static readonly Color LocoTrim       = Hex("#c99a42");
        public static readonly Color LocoRed        = Hex("#b83c38");
        public static readonly Color WagonWood      = Hex("#9e7147");
        public static readonly Color WagonChassis   = Hex("#3b4046");

        public static Color Hex(string hex)
        {
            if (ColorUtility.TryParseHtmlString(hex, out Color c)) return c;
            return Color.magenta;
        }

        public static string CargoName(CargoKind k)
        {
            switch (k)
            {
                case CargoKind.Coal: return "煤炭";
                case CargoKind.Ore: return "铁矿";
                case CargoKind.Timber: return "原木";
                case CargoKind.Grain: return "粮食";
                case CargoKind.Container: return "集装箱";
                default: return "货物";
            }
        }

        public static Color CargoColor(CargoKind k)
        {
            switch (k)
            {
                case CargoKind.Coal: return Hex("#2b2e33");
                case CargoKind.Ore: return Hex("#7b6052");
                case CargoKind.Timber: return Hex("#b38452");
                case CargoKind.Grain: return Hex("#dfb957");
                case CargoKind.Container: return Hex("#e8743b");
                default: return Color.gray;
            }
        }

        public static readonly StationDef[] Stations = new StationDef[]
        {
            new StationDef
            {
                Id = "S1",
                Name = "① 苍松北站",
                Subtitle = "北部分叉枢纽 · 4车道",
                X = 0f, Z = -118f, AngleRad = 0f,
                TrackCount = 4, PlatformLen = 42f,
                Produces = new[] { CargoKind.Ore, CargoKind.Timber },
                Demands  = new[] { CargoKind.Coal, CargoKind.Grain },
                Accent   = Hex("#4ca8ff")
            },
            new StationDef
            {
                Id = "S2",
                Name = "② 镜湖西站",
                Subtitle = "西湖粮木港 · 4车道",
                X = -132f, Z = 6f, AngleRad = Mathf.PI * 0.5f,
                TrackCount = 4, PlatformLen = 40f,
                Produces = new[] { CargoKind.Grain, CargoKind.Timber },
                Demands  = new[] { CargoKind.Ore, CargoKind.Coal },
                Accent   = Hex("#5be38b")
            },
            new StationDef
            {
                Id = "S3",
                Name = "③ 炭谷东站",
                Subtitle = "东谷煤矿站 · 4车道",
                X = 132f, Z = 6f, AngleRad = Mathf.PI * 0.5f,
                TrackCount = 4, PlatformLen = 40f,
                Produces = new[] { CargoKind.Coal, CargoKind.Ore },
                Demands  = new[] { CargoKind.Grain, CargoKind.Timber },
                Accent   = Hex("#ff9a4d")
            },
            new StationDef
            {
                Id = "S4",
                Name = "④ 星纪总站",
                Subtitle = "南区总枢纽 · 6车道站台",
                X = 0f, Z = 132f, AngleRad = 0f,
                TrackCount = 6, PlatformLen = 48f,
                Produces = new[] { CargoKind.Grain, CargoKind.Coal },
                Demands  = new[] { CargoKind.Ore, CargoKind.Timber, CargoKind.Coal, CargoKind.Grain },
                Accent   = Hex("#ffcc4d")
            },
            new StationDef
            {
                Id = "S5",
                Name = "⑤ 货运港口",
                Subtitle = "港铁联运 · 集装箱深水港",
                X = 0f, Z = 168f, AngleRad = 0f,
                TrackCount = 2, PlatformLen = 52f,
                Produces = new[] { CargoKind.Container, CargoKind.Grain },
                Demands  = new[] { CargoKind.Coal, CargoKind.Ore, CargoKind.Timber },
                Accent   = Hex("#e8743b")
            },
            new StationDef
            {
                Id = "S6",
                Name = "⑥ 空港货运站",
                Subtitle = "空铁联运 · 国际货运机场",
                X = 34f, Z = -2f, AngleRad = 0f,
                TrackCount = 2, PlatformLen = 36f,
                Produces = new[] { CargoKind.Container, CargoKind.Ore },
                Demands  = new[] { CargoKind.Grain, CargoKind.Coal, CargoKind.Timber },
                Accent   = Hex("#38b6ff")
            }
        };

        /// <summary>创建符合 Unity 哑光黏土质感（Smoothness=0.14）的标准材质。</summary>
        public static Material CreateMatteMaterial(Color color, float smoothness = 0.14f, float metallic = 0.02f)
        {
            Shader sh = Shader.Find("Standard");
            if (sh == null) sh = Shader.Find("Diffuse");
            var mat = new Material(sh);
            mat.color = color;
            if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", smoothness);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", metallic);
            return mat;
        }

        /// <summary>创建自发光无光照材质（用于单向光轨流向箭标与闭塞信号灯）。</summary>
        public static Material CreateUnlitColorMaterial(Color color, bool transparent = false)
        {
            Shader sh = Shader.Find(transparent ? "Sprites/Default" : "Unlit/Color");
            if (sh == null) sh = Shader.Find("Standard");
            var mat = new Material(sh);
            mat.color = color;
            return mat;
        }
    }
}
