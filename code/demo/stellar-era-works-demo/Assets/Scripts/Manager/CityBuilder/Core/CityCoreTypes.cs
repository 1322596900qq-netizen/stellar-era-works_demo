using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>道路种类：一级土路 3.5m / 一级石路 7.0m / 居民自建二级土路 3.5m。</summary>
    public enum RoadKind
    {
        DirtL1 = 0,
        StoneL1 = 1,
        L2Dirt = 2,
    }

    /// <summary>分区种类：住宅区 / 树木采集区。</summary>
    public enum ZoneKind
    {
        Residential = 0,
        Tree = 1,
    }

    /// <summary>五种小镇道路风格（与 JS 原型一一对应）。</summary>
    public enum TownRoadStyle
    {
        Manhattan = 0,
        European = 1,
        Suburban = 2,
        Parisian = 3,
        Courtyard = 4,
    }

    /// <summary>当前道路/分区工具。</summary>
    public enum CityTool
    {
        None = 0,
        RoadDirt = 1,
        RoadUpgrade = 2,
        ZoneResidential = 3,
        ZoneTree = 4,
    }

    /// <summary>全部可调参数集中在这里，逻辑层不出现魔法数字。</summary>
    public static class CityConfig
    {
        public const float WorldHalf = 400f;          // 800m × 800m
        public const float NavCell = 4f;              // 4m 寻路网格
        public const int NavN = 200;                  // 200 × 200

        public const float RoadL2 = 2.0f;             // 居民自建二级土路 2.0m
        public const float RoadSingle = 3.5f;         // 单车道土路
        public const float RoadDouble = 7.0f;         // 双车道石路

        public const int MaxNodeBranches = 6;         // 单路口最多 6 条支路
        public const float MinBranchAngleDeg = 24f;   // 相邻支路最小夹角
        public const int MaxZoneVerts = 1024;         // 单多边形顶点上限

        public const float MaxL1ConnectDist = 65f;    // 二级路首段接入一级路上限
        public const float HouseSpacing = 7.4f;       // 沿街房屋间距
        public const float HouseClearance = 6.9f;     // 房屋中心最小间距

        public const int TotalPopulation = 100;       // 总人口
        public const int CapacityPerHouse = 2;        // 当前阶段 2 人/房
        public const int WoodInit = 30;
        public const int WoodPerHouse = 10;
        public const int WoodPerRoad = 2;
        public const int WoodPerTree = 15;

        public const float HouseBuildSeconds = 6f;
        public const float RoadBuildSeconds = 3f;
        public const float ChopSeconds = 3f;
        // JS 原型按「格/秒」推进（草地 3.3 格/s ≈ 13m/s），这里折中到 6.5m/s：
        // 既保证 20× 下 100 人能在几十秒内住满，又让步态仍然可读。
        public const float WalkSpeed = 6.5f;

        public const float SnapNodeRadius = 7f;       // 吸附已有节点
        public const float SnapSegmentRadius = 5f;    // 吸附路面中段（拆分路口）
        public const float UpgradeDemolishDist = 6.7f;// 升石路拆迁半径

        public static float WidthOf(RoadKind kind)
        {
            return kind == RoadKind.StoneL1 ? RoadDouble : (kind == RoadKind.L2Dirt ? RoadL2 : RoadSingle);
        }

        public static float CostOf(RoadKind kind)
        {
            switch (kind)
            {
                case RoadKind.StoneL1: return 0.22f;
                case RoadKind.DirtL1: return 0.36f;
                default: return 0.45f;
            }
        }

        public static string StyleName(TownRoadStyle style)
        {
            switch (style)
            {
                case TownRoadStyle.Manhattan: return "纽约网格";
                case TownRoadStyle.European: return "欧洲老城";
                case TownRoadStyle.Suburban: return "美式郊区";
                case TownRoadStyle.Parisian: return "巴黎放射环";
                default: return "东方里坊";
            }
        }
    }

    /// <summary>
    /// 地形高程：表现层路面、房屋、树木与逻辑层寻路共用同一函数，避免出现悬空/埋地。
    /// 低频起伏保证道路贴合，东侧保留一座小山丘、北侧保留一道陡脊用于黄/红通行分级。
    /// </summary>
    public static class CityHeightField
    {
        public static float Sample(float x, float z)
        {
            float h = 1.6f * Mathf.Sin(x * 0.0085f) * Mathf.Cos(z * 0.0113f)
                    + 0.9f * Mathf.Sin((x + z) * 0.0061f)
                    + 0.45f * Mathf.Cos(x * 0.021f - z * 0.017f);
            float dx = x - 250f, dz = z - 210f;
            h += 12f * Mathf.Exp(-(dx * dx + dz * dz) / (2f * 60f * 60f));
            float rx = x - 120f, rz = z - 300f;
            h += 18f * Mathf.Exp(-(rx * rx) / (2f * 26f * 26f) - (rz * rz) / (2f * 120f * 120f));
            return h;
        }

        public static float Sample(Vector2 p) => Sample(p.x, p.y);
    }

    public sealed class RoadNode
    {
        public int Id;
        public Vector2 P;
        public readonly List<int> Segs = new List<int>();

        public float MaxWidth
        {
            get
            {
                float w = CityConfig.RoadSingle;
                for (int i = 0; i < Segs.Count; i++) w = Mathf.Max(w, _widthOf(Segs[i]));
                return w;
            }
        }

        System.Func<int, float> _widthOf = _ => CityConfig.RoadSingle;
        public void BindWidthLookup(System.Func<int, float> lookup) { _widthOf = lookup; }
    }

    public sealed class RoadSegment
    {
        public int Id;
        public int A;
        public int B;
        public RoadKind Kind;
        public float Width;
        public int ZoneId = -1;
        public bool Built;          // 二级路需要居民修完才为 true；一级路一开始就是 true
        public float Progress;      // 0~100，施工进度
        public int Builder = -1;    // 正在施工的居民编号
        public bool IsL2 => Kind == RoadKind.L2Dirt;
    }

    /// <summary>一次建路的返回结果（失败原因用于 UI 报红提示）。</summary>
    public sealed class RoadOpResult
    {
        public bool Ok;
        public string Reason;
        public int SegId = -1;
        public int NodeA = -1;
        public int NodeB = -1;
        public bool Cross;
        public Vector2 CrossPoint;
    }

    public sealed class HouseRecord
    {
        public int Id;
        public int ZoneId;
        public Vector2 P;
        public float Yaw;
        public int AssetIndex;
        public float Progress;      // 0~100
        public bool Built;
        public int Builder = -1;
        public int Residents;
        public float FootprintW = 7f;
        public float FootprintD = 6.6f;
    }

    public sealed class TreeSite
    {
        public int Id;
        public Vector2 P;
        public float Scale = 1f;
        public int Species;
        public float Yaw;
        public bool Harvested;
        public int Chopper = -1;
    }

    public enum AgentState
    {
        Idle = 0,
        ToTarget = 1,
        Working = 2,
        Carrying = 3,
    }

    public enum AgentJob
    {
        None = 0,
        BuildHouse = 1,
        BuildRoad = 2,
        Chop = 3,
    }

    /// <summary>居民逻辑状态（表现层只读）。</summary>
    public sealed class CityAgent
    {
        public int Id;
        public Vector2 Pos;
        public float Yaw;
        public AgentState State = AgentState.Idle;
        public AgentJob Job = AgentJob.None;
        public int TargetId = -1;
        public Vector2 TargetPos;

        public readonly List<Vector2> Path = new List<Vector2>();
        public int PathIdx;

        public float IdleTimer;
        public float WorkTimer;
        public float WorkTotal;
        public int CarryWood;
        public bool HasHome;
        public int HomeHouseId = -1;
        public Vector2 Home;

        public float GaitPhase;
        public float GaitWeight;
        public float SpeedMul = 1f;
    }

    /// <summary>
    /// CS2 风格多边形区域：IsDraft 表示三点起草的草稿；Confirmed 前居民不得动工。
    /// 已确认区域二次编辑时保存 SnapshotPts/SnapshotStyle 供「撤回修改」。
    /// </summary>
    public sealed class ZonePolygon
    {
        public int Id;
        public ZoneKind Kind;
        public readonly List<Vector2> Pts = new List<Vector2>();
        public bool Confirmed;
        public bool IsDraft;
        public TownRoadStyle Style = TownRoadStyle.Manhattan;

        public bool HasPendingEdit;
        public readonly List<Vector2> SnapshotPts = new List<Vector2>();
        public TownRoadStyle SnapshotStyle;

        public bool Invalid;
        public readonly List<int> BadEdges = new List<int>();
        public string InvalidReason;

        public Vector2 Centroid => CityGeometry.Centroid(Pts);

        public ZonePolygon ClonePts()
        {
            var z = new ZonePolygon { Id = Id, Kind = Kind, Confirmed = Confirmed, IsDraft = IsDraft, Style = Style };
            z.Pts.AddRange(Pts);
            return z;
        }
    }
}
