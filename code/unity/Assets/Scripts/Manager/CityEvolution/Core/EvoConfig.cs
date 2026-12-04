using UnityEngine;

namespace CityEvolution.Core
{
    /// <summary>1:1 复刻 Web 原型 /城市演化IDemo/js/config.js 的全部参数常量。</summary>
    public static class EvoConfig
    {
        public const float WorldM = 4000f;
        public const float WorldHalf = 2000f;
        public const float DaysPerYear = 90f;

        public static readonly float[] Speeds = { 0f, 1f, 2f, 3f, 4f, 10f, 20f, 30f, 100f };

        public const float RoadL2W = 2.0f;
        public const float RoadL1DirtW = 3.5f;
        public const float RoadL1StoneW = 7.0f;

        public const float UpgradeDemolishDist = 8.6f;
        public const float RingCutDemolishDist = 8.2f;
        public const float BuildingMinGap = 8.2f;

        public const float GrassWalkSpeed = 14f;
        public const float RoadWalkSpeed = 26f;
        public const float CartSpeed = 46f;

        public const int HouseCapLow = 4;
        public const int HouseCapMid = 12;
        public const int HouseCapHigh = 24;

        public const float MaxMidRatio = 0.30f;
        public const float MaxHighRatio = 0.20f;

        public const float NightStartHour = 23f;
        public const float NightEndHour = 7f;
        public const int MaxVisualWalkers = 210;

        public static int CapOf(EvoDensity d)
        {
            switch (d)
            {
                case EvoDensity.Mid: return HouseCapMid;
                case EvoDensity.High: return HouseCapHigh;
                default: return HouseCapLow;
            }
        }

        public static float RoadWidthOf(EvoRoadKind k)
        {
            switch (k)
            {
                case EvoRoadKind.L1Stone: return RoadL1StoneW;
                case EvoRoadKind.L2Dirt: return RoadL2W;
                default: return RoadL1DirtW;
            }
        }

        public static string ViewModeName(EvoViewMode m)
        {
            switch (m)
            {
                case EvoViewMode.Category: return "涩谷式RCI";
                case EvoViewMode.LandValue: return "地价与嫌恶度";
                case EvoViewMode.Plan: return "区域规划图";
                case EvoViewMode.Logistics: return "物流与资源通道";
                default: return "紧凑街景";
            }
        }

        public static string ToolName(EvoTool t)
        {
            switch (t)
            {
                case EvoTool.RoadDirt: return "一级土路 3.5m";
                case EvoTool.RoadUpgrade: return "升石路 7.0m";
                case EvoTool.ZoneUrban: return "商住规划区";
                case EvoTool.ZoneFarmland: return "农田规划区";
                default: return "观察演化(AI自主)";
            }
        }
    }

    /// <summary>确定性 LCG 随机数生成器（与 Web config.js rand() 数学一致）。</summary>
    public sealed class EvoRng
    {
        uint _seed;

        public EvoRng(uint seed = 20261130u) { _seed = seed; }
        public void Reset(uint seed = 20261130u) { _seed = seed; }

        public float Next()
        {
            _seed = unchecked(_seed * 1664525u + 1013904223u);
            return (float)(_seed / 4294967296.0);
        }

        public float Range(float a, float b) => a + (b - a) * Next();

        public int Int(int maxExclusive)
        {
            if (maxExclusive <= 1) return 0;
            return Mathf.Clamp(Mathf.FloorToInt(Next() * maxExclusive), 0, maxExclusive - 1);
        }
    }
}
