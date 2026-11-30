using System.Collections.Generic;
using UnityEngine;

namespace CityEvolution.Core
{
    public enum EvoL1Style { Radial = 0, Grid = 1 }
    public enum EvoAlleyStyle { Organic = 0, Grid = 1 }
    public enum EvoRoadKind { L2Dirt = 0, L1Dirt = 1, L1Stone = 2 }
    public enum EvoRoadState { Planned = 0, Building = 1, Built = 2 }
    public enum EvoUpgradeState { None = 0, Planned = 1, Building = 2, Done = 3 }
    public enum EvoDensity { Low = 0, Mid = 1, High = 2 }
    public enum EvoViewMode { Normal = 0, Category = 1, LandValue = 2, Plan = 3, Logistics = 4 }
    public enum EvoTool { Observe = 0, RoadDirt = 1, RoadUpgrade = 2, ZoneUrban = 3, ZoneFarmland = 4 }
    public enum EvoZoneKind { ResidentialMixed = 0, ResourceTown = 1, Farmland = 2, Forestry = 3, Quarry = 4 }

    public sealed class EvoNode
    {
        public int Id;
        public float X;
        public float Y;
        public readonly List<int> SegIds = new List<int>();
        public Vector2 Pos => new Vector2(X, Y);
    }

    public sealed class EvoSeg
    {
        public int Id;
        public int A;
        public int B;
        public EvoRoadKind Kind;
        public string RoleTag;
        public float Width;
        public EvoRoadState State = EvoRoadState.Planned;
        public float Progress;
        public EvoUpgradeState UpgradeState = EvoUpgradeState.None;
        public float UpgradeProgress;
        public float Length;
    }

    public sealed class EvoRoadNet
    {
        public readonly List<EvoNode> Nodes = new List<EvoNode>();
        public readonly List<EvoSeg> Segs = new List<EvoSeg>();
        public readonly Dictionary<int, EvoNode> NodeById = new Dictionary<int, EvoNode>();
        public readonly Dictionary<int, EvoSeg> SegById = new Dictionary<int, EvoSeg>();
        public int NextNodeId = 1;
        public int NextSegId = 1;
        public bool Dirty = true;
    }

    public sealed class EvoSpoke
    {
        public float Ang;
        public float Len;
        public bool Active;
    }

    public struct EvoFarmLeaf
    {
        public float X0, Y0, X1, Y1;
        public int Depth;
    }

    public sealed class EvoZone
    {
        public int Id;
        public EvoZoneKind Kind;
        public string Label;
        public readonly List<Vector2> Pts = new List<Vector2>();
        public int Area;
        public bool Confirmed;
        public bool IsDraft;
        public EvoAlleyStyle Style = EvoAlleyStyle.Organic;

        public float Ang;
        public float Cx;
        public float Cy;
        public readonly List<EvoFarmLeaf> Leaves = new List<EvoFarmLeaf>();
        public int NextLeafIdx;
        public bool Migrating;
    }

    public sealed class EvoGranary
    {
        public int Id;
        public int ZoneId;
        public float X;
        public float Y;
        public float W = 14f;
        public float H = 11f;
        public float Stock;
        public bool Built = true;
    }

    public sealed class EvoHouse
    {
        public int Id;
        public float X;
        public float Y;
        public float W;
        public float H;
        public float AngleRad;
        public EvoDensity Density = EvoDensity.Low;
        public float LandValue = 35f;
        public bool NearStoneRoad;
        public int VariantSeed;
    }

    public sealed class EvoShop
    {
        public int Id;
        public float X;
        public float Y;
        public float W;
        public float H;
        public float AngleRad;
        public EvoDensity Density = EvoDensity.Low;
        public float LandValue = 45f;
        public int WorkerCap = 6;
        public bool NearStoneRoad;
        public int VariantSeed;
    }

    public sealed class EvoCraft
    {
        public int Id;
        public string Kind;
        public string Label;
        public Color Tint;
        public float X;
        public float Y;
        public float W = 11f;
        public float H = 9f;
        public int WorkerCap = 8;
    }

    public sealed class EvoFarm
    {
        public int Id;
        public int ClusterId;
        public string Kind;
        public float X;
        public float Y;
        public float W;
        public float H;
        public float BoundR;
        public int AreaM2;
        public readonly List<Vector2> Pts = new List<Vector2>();
        public float FurrowAng;
        public Color FillColor;
        public Color FurrowColor;
        public int WorkerCap = 6;
        public float YieldWeight = 1f;
        public float PlowProgress = 100f;
        public bool Migrating;
        public float HarvestLeft = 100f;
    }

    public sealed class EvoIndustry
    {
        public int Id;
        public string Kind;
        public string Label;
        public float X;
        public float Y;
        public float W;
        public float H;
        public bool Built;
        public float Progress;
        public int WorkerCap;
        public string CargoKind;
    }

    public sealed class EvoCart
    {
        public int Id;
        public int GranaryId;
        public int StationId;
        public string Cargo;
        public bool ToHub = true;
        public float X;
        public float Y;
        public float DirX = 1f;
        public float DirY = 0f;
        public readonly List<Vector2> Path = new List<Vector2>();
        public int PathIdx;
    }

    public sealed class EvoTent
    {
        public int Id;
        public float X;
        public float Y;
    }

    public sealed class EvoWalker
    {
        public int Id;
        public float X;
        public float Y;
        public float Yaw;
        public int HomeIdx;
        public readonly List<Vector2> Path = new List<Vector2>();
        public int PathIdx;
        public float Pause;
        public bool Sleeping;
        public float GaitPhase;
        public float GaitWeight;
    }

    public struct EvoPropScatter
    {
        public float X;
        public float Y;
        public float Size;
        public int Variant;
    }

    public sealed class EvoForest
    {
        public int Id;
        public string Name;
        public float X;
        public float Y;
        public float R;
        public bool Tapped;
        public readonly List<EvoPropScatter> Trees = new List<EvoPropScatter>();
    }

    public sealed class EvoQuarry
    {
        public int Id;
        public string Name;
        public float X;
        public float Y;
        public float R;
        public bool Tapped;
        public readonly List<EvoPropScatter> Rocks = new List<EvoPropScatter>();
    }

    public sealed class EvoPop
    {
        public float Babies;
        public float Adults = 100f;
        public float Elders;
        public float AnnualRate = 0.50f;
        public string StageLabel = "拓荒 +50%/年";
        public int Total => Mathf.RoundToInt(Babies + Adults + Elders);
    }

    public sealed class EvoResources
    {
        public float Food = 140f;
        public float Wood = 90f;
        public float RawStone = 0f;
        public float CutStone = 0f;
        public float Goods = 25f;
    }

    public sealed class EvoRates
    {
        public float FoodNet;
    }

    public sealed class EvoEmployment
    {
        public int Employed;
        public int Unemployed = 100;
        public int Builders;
        public int CommFarmers;
        public int SubFarmers;
        public int CraftWorkers;
        public int Loggers;
        public int Miners;
        public int KilnWorkers;
        public int Commerce;
        public int Logistics;
    }

    public sealed class EvoDemolishFlash
    {
        public float X;
        public float Y;
        public float Ttl;
    }

    public struct EvoSettlementCenter
    {
        public float X;
        public float Y;
        public float R;
        public bool IsMain;
        public string Label;
    }

    public struct EvoProjResult
    {
        public float X;
        public float Y;
        public float D;
    }

    public sealed class EvoNearestSeg
    {
        public EvoSeg Seg;
        public float X;
        public float Y;
        public float D;
        public EvoNode A;
        public EvoNode B;
    }
}
