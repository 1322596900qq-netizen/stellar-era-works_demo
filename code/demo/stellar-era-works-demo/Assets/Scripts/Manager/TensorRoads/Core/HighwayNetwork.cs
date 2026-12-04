using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 供 HighwayNetwork 读取城市状态的标准解耦上下文接口（PureRoadGrowthSim 与 HighwayLabController 共用）。
    /// </summary>
    public interface IHighwaySimContext
    {
        TensorField Field { get; }
        bool IsMedieval { get; }
        bool IsEraEvolution { get; }
        float HistoricCoreRadius { get; }
        MedievalWall MedievalWall { get; }
        List<SubcenterInfo> Subcenters { get; }
        List<RoadLine> TimedRoads { get; }
        HashSet<int> ActivatedHubIndices { get; }
        float[] IncRoadCount { get; }
        float[] IncMajorCount { get; }
        int IncGridDim { get; }
    }

    /// <summary>
    /// 1:1 移植 roads/highway_network.js：
    /// 真实交通需求与 2D 拆迁代价场驱动的高速公路、C1 三次 Hermite 样条、高架/隧道分级、3/4向 JCT 立交、菱形 IC 与灾后绕坑改线引擎。
    /// </summary>
    public sealed class HighwayNetwork
    {
        public sealed class HighwayArm
        {
            public HighwayEdge edge;
            public bool fromStart;
            public float angle;
        }

        public sealed class HighwayNode
        {
            public string id;
            public float x;
            public float y;
            public string role;
            public int degree;
            public bool isInterchange;
            public string jctType = "none"; // "none" | "3way" | "4way" | "multi"
            public List<HighwayArm> arms = new List<HighwayArm>();
            public List<List<RoadPoint>> ramps = new List<List<RoadPoint>>();
            public float exclusionRadius;
        }

        public sealed class HighwayEdge
        {
            public string id;
            public string fromId;
            public string toId;
            public string kind;
            public int order;
            public string purpose;
            public float flow;
            public float birthT;
            public bool locked = true;
            public string inProgressBpId;
            public List<RoadPoint> pts = new List<RoadPoint>();
        }

        public sealed class PlannedHighwayCorridor
        {
            public string id;
            public string kind;
            public string purpose;
            public float flow;
            public List<RoadPoint> pts = new List<RoadPoint>();
            public int builtIdx;
            public string state = "planned"; // "planned" | "building" | "completed"
        }

        public sealed class ServiceIC
        {
            public string id;
            public float x;
            public float y;
            public float hwAngle;
            public float roadAngle;
            public string kind; // "diamond" | "gateway"
            public string label;
        }

        public sealed class DemandNode
        {
            public string id;
            public float x;
            public float y;
            public float pop;
            public float jobs;
            public string kind; // "cbd" | "sub" | "cluster" | "town"
            public string label;
        }

        public sealed class DemandStats
        {
            public float totalKm;
            public int corridorsBuilt;
            public int jct3Way;
            public int jct4Way;
            public int serviceICs;
            public int elevatedPct;
            public int tunnelPct;
        }

        public sealed class CostGrid
        {
            public float cellSize;
            public float halfSpan;
            public int dim;
            public float[] densityNorm;
            public float[] cellCost;
            public byte[] hwMask;
            public float[] majorCount;
            public byte[] blocked;
            public BayTerrainField bayField;

            public void ToCell(float wx, float wy, out int gx, out int gy, out int idx)
            {
                gx = Mathf.Clamp(Mathf.FloorToInt((wx + halfSpan) / cellSize), 0, dim - 1);
                gy = Mathf.Clamp(Mathf.FloorToInt((wy + halfSpan) / cellSize), 0, dim - 1);
                idx = gy * dim + gx;
            }

            public Vec2 ToWorld(int gx, int gy)
            {
                return new Vec2(-halfSpan + (gx + 0.5f) * cellSize, -halfSpan + (gy + 0.5f) * cellSize);
            }
        }

        public struct DestroyResult
        {
            public int removedEdges;
            public List<(Vec2 a, Vec2 b)> severedPairs;
        }

        public struct RerouteResult
        {
            public bool ok;
            public string reason;
            public int lengthM;
        }

        struct HeapItem
        {
            public int idx;
            public int gx;
            public int gy;
            public float f;
        }

        sealed class MinHeap
        {
            readonly List<HeapItem> _a = new List<HeapItem>(256);
            public int Count => _a.Count;
            public void Clear() => _a.Clear();

            public void Push(HeapItem item)
            {
                _a.Add(item);
                int i = _a.Count - 1;
                while (i > 0)
                {
                    int p = (i - 1) >> 1;
                    if (_a[p].f <= _a[i].f) break;
                    var t = _a[p]; _a[p] = _a[i]; _a[i] = t;
                    i = p;
                }
            }

            public HeapItem Pop()
            {
                var top = _a[0];
                int lastIdx = _a.Count - 1;
                var last = _a[lastIdx];
                _a.RemoveAt(lastIdx);
                if (_a.Count > 0)
                {
                    _a[0] = last;
                    int i = 0, n = _a.Count;
                    while (true)
                    {
                        int l = i * 2 + 1, r = l + 1, s = i;
                        if (l < n && _a[l].f < _a[s].f) s = l;
                        if (r < n && _a[r].f < _a[s].f) s = r;
                        if (s == i) break;
                        var t = _a[i]; _a[i] = _a[s]; _a[s] = t;
                        i = s;
                    }
                }
                return top;
            }
        }

        public List<HighwayNode> nodes = new List<HighwayNode>();
        public List<HighwayEdge> edges = new List<HighwayEdge>();
        public int edgesVersion;
        public List<PlannedHighwayCorridor> plannedCorridors = new List<PlannedHighwayCorridor>();
        public List<ServiceIC> serviceICs = new List<ServiceIC>();
        public List<DemandNode> demandNodes = new List<DemandNode>();
        public HighwayParams hwParams = new HighwayParams();
        public DemandStats demandStats = new DemandStats();
        public int corridorSeq;

        readonly HashSet<string> _builtPairKeys = new HashSet<string>();
        TerrainManager _activeTerrainRef;
        List<SubcenterInfo> _activeSubcentersRef;

        // v9.12 零分配持久缓冲池（CostGrid + A* + 静态地形缓存）
        CostGrid _costPool;
        float[] _roadCountPool;
        float[] _astarGScore;
        int[] _astarParent;
        sbyte[] _astarCameDir;
        byte[] _astarClosed;
        readonly MinHeap _astarHeap = new MinHeap();
        byte[] _staticTerrBlocked;
        float[] _staticTerrCost;
        int _staticTerrKey0 = int.MinValue, _staticTerrKey1 = int.MinValue;

        public void Clear()
        {
            nodes.Clear();
            edges.Clear();
            edgesVersion++;
            plannedCorridors.Clear();
            serviceICs.Clear();
            demandNodes.Clear();
            _builtPairKeys.Clear();
            corridorSeq = 0;
            demandStats = new DemandStats();
        }

        static List<RoadPoint> CubicBezier3(RoadPoint p0, RoadPoint p1, RoadPoint p2, RoadPoint p3, int steps)
        {
            var pts = new List<RoadPoint>(steps + 1);
            for (int i = 0; i <= steps; i++)
            {
                float t = (float)i / steps, u = 1f - t;
                float uu = u * u, tt = t * t;
                pts.Add(new RoadPoint(
                    uu * u * p0.x + 3f * uu * t * p1.x + 3f * u * tt * p2.x + tt * t * p3.x,
                    uu * u * p0.y + 3f * uu * t * p1.y + 3f * u * tt * p2.y + tt * t * p3.y,
                    0f, "built",
                    uu * u * p0.z + 3f * uu * t * p1.z + 3f * u * tt * p2.z + tt * t * p3.z));
            }
            return pts;
        }

        static TensorPolyClip.SegHitResult SegIntersectHw(RoadPoint a, RoadPoint b, RoadPoint c, RoadPoint d)
        {
            return TensorPolyClip.SegIntersect(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y, 0.015f, 0.985f, 0.015f, 0.985f);
        }

        static List<RoadPoint> DouglasPeucker(List<RoadPoint> pts, float eps)
        {
            if (pts.Count <= 2) return new List<RoadPoint>(pts);
            float maxD = 0f;
            int idx = 0;
            var a = pts[0];
            var b = pts[pts.Count - 1];
            for (int i = 1; i < pts.Count - 1; i++)
            {
                float d = TensorPolyClip.DistToSegment(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y).dist;
                if (d > maxD) { maxD = d; idx = i; }
            }
            if (maxD > eps)
            {
                var left = DouglasPeucker(pts.GetRange(0, idx + 1), eps);
                var right = DouglasPeucker(pts.GetRange(idx, pts.Count - idx), eps);
                left.RemoveAt(left.Count - 1);
                left.AddRange(right);
                return left;
            }
            return new List<RoadPoint> { a, b };
        }

        static List<RoadPoint> FilletPolyline(List<RoadPoint> pts, float radius)
        {
            if (pts == null || pts.Count <= 2) return pts != null ? new List<RoadPoint>(pts) : new List<RoadPoint>();
            var ctrl = new List<Vec2> { new Vec2(pts[0].x, pts[0].y) };
            for (int i = 1; i < pts.Count - 1; i++)
            {
                var prev = ctrl[ctrl.Count - 1];
                if (Vec2.Hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 240f)
                    ctrl.Add(new Vec2(pts[i].x, pts[i].y));
            }
            var last = pts[pts.Count - 1];
            if (ctrl.Count > 1 && Vec2.Hypot(last.x - ctrl[ctrl.Count - 1].x, last.y - ctrl[ctrl.Count - 1].y) < 180f)
                ctrl[ctrl.Count - 1] = new Vec2(last.x, last.y);
            else
                ctrl.Add(new Vec2(last.x, last.y));

            if (ctrl.Count <= 2)
            {
                var r0 = new List<RoadPoint>(ctrl.Count);
                for (int i = 0; i < ctrl.Count; i++) r0.Add(new RoadPoint(ctrl[i].x, ctrl[i].y, 0f, "built"));
                return r0;
            }

            for (int iter = 0; iter < 6; iter++)
            {
                bool relaxed = false;
                for (int i = 1; i < ctrl.Count - 1; i++)
                {
                    Vec2 a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
                    float v1x = a.x - b.x, v1y = a.y - b.y;
                    float v2x = c.x - b.x, v2y = c.y - b.y;
                    float l1 = Vec2.Hypot(v1x, v1y); if (l1 < 1e-4f) l1 = 1f;
                    float l2 = Vec2.Hypot(v2x, v2y); if (l2 < 1e-4f) l2 = 1f;
                    float dot = Mathf.Clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1f, 1f);
                    float angDeg = Mathf.Acos(dot) * Mathf.Rad2Deg;
                    if (angDeg < 122f)
                    {
                        float pull = angDeg < 85f ? 0.52f : 0.34f;
                        float mx = (a.x + c.x) * 0.5f, my = (a.y + c.y) * 0.5f;
                        ctrl[i] = new Vec2(b.x + (mx - b.x) * pull, b.y + (my - b.y) * pull);
                        relaxed = true;
                    }
                }
                if (!relaxed) break;
            }

            float effR = Mathf.Max(240f, radius > 0f ? radius : 320f);
            var outPts = new List<RoadPoint> { new RoadPoint(ctrl[0].x, ctrl[0].y, 0f, "built") };
            for (int i = 1; i < ctrl.Count - 1; i++)
            {
                Vec2 prev = ctrl[i - 1], curr = ctrl[i], next = ctrl[i + 1];
                float v1x = prev.x - curr.x, v1y = prev.y - curr.y;
                float v2x = next.x - curr.x, v2y = next.y - curr.y;
                float l1 = Vec2.Hypot(v1x, v1y); if (l1 < 1e-4f) l1 = 1f;
                float l2 = Vec2.Hypot(v2x, v2y); if (l2 < 1e-4f) l2 = 1f;
                float u1x = v1x / l1, u1y = v1y / l1;
                float u2x = v2x / l2, u2y = v2y / l2;
                float dot = Mathf.Clamp(u1x * u2x + u1y * u2y, -1f, 1f);
                if (dot < -0.97f)
                {
                    outPts.Add(new RoadPoint(curr.x, curr.y, 0f, "built"));
                    continue;
                }
                float cut = Mathf.Min(effR, Mathf.Min(l1 * 0.44f, l2 * 0.44f));
                Vec2 pA = new Vec2(curr.x + u1x * cut, curr.y + u1y * cut);
                Vec2 pB = new Vec2(curr.x + u2x * cut, curr.y + u2y * cut);
                const int steps = 8;
                for (int st = 0; st <= steps; st++)
                {
                    float t = (float)st / steps, u = 1f - t;
                    outPts.Add(new RoadPoint(
                        u * u * pA.x + 2f * u * t * curr.x + t * t * pB.x,
                        u * u * pA.y + 2f * u * t * curr.y + t * t * pB.y,
                        0f, "built"));
                }
            }
            var endC = ctrl[ctrl.Count - 1];
            outPts.Add(new RoadPoint(endC.x, endC.y, 0f, "built"));
            return outPts;
        }

        static List<RoadPoint> ResamplePolyline(List<RoadPoint> pts, float stepDist = 110f)
        {
            if (pts == null || pts.Count < 2) return pts ?? new List<RoadPoint>();
            var outPts = new List<RoadPoint> { new RoadPoint(pts[0].x, pts[0].y, 0f, "built", 0f, "surface") };
            float acc = 0f;
            for (int i = 1; i < pts.Count; i++)
            {
                var a = pts[i - 1]; var b = pts[i];
                float segLen = Vec2.Hypot(b.x - a.x, b.y - a.y);
                if (segLen < 1f) continue;
                float d = stepDist - acc;
                while (d <= segLen)
                {
                    float t = d / segLen;
                    outPts.Add(new RoadPoint(Mathf.Lerp(a.x, b.x, t), Mathf.Lerp(a.y, b.y, t), 0f, "built", 0f, "surface"));
                    d += stepDist;
                }
                acc = segLen - (d - stepDist);
            }
            var last = pts[pts.Count - 1];
            var tail = outPts[outPts.Count - 1];
            if (Vec2.Hypot(last.x - tail.x, last.y - tail.y) > 25f)
                outPts.Add(new RoadPoint(last.x, last.y, 0f, "built", 0f, "surface"));
            return outPts;
        }

        public static float PolylineLength(IList<RoadPoint> pts)
        {
            if (pts == null || pts.Count < 2) return 0f;
            float s = 0f;
            for (int i = 0; i < pts.Count - 1; i++)
                s += Vec2.Hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
            return s;
        }

        public HighwayNode AddNode(string id, float x, float y, string role = "junction")
        {
            for (int i = 0; i < nodes.Count; i++)
            {
                if (Vec2.Hypot(nodes[i].x - x, nodes[i].y - y) < 165f) return nodes[i];
            }
            var node = new HighwayNode
            {
                id = string.IsNullOrEmpty(id) ? ("hn_" + nodes.Count) : id,
                x = x, y = y, role = role,
            };
            nodes.Add(node);
            return node;
        }

        List<RoadPoint> ShapeBlueprintWithTangents(List<RoadPoint> rawPts, HighwayParams p)
        {
            if (rawPts == null || rawPts.Count < 2) return rawPts ?? new List<RoadPoint>();
            var simp = DouglasPeucker(rawPts, 210f);
            var ctrl = new List<Vec2> { new Vec2(simp[0].x, simp[0].y) };
            float minCtrlGap = Mathf.Max(520f, (p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 320f) * 1.9f);
            var simpLast = simp[simp.Count - 1];
            for (int i = 1; i < simp.Count - 1; i++)
            {
                var prev = ctrl[ctrl.Count - 1];
                float distPrev = Vec2.Hypot(simp[i].x - prev.x, simp[i].y - prev.y);
                float distEnd = Vec2.Hypot(simpLast.x - simp[i].x, simpLast.y - simp[i].y);
                if (distPrev >= minCtrlGap && distEnd >= minCtrlGap * 0.75f)
                    ctrl.Add(new Vec2(simp[i].x, simp[i].y));
            }
            ctrl.Add(new Vec2(simpLast.x, simpLast.y));

            for (int it = 0; it < 4; it++)
            {
                for (int i = 1; i < ctrl.Count - 1; i++)
                {
                    Vec2 a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
                    float v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
                    float l1 = Vec2.Hypot(v1x, v1y); if (l1 < 1e-4f) l1 = 1f;
                    float l2 = Vec2.Hypot(v2x, v2y); if (l2 < 1e-4f) l2 = 1f;
                    float deg = Mathf.Acos(Mathf.Clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1f, 1f)) * Mathf.Rad2Deg;
                    if (deg < 115f)
                        ctrl[i] = new Vec2(b.x * 0.6f + (a.x + c.x) * 0.2f, b.y * 0.6f + (a.y + c.y) * 0.2f);
                }
            }

            var degMap = new Dictionary<string, int>();
            for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i];
                degMap[e.fromId] = (degMap.TryGetValue(e.fromId, out int d1) ? d1 : 0) + 1;
                degMap[e.toId] = (degMap.TryGetValue(e.toId, out int d2) ? d2 : 0) + 1;
            }

            bool FindConn(Vec2 pt, out bool isCollinearEnd, out float connAngle)
            {
                isCollinearEnd = false;
                connAngle = 0f;
                for (int i = 0; i < edges.Count; i++)
                {
                    var e = edges[i];
                    if (e.pts == null || e.pts.Count < 2) continue;
                    var p0 = e.pts[0]; var p1 = e.pts[1];
                    var pn = e.pts[e.pts.Count - 1]; var pn1 = e.pts[e.pts.Count - 2];
                    if ((degMap.TryGetValue(e.fromId, out int df) ? df : 0) == 1 && Vec2.Hypot(pt.x - p0.x, pt.y - p0.y) < 190f)
                    {
                        isCollinearEnd = true;
                        connAngle = Mathf.Atan2(p0.y - p1.y, p0.x - p1.x);
                        return true;
                    }
                    if ((degMap.TryGetValue(e.toId, out int dt) ? dt : 0) == 1 && Vec2.Hypot(pt.x - pn.x, pt.y - pn.y) < 190f)
                    {
                        isCollinearEnd = true;
                        connAngle = Mathf.Atan2(pn.y - pn1.y, pn.x - pn1.x);
                        return true;
                    }
                }
                float bestD = 180f;
                bool found = false;
                for (int i = 0; i < edges.Count; i++)
                {
                    var e = edges[i];
                    for (int k = 0; k < e.pts.Count - 1; k++)
                    {
                        var r = TensorPolyClip.DistToSegment(pt.x, pt.y, e.pts[k].x, e.pts[k].y, e.pts[k + 1].x, e.pts[k + 1].y);
                        if (r.dist < bestD) { bestD = r.dist; connAngle = r.angle; found = true; }
                    }
                }
                return found;
            }

            Vec2 ComputeEndTangent(Vec2 endPt, Vec2 neighborPt, bool isStart)
            {
                float vx = isStart ? (neighborPt.x - endPt.x) : (endPt.x - neighborPt.x);
                float vy = isStart ? (neighborPt.y - endPt.y) : (endPt.y - neighborPt.y);
                float vLen = Vec2.Hypot(vx, vy); if (vLen < 1e-4f) vLen = 1f;
                float chordAng = Mathf.Atan2(vy, vx);
                if (!FindConn(endPt, out bool isCollinearEnd, out float infoAng))
                    return new Vec2(vx / vLen, vy / vLen);

                if (isCollinearEnd)
                {
                    float colAng = isStart ? infoAng : (infoAng + Mathf.PI);
                    float signedDiff = Mathf.Atan2(Mathf.Sin(chordAng - colAng), Mathf.Cos(chordAng - colAng));
                    float useAng = Mathf.Abs(signedDiff) < 2.25f ? colAng : (colAng + (signedDiff >= 0f ? 0.55f : -0.55f));
                    return new Vec2(Mathf.Cos(useAng), Mathf.Sin(useAng));
                }

                float d1 = Mathf.Atan2(Mathf.Sin(chordAng - infoAng), Mathf.Cos(chordAng - infoAng));
                float d2 = Mathf.Atan2(Mathf.Sin(chordAng - (infoAng + Mathf.PI)), Mathf.Cos(chordAng - (infoAng + Mathf.PI)));
                float baseT = Mathf.Abs(d1) <= Mathf.Abs(d2) ? infoAng : (infoAng + Mathf.PI);
                float rel = Mathf.Atan2(Mathf.Sin(chordAng - baseT), Mathf.Cos(chordAng - baseT));
                float sign = rel >= 0f ? 1f : -1f;
                float clampedRel = sign * Mathf.Clamp(Mathf.Abs(rel), 0.62f, 1.15f);
                float finalAng = baseT + clampedRel;
                return new Vec2(Mathf.Cos(finalAng), Mathf.Sin(finalAng));
            }

            int M = ctrl.Count;
            var tangents = new Vec2[M];
            tangents[0] = ComputeEndTangent(ctrl[0], ctrl[1], true);
            tangents[M - 1] = ComputeEndTangent(ctrl[M - 1], ctrl[M - 2], false);
            for (int i = 1; i < M - 1; i++)
            {
                float dx = ctrl[i + 1].x - ctrl[i - 1].x;
                float dy = ctrl[i + 1].y - ctrl[i - 1].y;
                float l = Vec2.Hypot(dx, dy); if (l < 1e-4f) l = 1f;
                tangents[i] = new Vec2(dx / l, dy / l);
            }

            var sampled = new List<RoadPoint>();
            for (int i = 0; i < M - 1; i++)
            {
                Vec2 p0 = ctrl[i], p1 = ctrl[i + 1];
                Vec2 t0 = tangents[i], t1 = tangents[i + 1];
                float spanLen = Vec2.Hypot(p1.x - p0.x, p1.y - p0.y);
                float scale = Mathf.Min(spanLen * 0.44f, 680f);
                float m0x = t0.x * scale, m0y = t0.y * scale;
                float m1x = t1.x * scale, m1y = t1.y * scale;
                int steps = Mathf.Max(6, Mathf.CeilToInt(spanLen / 95f));
                for (int st = (i == 0 ? 0 : 1); st <= steps; st++)
                {
                    float t = (float)st / steps;
                    float t2 = t * t, t3 = t2 * t;
                    float h00 = 2f * t3 - 3f * t2 + 1f;
                    float h10 = t3 - 2f * t2 + t;
                    float h01 = -2f * t3 + 3f * t2;
                    float h11 = t3 - t2;
                    sampled.Add(new RoadPoint(
                        h00 * p0.x + h10 * m0x + h01 * p1.x + h11 * m1x,
                        h00 * p0.y + h10 * m0y + h01 * p1.y + h11 * m1y,
                        0f, "built", 0f, "surface"));
                }
            }
            return sampled;
        }

        public PlannedHighwayCorridor EnqueueBlueprint(string id, List<RoadPoint> pts, string kind = "emergent", string purpose = "规划高速走廊", float flow = 900f)
        {
            if (pts == null || pts.Count < 2) return null;
            var shaped = ShapeBlueprintWithTangents(pts, hwParams);
            var copy = new List<RoadPoint>(shaped.Count);
            for (int i = 0; i < shaped.Count; i++)
                copy.Add(new RoadPoint(shaped[i].x, shaped[i].y, 0f, "built", shaped[i].z, shaped[i].elev ?? "surface"));

            var bp = new PlannedHighwayCorridor
            {
                id = id, kind = kind, purpose = purpose, flow = flow,
                pts = copy, builtIdx = 0, state = "planned",
            };
            plannedCorridors.Add(bp);
            return bp;
        }

        public int OnPlayerZoneChanged(IHighwaySimContext sim)
        {
            if (sim == null || sim.Field == null) return 0;
            int cancelled = 0;
            var remain = new List<PlannedHighwayCorridor>();
            for (int b = 0; b < plannedCorridors.Count; b++)
            {
                var bp = plannedCorridors[b];
                if (bp.state == "completed") continue;
                bool hitZone = false;
                for (int i = Mathf.Max(0, bp.builtIdx); i < bp.pts.Count; i++)
                {
                    if (sim.Field.InPlayerZone(bp.pts[i].x, bp.pts[i].y, 35f)) { hitZone = true; break; }
                }
                if (hitZone) { cancelled++; continue; }
                remain.Add(bp);
            }
            plannedCorridors = remain;
            return cancelled;
        }

        public DestroyResult DestroyHighwaysInArea(IHighwaySimContext sim, Func<float, float, bool> pred)
        {
            int removedEdges = 0;
            var survivors = new List<HighwayEdge>();
            var stubs = new List<Vec2>();

            for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i];
                bool damaged = false;
                for (int k = 0; k < e.pts.Count; k++)
                {
                    if (pred(e.pts[k].x, e.pts[k].y)) { damaged = true; break; }
                }
                if (!damaged)
                {
                    survivors.Add(e);
                }
                else
                {
                    removedEdges++;
                    var p0 = e.pts[0];
                    var p1 = e.pts[e.pts.Count - 1];
                    if (!pred(p0.x, p0.y)) stubs.Add(new Vec2(p0.x, p0.y));
                    if (!pred(p1.x, p1.y)) stubs.Add(new Vec2(p1.x, p1.y));
                }
            }
            edges = survivors;

            plannedCorridors.RemoveAll(bp =>
            {
                for (int k = 0; k < bp.pts.Count; k++)
                    if (pred(bp.pts[k].x, bp.pts[k].y)) return true;
                return false;
            });

            var uniqStubs = new List<Vec2>();
            for (int i = 0; i < stubs.Count; i++)
            {
                bool close = false;
                for (int j = 0; j < uniqStubs.Count; j++)
                    if (Vec2.Dist(uniqStubs[j], stubs[i]) < 180f) { close = true; break; }
                if (!close) uniqStubs.Add(stubs[i]);
            }

            var severedPairs = new List<(Vec2, Vec2)>();
            if (uniqStubs.Count >= 2)
            {
                var used = new HashSet<int>();
                for (int pass = 0; pass < 2; pass++)
                {
                    float bestD = 0f; int bi = -1, bj = -1;
                    for (int i = 0; i < uniqStubs.Count; i++)
                    {
                        if (used.Contains(i)) continue;
                        for (int j = i + 1; j < uniqStubs.Count; j++)
                        {
                            if (used.Contains(j)) continue;
                            float d = Vec2.Dist(uniqStubs[i], uniqStubs[j]);
                            if (d > bestD && d > 380f) { bestD = d; bi = i; bj = j; }
                        }
                    }
                    if (bi >= 0 && bj >= 0)
                    {
                        used.Add(bi); used.Add(bj);
                        severedPairs.Add((uniqStubs[bi], uniqStubs[bj]));
                    }
                }
            }

            if (removedEdges > 0)
            {
                edgesVersion++;
                var activeNodeIds = new HashSet<string>();
                for (int i = 0; i < edges.Count; i++) { activeNodeIds.Add(edges[i].fromId); activeNodeIds.Add(edges[i].toId); }
                nodes.RemoveAll(n => !activeNodeIds.Contains(n.id));
                BuildTopology(sim, hwParams);
            }
            return new DestroyResult { removedEdges = removedEdges, severedPairs = severedPairs };
        }

        public RerouteResult TryRerouteSeveredHighway(IHighwaySimContext sim, Vec2 ptA, Vec2 ptB)
        {
            var p = hwParams;
            var grid = BuildCostGrid(sim, p);
            float directD = Vec2.Dist(ptA, ptB);
            if (directD < 250f) return new RerouteResult { ok = false, reason = "断口过近无需改线" };
            var routed = RouteCorridorAStar(ptA, ptB, grid, p);
            if (routed == null || routed.Count < 2) return new RerouteResult { ok = false, reason = "核弹坑封死全部路径，放弃重建" };

            float routeLen = PolylineLength(routed);
            if (routeLen > directD * 3.2f) return new RerouteResult { ok = false, reason = "绕行代价过高(>3.2x)，放弃重建" };

            float smoothR = Mathf.Max(240f, p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 300f);
            var smPts = ResamplePolyline(FilletPolyline(DouglasPeucker(routed, 160f), smoothR), 95f);
            smPts[0].x = ptA.x; smPts[0].y = ptA.y;
            smPts[smPts.Count - 1].x = ptB.x; smPts[smPts.Count - 1].y = ptB.y;

            if (sim != null && sim.Field != null && sim.Field.terrain != null)
            {
                for (int i = 0; i < smPts.Count; i++)
                {
                    if (sim.Field.terrain.IsRoadBlocked(smPts[i].x, smPts[i].y, 12f))
                        return new RerouteResult { ok = false, reason = "绕行弧线无法避开弹坑群，放弃重建" };
                }
            }
            ClassifyElevation(smPts, grid, p);
            corridorSeq++;
            plannedCorridors.Add(new PlannedHighwayCorridor
            {
                id = "hw_reroute_" + corridorSeq,
                kind = "reroute",
                purpose = "灾后绕坑改线",
                flow = 0.9f,
                pts = smPts,
                builtIdx = 0,
                state = "planned",
            });
            return new RerouteResult { ok = true, lengthM = Mathf.RoundToInt(routeLen) };
        }

        public bool AdvanceBlueprints(IHighwaySimContext sim, float stepFraction = 0.52f)
        {
            bool changed = false;
            var completedIds = new HashSet<string>();
            for (int b = 0; b < plannedCorridors.Count; b++)
            {
                var bp = plannedCorridors[b];
                if (bp.state == "completed") continue;
                int totalPts = bp.pts.Count;
                int prevIdx = bp.builtIdx;
                int inc = Mathf.Max(2, Mathf.CeilToInt((totalPts - 1) * stepFraction));
                bp.builtIdx = Mathf.Min(totalPts - 1, bp.builtIdx + inc);
                bp.state = bp.builtIdx >= totalPts - 1 ? "completed" : "building";
                if (bp.state == "completed") completedIds.Add(bp.id);

                if (bp.builtIdx > prevIdx)
                {
                    var chunk = new List<RoadPoint>(bp.builtIdx - prevIdx + 1);
                    for (int k = prevIdx; k <= bp.builtIdx; k++) chunk.Add(bp.pts[k].Clone());
                    if (sim != null) ClassifyElevation(chunk, BuildCostGrid(sim, hwParams), hwParams);
                    var edge = AddPolylineCorridor(bp.id + "_s" + prevIdx, chunk, bp.kind, bp.purpose, bp.flow,
                        bp.state == "completed" ? null : bp.id);
                    if (edge != null) changed = true;
                }
            }
            if (completedIds.Count > 0)
            {
                for (int i = 0; i < edges.Count; i++)
                {
                    if (edges[i].inProgressBpId != null && completedIds.Contains(edges[i].inProgressBpId))
                        edges[i].inProgressBpId = null;
                }
            }
            plannedCorridors.RemoveAll(b => b.state == "completed");
            if (changed)
            {
                BuildTopology(sim, hwParams, plannedCorridors.Count > 0);
            }
            return changed;
        }

        public HighwayEdge AddPolylineCorridor(string id, List<RoadPoint> pts, string kind = "emergent",
            string purpose = "交通拥堵疏解通道", float flow = 800f, string inProgressBpId = null)
        {
            if (pts == null || pts.Count < 2) return null;
            var nA = AddNode(id + "_a", pts[0].x, pts[0].y);
            var nB = AddNode(id + "_b", pts[pts.Count - 1].x, pts[pts.Count - 1].y);
            if (nA.id == nB.id) return null;

            var copy = new List<RoadPoint>(pts.Count);
            for (int i = 0; i < pts.Count; i++)
                copy.Add(new RoadPoint(pts[i].x, pts[i].y, 0f, "built", pts[i].z, pts[i].elev ?? "surface"));

            if (Vec2.Hypot(copy[0].x - nA.x, copy[0].y - nA.y) > 8f)
            {
                while (copy.Count > 2 && Vec2.Hypot(copy[1].x - nA.x, copy[1].y - nA.y) < 130f)
                    copy.RemoveAt(1);
            }
            if (Vec2.Hypot(copy[copy.Count - 1].x - nB.x, copy[copy.Count - 1].y - nB.y) > 8f)
            {
                while (copy.Count > 2 && Vec2.Hypot(copy[copy.Count - 2].x - nB.x, copy[copy.Count - 2].y - nB.y) < 130f)
                    copy.RemoveAt(copy.Count - 2);
            }
            copy[0].x = nA.x; copy[0].y = nA.y;
            copy[copy.Count - 1].x = nB.x; copy[copy.Count - 1].y = nB.y;

            var edge = new HighwayEdge
            {
                id = id, fromId = nA.id, toId = nB.id, kind = kind,
                order = edges.Count + 1, purpose = purpose, flow = flow,
                birthT = 0f, locked = true, inProgressBpId = inProgressBpId, pts = copy,
            };
            edges.Add(edge);
            edgesVersion++;
            return edge;
        }

        public CostGrid BuildCostGrid(IHighwaySimContext sim, HighwayParams p)
        {
            const float cellSize = 220f;
            const float halfSpan = 6380f;
            int dim = Mathf.FloorToInt((halfSpan * 2f) / cellSize) + 1;
            int total = dim * dim;

            if (_costPool == null || _costPool.dim != dim)
            {
                _costPool = new CostGrid
                {
                    cellSize = cellSize,
                    halfSpan = halfSpan,
                    dim = dim,
                    densityNorm = new float[total],
                    cellCost = new float[total],
                    hwMask = new byte[total],
                    majorCount = new float[total],
                    blocked = new byte[total],
                };
                _roadCountPool = new float[total];
                _staticTerrBlocked = new byte[total];
                _staticTerrCost = new float[total];
                _staticTerrKey0 = int.MinValue;
            }
            var grid = _costPool;
            float[] roadCount = _roadCountPool;
            Array.Clear(grid.hwMask, 0, total);
            Array.Clear(grid.blocked, 0, total);
            Array.Clear(grid.densityNorm, 0, total);
            Array.Clear(grid.cellCost, 0, total);

            // v9.12 优先 O(1) 复用 sim 增量维护的 59×59 道路密度网格，避免每次扫描 6 万道路顶点！
            if (sim != null && sim.IncRoadCount != null && sim.IncMajorCount != null && sim.IncGridDim == dim)
            {
                Array.Copy(sim.IncRoadCount, roadCount, total);
                Array.Copy(sim.IncMajorCount, grid.majorCount, total);
            }
            else
            {
                Array.Clear(roadCount, 0, total);
                Array.Clear(grid.majorCount, 0, total);
                var roads = sim?.TimedRoads;
                if (roads != null)
                {
                    for (int i = 0; i < roads.Count; i++)
                    {
                        var r = roads[i];
                        if (r.pts == null || r.pts.Count < 2) continue;
                        float w = r.tier == "major" ? 1.5f : (r.tier == "arterial" ? 1.0f : 0.7f);
                        for (int k = 0; k < r.pts.Count; k++)
                        {
                            var pt = r.pts[k];
                            if (pt.birthT > 0.5f) continue;
                            grid.ToCell(pt.x, pt.y, out _, out _, out int idx);
                            roadCount[idx] += w;
                            if (r.tier == "major") grid.majorCount[idx] += 1f;
                        }
                    }
                }
            }

            for (int i = 0; i < edges.Count; i++)
            {
                var pts = edges[i].pts;
                for (int k = 0; k < pts.Count; k++)
                {
                    grid.ToCell(pts[k].x, pts[k].y, out _, out _, out int idx);
                    grid.hwMask[idx] = 1;
                }
            }

            var field = sim?.Field;
            bool hasZones = field?.playerPlan != null && field.playerPlan.zones.Count > 0;
            float demoMul = p.coreDemolitionCost;
            float reuseDisc = p.corridorReuseDiscount;
            var bayField = (field?.terrain?.bayField != null && field.terrain.bayField.active) ? field.terrain.bayField : null;
            var subs = sim?.Subcenters;
            var wallVerts = sim?.MedievalWall?.verts;

            // v9.12 静态地形遮罩缓存（59×59 格的公园/湖泊/海湾山脉成本 200 年仅算 1 次，除非地形/核弹坑变更！）
            int ftCnt = field?.terrain != null ? field.terrain.features.Count : 0;
            int tk0 = (bayField != null ? (bayField.TextureVersion * 1009 + bayField.seed * 31 + 1) : 0) ^ (ftCnt * 7919);
            int tk1 = (wallVerts != null ? wallVerts.Count * 997 : 0) ^ (field != null ? field.seed : 0);
            if (tk0 != _staticTerrKey0 || tk1 != _staticTerrKey1)
            {
                _staticTerrKey0 = tk0;
                _staticTerrKey1 = tk1;
                for (int gy = 0; gy < dim; gy++)
                {
                    float wy = -halfSpan + (gy + 0.5f) * cellSize;
                    int row = gy * dim;
                    for (int gx = 0; gx < dim; gx++)
                    {
                        float wx = -halfSpan + (gx + 0.5f) * cellSize;
                        int idx = row + gx;
                        if (field?.terrain != null && field.terrain.IsFeatureBlocked(wx, wy, 95f))
                        {
                            _staticTerrBlocked[idx] = 1; _staticTerrCost[idx] = 0f; continue;
                        }
                        if (bayField != null)
                        {
                            var bhc = bayField.GetHighwayTerrainCost(wx, wy);
                            if (bhc.blocked) { _staticTerrBlocked[idx] = 1; _staticTerrCost[idx] = 0f; continue; }
                            _staticTerrCost[idx] = bhc.cost;
                        }
                        else _staticTerrCost[idx] = 0f;

                        if (wallVerts != null && wallVerts.Count >= 3 &&
                            (TensorPolyClip.PointInPoly(wx, wy, wallVerts) || TensorPolyClip.DistToPolyEdges(wx, wy, wallVerts) < 165f))
                        {
                            _staticTerrBlocked[idx] = 1; continue;
                        }
                        _staticTerrBlocked[idx] = 0;
                    }
                }
            }

            float heritageMul = (sim != null && sim.IsEraEvolution && sim.MedievalWall != null) ? 1.85f : 1.0f;
            float coreR = (sim != null && sim.MedievalWall != null) ? 1080f : 880f;
            float invCoreR2 = 1f / (coreR * coreR);

            for (int gy = 0; gy < dim; gy++)
            {
                float wy = -halfSpan + (gy + 0.5f) * cellSize;
                int row = gy * dim;
                for (int gx = 0; gx < dim; gx++)
                {
                    float wx = -halfSpan + (gx + 0.5f) * cellSize;
                    int idx = row + gx;

                    if (_staticTerrBlocked[idx] != 0)
                    {
                        grid.blocked[idx] = 1; grid.cellCost[idx] = 9999f; continue;
                    }
                    float bayHwCost = _staticTerrCost[idx];
                    if (hasZones && field.playerPlan.InPlayerZone(wx, wy, 45f))
                    {
                        grid.blocked[idx] = 1; grid.cellCost[idx] = 9999f; continue;
                    }

                    float subCorePen = 0f;
                    bool hitSubCore = false;
                    if (subs != null)
                    {
                        for (int s = 0; s < subs.Count; s++)
                        {
                            var sc = subs[s];
                            float dxS = wx - sc.x, dyS = wy - sc.y;
                            float d2 = dxS * dxS + dyS * dyS;
                            float softR = sc.level == 1 ? 500f : 410f;
                            if (d2 >= softR * softR) continue;
                            float hardR = sc.level == 1 ? 340f : 280f;
                            if (d2 < hardR * hardR) { hitSubCore = true; break; }
                            subCorePen = 30.0f;
                        }
                    }
                    if (hitSubCore) { grid.blocked[idx] = 1; grid.cellCost[idx] = 9999f; continue; }

                    float sumD = 0f, cnt = 0f;
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        int ny = gy + dy;
                        if (ny < 0 || ny >= dim) continue;
                        int nRow = ny * dim;
                        for (int dx = -1; dx <= 1; dx++)
                        {
                            int nx = gx + dx;
                            if (nx < 0 || nx >= dim) continue;
                            float wt = (dx == 0 && dy == 0) ? 2.0f : 1.0f;
                            sumD += roadCount[nRow + nx] * wt;
                            cnt += wt;
                        }
                    }
                    float avgD = sumD / (cnt > 0f ? cnt : 1f);
                    float dNorm = Mathf.Min(1.0f, avgD / 18.0f);
                    grid.densityNorm[idx] = dNorm;

                    if (grid.hwMask[idx] != 0)
                    {
                        grid.cellCost[idx] = Mathf.Max(0.10f, reuseDisc);
                    }
                    else
                    {
                        float coreHeartPen = Mathf.Exp(-(wx * wx + wy * wy) * invCoreR2) * demoMul * 0.78f * heritageMul;
                        float urbanPen = demoMul * Mathf.Pow(dNorm, 1.55f);
                        float majorAlignBonus = grid.majorCount[idx] > 0f ? 0.86f : 1.0f;
                        grid.cellCost[idx] = (1.0f + urbanPen + coreHeartPen + subCorePen + bayHwCost) * majorAlignBonus;
                    }
                }
            }

            _activeTerrainRef = field?.terrain;
            _activeSubcentersRef = subs;
            grid.bayField = bayField;
            return grid;
        }

        static readonly int[] DirX = { 1, -1, 0, 0, 1, 1, -1, -1 };
        static readonly int[] DirY = { 0, 0, 1, -1, 1, -1, 1, -1 };
        static readonly float[] DirC = { 1f, 1f, 1f, 1f, 1.414f, 1.414f, 1.414f, 1.414f };

        List<RoadPoint> RouteCorridorAStar(Vec2 start, Vec2 end, CostGrid grid, HighwayParams p)
        {
            int dim = grid.dim;
            grid.ToCell(start.x, start.y, out int scx, out int scy, out int scIdx);
            grid.ToCell(end.x, end.y, out int ecx, out int ecy, out int ecIdx);
            if (scIdx == ecIdx) return null;

            int total = dim * dim;
            if (_astarGScore == null || _astarGScore.Length != total)
            {
                _astarGScore = new float[total];
                _astarParent = new int[total];
                _astarCameDir = new sbyte[total];
                _astarClosed = new byte[total];
            }
            float[] gScore = _astarGScore;
            int[] parent = _astarParent;
            sbyte[] cameDir = _astarCameDir;
            byte[] closed = _astarClosed;
            for (int i = 0; i < total; i++) { gScore[i] = 1e12f; parent[i] = -1; cameDir[i] = -1; closed[i] = 0; }

            float minStepCost = Mathf.Max(0.10f, p.corridorReuseDiscount > 0f ? p.corridorReuseDiscount : 0.24f);
            const float turnPen = 0.34f;
            var heap = _astarHeap;
            heap.Clear();
            gScore[scIdx] = 0f;
            heap.Push(new HeapItem { idx = scIdx, gx = scx, gy = scy, f = Vec2.Hypot(ecx - scx, ecy - scy) * minStepCost });

            bool found = false;
            while (heap.Count > 0)
            {
                var cur = heap.Pop();
                if (closed[cur.idx] != 0) continue;
                closed[cur.idx] = 1;
                if (cur.idx == ecIdx) { found = true; break; }

                int prevD = cameDir[cur.idx];
                for (int d = 0; d < 8; d++)
                {
                    int nx = cur.gx + DirX[d];
                    int ny = cur.gy + DirY[d];
                    if (nx < 0 || nx >= dim || ny < 0 || ny >= dim) continue;
                    int nIdx = ny * dim + nx;
                    if (closed[nIdx] != 0) continue;
                    float cVal = grid.cellCost[nIdx];
                    if (cVal >= 900f) continue;

                    float tPenalty = 0f;
                    if (prevD >= 0 && prevD != d)
                    {
                        int dot = DirX[prevD] * DirX[d] + DirY[prevD] * DirY[d];
                        tPenalty = dot > 0 ? turnPen * 0.45f : turnPen * 1.4f;
                    }

                    float tentG = gScore[cur.idx] + DirC[d] * cVal + tPenalty;
                    if (tentG < gScore[nIdx])
                    {
                        gScore[nIdx] = tentG;
                        parent[nIdx] = cur.idx;
                        cameDir[nIdx] = (sbyte)d;
                        float h = Vec2.Hypot(ecx - nx, ecy - ny) * minStepCost;
                        heap.Push(new HeapItem { idx = nIdx, gx = nx, gy = ny, f = tentG + h });
                    }
                }
            }
            if (!found) return null;

            var raw = new List<RoadPoint>();
            int cIdx = ecIdx;
            while (cIdx != -1)
            {
                Vec2 wp = grid.ToWorld(cIdx % dim, cIdx / dim);
                raw.Add(new RoadPoint(wp.x, wp.y, 0f, "built"));
                cIdx = parent[cIdx];
            }
            raw.Reverse();
            raw[0] = new RoadPoint(start.x, start.y, 0f, "built");
            raw[raw.Count - 1] = new RoadPoint(end.x, end.y, 0f, "built");

            var simplified = DouglasPeucker(raw, 175f);
            var filleted = FilletPolyline(simplified, p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 300f);
            return ResamplePolyline(filleted, 110f);
        }

        List<List<RoadPoint>> ExtractNewBranchSegments(List<RoadPoint> pts, float minBranchLen = 650f, float reuseTol = 185f)
        {
            if (edges.Count == 0) return new List<List<RoadPoint>> { pts };

            void NearestHw(RoadPoint pt, out float bestD, out bool hasPt, out Vec2 bestPt)
            {
                bestD = 1e9f;
                hasPt = false;
                bestPt = default;
                for (int i = 0; i < edges.Count; i++)
                {
                    var ep = edges[i].pts;
                    for (int k = 0; k < ep.Count - 1; k++)
                    {
                        var r = TensorPolyClip.DistToSegment(pt.x, pt.y, ep[k].x, ep[k].y, ep[k + 1].x, ep[k + 1].y);
                        if (r.dist < bestD) { bestD = r.dist; bestPt = new Vec2(r.x, r.y); hasPt = true; }
                    }
                }
            }

            var branches = new List<List<RoadPoint>>();
            var cur = new List<RoadPoint>();
            for (int i = 0; i < pts.Count; i++)
            {
                var pt = pts[i];
                NearestHw(pt, out float dist, out bool hasPt, out Vec2 nearPt);
                bool isReused = dist < reuseTol;
                if (!isReused)
                {
                    if (cur.Count == 0 && i > 0)
                    {
                        NearestHw(pts[i - 1], out _, out bool prevHas, out Vec2 prevNear);
                        cur.Add(prevHas ? new RoadPoint(prevNear.x, prevNear.y, 0f, "built") : pts[i - 1].Clone());
                    }
                    cur.Add(pt);
                }
                else
                {
                    if (cur.Count > 0)
                    {
                        if (hasPt) cur.Add(new RoadPoint(nearPt.x, nearPt.y, 0f, "built"));
                        if (PolylineLength(cur) >= minBranchLen) branches.Add(cur);
                        cur = new List<RoadPoint>();
                    }
                }
            }
            if (cur.Count >= 2 && PolylineLength(cur) >= minBranchLen) branches.Add(cur);
            return branches;
        }

        void ClassifyElevation(List<RoadPoint> pts, CostGrid grid, HighwayParams p)
        {
            if (_activeTerrainRef != null && _activeTerrainRef.features.Count > 0)
            {
                for (int i = 1; i < pts.Count - 1; i++)
                {
                    var pt = pts[i];
                    if (_activeTerrainRef.IsFeatureBlocked(pt.x, pt.y, 12f))
                    {
                        for (int fi = 0; fi < _activeTerrainRef.features.Count; fi++)
                        {
                            var f = _activeTerrainRef.features[fi];
                            if (f.poly == null) continue;
                            float dx = pt.x - f.cx, dy = pt.y - f.cy;
                            float d = Vec2.Hypot(dx, dy); if (d < 1e-4f) d = 1f;
                            if (d < f.radius * 1.45f + 30f)
                            {
                                float targetR = f.radius * 1.28f + 38f;
                                pt.x = f.cx + (dx / d) * targetR;
                                pt.y = f.cy + (dy / d) * targetR;
                                break;
                            }
                        }
                    }
                }
            }

            if (_activeSubcentersRef != null && _activeSubcentersRef.Count > 0)
            {
                for (int i = 1; i < pts.Count - 1; i++)
                {
                    var pt = pts[i];
                    for (int s = 0; s < _activeSubcentersRef.Count; s++)
                    {
                        var sc = _activeSubcentersRef[s];
                        float minR = sc.level == 1 ? 350f : 290f;
                        float dx = pt.x - sc.x, dy = pt.y - sc.y;
                        float d = Vec2.Hypot(dx, dy);
                        if (d < minR)
                        {
                            float dl = d > 1e-4f ? d : 1f;
                            pt.x = sc.x + (dx / dl) * (minR + 28f);
                            pt.y = sc.y + (dy / dl) * (minR + 28f);
                            break;
                        }
                    }
                }
            }

            float vTh = p.viaductDensityTh;
            float tTh = p.tunnelDensityTh;
            var bay = grid?.bayField;
            var raw = new string[pts.Count];
            for (int i = 0; i < pts.Count; i++)
            {
                var pt = pts[i];
                if (bay != null)
                {
                    var bhc = bay.GetHighwayTerrainCost(pt.x, pt.y);
                    if (bhc.elevHint == "tunnel") { raw[i] = "tunnel"; continue; }
                    if (bhc.elevHint == "elevated") { raw[i] = "elevated"; continue; }
                }
                grid.ToCell(pt.x, pt.y, out _, out _, out int idx);
                float d = grid.densityNorm[idx];
                float dCore = Vec2.Hypot(pt.x, pt.y);
                if ((d >= tTh && dCore < 1550f) || d >= tTh + 0.10f) raw[i] = "tunnel";
                else if (d >= vTh || grid.majorCount[idx] >= 2f) raw[i] = "elevated";
                else raw[i] = "surface";
            }

            var smoothed = (string[])raw.Clone();
            for (int i = 1; i < raw.Length - 1; i++)
            {
                if (raw[i - 1] == raw[i + 1] && raw[i] != raw[i - 1])
                    smoothed[i] = raw[i - 1];
            }
            for (int i = 0; i < pts.Count; i++)
            {
                pts[i].elev = smoothed[i];
                pts[i].z = smoothed[i] == "elevated" ? 6.5f : (smoothed[i] == "tunnel" ? -5.5f : 0f);
            }
        }

        List<DemandNode> CollectRealDemandNodes(IHighwaySimContext sim, CostGrid grid)
        {
            var list = new List<DemandNode>();
            var hubs = sim.Field.hubs;
            HubInfo mainHub = null;
            for (int i = 0; i < hubs.Count; i++) { if (hubs[i].role == "main") { mainHub = hubs[i]; break; } }
            if (mainHub == null && hubs.Count > 0) mainHub = hubs[0];
            if (mainHub == null) return list;

            float demoCost = hwParams.coreDemolitionCost;
            var actSet = sim.ActivatedHubIndices;
            bool hasProtectedWall = sim.MedievalWall != null && sim.MedievalWall.verts != null && sim.MedievalWall.verts.Count >= 3;
            if (demoCost < 2.2f && !hasProtectedWall)
            {
                list.Add(new DemandNode { id = "cbd", x = mainHub.x, y = mainHub.y, pop = 17000f, jobs = 48000f, kind = "cbd", label = "主城核" });
            }
            else
            {
                HubInfo firstAct = null;
                for (int i = 0; i < hubs.Count; i++)
                {
                    if (hubs[i] != mainHub && actSet.Contains(i)) { firstAct = hubs[i]; break; }
                }
                float baseAng = firstAct != null ? Mathf.Atan2(firstAct.y - mainHub.y, firstAct.x - mainHub.x) : 0.4f;
                float medMinR = sim.HistoricCoreRadius > 0f ? (sim.HistoricCoreRadius + 280f) : 700f;
                float gateR = Mathf.Max(medMinR, Mathf.Min(1320f, 680f + demoCost * 70f));
                list.Add(new DemandNode
                {
                    id = "cbd_gate_a",
                    x = Mathf.Round(mainHub.x + Mathf.Cos(baseAng + 0.55f) * gateR),
                    y = Mathf.Round(mainHub.y + Mathf.Sin(baseAng + 0.55f) * gateR),
                    pop = 15000f, jobs = 36000f, kind = "cbd", label = "主城内缘门户A",
                });
                list.Add(new DemandNode
                {
                    id = "cbd_gate_b",
                    x = Mathf.Round(mainHub.x + Mathf.Cos(baseAng + Mathf.PI - 0.45f) * gateR),
                    y = Mathf.Round(mainHub.y + Mathf.Sin(baseAng + Mathf.PI - 0.45f) * gateR),
                    pop = 15000f, jobs = 34000f, kind = "cbd", label = "主城内缘门户B",
                });
            }

            var subs = sim.Subcenters;
            for (int i = 0; i < subs.Count; i++)
            {
                var s = subs[i];
                if (s.level != 1 && i >= 6) continue;
                float offDist = s.level == 1 ? 540f : 440f;
                float sr = Vec2.Hypot(s.x - mainHub.x, s.y - mainHub.y); if (sr < 1e-4f) sr = 1f;
                list.Add(new DemandNode
                {
                    id = "sub_" + i,
                    x = Mathf.Round(s.x + ((s.x - mainHub.x) / sr) * offDist),
                    y = Mathf.Round(s.y + ((s.y - mainHub.y) / sr) * offDist),
                    pop = s.level == 1 ? 24000f : 15000f,
                    jobs = s.level == 1 ? 42000f : 25000f,
                    kind = "sub",
                    label = (string.IsNullOrEmpty(s.label) ? "副中心" : s.label) + "高速门户",
                });
            }

            if (subs.Count < 2)
            {
                bool hasBest = false; float bestX = 0f, bestY = 0f, bestD = 0f;
                for (int gy = 2; gy < grid.dim - 2; gy++)
                {
                    for (int gx = 2; gx < grid.dim - 2; gx++)
                    {
                        float d = grid.densityNorm[gy * grid.dim + gx];
                        if (d < 0.38f) continue;
                        Vec2 wp = grid.ToWorld(gx, gy);
                        float distCore = Vec2.Hypot(wp.x - mainHub.x, wp.y - mainHub.y);
                        if (distCore < 1250f || distCore > 2750f) continue;
                        bool nearEx = false;
                        for (int k = 0; k < list.Count; k++)
                            if (Vec2.Hypot(list[k].x - wp.x, list[k].y - wp.y) < 1150f) { nearEx = true; break; }
                        if (nearEx) continue;
                        if (!hasBest || d > bestD) { hasBest = true; bestX = wp.x; bestY = wp.y; bestD = d; }
                    }
                }
                if (hasBest)
                    list.Add(new DemandNode { id = "cluster_1", x = bestX, y = bestY, pop = 18000f, jobs = 12000f, kind = "cluster", label = "高密片区" });
            }

            for (int i = 0; i < hubs.Count; i++)
            {
                var h = hubs[i];
                if (h == mainHub || h.era == "medieval_near") continue;
                if (!actSet.Contains(i)) continue;
                list.Add(new DemandNode
                {
                    id = "town_" + i, x = h.x, y = h.y,
                    pop = 9500f, jobs = 25000f, kind = "town",
                    label = string.IsNullOrEmpty(h.label) ? ("卫星镇" + i) : h.label,
                });
            }

            demandNodes = list;
            return list;
        }

        float[,] EstimateCurrentTravelMatrix(List<DemandNode> dNodes)
        {
            int N = dNodes.Count;
            const float HW_SPEED = 3.5f;
            int H = nodes.Count;
            var hwIdxMap = new Dictionary<string, int>(H);
            for (int i = 0; i < H; i++) hwIdxMap[nodes[i].id] = i;
            float[,] hwDist = new float[H, H];
            for (int i = 0; i < H; i++)
                for (int j = 0; j < H; j++)
                    hwDist[i, j] = i == j ? 0f : 1e12f;

            for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i];
                if (!hwIdxMap.TryGetValue(e.fromId, out int u) || !hwIdxMap.TryGetValue(e.toId, out int v)) continue;
                float t = PolylineLength(e.pts) / HW_SPEED;
                if (t < hwDist[u, v]) hwDist[u, v] = hwDist[v, u] = t;
            }
            for (int k = 0; k < H; k++)
                for (int i = 0; i < H; i++)
                    for (int j = 0; j < H; j++)
                    {
                        float via = hwDist[i, k] + hwDist[k, j];
                        if (via < hwDist[i, j]) hwDist[i, j] = via;
                    }

            int[] nearIdx = new int[N];
            float[] nearDist = new float[N];
            for (int n = 0; n < N; n++)
            {
                float bestD = 1e9f; int bi = -1;
                for (int i = 0; i < H; i++)
                {
                    float d = Vec2.Hypot(nodes[i].x - dNodes[n].x, nodes[i].y - dNodes[n].y);
                    if (d < bestD) { bestD = d; bi = i; }
                }
                nearIdx[n] = bi; nearDist[n] = bestD;
            }

            float[,] adj = new float[N, N];
            for (int i = 0; i < N; i++)
            {
                for (int j = 0; j < N; j++)
                {
                    if (i == j) { adj[i, j] = 0f; continue; }
                    var a = dNodes[i]; var b = dNodes[j];
                    float d = Vec2.Hypot(a.x - b.x, a.y - b.y);
                    float coreCross = TensorPolyClip.DistToSegment(0f, 0f, a.x, a.y, b.x, b.y).dist < 950f ? 1.60f : 1.10f;
                    float tBest = d * coreCross;
                    if (H > 0 && nearIdx[i] >= 0 && nearIdx[j] >= 0)
                    {
                        float hTime = hwDist[nearIdx[i], nearIdx[j]];
                        if (hTime < 1e11f)
                        {
                            float tVia = (nearDist[i] + nearDist[j]) * 1.12f + hTime;
                            if (tVia < tBest) tBest = tVia;
                        }
                    }
                    adj[i, j] = tBest;
                }
            }

            for (int k = 0; k < N; k++)
                for (int i = 0; i < N; i++)
                    for (int j = 0; j < N; j++)
                    {
                        float via = adj[i, k] + adj[k, j];
                        if (via < adj[i, j]) adj[i, j] = via;
                    }
            return adj;
        }

        public bool PlanNextCorridor(IHighwaySimContext sim, HighwayParams overrideParams = null)
        {
            var p = overrideParams ?? hwParams;
            int maxC = p.maxCorridors;
            if (corridorSeq >= maxC + 3) return false;
            if (corridorSeq >= maxC)
            {
                var gOnly = BuildCostGrid(sim, p);
                return TryCloseUrbanRingOrStub(sim, gOnly, p);
            }

            var grid = BuildCostGrid(sim, p);
            var dNodes = CollectRealDemandNodes(sim, grid);
            if (dNodes.Count < 2) return false;

            var curT = EstimateCurrentTravelMatrix(dNodes);
            const float HW_SPEED = 3.5f;
            float bypassW = p.bypassReliefWeight;

            float DistNodeToHw(DemandNode nd)
            {
                float best = 1e9f;
                for (int i = 0; i < edges.Count; i++)
                {
                    var ep = edges[i].pts;
                    for (int k = 0; k < ep.Count - 1; k++)
                    {
                        float d = TensorPolyClip.DistToSegment(nd.x, nd.y, ep[k].x, ep[k].y, ep[k + 1].x, ep[k + 1].y).dist;
                        if (d < best) best = d;
                    }
                }
                return best;
            }

            var unconnectedTownIds = new HashSet<string>();
            for (int i = 0; i < dNodes.Count; i++)
                if (dNodes[i].kind == "town" && DistNodeToHw(dNodes[i]) > 550f)
                    unconnectedTownIds.Add(dNodes[i].id);

            DemandNode bestA = null, bestB = null;
            string bestPairKey = null;
            float bestFlow = 0f, bestScore = 0f;

            for (int i = 0; i < dNodes.Count; i++)
            {
                for (int j = i + 1; j < dNodes.Count; j++)
                {
                    var a = dNodes[i]; var b = dNodes[j];
                    string pairKey = string.CompareOrdinal(a.id, b.id) < 0 ? (a.id + "__" + b.id) : (b.id + "__" + a.id);
                    if (_builtPairKeys.Contains(pairKey)) continue;

                    float dist = Vec2.Hypot(a.x - b.x, a.y - b.y);
                    if (dist < 1150f) continue;

                    bool involvesUnconnTown = unconnectedTownIds.Contains(a.id) || unconnectedTownIds.Contains(b.id);
                    if (unconnectedTownIds.Count > 0)
                    {
                        if (!involvesUnconnTown) continue;
                        if (a.kind == "town" && b.kind == "town") continue;
                    }

                    float flow = ((a.pop * b.jobs + b.pop * a.jobs) / 1e7f) / Mathf.Pow(dist / 500f, 1.05f);
                    bool crossCore = TensorPolyClip.DistToSegment(0f, 0f, a.x, a.y, b.x, b.y).dist < 1100f;
                    if (a.kind == "town" && b.kind == "town")
                    {
                        float dAng = Mathf.Abs(Mathf.Atan2(a.y, a.x) - Mathf.Atan2(b.y, b.x));
                        if (dAng > Mathf.PI) dAng = Mathf.PI * 2f - dAng;
                        flow *= (dAng > 0.85f && dAng < 2.65f) ? (0.48f * bypassW) : 0.08f;
                    }
                    else if (a.kind != "town" && b.kind != "town")
                    {
                        float detourRatio = curT[i, j] / Mathf.Max(1f, dist / HW_SPEED);
                        if (detourRatio > 1.85f) flow *= 1.45f * Mathf.Max(0.85f, bypassW * 0.85f);
                        else if (crossCore) flow *= 1.10f;
                    }

                    float idealHwTime = dist / HW_SPEED;
                    float timeSaved = Mathf.Max(0f, curT[i, j] - idealHwTime);
                    float score = (flow * timeSaved) / Mathf.Pow(dist, 0.76f);
                    if (score > bestScore)
                    {
                        bestScore = score; bestA = a; bestB = b; bestPairKey = pairKey; bestFlow = flow;
                    }
                }
            }

            if (unconnectedTownIds.Count == 0 && edges.Count >= 3)
            {
                if (TryCloseUrbanRingOrStub(sim, grid, p)) return true;
            }

            if (bestA == null || bestScore < 1.35f) return false;
            _builtPairKeys.Add(bestPairKey);

            bool isReliefChord = unconnectedTownIds.Count == 0 && bestA.kind != "cbd" && bestB.kind != "cbd";
            CostGrid routeGrid = grid;
            if (isReliefChord)
            {
                var pChord = p.Clone();
                pChord.corridorReuseDiscount = Mathf.Max(0.75f, p.corridorReuseDiscount);
                routeGrid = BuildCostGrid(sim, pChord);
            }

            var routed = RouteCorridorAStar(new Vec2(bestA.x, bestA.y), new Vec2(bestB.x, bestB.y), routeGrid, p);
            if (routed == null || routed.Count < 2) return false;

            var branches = ExtractNewBranchSegments(routed);
            if (branches.Count == 0) return false;

            corridorSeq++;
            bool addedAny = false;
            float smoothR = Mathf.Max(260f, p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 320f);
            for (int bIdx = 0; bIdx < branches.Count; bIdx++)
            {
                var rawSeg = branches[bIdx];
                var smPts = ResamplePolyline(FilletPolyline(DouglasPeucker(rawSeg, 175f), smoothR), 95f);
                smPts[0].x = rawSeg[0].x; smPts[0].y = rawSeg[0].y;
                smPts[smPts.Count - 1].x = rawSeg[rawSeg.Count - 1].x; smPts[smPts.Count - 1].y = rawSeg[rawSeg.Count - 1].y;
                ClassifyElevation(smPts, grid, p);
                bool isBypass = bestA.kind != "cbd" && bestB.kind != "cbd";
                var bp = EnqueueBlueprint(
                    $"hw_v6_{corridorSeq}_{bIdx}", smPts, isBypass ? "bypass" : "trunk",
                    $"{bestA.label} ↔ {bestB.label}", Mathf.Round(bestFlow * 18f));
                if (bp != null) addedAny = true;
            }
            return addedAny;
        }

        struct RingCand { public int idx; public HighwayNode node; public float r; public float ang; }

        bool TryCloseUrbanRingOrStub(IHighwaySimContext sim, CostGrid grid, HighwayParams p)
        {
            int H = nodes.Count;
            if (H < 3) return false;
            float detourTh = p.ringDetourThreshold;

            var idToIdx = new Dictionary<string, int>(H);
            for (int i = 0; i < H; i++) idToIdx[nodes[i].id] = i;
            float[,] gDist = new float[H, H];
            for (int i = 0; i < H; i++)
                for (int j = 0; j < H; j++)
                    gDist[i, j] = i == j ? 0f : 1e12f;

            for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i];
                if (!idToIdx.TryGetValue(e.fromId, out int u) || !idToIdx.TryGetValue(e.toId, out int v)) continue;
                float len = PolylineLength(e.pts);
                if (len < gDist[u, v]) gDist[u, v] = gDist[v, u] = len;
            }
            for (int k = 0; k < H; k++)
                for (int i = 0; i < H; i++)
                    for (int j = 0; j < H; j++)
                    {
                        float via = gDist[i, k] + gDist[k, j];
                        if (via < gDist[i, j]) gDist[i, j] = via;
                    }

            var ringCands = new List<RingCand>();
            for (int i = 0; i < H; i++)
            {
                var n = nodes[i];
                if (n.degree <= 0) continue;
                float r = Vec2.Hypot(n.x, n.y);
                if (r >= 680f && r <= 3250f)
                    ringCands.Add(new RingCand { idx = i, node = n, r = r, ang = Mathf.Atan2(n.y, n.x) });
            }
            if (ringCands.Count < 2) return false;
            ringCands.Sort((a, b) => a.ang.CompareTo(b.ang));

            bool hasGap = false;
            RingCand bestA = default, bestB = default;
            float bestDAng = 0f, bestMidAng = 0f, bestGapD = 0f, bestScore = 0f;
            string bestPairKey = null;

            int M = ringCands.Count;
            for (int i = 0; i < M; i++)
            {
                var A = ringCands[i];
                var B = ringCands[(i + 1) % M];
                if (A.idx == B.idx) continue;
                float dAng = B.ang - A.ang;
                if (dAng <= 0f) dAng += Mathf.PI * 2f;
                if (dAng < 0.66f) continue;

                float d = Vec2.Hypot(A.node.x - B.node.x, A.node.y - B.node.y);
                if (d < 650f) continue;
                string pairKey = "sector_" + (string.CompareOrdinal(A.node.id, B.node.id) < 0
                    ? (A.node.id + "_" + B.node.id) : (B.node.id + "_" + A.node.id));
                if (_builtPairKeys.Contains(pairKey)) continue;

                float ratio = gDist[A.idx, B.idx] / Mathf.Max(1f, d);
                if (ratio < detourTh) continue;

                float deadBonus = (A.node.degree == 1 ? 1.35f : 1.0f) * (B.node.degree == 1 ? 1.35f : 1.0f);
                float score = dAng * Mathf.Min(8.0f, ratio) * deadBonus;
                if (score > bestScore)
                {
                    bestScore = score;
                    float midAng = A.ang + dAng * 0.5f;
                    if (midAng > Mathf.PI) midAng -= Mathf.PI * 2f;
                    hasGap = true; bestA = A; bestB = B; bestDAng = dAng; bestMidAng = midAng; bestGapD = d; bestPairKey = pairKey;
                }
            }
            if (!hasGap) return false;
            _builtPairKeys.Add(bestPairKey);

            float avgR = Mathf.Clamp((bestA.r + bestB.r) * 0.52f, 1250f, 2450f);
            Vec2 midAnchor = new Vec2(Mathf.Round(Mathf.Cos(bestMidAng) * avgR), Mathf.Round(Mathf.Sin(bestMidAng) * avgR));
            if (sim.Subcenters != null)
            {
                for (int i = 0; i < sim.Subcenters.Count; i++)
                {
                    var sc = sim.Subcenters[i];
                    float sAng = Mathf.Atan2(sc.y, sc.x);
                    float diff = Mathf.Abs(sAng - bestMidAng);
                    if (diff > Mathf.PI) diff = Mathf.PI * 2f - diff;
                    if (diff < bestDAng * 0.42f) { midAnchor = new Vec2(sc.x, sc.y); break; }
                }
            }

            var pClose = p.Clone();
            pClose.corridorReuseDiscount = 0.95f;
            var closeGrid = BuildCostGrid(sim, pClose);

            List<RoadPoint> routed = null;
            bool isTerrainMode = grid.bayField != null;
            bool useMidAnchor = bestDAng > 1.35f;
            if (isTerrainMode && useMidAnchor)
            {
                closeGrid.ToCell(midAnchor.x, midAnchor.y, out _, out _, out int mcIdx);
                bool hasUrban = closeGrid.densityNorm[mcIdx] >= 0.08f;
                bool blockedA = closeGrid.blocked[mcIdx] == 1 || closeGrid.cellCost[mcIdx] > 4.2f;
                if (!hasUrban || blockedA) useMidAnchor = false;
            }
            if (useMidAnchor)
            {
                var leg1 = RouteCorridorAStar(new Vec2(bestA.node.x, bestA.node.y), midAnchor, closeGrid, p);
                var leg2 = RouteCorridorAStar(midAnchor, new Vec2(bestB.node.x, bestB.node.y), closeGrid, p);
                if (leg1 != null && leg2 != null && leg1.Count >= 2 && leg2.Count >= 2)
                {
                    var merged = new List<RoadPoint>(leg1.Count + leg2.Count - 1);
                    merged.AddRange(leg1);
                    for (int k = 1; k < leg2.Count; k++) merged.Add(leg2[k]);
                    routed = ResamplePolyline(FilletPolyline(DouglasPeucker(merged, 185f), p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 320f), 100f);
                }
            }
            else
            {
                routed = RouteCorridorAStar(new Vec2(bestA.node.x, bestA.node.y), new Vec2(bestB.node.x, bestB.node.y), closeGrid, p);
            }
            if (routed == null || routed.Count < 2) return false;

            if (isTerrainMode)
            {
                float routeLen = PolylineLength(routed);
                int emptyPts = 0;
                for (int k = 0; k < routed.Count; k++)
                {
                    closeGrid.ToCell(routed[k].x, routed[k].y, out _, out _, out int rcIdx);
                    if (closeGrid.densityNorm[rcIdx] < 0.025f) emptyPts++;
                }
                if (routeLen > Mathf.Max(1f, bestGapD) * 1.72f && ((float)emptyPts / routed.Count) > 0.50f) return false;
            }

            var branches = ExtractNewBranchSegments(routed, 420f, 190f);
            if (branches.Count == 0) return false;

            corridorSeq++;
            bool addedAny = false;
            float smoothR = Mathf.Max(260f, p.turnRadiusSmooth > 0f ? p.turnRadiusSmooth : 320f);
            for (int bIdx = 0; bIdx < branches.Count; bIdx++)
            {
                var rawSeg = branches[bIdx];
                var smPts = ResamplePolyline(FilletPolyline(DouglasPeucker(rawSeg, 175f), smoothR), 95f);
                smPts[0].x = rawSeg[0].x; smPts[0].y = rawSeg[0].y;
                smPts[smPts.Count - 1].x = rawSeg[rawSeg.Count - 1].x; smPts[smPts.Count - 1].y = rawSeg[rawSeg.Count - 1].y;
                ClassifyElevation(smPts, grid, p);
                var bp = EnqueueBlueprint($"hw_v6_ring_{corridorSeq}_{bIdx}", smPts, "ring_closure", "主城空缺扇区有机环线合龙", 1200f);
                if (bp != null) addedAny = true;
            }
            return addedAny;
        }

        public void BuildTopology(IHighwaySimContext sim, HighwayParams overrideParams = null, bool activeBuilding = false)
        {
            var p = overrideParams ?? hwParams;
            bool changed = true;
            int guard = 0;
            while (changed && guard < 48)
            {
                changed = false;
                guard++;
                // v9.12 预计算高速边 AABB，95% 以上不相交的高速对 O(1) 直接跳过
                int ec = edges.Count;
                float[] eMinX = new float[ec], eMinY = new float[ec], eMaxX = new float[ec], eMaxY = new float[ec];
                for (int i = 0; i < ec; i++)
                {
                    var pts = edges[i].pts;
                    float x0 = 1e9f, y0 = 1e9f, x1 = -1e9f, y1 = -1e9f;
                    for (int k = 0; k < pts.Count; k++)
                    {
                        float px = pts[k].x, py = pts[k].y;
                        if (px < x0) x0 = px; if (px > x1) x1 = px;
                        if (py < y0) y0 = py; if (py > y1) y1 = py;
                    }
                    eMinX[i] = x0; eMinY[i] = y0; eMaxX[i] = x1; eMaxY[i] = y1;
                }
                bool broke = false;
                for (int i = 0; i < ec && !broke; i++)
                {
                    for (int j = i + 1; j < ec && !broke; j++)
                    {
                        if (eMaxX[i] < eMinX[j] || eMaxX[j] < eMinX[i] || eMaxY[i] < eMinY[j] || eMaxY[j] < eMinY[i]) continue;
                        var eA = edges[i]; var eB = edges[j];
                        if (eA.fromId == eB.fromId || eA.fromId == eB.toId || eA.toId == eB.fromId || eA.toId == eB.toId) continue;
                        for (int a = 0; a < eA.pts.Count - 1 && !broke; a++)
                        {
                            var a0 = eA.pts[a]; var a1 = eA.pts[a + 1];
                            float ax0 = a0.x < a1.x ? a0.x : a1.x, ax1 = a0.x > a1.x ? a0.x : a1.x;
                            float ay0 = a0.y < a1.y ? a0.y : a1.y, ay1 = a0.y > a1.y ? a0.y : a1.y;
                            if (ax1 < eMinX[j] || ax0 > eMaxX[j] || ay1 < eMinY[j] || ay0 > eMaxY[j]) continue;
                            for (int b = 0; b < eB.pts.Count - 1; b++)
                            {
                                var b0 = eB.pts[b]; var b1 = eB.pts[b + 1];
                                if ((b0.x < ax0 && b1.x < ax0) || (b0.x > ax1 && b1.x > ax1) ||
                                    (b0.y < ay0 && b1.y < ay0) || (b0.y > ay1 && b1.y > ay1)) continue;
                                var hit = SegIntersectHw(a0, a1, b0, b1);
                                if (hit.hit)
                                {
                                    var jNode = AddNode("jct_" + guard, hit.x, hit.y, "interchange");
                                    SplitEdgeAt(j, b, jNode);
                                    SplitEdgeAt(i, a, jNode);
                                    changed = true;
                                    broke = true;
                                    break;
                                }
                            }
                        }
                    }
                }
            }

            for (int nIdx = 0; nIdx < nodes.Count; nIdx++)
            {
                var nd = nodes[nIdx];
                for (int i = 0; i < edges.Count; i++)
                {
                    var e = edges[i];
                    if (e.fromId == nd.id || e.toId == nd.id) continue;
                    for (int a = 0; a < e.pts.Count - 1; a++)
                    {
                        var pr = TensorPolyClip.DistToSegment(nd.x, nd.y, e.pts[a].x, e.pts[a].y, e.pts[a + 1].x, e.pts[a + 1].y);
                        if (pr.dist < 48f && a > 0 && a < e.pts.Count - 2)
                        {
                            SplitEdgeAt(i, a, nd);
                            break;
                        }
                    }
                }
            }

            bool isMidBuild = activeBuilding || plannedCorridors.Count > 0;
            if (!isMidBuild) PruneMicroCrossingStubs(sim);

            for (int i = 0; i < nodes.Count; i++)
            {
                var n = nodes[i];
                n.arms.Clear(); n.ramps.Clear(); n.isInterchange = false; n.jctType = "none"; n.exclusionRadius = 0f;
            }

            var nodeMap = new Dictionary<string, HighwayNode>(nodes.Count);
            for (int i = 0; i < nodes.Count; i++) nodeMap[nodes[i].id] = nodes[i];

            for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i];
                if (nodeMap.TryGetValue(e.fromId, out var nA))
                    nA.arms.Add(new HighwayArm { edge = e, fromStart = true, angle = EdgeArmAngle(e, true) });
                if (nodeMap.TryGetValue(e.toId, out var nB))
                    nB.arms.Add(new HighwayArm { edge = e, fromStart = false, angle = EdgeArmAngle(e, false) });
            }

            int jct3 = 0, jct4 = 0;
            for (int i = 0; i < nodes.Count; i++)
            {
                var n = nodes[i];
                n.degree = n.arms.Count;
                if (n.degree >= 3)
                {
                    n.isInterchange = true;
                    n.jctType = n.degree == 3 ? "3way" : (n.degree == 4 ? "4way" : "multi");
                    if (n.degree == 3) jct3++; else jct4++;
                    n.exclusionRadius = n.degree == 3 ? 110f : 145f;
                    n.arms.Sort((a, b) => a.angle.CompareTo(b.angle));
                    BuildJctRamps(n);
                }
            }

            BuildServiceICs(sim, p);

            float totalLen = 0f, elevLen = 0f, tunLen = 0f;
            for (int i = 0; i < edges.Count; i++)
            {
                var ep = edges[i].pts;
                for (int k = 0; k < ep.Count - 1; k++)
                {
                    float d = Vec2.Hypot(ep[k + 1].x - ep[k].x, ep[k + 1].y - ep[k].y);
                    totalLen += d;
                    if (ep[k].elev == "elevated") elevLen += d;
                    else if (ep[k].elev == "tunnel") tunLen += d;
                }
            }

            demandStats = new DemandStats
            {
                totalKm = Mathf.Round((totalLen / 1000f) * 10f) / 10f,
                corridorsBuilt = corridorSeq,
                jct3Way = jct3,
                jct4Way = jct4,
                serviceICs = serviceICs.Count,
                elevatedPct = totalLen > 1f ? Mathf.RoundToInt((elevLen / totalLen) * 100f) : 0,
                tunnelPct = totalLen > 1f ? Mathf.RoundToInt((tunLen / totalLen) * 100f) : 0,
            };
            edgesVersion++;
        }

        void PruneMicroCrossingStubs(IHighwaySimContext sim)
        {
            var towns = new List<HubInfo>();
            if (sim?.Field?.hubs != null)
            {
                for (int i = 0; i < sim.Field.hubs.Count; i++)
                {
                    var h = sim.Field.hubs[i];
                    if (h.role != "main" && h.era != "medieval_near") towns.Add(h);
                }
            }
            bool NearTown(HighwayNode nd)
            {
                for (int i = 0; i < towns.Count; i++)
                    if (Vec2.Hypot(nd.x - towns[i].x, nd.y - towns[i].y) < 620f) return true;
                return false;
            }
            var activeBpTips = new List<RoadPoint>();
            for (int i = 0; i < plannedCorridors.Count; i++)
            {
                var bp = plannedCorridors[i];
                if (bp.builtIdx > 0 && bp.builtIdx < bp.pts.Count) activeBpTips.Add(bp.pts[bp.builtIdx]);
            }
            bool NearBpTip(HighwayNode nd)
            {
                for (int i = 0; i < activeBpTips.Count; i++)
                    if (Vec2.Hypot(nd.x - activeBpTips[i].x, nd.y - activeBpTips[i].y) < 220f) return true;
                return false;
            }

            var deg = new Dictionary<string, int>();
            for (int i = 0; i < edges.Count; i++)
            {
                deg[edges[i].fromId] = (deg.TryGetValue(edges[i].fromId, out int d1) ? d1 : 0) + 1;
                deg[edges[i].toId] = (deg.TryGetValue(edges[i].toId, out int d2) ? d2 : 0) + 1;
            }
            var nodeMap = new Dictionary<string, HighwayNode>(nodes.Count);
            for (int i = 0; i < nodes.Count; i++) nodeMap[nodes[i].id] = nodes[i];

            edges.RemoveAll(e =>
            {
                if (!string.IsNullOrEmpty(e.inProgressBpId)) return false;
                if (!nodeMap.TryGetValue(e.fromId, out var nA) || !nodeMap.TryGetValue(e.toId, out var nB) || e.fromId == e.toId) return true;
                float len = PolylineLength(e.pts);
                bool deadA = (deg.TryGetValue(e.fromId, out int da) ? da : 0) == 1 && !NearTown(nA) && !NearBpTip(nA);
                bool deadB = (deg.TryGetValue(e.toId, out int db) ? db : 0) == 1 && !NearTown(nB) && !NearBpTip(nB);
                return (deadA || deadB) && len < 340f;
            });

            var used = new HashSet<string>();
            for (int i = 0; i < edges.Count; i++) { used.Add(edges[i].fromId); used.Add(edges[i].toId); }
            nodes.RemoveAll(n => !used.Contains(n.id));
        }

        static float EdgeArmAngle(HighwayEdge edge, bool fromStart)
        {
            var pts = edge.pts;
            if (pts.Count < 2) return 0f;
            if (fromStart)
            {
                var p0 = pts[0]; var p1 = pts[Mathf.Min(2, pts.Count - 1)];
                return Mathf.Atan2(p1.y - p0.y, p1.x - p0.x);
            }
            var e0 = pts[pts.Count - 1]; var e1 = pts[Mathf.Max(0, pts.Count - 3)];
            return Mathf.Atan2(e1.y - e0.y, e1.x - e0.x);
        }

        void SplitEdgeAt(int edgeIdx, int segIdx, HighwayNode jNode)
        {
            var e = edges[edgeIdx];
            string elev = e.pts[segIdx].elev ?? "surface";
            float z = e.pts[segIdx].z;
            var midPt = new RoadPoint(jNode.x, jNode.y, 0f, "built", z, elev);

            var pts1 = e.pts.GetRange(0, segIdx + 1);
            while (pts1.Count >= 2)
            {
                var a = pts1[pts1.Count - 2]; var b = pts1[pts1.Count - 1];
                float v1x = a.x - b.x, v1y = a.y - b.y, v2x = midPt.x - b.x, v2y = midPt.y - b.y;
                float l1 = Vec2.Hypot(v1x, v1y), l2 = Vec2.Hypot(v2x, v2y);
                if (l2 < 12f || (l1 > 1f && l2 > 1f && (v1x * v2x + v1y * v2y) / (l1 * l2) > -0.25f))
                    pts1.RemoveAt(pts1.Count - 1);
                else break;
            }
            pts1.Add(midPt.Clone());

            var pts2 = e.pts.GetRange(segIdx + 1, e.pts.Count - (segIdx + 1));
            while (pts2.Count >= 2)
            {
                var b = pts2[0]; var c = pts2[1];
                float v1x = midPt.x - b.x, v1y = midPt.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
                float l1 = Vec2.Hypot(v1x, v1y), l2 = Vec2.Hypot(v2x, v2y);
                if (l1 < 12f || (l1 > 1f && l2 > 1f && (v1x * v2x + v1y * v2y) / (l1 * l2) > -0.25f))
                    pts2.RemoveAt(0);
                else break;
            }
            pts2.Insert(0, midPt.Clone());

            var e1 = new HighwayEdge
            {
                id = e.id + "_a", fromId = e.fromId, toId = jNode.id, kind = e.kind,
                order = e.order, purpose = e.purpose, flow = e.flow, birthT = e.birthT,
                locked = e.locked, inProgressBpId = e.inProgressBpId, pts = pts1,
            };
            var e2 = new HighwayEdge
            {
                id = e.id + "_b", fromId = jNode.id, toId = e.toId, kind = e.kind,
                order = e.order, purpose = e.purpose, flow = e.flow, birthT = e.birthT,
                locked = e.locked, inProgressBpId = e.inProgressBpId, pts = pts2,
            };
            edges.RemoveAt(edgeIdx);
            edges.Insert(edgeIdx, e2);
            edges.Insert(edgeIdx, e1);
        }

        static void BuildJctRamps(HighwayNode node)
        {
            var arms = node.arms;
            float reach = node.degree == 3 ? 115f : 140f;
            for (int i = 0; i < arms.Count; i++)
            {
                var a1 = arms[i];
                var a2 = arms[(i + 1) % arms.Count];
                var p1 = new RoadPoint(node.x + Mathf.Cos(a1.angle) * reach, node.y + Mathf.Sin(a1.angle) * reach, 0f, "built", 3.5f);
                var p2 = new RoadPoint(node.x + Mathf.Cos(a2.angle) * reach, node.y + Mathf.Sin(a2.angle) * reach, 0f, "built", 3.5f);
                var c1 = new RoadPoint(node.x + Mathf.Cos(a1.angle) * (reach * 0.36f), node.y + Mathf.Sin(a1.angle) * (reach * 0.36f), 0f, "built", 7.5f);
                var c2 = new RoadPoint(node.x + Mathf.Cos(a2.angle) * (reach * 0.36f), node.y + Mathf.Sin(a2.angle) * (reach * 0.36f), 0f, "built", 7.5f);
                node.ramps.Add(CubicBezier3(p1, c1, c2, p2, 12));
            }
            if (node.degree == 4)
            {
                for (int i = 0; i < 2; i++)
                {
                    var a1 = arms[i]; var a2 = arms[i + 2];
                    var p1 = new RoadPoint(node.x + Mathf.Cos(a1.angle) * (reach * 0.85f), node.y + Mathf.Sin(a1.angle) * (reach * 0.85f), 0f, "built", 4f);
                    var p2 = new RoadPoint(node.x + Mathf.Cos(a2.angle) * (reach * 0.85f), node.y + Mathf.Sin(a2.angle) * (reach * 0.85f), 0f, "built", 4f);
                    float perp = a1.angle + Mathf.PI * 0.5f;
                    var c1 = new RoadPoint(node.x + Mathf.Cos(perp) * 46f, node.y + Mathf.Sin(perp) * 46f, 0f, "built", 9.5f);
                    node.ramps.Add(CubicBezier3(p1, c1, c1, p2, 12));
                }
            }
        }

        struct IcCand
        {
            public float x, y, hwAngle, roadAngle, prio;
            public string kind, label;
        }

        void BuildServiceICs(IHighwaySimContext sim, HighwayParams p)
        {
            serviceICs.Clear();
            if (sim == null || edges.Count == 0) return;

            float minSp = Mathf.Max(450f, p.icMinSpacing > 0f ? p.icMinSpacing : 850f);
            var jcts = new List<HighwayNode>();
            for (int i = 0; i < nodes.Count; i++) if (nodes[i].isInterchange) jcts.Add(nodes[i]);

            var candidates = new List<IcCand>();
            var timed = sim.TimedRoads;
            if (timed != null)
            {
                // v9.12 三级 AABB 粗筛（高速边 AABB × 主干道 AABB × 线段 AABB），彻底消灭 3,100 万次无效求交（219ms → <2ms！）
                var majorRoads = new List<RoadLine>(256);
                var mrMinX = new List<float>(256);
                var mrMinY = new List<float>(256);
                var mrMaxX = new List<float>(256);
                var mrMaxY = new List<float>(256);
                for (int i = 0; i < timed.Count; i++)
                {
                    var r = timed[i];
                    if (r.tier != "major" || r.pts == null || r.pts.Count < 2) continue;
                    float x0 = 1e9f, y0 = 1e9f, x1 = -1e9f, y1 = -1e9f;
                    bool hasBuilt = false;
                    for (int s = 0; s < r.pts.Count; s++)
                    {
                        var pt = r.pts[s];
                        if (pt.birthT > 0.5f) continue;
                        hasBuilt = true;
                        if (pt.x < x0) x0 = pt.x; if (pt.x > x1) x1 = pt.x;
                        if (pt.y < y0) y0 = pt.y; if (pt.y > y1) y1 = pt.y;
                    }
                    if (!hasBuilt) continue;
                    majorRoads.Add(r);
                    mrMinX.Add(x0); mrMinY.Add(y0); mrMaxX.Add(x1); mrMaxY.Add(y1);
                }

                var edgeCandidates = new List<int>(64);
                for (int ei = 0; ei < edges.Count; ei++)
                {
                    var ep = edges[ei].pts;
                    if (ep == null || ep.Count < 2) continue;
                    float ex0 = 1e9f, ey0 = 1e9f, ex1 = -1e9f, ey1 = -1e9f;
                    for (int k = 0; k < ep.Count; k++)
                    {
                        float px = ep[k].x, py = ep[k].y;
                        if (px < ex0) ex0 = px; if (px > ex1) ex1 = px;
                        if (py < ey0) ey0 = py; if (py > ey1) ey1 = py;
                    }
                    edgeCandidates.Clear();
                    for (int m = 0; m < majorRoads.Count; m++)
                    {
                        if (mrMaxX[m] < ex0 || mrMinX[m] > ex1 || mrMaxY[m] < ey0 || mrMinY[m] > ey1) continue;
                        edgeCandidates.Add(m);
                    }
                    if (edgeCandidates.Count == 0) continue;

                    for (int k = 0; k < ep.Count - 1; k++)
                    {
                        var ha = ep[k]; var hb = ep[k + 1];
                        if (ha.elev == "tunnel" || hb.elev == "tunnel") continue;
                        float hx0 = ha.x < hb.x ? ha.x : hb.x, hx1 = ha.x > hb.x ? ha.x : hb.x;
                        float hy0 = ha.y < hb.y ? ha.y : hb.y, hy1 = ha.y > hb.y ? ha.y : hb.y;
                        float hwAngle = Mathf.Atan2(hb.y - ha.y, hb.x - ha.x);

                        for (int ci = 0; ci < edgeCandidates.Count; ci++)
                        {
                            int m = edgeCandidates[ci];
                            if (mrMaxX[m] < hx0 || mrMinX[m] > hx1 || mrMaxY[m] < hy0 || mrMinY[m] > hy1) continue;
                            var mr = majorRoads[m].pts;
                            for (int s = 0; s < mr.Count - 1; s++)
                            {
                                var ma = mr[s]; var mb = mr[s + 1];
                                if (ma.birthT > 0.5f || mb.birthT > 0.5f) continue;
                                if ((ma.x < hx0 && mb.x < hx0) || (ma.x > hx1 && mb.x > hx1) ||
                                    (ma.y < hy0 && mb.y < hy0) || (ma.y > hy1 && mb.y > hy1)) continue;
                                var hit = SegIntersectHw(ha, hb, ma, mb);
                                if (hit.hit)
                                {
                                    float roadAngle = Mathf.Atan2(mb.y - ma.y, mb.x - ma.x);
                                    float angDiff = Mathf.Abs(hwAngle - roadAngle) % Mathf.PI;
                                    if (angDiff > Mathf.PI * 0.5f) angDiff = Mathf.PI - angDiff;
                                    candidates.Add(new IcCand
                                    {
                                        x = hit.x, y = hit.y, hwAngle = hwAngle, roadAngle = roadAngle,
                                        prio = angDiff + 0.4f, kind = "diamond",
                                    });
                                }
                            }
                        }
                    }
                }
            }

            for (int di = 0; di < demandNodes.Count; di++)
            {
                var dn = demandNodes[di];
                float bestD = 1e9f, bestAng = 0f;
                bool hasPt = false; Vec2 bestPt = default;
                for (int ei = 0; ei < edges.Count; ei++)
                {
                    var ep = edges[ei].pts;
                    for (int k = 0; k < ep.Count - 1; k++)
                    {
                        if (ep[k].elev == "tunnel") continue;
                        var r = TensorPolyClip.DistToSegment(dn.x, dn.y, ep[k].x, ep[k].y, ep[k + 1].x, ep[k + 1].y);
                        if (r.dist < bestD) { bestD = r.dist; bestPt = new Vec2(r.x, r.y); bestAng = r.angle; hasPt = true; }
                    }
                }
                if (hasPt && bestD < 720f)
                {
                    candidates.Add(new IcCand
                    {
                        x = bestPt.x, y = bestPt.y, hwAngle = bestAng, roadAngle = bestAng + Mathf.PI * 0.5f,
                        prio = 5.0f, kind = dn.kind == "town" ? "gateway" : "diamond", label = dn.label,
                    });
                }
            }

            candidates.Sort((a, b) => b.prio.CompareTo(a.prio));
            for (int i = 0; i < candidates.Count; i++)
            {
                var c = candidates[i];
                bool nearJct = false;
                for (int j = 0; j < jcts.Count; j++)
                    if (Vec2.Hypot(jcts[j].x - c.x, jcts[j].y - c.y) < 320f) { nearJct = true; break; }
                if (nearJct) continue;
                bool nearIc = false;
                for (int j = 0; j < serviceICs.Count; j++)
                    if (Vec2.Hypot(serviceICs[j].x - c.x, serviceICs[j].y - c.y) < minSp) { nearIc = true; break; }
                if (nearIc) continue;
                int seq = serviceICs.Count + 1;
                serviceICs.Add(new ServiceIC
                {
                    id = "ic_" + seq,
                    x = c.x, y = c.y,
                    hwAngle = c.hwAngle, roadAngle = c.roadAngle,
                    kind = c.kind,
                    label = string.IsNullOrEmpty(c.label) ? ("IC-" + seq) : c.label,
                });
            }
        }

        bool InProtectedCenter(float x, float y)
        {
            if (_activeSubcentersRef == null) return false;
            for (int i = 0; i < _activeSubcentersRef.Count; i++)
            {
                var sc = _activeSubcentersRef[i];
                if (Vec2.Hypot(x - sc.x, y - sc.y) < (sc.level == 1 ? 330f : 270f)) return true;
            }
            return false;
        }

        public List<HighwayNode> GetInterchanges()
        {
            var res = new List<HighwayNode>();
            for (int i = 0; i < nodes.Count; i++)
            {
                var n = nodes[i];
                if (!n.isInterchange) continue;
                if (_activeTerrainRef != null && _activeTerrainRef.IsFeatureBlocked(n.x, n.y, 0f)) continue;
                if (InProtectedCenter(n.x, n.y)) continue;
                res.Add(n);
            }
            return res;
        }

        public List<ServiceIC> GetServiceICs()
        {
            var res = new List<ServiceIC>();
            for (int i = 0; i < serviceICs.Count; i++)
            {
                var ic = serviceICs[i];
                if (_activeTerrainRef != null && _activeTerrainRef.IsFeatureBlocked(ic.x, ic.y, 0f)) continue;
                if (InProtectedCenter(ic.x, ic.y)) continue;
                res.Add(ic);
            }
            return res;
        }
    }
}
