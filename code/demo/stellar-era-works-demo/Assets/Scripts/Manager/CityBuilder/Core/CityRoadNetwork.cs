using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 道路图拓扑（节点-路段）：
    /// ① 吸附已有节点 / 吸附路面中段并 Split Segment 生成圆形路口；
    /// ② 禁止直接横穿（预览报红并给出交点）；
    /// ③ 单路口最多 6 条支路，相邻支路夹角 ≥ 24°；
    /// ④ 土路 3.5m 可原地升级为石路 7.0m。
    /// </summary>
    public sealed class CityRoadNetwork
    {
        public struct SnapInfo
        {
            public bool HasNode;
            public int NodeId;
            public Vector2 Point;
            public int SplitSegId;
        }

        readonly Dictionary<int, RoadNode> _nodes = new Dictionary<int, RoadNode>();
        readonly Dictionary<int, RoadSegment> _segs = new Dictionary<int, RoadSegment>();
        int _nextNode = 1;
        int _nextSeg = 1;

        public int Version { get; private set; }
        public bool Dirty { get; set; }

        public IReadOnlyDictionary<int, RoadNode> Nodes => _nodes;
        public IReadOnlyDictionary<int, RoadSegment> Segments => _segs;
        public int NodeCount => _nodes.Count;
        public int SegmentCount => _segs.Count;

        public RoadNode Node(int id) => _nodes.TryGetValue(id, out var n) ? n : null;
        public RoadSegment Seg(int id) => _segs.TryGetValue(id, out var s) ? s : null;

        public Vector2 NodePos(int id) => _nodes.TryGetValue(id, out var n) ? n.P : Vector2.zero;

        public void Clear()
        {
            _nodes.Clear();
            _segs.Clear();
            _nextNode = 1;
            _nextSeg = 1;
            Version++;
            Dirty = true;
        }

        // ------------------------------------------------------------------
        // 吸附
        // ------------------------------------------------------------------
        public SnapInfo SnapPoint(Vector2 p, bool allowSplit)
        {
            var info = new SnapInfo { NodeId = -1, SplitSegId = -1, Point = p };

            int bestNode = -1;
            float bestDist = CityConfig.SnapNodeRadius;
            foreach (var kv in _nodes)
            {
                float d = Vector2.Distance(kv.Value.P, p);
                if (d < bestDist) { bestDist = d; bestNode = kv.Key; }
            }
            if (bestNode >= 0)
            {
                info.HasNode = true;
                info.NodeId = bestNode;
                info.Point = _nodes[bestNode].P;
                return info;
            }

            if (!allowSplit) return info;

            int bestSeg = -1;
            float bestSegDist = float.MaxValue;
            Vector2 bestProj = p;
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                Vector2 a = NodePos(s.A), b = NodePos(s.B);
                float d = CityGeometry.DistPointSegment(p, a, b, out Vector2 proj);
                float limit = s.Width * 0.5f + 2.5f;
                if (d <= limit && d < bestSegDist)
                {
                    bestSegDist = d;
                    bestSeg = kv.Key;
                    bestProj = proj;
                }
            }
            if (bestSeg >= 0)
            {
                info.SplitSegId = bestSeg;
                info.Point = bestProj;
            }
            return info;
        }

        // ------------------------------------------------------------------
        // 建路
        // ------------------------------------------------------------------
        public bool TryAddRoad(Vector2 from, Vector2 to, RoadKind kind, int zoneId, bool built,
            out RoadOpResult result, bool commit = true)
        {
            result = new RoadOpResult();
            SnapInfo sa = SnapPoint(from, true);
            SnapInfo sb = SnapPoint(to, true);
            Vector2 pa = sa.Point, pb = sb.Point;

            if (Vector2.Distance(pa, pb) < 2f)
            {
                result.Reason = "道路太短（< 2m）";
                return false;
            }
            if (sa.HasNode && sb.HasNode && sa.NodeId == sb.NodeId)
            {
                result.Reason = "起止点落在同一路口";
                return false;
            }
            if (sa.SplitSegId >= 0 && sa.SplitSegId == sb.SplitSegId)
            {
                result.Reason = "整段沿已有道路重叠";
                return false;
            }
            // 起点/终点本身已是待拆分路段端点时，会与拆分后的半段重复
            if (sa.HasNode && sb.SplitSegId >= 0 && IsEndpointOf(sa.NodeId, sb.SplitSegId))
            {
                result.Reason = "该路段已存在";
                return false;
            }
            if (sb.HasNode && sa.SplitSegId >= 0 && IsEndpointOf(sb.NodeId, sa.SplitSegId))
            {
                result.Reason = "该路段已存在";
                return false;
            }

            // 禁止直接横穿：只看候选段内部（t∈(0.02,0.98)），端点吸附不算横穿
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                if (s.Id == sa.SplitSegId || s.Id == sb.SplitSegId) continue;
                if (CityGeometry.ProperIntersect(pa, pb, NodePos(s.A), NodePos(s.B),
                        0.02f, 0.98f, out _, out _, out Vector2 cross))
                {
                    result.Cross = true;
                    result.CrossPoint = cross;
                    result.Reason = "禁止直接横穿已有道路：请吸附到路面打点建路口";
                    return false;
                }
            }

            if (sa.HasNode && !ValidateBranch(sa.NodeId, pb, sa.SplitSegId, out string r1))
            {
                result.Reason = r1;
                if (r1.Contains("横穿")) result.Cross = true;
                return false;
            }
            if (sb.HasNode && !ValidateBranch(sb.NodeId, pa, sb.SplitSegId, out string r2))
            {
                result.Reason = r2;
                return false;
            }

            result.Ok = true;
            result.NodeA = sa.HasNode ? sa.NodeId : -1;
            result.NodeB = sb.HasNode ? sb.NodeId : -1;
            if (!commit) return true;

            int nodeA = sa.HasNode ? sa.NodeId : AddNode(pa);
            if (sa.SplitSegId >= 0) nodeA = SplitSegment(sa.SplitSegId, pa);

            int nodeB = sb.HasNode ? sb.NodeId : AddNode(pb);
            if (sb.SplitSegId >= 0) nodeB = SplitSegment(sb.SplitSegId, pb);

            if (nodeA == nodeB)
            {
                result.Ok = false;
                result.Reason = "起止点落在同一路口";
                return false;
            }
            if (FindSegmentBetween(nodeA, nodeB) >= 0)
            {
                result.Ok = false;
                result.Reason = "该路段已存在";
                return false;
            }

            var seg = CreateSegment(nodeA, nodeB, kind, zoneId, built, built ? 100f : 0f);
            result.SegId = seg.Id;
            result.NodeA = nodeA;
            result.NodeB = nodeB;
            Dirty = true;
            Version++;
            return true;
        }

        bool IsEndpointOf(int nodeId, int segId)
        {
            var s = Seg(segId);
            return s != null && (s.A == nodeId || s.B == nodeId);
        }

        int FindSegmentBetween(int nodeA, int nodeB)
        {
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                if ((s.A == nodeA && s.B == nodeB) || (s.A == nodeB && s.B == nodeA)) return kv.Key;
            }
            return -1;
        }

        /// <summary>路口支路数与最小夹角校验；splitSegId 会在本节点被拆成两条，计数按 +2 处理。</summary>
        bool ValidateBranch(int nodeId, Vector2 otherPoint, int splitSegId, out string reason)
        {
            reason = null;
            var node = Node(nodeId);
            if (node == null) return true;

            Vector2 dir = otherPoint - node.P;
            if (dir.sqrMagnitude < 1e-6f) { reason = "支路方向无效"; return false; }

            int projected = 1; // 新支路
            for (int i = 0; i < node.Segs.Count; i++)
            {
                int segId = node.Segs[i];
                var s = Seg(segId);
                if (s == null) continue;
                Vector2 far = s.A == nodeId ? NodePos(s.B) : NodePos(s.A);
                float angle = CityGeometry.AngleDeg(dir, far - node.P);
                if (segId == splitSegId) projected += 2;
                else projected += 1;

                if (angle < CityConfig.MinBranchAngleDeg)
                {
                    reason = string.Format("支路夹角 {0:F1}° < {1}°", angle, CityConfig.MinBranchAngleDeg);
                    return false;
                }
            }
            if (projected > CityConfig.MaxNodeBranches)
            {
                reason = string.Format("路口支路 {0} 条 > {1} 条上限", projected, CityConfig.MaxNodeBranches);
                return false;
            }
            return true;
        }

        int AddNode(Vector2 p)
        {
            var n = new RoadNode { Id = _nextNode++, P = p };
            _nodes[n.Id] = n;
            return n.Id;
        }

        public int SplitSegment(int segId, Vector2 point)
        {
            var old = Seg(segId);
            if (old == null) return -1;

            int mid = AddNode(point);
            int a = old.A, b = old.B;
            Node(a)?.Segs.Remove(segId);
            Node(b)?.Segs.Remove(segId);
            _segs.Remove(segId);

            var s1 = CreateSegment(a, mid, old.Kind, old.ZoneId, old.Built, old.Progress);
            var s2 = CreateSegment(mid, b, old.Kind, old.ZoneId, old.Built, old.Progress);
            // 拆分出来的两段不继承施工占用
            s1.Builder = -1;
            s2.Builder = -1;
            return mid;
        }

        RoadSegment CreateSegment(int a, int b, RoadKind kind, int zoneId, bool built, float progress)
        {
            var s = new RoadSegment
            {
                Id = _nextSeg++,
                A = a,
                B = b,
                Kind = kind,
                Width = CityConfig.WidthOf(kind),
                ZoneId = zoneId,
                Built = built,
                Progress = progress,
            };
            _segs[s.Id] = s;
            var na = Node(a);
            var nb = Node(b);
            if (na != null) na.Segs.Add(s.Id);
            if (nb != null) nb.Segs.Add(s.Id);
            return s;
        }

        // ------------------------------------------------------------------
        // 升级 / 拆迁支持
        // ------------------------------------------------------------------
        public RoadSegment UpgradeSegment(int segId)
        {
            var s = Seg(segId);
            if (s == null || s.Kind == RoadKind.StoneL1 || s.IsL2) return null;
            s.Kind = RoadKind.StoneL1;
            s.Width = CityConfig.RoadDouble;
            Dirty = true;
            Version++;
            return s;
        }

        public int SegAtPoint(Vector2 p, float tolerance)
        {
            int best = -1;
            float bestD = tolerance;
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                float d = CityGeometry.DistPointSegment(p, NodePos(s.A), NodePos(s.B), out _);
                float limit = Mathf.Min(bestD, s.Width * 0.5f + tolerance);
                if (d <= limit) { bestD = d; best = kv.Key; }
            }
            return best;
        }

        public float DistToBuiltRoads(Vector2 p, int excludeSegId, out int nearestSeg)
        {
            float best = float.MaxValue;
            nearestSeg = -1;
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                if (!s.Built || s.Id == excludeSegId) continue;
                float d = CityGeometry.DistPointSegment(p, NodePos(s.A), NodePos(s.B), out _);
                if (d < best) { best = d; nearestSeg = kv.Key; }
            }
            return best;
        }

        public float MaxWidthAt(int nodeId)
        {
            var n = Node(nodeId);
            if (n == null) return CityConfig.RoadSingle;
            float w = CityConfig.RoadSingle;
            for (int i = 0; i < n.Segs.Count; i++)
            {
                var s = Seg(n.Segs[i]);
                if (s != null) w = Mathf.Max(w, s.Width);
            }
            return w;
        }

        /// <summary>区域内（或与区域相交）的四邻道路，按编号升序。</summary>
        public List<RoadSegment> FindRoadsNearPolygon(IList<Vector2> pts, bool builtOnly, int zoneId)
        {
            var list = new List<RoadSegment>();
            if (pts.Count < 3) return list;
            foreach (var kv in _segs)
            {
                var s = kv.Value;
                if (builtOnly && !s.Built) continue;
                if (zoneId >= 0 && s.ZoneId != zoneId && s.Kind == RoadKind.L2Dirt) continue;
                Vector2 a = NodePos(s.A), b = NodePos(s.B);
                bool inside = CityGeometry.PointInPolygon(a, pts) || CityGeometry.PointInPolygon(b, pts);
                if (!inside)
                {
                    // 与多边形边相交也算服务该区域
                    int n = pts.Count;
                    for (int i = 0; i < n && !inside; i++)
                    {
                        if (CityGeometry.IntersectInclusive(a, b, pts[i], pts[(i + 1) % n])) inside = true;
                    }
                }
                if (inside) list.Add(s);
            }
            list.Sort((x, y) => x.Id.CompareTo(y.Id));
            return list;
        }

        /// <summary>由道路方向反查区域风格需要的端点（规划器用）。</summary>
        public List<Vector2> SegmentEndpoints(int segId)
        {
            var s = Seg(segId);
            var list = new List<Vector2>();
            if (s == null) return list;
            list.Add(NodePos(s.A));
            list.Add(NodePos(s.B));
            return list;
        }
    }
}
