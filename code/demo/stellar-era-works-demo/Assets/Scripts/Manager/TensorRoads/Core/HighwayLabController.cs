using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 planning/highway_lab.js：
    /// 解耦式 15km 高速路实验室沙盒（古城禁穿区 + 3可拖拽副中心 + 5可拖拽卫星镇 + 代价场热力 + 工程弯角审计）。
    /// </summary>
    public sealed class HighwayLabController
    {
        public sealed class LabSimAdapter : IHighwaySimContext
        {
            public TensorField Field { get; set; }
            public bool IsMedieval => false;
            public bool IsEraEvolution => true;
            public float HistoricCoreRadius => 560f;
            public MedievalWall MedievalWall { get; set; }
            public List<SubcenterInfo> Subcenters { get; } = new List<SubcenterInfo>();
            public List<RoadLine> TimedRoads { get; } = new List<RoadLine>();
            public HashSet<int> ActivatedHubIndices { get; } = new HashSet<int>();
            public float[] IncRoadCount => null;
            public float[] IncMajorCount => null;
            public int IncGridDim => 0;

            public List<HighwayNetwork.HighwayEdge> timedHighways = new List<HighwayNetwork.HighwayEdge>();
            public List<HighwayNetwork.HighwayNode> timedInterchanges = new List<HighwayNetwork.HighwayNode>();
            public List<HighwayNetwork.ServiceIC> timedServiceICs = new List<HighwayNetwork.ServiceIC>();
            public List<HighwayNetwork.PlannedHighwayCorridor> plannedHighways = new List<HighwayNetwork.PlannedHighwayCorridor>();
        }

        public struct EngineeringAudit
        {
            public float totalKm;
            public int edges;
            public int blueprints;
            public int jct3;
            public int jct4;
            public int ics;
            public int elevPct;
            public int tunPct;
            public float minDeg;
            public int sharpCount;
        }

        public sealed class DragHandleRef
        {
            public SubcenterInfo sub;
            public HubInfo hub;

            public float X { get => sub != null ? sub.x : hub.x; set { if (sub != null) sub.x = value; else hub.x = value; } }
            public float Y { get => sub != null ? sub.y : hub.y; set { if (sub != null) sub.y = value; else hub.y = value; } }
        }

        public readonly TensorField field;
        public HighwayNetwork net;
        public bool active;
        public bool showCostHeatmap;
        public LabSimAdapter simAdapter;
        public EngineeringAudit audit;

        public HighwayLabController(TensorField field)
        {
            this.field = field;
            net = field.highwayNet;
            audit = new EngineeringAudit { minDeg = 180f };
        }

        public void InitScenario(int seed)
        {
            var rng = TensorNoise.Mulberry32(seed * 313 + 17);
            field.terrain?.Clear();
            field.playerPlan?.Clear();
            field.isMedieval = false;
            net = field.highwayNet;
            net.Clear();

            var wallVerts = new List<Vec2>(9);
            const int sides = 9;
            for (int i = 0; i < sides; i++)
            {
                float a = ((float)i / sides) * Mathf.PI * 2f + 0.2f;
                float r = 460f + Mathf.Cos(a * 2f + 0.5f) * 95f + (rng() - 0.5f) * 65f;
                wallVerts.Add(new Vec2(Mathf.Round(Mathf.Cos(a) * r), Mathf.Round(Mathf.Sin(a) * r)));
            }

            var adapter = new LabSimAdapter
            {
                Field = field,
                MedievalWall = new MedievalWall { verts = wallVerts, builtSides = wallVerts.Count },
            };

            string[] subLabels = { "商业副中心", "科技副中心", "枢纽副中心" };
            for (int i = 0; i < 3; i++)
            {
                float a = ((float)i / 3f) * Mathf.PI * 2f + 0.45f + (rng() - 0.5f) * 0.45f;
                float r = 1950f + rng() * 680f;
                adapter.Subcenters.Add(new SubcenterInfo
                {
                    x = Mathf.Round(Mathf.Cos(a) * r),
                    y = Mathf.Round(Mathf.Sin(a) * r),
                    level = 2,
                    label = subLabels[i],
                    weight = 0.65f,
                });
            }

            string[] townNames = { "矿业小镇", "林业小镇", "石油小镇", "物流枢纽镇", "重工冶炼镇" };
            field.hubs.Clear();
            field.hubs.Add(new HubInfo { x = 0f, y = 0f, radius = 1950f, weight = 1.0f, role = "main", era = "main", label = "古城核心禁穿区" });
            adapter.ActivatedHubIndices.Add(0);
            for (int i = 0; i < 5; i++)
            {
                float a = ((float)i / 5f) * Mathf.PI * 2f - Mathf.PI + (rng() - 0.5f) * 0.45f;
                float r = 4250f + rng() * 1150f;
                field.hubs.Add(new HubInfo
                {
                    x = Mathf.Round(Mathf.Cos(a) * r),
                    y = Mathf.Round(Mathf.Sin(a) * r),
                    radius = 820f, weight = 0.92f, role = "mining", era = "modern_far", label = townNames[i],
                });
                adapter.ActivatedHubIndices.Add(i + 1);
            }

            int rid = 1;
            for (int gx = -2600; gx <= 2600; gx += 320)
            {
                var pts = new List<RoadPoint>();
                for (int gy = -2600; gy <= 2600; gy += 220)
                    if (Vec2.Hypot(gx, gy) < 2850f) pts.Add(new RoadPoint(gx, gy, 0f, "built"));
                if (pts.Count >= 2)
                    adapter.TimedRoads.Add(new RoadLine { id = rid++, tier = Mathf.Abs(gx) % 640 == 0 ? "major" : "arterial", pts = pts });
            }
            for (int gy = -2600; gy <= 2600; gy += 320)
            {
                var pts = new List<RoadPoint>();
                for (int gx = -2600; gx <= 2600; gx += 220)
                    if (Vec2.Hypot(gx, gy) < 2850f) pts.Add(new RoadPoint(gx, gy, 0f, "built"));
                if (pts.Count >= 2)
                    adapter.TimedRoads.Add(new RoadLine { id = rid++, tier = Mathf.Abs(gy) % 640 == 0 ? "major" : "arterial", pts = pts });
            }

            simAdapter = adapter;
            SyncAdapter();
        }

        public void SyncAdapter()
        {
            if (simAdapter == null) return;
            simAdapter.timedHighways = new List<HighwayNetwork.HighwayEdge>(net.edges);
            simAdapter.timedInterchanges = net.GetInterchanges();
            simAdapter.timedServiceICs = net.GetServiceICs();
            simAdapter.plannedHighways = new List<HighwayNetwork.PlannedHighwayCorridor>(net.plannedCorridors.Count);
            for (int i = 0; i < net.plannedCorridors.Count; i++)
            {
                var bp = net.plannedCorridors[i];
                int start = Mathf.Clamp(bp.builtIdx, 0, Mathf.Max(0, bp.pts.Count - 1));
                simAdapter.plannedHighways.Add(new HighwayNetwork.PlannedHighwayCorridor
                {
                    id = bp.id, kind = bp.kind, purpose = bp.purpose, state = bp.state,
                    pts = bp.pts.GetRange(start, bp.pts.Count - start),
                });
            }
            RunEngineeringAudit();
        }

        public bool StepPlanOne()
        {
            if (simAdapter == null) return false;
            bool ok = net.PlanNextCorridor(simAdapter);
            SyncAdapter();
            return ok;
        }

        public bool CommitBlueprints()
        {
            if (simAdapter == null) return false;
            bool ok = net.AdvanceBlueprints(simAdapter, 1.0f);
            SyncAdapter();
            return ok;
        }

        public void RunFullHighwayNetwork()
        {
            if (simAdapter == null) return;
            net.Clear();
            for (int i = 0; i < 16; i++)
            {
                bool planned = net.PlanNextCorridor(simAdapter);
                if (net.plannedCorridors.Count > 0)
                    net.AdvanceBlueprints(simAdapter, 1.0f);
                else if (!planned) break;
            }
            SyncAdapter();
        }

        public void ClearHighways()
        {
            net.Clear();
            SyncAdapter();
        }

        void RunEngineeringAudit()
        {
            float minDeg = 180f;
            int sharpCount = 0;
            for (int ei = 0; ei < net.edges.Count; ei++)
            {
                var pts = net.edges[ei].pts;
                for (int i = 1; i < pts.Count - 1; i++)
                {
                    var a = pts[i - 1]; var b = pts[i]; var c = pts[i + 1];
                    float v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
                    float l1 = Vec2.Hypot(v1x, v1y), l2 = Vec2.Hypot(v2x, v2y);
                    if (l1 < 5f || l2 < 5f) continue;
                    float deg = Mathf.Acos(Mathf.Clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1f, 1f)) * Mathf.Rad2Deg;
                    if (deg < minDeg) minDeg = deg;
                    if (deg < 115f) sharpCount++;
                }
            }
            var ds = net.demandStats;
            audit = new EngineeringAudit
            {
                totalKm = ds.totalKm,
                edges = net.edges.Count,
                blueprints = net.plannedCorridors.Count,
                jct3 = ds.jct3Way,
                jct4 = ds.jct4Way,
                ics = ds.serviceICs,
                elevPct = ds.elevatedPct,
                tunPct = ds.tunnelPct,
                minDeg = net.edges.Count > 0 ? Mathf.Round(minDeg * 10f) / 10f : 180f,
                sharpCount = sharpCount,
            };
        }

        public DragHandleRef PickDraggableNode(float wx, float wy, float tol = 260f)
        {
            if (simAdapter == null) return null;
            for (int i = 0; i < simAdapter.Subcenters.Count; i++)
            {
                var sc = simAdapter.Subcenters[i];
                if (Vec2.Hypot(sc.x - wx, sc.y - wy) < tol) return new DragHandleRef { sub = sc };
            }
            for (int i = 1; i < field.hubs.Count; i++)
            {
                var h = field.hubs[i];
                if (Vec2.Hypot(h.x - wx, h.y - wy) < tol) return new DragHandleRef { hub = h };
            }
            return null;
        }
    }
}
