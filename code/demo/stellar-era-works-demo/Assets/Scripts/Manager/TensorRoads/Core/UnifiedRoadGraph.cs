using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 roads/road_graph.js：
    /// 统一平面化拓扑路网图（全层级求交打断 + T 型吸附 + 双层 hw/st 隔离 + IC 匝道衔接 + 加权 A* 寻路）。
    /// </summary>
    public sealed class UnifiedRoadGraph
    {
        public sealed class GraphNode
        {
            public int id;
            public float x;
            public float y;
            public string layer; // "st" | "hw"
        }

        public struct GraphEdge
        {
            public int u;
            public int v;
            public string tier;
            public float dist;
            public float cost;
        }

        public struct AdjEdge
        {
            public int to;
            public string tier;
            public float dist;
            public float cost;
        }

        public sealed class PathSegment
        {
            public GraphNode a;
            public GraphNode b;
            public string tier;
            public float dist;
        }

        public sealed class PathResult
        {
            public bool found;
            public string reason;
            public GraphNode startNode;
            public GraphNode endNode;
            public List<PathSegment> segments = new List<PathSegment>();
            public float totalDist;
            public Dictionary<string, float> tierDist = new Dictionary<string, float>();
        }

        sealed class RawSeg
        {
            public float ax, ay, bx, by;
            public string tier;
            public List<float> splits = new List<float>(4) { 0f, 1f };
        }

        struct HeapNode { public int id; public double f; }

        sealed class MinHeap
        {
            readonly List<HeapNode> _a = new List<HeapNode>(256);
            public int Count => _a.Count;
            public void Push(HeapNode item)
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
            public HeapNode Pop()
            {
                var top = _a[0];
                int last = _a.Count - 1;
                var item = _a[last];
                _a.RemoveAt(last);
                if (_a.Count > 0)
                {
                    _a[0] = item;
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

        static float TierSpeed(string tier)
        {
            switch (tier)
            {
                case "highway": return 2.6f;
                case "trade": return 1.55f;
                case "major": return 1.45f;
                case "arterial": return 1.0f;
                case "minor": return 0.68f;
                case "ramp": return 1.15f;
                default: return 1.0f;
            }
        }

        public readonly List<GraphNode> nodes = new List<GraphNode>();
        public readonly List<GraphEdge> edges = new List<GraphEdge>();
        public readonly List<List<AdjEdge>> adj = new List<List<AdjEdge>>();

        public int NodeCount => nodes.Count;
        public int EdgeCount => edges.Count;
        public int Components { get; private set; }

        readonly Dictionary<long, List<int>> _nodeGrid = new Dictionary<long, List<int>>();
        float _cellSize = 80f;
        int[] _compId;
        int _mainCid;

        static long PackKey(int gx, int gy)
        {
            return ((long)gx << 32) ^ (uint)gy;
        }

        public void BuildFromSim(PureRoadGrowthSim sim)
        {
            nodes.Clear();
            edges.Clear();
            adj.Clear();
            _nodeGrid.Clear();
            Components = 0;

            bool isMed = sim.isMedieval;
            float cellSize = isMed ? 75f : 180f;
            float snapTol = isMed ? 28f : 48f;
            float weldTol = isMed ? 5.5f : 8.5f;
            _cellSize = cellSize;

            var rawSegs = new List<RawSeg>(2048);
            void PushPolyline(List<RoadPoint> pts, string tier, bool onlyBuilt)
            {
                if (pts == null || pts.Count < 2) return;
                for (int i = 0; i < pts.Count - 1; i++)
                {
                    var a = pts[i]; var b = pts[i + 1];
                    if (onlyBuilt && (a.birthT > 0.5f || b.birthT > 0.5f)) continue;
                    if (Vec2.Hypot(b.x - a.x, b.y - a.y) < 1.5f) continue;
                    rawSegs.Add(new RawSeg { ax = a.x, ay = a.y, bx = b.x, by = b.y, tier = tier });
                }
            }

            for (int i = 0; i < sim.medievalRoadsArchive.Count; i++)
            {
                var mr = sim.medievalRoadsArchive[i];
                PushPolyline(mr.pts, mr.upgraded ? "major" : mr.tier, false);
            }
            for (int i = 0; i < sim.ringBoulevardRoads.Count; i++) PushPolyline(sim.ringBoulevardRoads[i].pts, "major", false);
            for (int i = 0; i < sim.timedRoads.Count; i++) PushPolyline(sim.timedRoads[i].pts, sim.timedRoads[i].tier, true);
            for (int i = 0; i < sim.playerRoads.Count; i++) PushPolyline(sim.playerRoads[i].pts, sim.playerRoads[i].tier ?? "major", false);
            for (int i = 0; i < sim.tradeRoads.Count; i++) PushPolyline(sim.tradeRoads[i].pts, "trade", false);
            for (int i = 0; i < sim.upgradedTradeRoads.Count; i++) PushPolyline(sim.upgradedTradeRoads[i].pts, "arterial", false);
            for (int i = 0; i < sim.timedHighways.Count; i++) PushPolyline(sim.timedHighways[i].pts, "highway", false);

            if (rawSegs.Count == 0) return;

            var segGrid = new Dictionary<long, List<int>>(rawSegs.Count);
            for (int i = 0; i < rawSegs.Count; i++)
            {
                var s = rawSegs[i];
                int minGx = Mathf.FloorToInt((Mathf.Min(s.ax, s.bx) - snapTol) / cellSize);
                int maxGx = Mathf.FloorToInt((Mathf.Max(s.ax, s.bx) + snapTol) / cellSize);
                int minGy = Mathf.FloorToInt((Mathf.Min(s.ay, s.by) - snapTol) / cellSize);
                int maxGy = Mathf.FloorToInt((Mathf.Max(s.ay, s.by) + snapTol) / cellSize);
                for (int gx = minGx; gx <= maxGx; gx++)
                {
                    for (int gy = minGy; gy <= maxGy; gy++)
                    {
                        long k = PackKey(gx, gy);
                        if (!segGrid.TryGetValue(k, out var arr)) { arr = new List<int>(8); segGrid[k] = arr; }
                        arr.Add(i);
                    }
                }
            }

            var checkedPairs = new HashSet<long>();
            foreach (var arr in segGrid.Values)
            {
                int len = arr.Count;
                if (len < 2 || len > 450) continue;
                for (int i = 0; i < len; i++)
                {
                    int ia = arr[i];
                    var sa = rawSegs[ia];
                    for (int j = i + 1; j < len; j++)
                    {
                        int ib = arr[j];
                        long pk = ia < ib ? (((long)ia << 32) | (uint)ib) : (((long)ib << 32) | (uint)ia);
                        if (!checkedPairs.Add(pk)) continue;
                        var sb = rawSegs[ib];
                        if ((sa.tier == "highway") != (sb.tier == "highway")) continue;
                        var hit = TensorPolyClip.SegIntersect(sa.ax, sa.ay, sa.bx, sa.by, sb.ax, sb.ay, sb.bx, sb.by, 0.001f, 0.999f, 0.001f, 0.999f);
                        if (hit.hit)
                        {
                            sa.splits.Add(hit.t);
                            sb.splits.Add(hit.u);
                        }
                    }
                }
            }

            var extraConnectors = new List<RawSeg>();
            void SnapEndpoint(float px, float py, int srcIdx, string srcTier)
            {
                int gx = Mathf.FloorToInt(px / cellSize), gy = Mathf.FloorToInt(py / cellSize);
                int bestIdx = -1;
                TensorPolyClip.SegDistResult bestProj = default;
                float bestD = snapTol;
                for (int dx = -1; dx <= 1; dx++)
                {
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        if (!segGrid.TryGetValue(PackKey(gx + dx, gy + dy), out var arr)) continue;
                        for (int k = 0; k < arr.Count; k++)
                        {
                            int ti = arr[k];
                            if (ti == srcIdx) continue;
                            var ts = rawSegs[ti];
                            if ((srcTier == "highway") != (ts.tier == "highway")) continue;
                            var pr = TensorPolyClip.DistToSegment(px, py, ts.ax, ts.ay, ts.bx, ts.by);
                            if (pr.dist > 0.5f && pr.dist < bestD)
                            {
                                bestD = pr.dist; bestIdx = ti; bestProj = pr;
                            }
                        }
                    }
                }
                if (bestIdx >= 0)
                {
                    if (bestProj.t > 0.01f && bestProj.t < 0.99f) rawSegs[bestIdx].splits.Add(bestProj.t);
                    extraConnectors.Add(new RawSeg
                    {
                        ax = px, ay = py, bx = bestProj.x, by = bestProj.y,
                        tier = (srcTier == "highway" || rawSegs[bestIdx].tier == "highway") ? "ramp" : srcTier,
                    });
                }
            }

            var endpointCounts = new Dictionary<long, int>(rawSegs.Count * 2);
            for (int i = 0; i < rawSegs.Count; i++)
            {
                var s = rawSegs[i];
                long k1 = PackKey(Mathf.RoundToInt(s.ax / 4f), Mathf.RoundToInt(s.ay / 4f));
                long k2 = PackKey(Mathf.RoundToInt(s.bx / 4f), Mathf.RoundToInt(s.by / 4f));
                endpointCounts[k1] = (endpointCounts.TryGetValue(k1, out int c1) ? c1 : 0) + 1;
                endpointCounts[k2] = (endpointCounts.TryGetValue(k2, out int c2) ? c2 : 0) + 1;
            }
            for (int i = 0; i < rawSegs.Count; i++)
            {
                var s = rawSegs[i];
                long k1 = PackKey(Mathf.RoundToInt(s.ax / 4f), Mathf.RoundToInt(s.ay / 4f));
                long k2 = PackKey(Mathf.RoundToInt(s.bx / 4f), Mathf.RoundToInt(s.by / 4f));
                if (endpointCounts[k1] == 1) SnapEndpoint(s.ax, s.ay, i, s.tier);
                if (endpointCounts[k2] == 1) SnapEndpoint(s.bx, s.by, i, s.tier);
            }

            var weldGridSt = new Dictionary<long, List<int>>();
            var weldGridHw = new Dictionary<long, List<int>>();
            float weldCell = Mathf.Max(10f, weldTol * 2f);

            int GetOrCreateNode(float x, float y, string layer)
            {
                var wg = layer == "hw" ? weldGridHw : weldGridSt;
                int gx = Mathf.FloorToInt(x / weldCell), gy = Mathf.FloorToInt(y / weldCell);
                for (int dx = -1; dx <= 1; dx++)
                {
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        if (!wg.TryGetValue(PackKey(gx + dx, gy + dy), out var arr)) continue;
                        for (int k = 0; k < arr.Count; k++)
                        {
                            int nid = arr[k];
                            var nd = nodes[nid];
                            if (Vec2.Hypot(nd.x - x, nd.y - y) <= weldTol) return nid;
                        }
                    }
                }
                int id = nodes.Count;
                nodes.Add(new GraphNode { id = id, x = x, y = y, layer = layer });
                adj.Add(new List<AdjEdge>(4));
                long key = PackKey(gx, gy);
                if (!wg.TryGetValue(key, out var list)) { list = new List<int>(4); wg[key] = list; }
                list.Add(id);
                return id;
            }

            var edgeDedup = new HashSet<long>();
            void AddEdge(int u, int v, string tier)
            {
                if (u == v) return;
                long ek = u < v ? (((long)u << 32) | (uint)v) : (((long)v << 32) | (uint)u);
                if (!edgeDedup.Add(ek)) return;
                var nu = nodes[u]; var nv = nodes[v];
                float dist = Vec2.Hypot(nv.x - nu.x, nv.y - nu.y);
                if (dist < 0.5f) return;
                float cost = dist / TierSpeed(tier);
                edges.Add(new GraphEdge { u = u, v = v, tier = tier, dist = dist, cost = cost });
                adj[u].Add(new AdjEdge { to = v, tier = tier, dist = dist, cost = cost });
                adj[v].Add(new AdjEdge { to = u, tier = tier, dist = dist, cost = cost });
            }

            var icRampLinks = new List<(Vec2 hwPt, Vec2 stPt)>();
            if (!isMed && sim.timedServiceICs.Count > 0)
            {
                for (int icIdx = 0; icIdx < sim.timedServiceICs.Count; icIdx++)
                {
                    var ic = sim.timedServiceICs[icIdx];
                    int bestHwIdx = -1, bestStIdx = -1;
                    float bestHwD = 150f, bestStD = 320f;
                    TensorPolyClip.SegDistResult bestHwProj = default, bestStProj = default;
                    for (int i = 0; i < rawSegs.Count; i++)
                    {
                        var rs = rawSegs[i];
                        var pr = TensorPolyClip.DistToSegment(ic.x, ic.y, rs.ax, rs.ay, rs.bx, rs.by);
                        if (rs.tier == "highway")
                        {
                            if (pr.dist < bestHwD) { bestHwD = pr.dist; bestHwIdx = i; bestHwProj = pr; }
                        }
                        else
                        {
                            float wDist = rs.tier == "major" ? pr.dist * 0.72f : pr.dist;
                            if (wDist < bestStD) { bestStD = wDist; bestStIdx = i; bestStProj = pr; }
                        }
                    }
                    if (bestHwIdx >= 0 && bestStIdx >= 0)
                    {
                        if (bestHwProj.t > 0.01f && bestHwProj.t < 0.99f) rawSegs[bestHwIdx].splits.Add(bestHwProj.t);
                        if (bestStProj.t > 0.01f && bestStProj.t < 0.99f) rawSegs[bestStIdx].splits.Add(bestStProj.t);
                        icRampLinks.Add((new Vec2(bestHwProj.x, bestHwProj.y), new Vec2(bestStProj.x, bestStProj.y)));
                    }
                }
            }

            for (int i = 0; i < rawSegs.Count; i++)
            {
                var s = rawSegs[i];
                string layer = s.tier == "highway" ? "hw" : "st";
                s.splits.Sort();
                float prevT = s.splits[0];
                int prevN = GetOrCreateNode(s.ax + (s.bx - s.ax) * prevT, s.ay + (s.by - s.ay) * prevT, layer);
                for (int k = 1; k < s.splits.Count; k++)
                {
                    float t = s.splits[k];
                    if (t - prevT < 1e-4f) continue;
                    int curN = GetOrCreateNode(s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t, layer);
                    AddEdge(prevN, curN, s.tier);
                    prevT = t; prevN = curN;
                }
            }
            for (int i = 0; i < extraConnectors.Count; i++)
            {
                var c = extraConnectors[i];
                string layer = c.tier == "highway" ? "hw" : "st";
                AddEdge(GetOrCreateNode(c.ax, c.ay, layer), GetOrCreateNode(c.bx, c.by, layer), c.tier);
            }
            for (int i = 0; i < icRampLinks.Count; i++)
            {
                var lk = icRampLinks[i];
                AddEdge(GetOrCreateNode(lk.hwPt.x, lk.hwPt.y, "hw"), GetOrCreateNode(lk.stPt.x, lk.stPt.y, "st"), "ramp");
            }

            BridgeHubs(sim, isMed, AddEdge);

            for (int i = 0; i < nodes.Count; i++)
            {
                var nd = nodes[i];
                long k = PackKey(Mathf.FloorToInt(nd.x / cellSize), Mathf.FloorToInt(nd.y / cellSize));
                if (!_nodeGrid.TryGetValue(k, out var arr)) { arr = new List<int>(4); _nodeGrid[k] = arr; }
                arr.Add(nd.id);
            }

            void ComputeComponents(out int[] compIdOut, out List<List<int>> compNodesOut)
            {
                compIdOut = new int[nodes.Count];
                for (int i = 0; i < compIdOut.Length; i++) compIdOut[i] = -1;
                compNodesOut = new List<List<int>>();
                var stack = new Stack<int>();
                for (int i = 0; i < nodes.Count; i++)
                {
                    if (compIdOut[i] != -1 || adj[i].Count == 0) continue;
                    int cid = compNodesOut.Count;
                    var list = new List<int>();
                    stack.Push(i);
                    compIdOut[i] = cid;
                    while (stack.Count > 0)
                    {
                        int u = stack.Pop();
                        list.Add(u);
                        var ae = adj[u];
                        for (int k = 0; k < ae.Count; k++)
                        {
                            if (compIdOut[ae[k].to] == -1) { compIdOut[ae[k].to] = cid; stack.Push(ae[k].to); }
                        }
                    }
                    compNodesOut.Add(list);
                }
            }

            ComputeComponents(out int[] compId, out var compNodes);
            if (compNodes.Count > 1)
            {
                int mainCid = 0;
                for (int c = 1; c < compNodes.Count; c++)
                    if (compNodes[c].Count > compNodes[mainCid].Count) mainCid = c;
                float maxBridgeDist = isMed ? 110f : 240f;
                for (int c = 0; c < compNodes.Count; c++)
                {
                    if (c == mainCid) continue;
                    int bestU = -1, bestV = -1;
                    float bestD = maxBridgeDist;
                    var list = compNodes[c];
                    int step = Mathf.Max(1, list.Count / 40);
                    for (int li = 0; li < list.Count; li += step)
                    {
                        int u = list[li];
                        var nu = nodes[u];
                        int gx = Mathf.FloorToInt(nu.x / cellSize), gy = Mathf.FloorToInt(nu.y / cellSize);
                        for (int dx = -2; dx <= 2; dx++)
                        {
                            for (int dy = -2; dy <= 2; dy++)
                            {
                                if (!_nodeGrid.TryGetValue(PackKey(gx + dx, gy + dy), out var arr)) continue;
                                for (int k = 0; k < arr.Count; k++)
                                {
                                    int v = arr[k];
                                    if (compId[v] != mainCid) continue;
                                    float d = Vec2.Hypot(nodes[v].x - nu.x, nodes[v].y - nu.y);
                                    if (d < bestD) { bestD = d; bestU = u; bestV = v; }
                                }
                            }
                        }
                    }
                    if (bestU >= 0 && bestV >= 0) AddEdge(bestU, bestV, isMed ? "major" : "ramp");
                }
                ComputeComponents(out compId, out compNodes);
            }

            int mCid = 0;
            for (int c = 1; c < compNodes.Count; c++)
                if (compNodes[c].Count > compNodes[mCid].Count) mCid = c;
            _compId = compId;
            _mainCid = mCid;
            Components = compNodes.Count;
        }

        void BridgeHubs(PureRoadGrowthSim sim, bool isMed, Action<int, int, string> addEdge)
        {
            if (isMed && sim.medievalGates.Count > 0)
            {
                for (int gi = 0; gi < sim.medievalGates.Count; gi++)
                {
                    var g = sim.medievalGates[gi];
                    float inX = g.x - g.nx * 24f, inY = g.y - g.ny * 24f;
                    float outX = g.x + g.nx * 24f, outY = g.y + g.ny * 24f;
                    int bestIn = -1, bestOut = -1;
                    float bestInD = 120f, bestOutD = 120f;
                    for (int i = 0; i < nodes.Count; i++)
                    {
                        var nd = nodes[i];
                        float di = Vec2.Hypot(nd.x - inX, nd.y - inY);
                        if (di < bestInD) { bestInD = di; bestIn = i; }
                        float do2 = Vec2.Hypot(nd.x - outX, nd.y - outY);
                        if (do2 < bestOutD) { bestOutD = do2; bestOut = i; }
                    }
                    if (bestIn >= 0 && bestOut >= 0 && bestIn != bestOut) addEdge(bestIn, bestOut, "trade");
                }
            }

            if (!isMed && sim.timedInterchanges.Count > 0)
            {
                for (int ii = 0; ii < sim.timedInterchanges.Count; ii++)
                {
                    var ic = sim.timedInterchanges[ii];
                    int hwNode = -1, stNode = -1;
                    float hwD = 220f, stD = 260f;
                    for (int i = 0; i < nodes.Count; i++)
                    {
                        var nd = nodes[i];
                        float d = Vec2.Hypot(nd.x - ic.x, nd.y - ic.y);
                        if (d > 260f) continue;
                        bool hasHw = false, hasSt = false;
                        var ae = adj[i];
                        for (int k = 0; k < ae.Count; k++)
                        {
                            if (ae[k].tier == "highway") hasHw = true;
                            else hasSt = true;
                        }
                        if (hasHw && d < hwD) { hwD = d; hwNode = i; }
                        if (hasSt && d < stD) { stD = d; stNode = i; }
                    }
                    if (hwNode >= 0 && stNode >= 0 && hwNode != stNode) addEdge(hwNode, stNode, "ramp");
                }
            }

            if (!isMed && sim.timedHighways.Count > 0)
            {
                for (int hi = 0; hi < sim.timedHighways.Count; hi++)
                {
                    var hw = sim.timedHighways[hi];
                    if (hw.pts == null || hw.pts.Count < 2) continue;
                    RoadPoint[] ends = { hw.pts[0], hw.pts[hw.pts.Count - 1] };
                    for (int eIdx = 0; eIdx < 2; eIdx++)
                    {
                        var endPt = ends[eIdx];
                        int hwNode = -1, stNode = -1;
                        float hwD = 80f, stD = 320f;
                        for (int i = 0; i < nodes.Count; i++)
                        {
                            var nd = nodes[i];
                            float d = Vec2.Hypot(nd.x - endPt.x, nd.y - endPt.y);
                            if (d > 320f) continue;
                            bool hasHw = false, hasSt = false;
                            var ae = adj[i];
                            for (int k = 0; k < ae.Count; k++)
                            {
                                if (ae[k].tier == "highway") hasHw = true;
                                else hasSt = true;
                            }
                            if (hasHw && d < hwD) { hwD = d; hwNode = i; }
                            if (hasSt && d < stD) { stD = d; stNode = i; }
                        }
                        if (hwNode >= 0 && stNode >= 0 && hwNode != stNode) addEdge(hwNode, stNode, "ramp");
                    }
                }
            }
        }

        public int FindNearestNode(float wx, float wy, bool preferMainComp = true)
        {
            int gx = Mathf.FloorToInt(wx / _cellSize), gy = Mathf.FloorToInt(wy / _cellSize);
            int bestId = -1;
            float bestD = float.PositiveInfinity;

            void CheckNode(int id, bool onlyMain)
            {
                if (adj[id].Count == 0) return;
                if (onlyMain && _compId != null && _compId[id] != _mainCid) return;
                var nd = nodes[id];
                float d = Vec2.Hypot(nd.x - wx, nd.y - wy);
                if (d < bestD) { bestD = d; bestId = id; }
            }

            for (int r = 1; r <= 4 && bestId < 0; r++)
            {
                for (int dx = -r; dx <= r; dx++)
                {
                    for (int dy = -r; dy <= r; dy++)
                    {
                        if (!_nodeGrid.TryGetValue(PackKey(gx + dx, gy + dy), out var arr)) continue;
                        for (int k = 0; k < arr.Count; k++) CheckNode(arr[k], preferMainComp);
                    }
                }
            }
            if (bestId < 0)
            {
                for (int i = 0; i < nodes.Count; i++) CheckNode(i, preferMainComp);
            }
            if (bestId < 0 && preferMainComp)
            {
                for (int i = 0; i < nodes.Count; i++) CheckNode(i, false);
            }
            return bestId;
        }

        public PathResult FindPath(Vec2 startPt, Vec2 endPt)
        {
            int n = nodes.Count;
            if (n == 0) return new PathResult { found = false, reason = "路网为空" };
            int sId = FindNearestNode(startPt.x, startPt.y, true);
            int eId = FindNearestNode(endPt.x, endPt.y, true);
            if (sId < 0 || eId < 0) return new PathResult { found = false, reason = "起终点附近未找到已建道路" };
            if (sId == eId)
            {
                return new PathResult { found = true, startNode = nodes[sId], endNode = nodes[eId], totalDist = 0f };
            }

            double[] gScore = new double[n];
            int[] cameFrom = new int[n];
            string[] cameTier = new string[n];
            float[] cameDist = new float[n];
            byte[] closed = new byte[n];
            for (int i = 0; i < n; i++) { gScore[i] = double.PositiveInfinity; cameFrom[i] = -1; }

            var target = nodes[eId];
            const double maxSpeed = 2.6;
            gScore[sId] = 0.0;
            var heap = new MinHeap();
            heap.Push(new HeapNode { id = sId, f = Vec2.Hypot(nodes[sId].x - target.x, nodes[sId].y - target.y) / maxSpeed });

            while (heap.Count > 0)
            {
                var cur = heap.Pop();
                int u = cur.id;
                if (u == eId) break;
                if (closed[u] != 0) continue;
                closed[u] = 1;
                double gU = gScore[u];
                var ae = adj[u];
                for (int i = 0; i < ae.Count; i++)
                {
                    var e = ae[i];
                    if (closed[e.to] != 0) continue;
                    double ng = gU + e.cost;
                    if (ng < gScore[e.to])
                    {
                        gScore[e.to] = ng;
                        cameFrom[e.to] = u;
                        cameTier[e.to] = e.tier;
                        cameDist[e.to] = e.dist;
                        var nd = nodes[e.to];
                        double h = Vec2.Hypot(nd.x - target.x, nd.y - target.y) / maxSpeed;
                        heap.Push(new HeapNode { id = e.to, f = ng + h });
                    }
                }
            }

            if (cameFrom[eId] < 0)
            {
                return new PathResult
                {
                    found = false, startNode = nodes[sId], endNode = nodes[eId],
                    reason = "两点当前不在同一连通道路网内",
                };
            }

            var res = new PathResult { found = true, startNode = nodes[sId], endNode = nodes[eId] };
            int curId = eId;
            while (curId != sId && curId >= 0)
            {
                int prev = cameFrom[curId];
                string tier = cameTier[curId];
                float dist = cameDist[curId];
                res.segments.Add(new PathSegment { a = nodes[prev], b = nodes[curId], tier = tier, dist = dist });
                res.tierDist[tier] = (res.tierDist.TryGetValue(tier, out float acc) ? acc : 0f) + dist;
                res.totalDist += dist;
                curId = prev;
            }
            res.segments.Reverse();
            return res;
        }
    }
}
