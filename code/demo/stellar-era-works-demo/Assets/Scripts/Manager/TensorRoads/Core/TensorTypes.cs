using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    public struct Vec2
    {
        public float x;
        public float y;

        public Vec2(float x, float y)
        {
            this.x = x;
            this.y = y;
        }

        public static float Hypot(float dx, float dy) => Mathf.Sqrt(dx * dx + dy * dy);
        public static float Dist(Vec2 a, Vec2 b) => Hypot(b.x - a.x, b.y - a.y);
        public static Vec2 operator +(Vec2 a, Vec2 b) => new Vec2(a.x + b.x, a.y + b.y);
        public static Vec2 operator -(Vec2 a, Vec2 b) => new Vec2(a.x - b.x, a.y - b.y);
        public static Vec2 operator *(Vec2 a, float s) => new Vec2(a.x * s, a.y * s);
    }

    public sealed class RoadPoint
    {
        public float x;
        public float y;
        public float z;
        public float birthT;
        public string state;
        public string elev;
        public bool pruned;

        public RoadPoint(float x, float y, float birthT = 99f, string state = "planned", float z = 0f, string elev = "surface")
        {
            this.x = x;
            this.y = y;
            this.z = z;
            this.birthT = birthT;
            this.state = state;
            this.elev = elev;
        }

        public RoadPoint Clone()
        {
            return new RoadPoint(x, y, birthT, state, z, elev) { pruned = pruned };
        }
    }

    public sealed class RoadPortal
    {
        public float x;
        public float y;
        public float dx;
        public float dy;
        public bool outside;
        public string label;
    }

    public sealed class RoadLine
    {
        public int id;
        public string tier; // "major" | "arterial" | "minor"
        public bool isMajor;
        public bool isStarter;
        public float priority;
        public List<RoadPoint> pts = new List<RoadPoint>();
        public List<RoadPortal> portals;
        public bool isPlayerRoad;
        public bool hRegistered;
        public object spawnedTip;
    }

    public sealed class PlannedSegment
    {
        public RoadLine road;
        public RoadPoint a;
        public RoadPoint b;
        public string tier;
        public string state; // "planned" | "built" | "cancelled"
        public bool bldDone;
        public bool hitCross;
        public int plannedMonth;
        // v9.12 WaveScore 缓存：避免每月对同一待建段重复计算 Fbm2D + Exp + DistToSegment
        public float cachedWaveScore;
        public int cachedWaveVer = -1;
    }

    public sealed class ArchivedRoad
    {
        public string id;
        public string tier;
        public List<RoadPoint> pts = new List<RoadPoint>();
        public string eraTag;
        public bool insideWall;
        public bool preservedHistoric;
        public bool upgraded;
        public int upgradePriority;
    }

    public sealed class TradeRoad
    {
        public float birthT;
        public List<RoadPoint> pts = new List<RoadPoint>();
        public int hubIdx;
        public string kind; // "resource" | "farm"
        public string state; // "planned" | "built"
        public int plannedMonth;
        public int builtIdx;
        public bool villageActivated;
    }

    public sealed class FarmlandLane
    {
        public List<RoadPoint> pts = new List<RoadPoint>();
        public string kind; // "explore" | "enclosure"
        public string state; // "planned" | "built"
        public int plannedMonth;
        public int builtIdx;
    }

    public sealed class MedievalGate
    {
        public int edgeIdx;
        public int hubIdx;
        public float x;
        public float y;
        public float tx;
        public float ty;
        public float nx;
        public float ny;
        public float gateWidth = 42f;
    }

    public sealed class MedievalWall
    {
        public float birthT;
        public List<Vec2> verts = new List<Vec2>();
        public List<Vec2> innerPoly;
        public List<Vec2> outerPoly;
        public float avgRadius;
        public List<MedievalGate> gates = new List<MedievalGate>();
        public int builtSides;
        public bool[] preservedSides;
        public bool[] destroyedSides;
    }

    public sealed class HubInfo
    {
        public float x;
        public float y;
        public float radius;
        public float weight = 1f;
        public string role = "main";
        public string era;
        public string label = "";
        public float startT;
        public string color = "#8f6b56";
        public string accent = "#d99b66";
    }

    public sealed class SubcenterInfo
    {
        public float x;
        public float y;
        public int level = 2; // 1 = 一级中心, 2 = 二级中心
        public string parentId;
        public bool hasParent;
        public float parentX;
        public float parentY;
        public string label = "";
        public float weight = 0.65f;
    }

    public sealed class CorridorTarget
    {
        public float x;
        public float y;
        public float weight;
        public int hubIdx;
        public bool activatedHub;
    }

    public sealed class RepulsionZone
    {
        public float x;
        public float y;
        public float r;
        public float strength;
    }

    public sealed class WorldBounds
    {
        public float halfW = 7500f;
        public float halfH = 7500f;

        public WorldBounds() { }
        public WorldBounds(float hw, float hh) { halfW = hw; halfH = hh; }
        public WorldBounds Clone() => new WorldBounds(halfW, halfH);
    }

    public sealed class RoadParams
    {
        public float majorSep = 175f;
        public float arterialSep = 92f;
        public float minorSep = 50f;
        public bool skipMainHubSeed;

        public RoadParams() { }
        public RoadParams(float major, float art, float minor)
        {
            majorSep = major;
            arterialSep = art;
            minorSep = minor;
        }

        public RoadParams Clone() => new RoadParams(majorSep, arterialSep, minorSep) { skipMainHubSeed = skipMainHubSeed };
    }

    public sealed class MorphParams
    {
        public float mainRadiusScale = 1.04f;
        public float mainFalloff = 1.28f;
        public float satRadiusScale = 0.85f;
        public float satFalloff = 1.40f;
        public float funnelStrength = 0.30f;
        public float funnelNearW = 640f;
        public float funnelFarW = 320f;
        public float funnelDirBias = 0.11f;
        public float barrenPenalty = 0.10f;
        public float majorMinD = 0.22f;
        public float arterialMinD = 0.45f;
        public float minorMinD = 0.66f;
        public float sparse3xScale = 2.6f;
        public float sparse4xScale = 3.6f;
        public float tierLagArt = 0.095f;
        public float tierLagMinor = 0.195f;
        public int subcenterMax = 3;
        public int resourceCountOverride = 0;

        public void ResetDefaults()
        {
            mainRadiusScale = 1.04f;
            mainFalloff = 1.28f;
            satRadiusScale = 0.85f;
            satFalloff = 1.40f;
            funnelStrength = 0.30f;
            funnelNearW = 640f;
            funnelFarW = 320f;
            funnelDirBias = 0.11f;
            barrenPenalty = 0.10f;
            majorMinD = 0.22f;
            arterialMinD = 0.45f;
            minorMinD = 0.66f;
            sparse3xScale = 2.6f;
            sparse4xScale = 3.6f;
            tierLagArt = 0.095f;
            tierLagMinor = 0.195f;
            subcenterMax = 3;
            resourceCountOverride = 0;
        }

        public void CopyFrom(MorphParams other)
        {
            if (other == null) return;
            mainRadiusScale = other.mainRadiusScale;
            mainFalloff = other.mainFalloff;
            satRadiusScale = other.satRadiusScale;
            satFalloff = other.satFalloff;
            funnelStrength = other.funnelStrength;
            funnelNearW = other.funnelNearW;
            funnelFarW = other.funnelFarW;
            funnelDirBias = other.funnelDirBias;
            barrenPenalty = other.barrenPenalty;
            majorMinD = other.majorMinD;
            arterialMinD = other.arterialMinD;
            minorMinD = other.minorMinD;
            sparse3xScale = other.sparse3xScale;
            sparse4xScale = other.sparse4xScale;
            tierLagArt = other.tierLagArt;
            tierLagMinor = other.tierLagMinor;
            subcenterMax = other.subcenterMax;
            resourceCountOverride = other.resourceCountOverride;
        }
    }

    public sealed class EraParams
    {
        public int eraTransitionMonth = 30;
        public float historicPreserveRatio = 0.65f;
        public float wallRetention = 0.55f;
        public float coreUpgradeRate = 1.0f;
        public string outerSuburbMode = "inherit_arterial"; // "inherit_arterial" | "clear_regrid"
    }

    public sealed class RandConfig
    {
        public bool devBias = true;
        public bool districtStyle = true;
        public bool aspectRatio = true;
        public bool stepJitter = true;
        public bool sectorWave = true;
        public bool townOrder = true;
        public bool subcenterPersona = true;
        public bool highwayStyle = true;

        public bool AnyEnabled()
        {
            return devBias || districtStyle || aspectRatio || stepJitter ||
                   sectorWave || townOrder || subcenterPersona || highwayStyle;
        }

        public void SetAll(bool v)
        {
            devBias = districtStyle = aspectRatio = stepJitter =
            sectorWave = townOrder = subcenterPersona = highwayStyle = v;
        }
    }

    public sealed class HighwayParams
    {
        public float coreDemolitionCost = 2.6f;
        public float corridorReuseDiscount = 0.24f;
        public int maxCorridors = 13;
        public float bypassReliefWeight = 1.45f;
        public float icMinSpacing = 850f;
        public float turnRadiusSmooth = 300f;
        public float viaductDensityTh = 0.24f;
        public float tunnelDensityTh = 0.72f;
        public float ringDetourThreshold = 2.2f;

        public void ResetDefaults()
        {
            coreDemolitionCost = 2.6f;
            corridorReuseDiscount = 0.24f;
            maxCorridors = 13;
            bypassReliefWeight = 1.45f;
            icMinSpacing = 850f;
            turnRadiusSmooth = 300f;
            viaductDensityTh = 0.24f;
            tunnelDensityTh = 0.72f;
            ringDetourThreshold = 2.2f;
        }

        public HighwayParams Clone()
        {
            return new HighwayParams
            {
                coreDemolitionCost = coreDemolitionCost,
                corridorReuseDiscount = corridorReuseDiscount,
                maxCorridors = maxCorridors,
                bypassReliefWeight = bypassReliefWeight,
                icMinSpacing = icMinSpacing,
                turnRadiusSmooth = turnRadiusSmooth,
                viaductDensityTh = viaductDensityTh,
                tunnelDensityTh = tunnelDensityTh,
                ringDetourThreshold = ringDetourThreshold,
            };
        }
    }

    public sealed class OuterGridSpec
    {
        public float x;
        public float y;
        public float radius;
        public float decay;
        public float deg;
    }

    public sealed class ModernExpansionPlan
    {
        public List<OuterGridSpec> outerGrids = new List<OuterGridSpec>();
        public float historicQuarterAngle;
        public float modernNoise = 0.12f;
        public RoadParams modernRoadParams;
        public MorphParams modernMorphParams;
    }

    public sealed class ReplanBox
    {
        public float minX, minY, maxX, maxY;
        public int createdMonth;
    }

    public sealed class SimStats
    {
        public int builtSegs;
        public int plannedSegs;
        public int highways;
        public int jct3Way;
        public int jct4Way;
        public int serviceICs;
        public int elevatedPct;
        public int tunnelPct;
        public int tradeRoads;
        public int diameterM = 200;
        public string stageLabel = "阶段 I · 十字路口起步";
    }
}
