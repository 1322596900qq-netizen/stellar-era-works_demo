using System.Collections.Generic;
using UnityEngine;

namespace CityEvolution.Core
{
    /// <summary>1:1 复刻 Web 原型 roadnet.js 的路网拓扑、Dijkstra 寻路、贴路密排建房、支巷加密与拆迁逻辑。</summary>
    public static class EvoRoadNetOps
    {
        public static float Dist(Vector2 a, Vector2 b) => Vector2.Distance(a, b);
        public static float Hypot(float x, float y) => Mathf.Sqrt(x * x + y * y);

        public static EvoNode GetNode(EvoRoadNet net, int id) => net.NodeById.TryGetValue(id, out EvoNode n) ? n : null;
        public static EvoSeg GetSeg(EvoRoadNet net, int id) => net.SegById.TryGetValue(id, out EvoSeg s) ? s : null;

        public static EvoNode GetOrAddNode(EvoRoadNet net, float x, float y, float snapDist = 10f)
        {
            for (int i = 0; i < net.Nodes.Count; i++)
            {
                EvoNode n = net.Nodes[i];
                if (Hypot(n.X - x, n.Y - y) <= snapDist) return n;
            }
            var node = new EvoNode { Id = net.NextNodeId++, X = x, Y = y };
            net.Nodes.Add(node);
            net.NodeById[node.Id] = node;
            net.Dirty = true;
            return node;
        }

        public static EvoSeg AddSingleSegment(EvoRoadNet net, Vector2 fromPt, Vector2 toPt, EvoRoadKind kind, string roleTag = "urban")
        {
            EvoNode a = GetOrAddNode(net, fromPt.x, fromPt.y, 9f);
            EvoNode b = GetOrAddNode(net, toPt.x, toPt.y, 9f);
            if (a.Id == b.Id) return null;

            for (int i = 0; i < net.Segs.Count; i++)
            {
                EvoSeg s = net.Segs[i];
                if ((s.A == a.Id && s.B == b.Id) || (s.A == b.Id && s.B == a.Id)) return s;
            }

            var seg = new EvoSeg
            {
                Id = net.NextSegId++,
                A = a.Id,
                B = b.Id,
                Kind = kind,
                RoleTag = roleTag,
                Width = EvoConfig.RoadWidthOf(kind),
                State = EvoRoadState.Planned,
                Progress = 0f,
                UpgradeState = EvoUpgradeState.None,
                UpgradeProgress = 0f,
                Length = Hypot(b.X - a.X, b.Y - a.Y),
            };
            net.Segs.Add(seg);
            net.SegById[seg.Id] = seg;
            a.SegIds.Add(seg.Id);
            b.SegIds.Add(seg.Id);
            net.Dirty = true;
            return seg;
        }

        public static List<EvoSeg> PlanRoadChain(EvoRoadNet net, Vector2 fromPt, Vector2 toPt, EvoRoadKind kind, string roleTag = "urban", float stepLen = 48f)
        {
            var added = new List<EvoSeg>();
            float total = Dist(fromPt, toPt);
            if (total < 6f) return added;
            int steps = Mathf.Max(1, Mathf.RoundToInt(total / stepLen));
            Vector2 prev = fromPt;
            for (int i = 1; i <= steps; i++)
            {
                float t = i / (float)steps;
                Vector2 cur = Vector2.Lerp(fromPt, toPt, t);
                EvoSeg seg = AddSingleSegment(net, prev, cur, kind, roleTag);
                if (seg != null) added.Add(seg);
                prev = cur;
            }
            return added;
        }

        public static void PlanL1ToTarget(EvoSimulation sim, Vector2 anchor, Vector2 target, string roleTag = "resource")
        {
            if (sim.L1Style == EvoL1Style.Grid)
            {
                Vector2 corner = Mathf.Abs(target.x - anchor.x) > Mathf.Abs(target.y - anchor.y)
                    ? new Vector2(target.x, anchor.y)
                    : new Vector2(anchor.x, target.y);
                PlanRoadChain(sim.RoadNet, anchor, corner, EvoRoadKind.L1Dirt, roleTag, 56f);
                PlanRoadChain(sim.RoadNet, corner, target, EvoRoadKind.L1Dirt, roleTag, 56f);
            }
            else
            {
                PlanRoadChain(sim.RoadNet, anchor, target, EvoRoadKind.L1Dirt, roleTag, 56f);
            }
        }

        public static Vector2 SegMid(EvoRoadNet net, EvoSeg seg)
        {
            EvoNode a = GetNode(net, seg.A);
            EvoNode b = GetNode(net, seg.B);
            if (a == null || b == null) return Vector2.zero;
            return new Vector2((a.X + b.X) * 0.5f, (a.Y + b.Y) * 0.5f);
        }

        public static bool IsSegConnectedToBuiltOrHub(EvoRoadNet net, EvoSeg seg)
        {
            EvoNode a = GetNode(net, seg.A);
            EvoNode b = GetNode(net, seg.B);
            if (a == null || b == null) return false;
            if (Hypot(a.X, a.Y) < 26f || Hypot(b.X, b.Y) < 26f) return true;
            for (int i = 0; i < a.SegIds.Count; i++)
            {
                EvoSeg s = GetSeg(net, a.SegIds[i]);
                if (s != null && s.Id != seg.Id && s.State == EvoRoadState.Built) return true;
            }
            for (int i = 0; i < b.SegIds.Count; i++)
            {
                EvoSeg s = GetSeg(net, b.SegIds[i]);
                if (s != null && s.Id != seg.Id && s.State == EvoRoadState.Built) return true;
            }
            return false;
        }

        public static EvoProjResult ProjectPointToSeg(Vector2 p, Vector2 a, Vector2 b)
        {
            float dx = b.x - a.x;
            float dy = b.y - a.y;
            float l2 = dx * dx + dy * dy;
            if (l2 < 1e-4f) return new EvoProjResult { X = a.x, Y = a.y, D = Dist(p, a) };
            float t = Mathf.Clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2);
            float px = a.x + t * dx;
            float py = a.y + t * dy;
            return new EvoProjResult { X = px, Y = py, D = Hypot(p.x - px, p.y - py) };
        }

        public static EvoNearestSeg FindNearestBuiltSeg(EvoRoadNet net, Vector2 p, bool onlyL1 = false)
        {
            EvoNearestSeg best = null;
            for (int i = 0; i < net.Segs.Count; i++)
            {
                EvoSeg s = net.Segs[i];
                if (s.State != EvoRoadState.Built) continue;
                if (onlyL1 && s.Kind == EvoRoadKind.L2Dirt) continue;
                EvoNode a = GetNode(net, s.A);
                EvoNode b = GetNode(net, s.B);
                if (a == null || b == null) continue;
                EvoProjResult pr = ProjectPointToSeg(p, a.Pos, b.Pos);
                if (best == null || pr.D < best.D)
                    best = new EvoNearestSeg { Seg = s, X = pr.X, Y = pr.Y, D = pr.D, A = a, B = b };
            }
            return best;
        }

        public static List<int> DijkstraRoadNodes(EvoRoadNet net, int startId, int goalId)
        {
            if (startId == goalId) return new List<int> { startId };

            var distMap = new Dictionary<int, float> { { startId, 0f } };
            var prev = new Dictionary<int, int>();
            var visited = new HashSet<int>();
            var open = new List<int> { startId };

            while (open.Count > 0)
            {
                int bi = 0;
                float bd = distMap[open[0]];
                for (int i = 1; i < open.Count; i++)
                {
                    float d = distMap[open[i]];
                    if (d < bd) { bd = d; bi = i; }
                }
                int u = open[bi];
                open.RemoveAt(bi);
                if (!visited.Add(u)) continue;
                if (u == goalId) break;

                EvoNode node = GetNode(net, u);
                if (node == null) continue;
                for (int i = 0; i < node.SegIds.Count; i++)
                {
                    EvoSeg seg = GetSeg(net, node.SegIds[i]);
                    if (seg == null || seg.State != EvoRoadState.Built) continue;
                    int v = seg.A == u ? seg.B : seg.A;
                    if (visited.Contains(v)) continue;
                    float w = seg.Kind == EvoRoadKind.L1Stone ? seg.Length * 0.70f : seg.Length;
                    float nd = bd + w;
                    if (!distMap.TryGetValue(v, out float oldD) || nd < oldD)
                    {
                        distMap[v] = nd;
                        prev[v] = u;
                        open.Add(v);
                    }
                }
            }

            if (!distMap.ContainsKey(goalId)) return null;
            var outPath = new List<int>();
            int cur = goalId;
            while (cur != startId)
            {
                outPath.Add(cur);
                if (!prev.TryGetValue(cur, out cur)) return null;
            }
            outPath.Add(startId);
            outPath.Reverse();
            return outPath;
        }

        public static List<Vector2> BuildRoadFirstPath(EvoRoadNet net, Vector2 start, Vector2 end, bool forceRoad = false)
        {
            float direct = Dist(start, end);
            if (direct < 14f) return new List<Vector2> { start, end };

            EvoNearestSeg sNear = FindNearestBuiltSeg(net, start, false);
            EvoNearestSeg eNear = FindNearestBuiltSeg(net, end, false);
            if (sNear == null || eNear == null) return new List<Vector2> { start, end };
            if (!forceRoad && (sNear.D > 130f || eNear.D > 130f)) return new List<Vector2> { start, end };

            Vector2 sPt = new Vector2(sNear.X, sNear.Y);
            Vector2 ePt = new Vector2(eNear.X, eNear.Y);

            if (sNear.Seg.Id == eNear.Seg.Id)
            {
                float onRoad = Dist(sPt, ePt);
                return (forceRoad || (sNear.D + eNear.D + onRoad * 0.58f) < direct)
                    ? new List<Vector2> { start, sPt, ePt, end }
                    : new List<Vector2> { start, end };
            }

            int sNode = Dist(sPt, sNear.A.Pos) <= Dist(sPt, sNear.B.Pos) ? sNear.A.Id : sNear.B.Id;
            int eNode = Dist(ePt, eNear.A.Pos) <= Dist(ePt, eNear.B.Pos) ? eNear.A.Id : eNear.B.Id;
            List<int> nodeIds = DijkstraRoadNodes(net, sNode, eNode);
            if (nodeIds == null || nodeIds.Count == 0) return new List<Vector2> { start, end };

            var pts = new List<Vector2>(nodeIds.Count + 4) { start, sPt };
            EvoNode first = GetNode(net, nodeIds[0]);
            float roadLen = first != null ? Dist(sPt, first.Pos) : 0f;
            for (int i = 0; i < nodeIds.Count; i++)
            {
                EvoNode np = GetNode(net, nodeIds[i]);
                if (np == null) continue;
                if (i > 0)
                {
                    EvoNode prevN = GetNode(net, nodeIds[i - 1]);
                    if (prevN != null) roadLen += Dist(prevN.Pos, np.Pos);
                }
                pts.Add(np.Pos);
            }
            EvoNode last = GetNode(net, nodeIds[nodeIds.Count - 1]);
            if (last != null) roadLen += Dist(last.Pos, ePt);
            pts.Add(ePt);
            pts.Add(end);

            if (!forceRoad && (sNear.D + eNear.D + roadLen * 0.58f) > direct * 1.15f)
                return new List<Vector2> { start, end };
            return pts;
        }

        public static List<EvoSettlementCenter> GetSettlementCenters(EvoSimulation sim)
        {
            var list = new List<EvoSettlementCenter>
            {
                new EvoSettlementCenter { X = 0f, Y = 0f, R = sim.CurrentUrbanRadius + 30f, IsMain = true, Label = "主城规划区" }
            };
            for (int i = 0; i < sim.Industries.Count; i++)
            {
                EvoIndustry ind = sim.Industries[i];
                if (ind.Built && ind.Kind == "freight")
                {
                    list.Add(new EvoSettlementCenter
                    {
                        X = ind.X, Y = ind.Y, R = 78f, IsMain = false,
                        Label = ind.Label.Replace("货栈", "小镇")
                    });
                }
            }
            return list;
        }

        public static bool IsRuralFreightHaulSeg(EvoSimulation sim, EvoSeg seg)
        {
            if (seg.RoleTag != "resource") return false;
            Vector2 m = SegMid(sim.RoadNet, seg);
            for (int i = 0; i < sim.Industries.Count; i++)
            {
                EvoIndustry ind = sim.Industries[i];
                if (ind.Built && ind.Kind == "freight" && Hypot(m.x - ind.X, m.y - ind.Y) < 72f) return false;
            }
            return Hypot(m.x, m.y) > sim.CurrentUrbanRadius + 15f;
        }

        public static bool IsInsideAnySettlement(EvoSimulation sim, float x, float y, float extra = 0f)
        {
            var centers = GetSettlementCenters(sim);
            for (int i = 0; i < centers.Count; i++)
                if (Hypot(x - centers[i].X, y - centers[i].Y) <= centers[i].R + extra) return true;
            return false;
        }

        public static bool PointInPoly(float px, float py, IList<Vector2> pts)
        {
            if (pts == null || pts.Count < 3) return false;
            bool inside = false;
            for (int i = 0, j = pts.Count - 1; i < pts.Count; j = i++)
            {
                float xi = pts[i].x, yi = pts[i].y;
                float xj = pts[j].x, yj = pts[j].y;
                float denom = yj - yi;
                if (Mathf.Abs(denom) < 1e-6f) denom = 1e-6f;
                bool intersect = ((yi > py) != (yj > py)) && (px < (xj - xi) * (py - yi) / denom + xi);
                if (intersect) inside = !inside;
            }
            return inside;
        }

        public static bool IsInsideAnyFarm(EvoSimulation sim, float x, float y, float pad = 6f)
        {
            for (int i = 0; i < sim.Farms.Count; i++)
            {
                EvoFarm fm = sim.Farms[i];
                if (Hypot(x - fm.X, y - fm.Y) > fm.BoundR + pad) continue;
                if (fm.Pts.Count >= 3 && PointInPoly(x, y, fm.Pts)) return true;
                if (Mathf.Abs(x - fm.X) < fm.W * 0.5f + pad && Mathf.Abs(y - fm.Y) < fm.H * 0.5f + pad) return true;
            }
            return false;
        }

        public static float PolyArea(IList<Vector2> pts)
        {
            if (pts == null || pts.Count < 3) return 0f;
            float a = 0f;
            for (int i = 0, j = pts.Count - 1; i < pts.Count; j = i++)
                a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
            return Mathf.Abs(a * 0.5f);
        }

        public static Vector2 PolyCentroid(IList<Vector2> pts)
        {
            if (pts == null || pts.Count == 0) return Vector2.zero;
            float x = 0f, y = 0f;
            for (int i = 0; i < pts.Count; i++) { x += pts[i].x; y += pts[i].y; }
            return new Vector2(x / pts.Count, y / pts.Count);
        }

        public static bool IsInsideBuildableZone(EvoSimulation sim, float x, float y)
        {
            for (int i = 0; i < sim.Zones.Count; i++)
            {
                EvoZone z = sim.Zones[i];
                if (!z.Confirmed) continue;
                if (z.Kind != EvoZoneKind.ResidentialMixed && z.Kind != EvoZoneKind.ResourceTown) continue;
                if (PointInPoly(x, y, z.Pts)) return true;
            }
            return false;
        }

        public static bool IsSpotClearForBuilding(EvoSimulation sim, float x, float y, float minGap = EvoConfig.BuildingMinGap)
        {
            if (Hypot(x, y) < 18f) return false;
            if (!IsInsideBuildableZone(sim, x, y)) return false;

            for (int i = 0; i < sim.Forests.Count; i++)
                if (Hypot(x - sim.Forests[i].X, y - sim.Forests[i].Y) < sim.Forests[i].R + 6f) return false;
            for (int i = 0; i < sim.Quarries.Count; i++)
                if (Hypot(x - sim.Quarries[i].X, y - sim.Quarries[i].Y) < sim.Quarries[i].R + 6f) return false;
            if (IsInsideAnyFarm(sim, x, y, 7f)) return false;

            Vector2 pt = new Vector2(x, y);
            for (int i = 0; i < sim.RoadNet.Segs.Count; i++)
            {
                EvoSeg s = sim.RoadNet.Segs[i];
                if (s.State != EvoRoadState.Built) continue;
                EvoNode a = GetNode(sim.RoadNet, s.A);
                EvoNode b = GetNode(sim.RoadNet, s.B);
                if (a == null || b == null) continue;
                float clearR = s.Kind == EvoRoadKind.L1Stone ? 6.8f : (s.Kind == EvoRoadKind.L1Dirt ? 4.8f : 3.6f);
                if (ProjectPointToSeg(pt, a.Pos, b.Pos).D < clearR) return false;
            }

            for (int i = 0; i < sim.Houses.Count; i++)
                if (Hypot(sim.Houses[i].X - x, sim.Houses[i].Y - y) < minGap) return false;
            for (int i = 0; i < sim.Shops.Count; i++)
                if (Hypot(sim.Shops[i].X - x, sim.Shops[i].Y - y) < minGap) return false;
            for (int i = 0; i < sim.Crafts.Count; i++)
                if (Hypot(sim.Crafts[i].X - x, sim.Crafts[i].Y - y) < minGap) return false;

            return true;
        }

        public static bool TryBranchInfillL2Alley(EvoSimulation sim)
        {
            EvoRoadNet net = sim.RoadNet;
            int pendingL2 = 0;
            for (int i = 0; i < net.Segs.Count; i++)
                if (net.Segs[i].Kind == EvoRoadKind.L2Dirt && net.Segs[i].State != EvoRoadState.Built) pendingL2++;
            if (pendingL2 >= 4) return false;

            var urbanNodes = new List<EvoNode>();
            for (int i = 0; i < net.Nodes.Count; i++)
            {
                EvoNode n = net.Nodes[i];
                if (!IsInsideAnySettlement(sim, n.X, n.Y, 0f)) continue;
                if (n.SegIds.Count >= 4) continue;
                bool hasBuilt = false;
                for (int j = 0; j < n.SegIds.Count; j++)
                {
                    EvoSeg s = GetSeg(net, n.SegIds[j]);
                    if (s != null && s.State == EvoRoadState.Built && !IsRuralFreightHaulSeg(sim, s)) { hasBuilt = true; break; }
                }
                if (hasBuilt) urbanNodes.Add(n);
            }
            if (urbanNodes.Count == 0) return false;

            urbanNodes.Sort((a, b) => Hypot(a.X, a.Y).CompareTo(Hypot(b.X, b.Y)));
            EvoAlleyStyle style = sim.AlleyStyle;
            float len = style == EvoAlleyStyle.Grid ? 28f : 26f;

            for (int attempt = 0; attempt < 26; attempt++)
            {
                int idx = Mathf.Clamp(Mathf.FloorToInt(Mathf.Pow(sim.Rng.Next(), 1.8f) * urbanNodes.Count), 0, urbanNodes.Count - 1);
                EvoNode origin = urbanNodes[idx];

                float baseAng = 0f;
                if (origin.SegIds.Count > 0)
                {
                    EvoSeg firstSeg = GetSeg(net, origin.SegIds[0]);
                    if (firstSeg != null)
                    {
                        EvoNode o2 = GetNode(net, firstSeg.A == origin.Id ? firstSeg.B : firstSeg.A);
                        if (o2 != null) baseAng = Mathf.Atan2(o2.Y - origin.Y, o2.X - origin.X);
                    }
                }

                float offset;
                if (style == EvoAlleyStyle.Grid)
                {
                    float[] offs = { Mathf.PI * 0.5f, -Mathf.PI * 0.5f, Mathf.PI, 0f };
                    offset = offs[sim.Rng.Int(offs.Length)];
                }
                else
                {
                    int pick = sim.Rng.Int(3);
                    if (pick == 0) offset = Mathf.PI * 0.5f + sim.Rng.Range(-0.22f, 0.22f);
                    else if (pick == 1) offset = -Mathf.PI * 0.5f + sim.Rng.Range(-0.22f, 0.22f);
                    else offset = Mathf.PI + sim.Rng.Range(-0.25f, 0.25f);
                }

                float ang = baseAng + offset;
                float tx = origin.X + Mathf.Cos(ang) * len;
                float ty = origin.Y + Mathf.Sin(ang) * len;

                if (!IsInsideBuildableZone(sim, tx, ty)) continue;
                bool blocked = false;
                for (int i = 0; i < sim.Forests.Count; i++)
                    if (Hypot(tx - sim.Forests[i].X, ty - sim.Forests[i].Y) < sim.Forests[i].R + 12f) { blocked = true; break; }
                if (blocked) continue;
                for (int i = 0; i < sim.Quarries.Count; i++)
                    if (Hypot(tx - sim.Quarries[i].X, ty - sim.Quarries[i].Y) < sim.Quarries[i].R + 12f) { blocked = true; break; }
                if (blocked) continue;
                if (IsInsideAnyFarm(sim, tx, ty, 12f)) continue;

                bool narrow = false;
                for (int i = 0; i < origin.SegIds.Count; i++)
                {
                    EvoSeg s = GetSeg(net, origin.SegIds[i]);
                    if (s == null) continue;
                    EvoNode other = GetNode(net, s.A == origin.Id ? s.B : s.A);
                    if (other == null) continue;
                    float diff = Mathf.Abs(Mathf.Atan2(other.Y - origin.Y, other.X - origin.X) - ang) % (Mathf.PI * 2f);
                    if (diff > Mathf.PI) diff = Mathf.PI * 2f - diff;
                    if (diff < 0.55f) { narrow = true; break; }
                }
                if (narrow) continue;

                EvoSeg seg = AddSingleSegment(net, origin.Pos, new Vector2(tx, ty), EvoRoadKind.L2Dirt, "urban");
                if (seg != null) return true;
            }
            return false;
        }

        public static bool TryPlaceBuildingAlongRoad(EvoSimulation sim, bool wantCommercial)
        {
            EvoRoadNet net = sim.RoadNet;
            var cands = new List<EvoSeg>();
            for (int i = 0; i < net.Segs.Count; i++)
            {
                EvoSeg s = net.Segs[i];
                if (s.State != EvoRoadState.Built) continue;
                Vector2 m = SegMid(net, s);
                if (IsRuralFreightHaulSeg(sim, s) || !IsInsideAnySettlement(sim, m.x, m.y, 4f)) continue;
                if (wantCommercial && s.Kind == EvoRoadKind.L2Dirt) continue;
                cands.Add(s);
            }
            if (cands.Count == 0) return false;

            cands.Sort((a, b) =>
            {
                if (!wantCommercial)
                {
                    int aL2 = a.Kind == EvoRoadKind.L2Dirt ? 0 : 1;
                    int bL2 = b.Kind == EvoRoadKind.L2Dirt ? 0 : 1;
                    if (aL2 != bL2) return aL2.CompareTo(bL2);
                }
                Vector2 ma = SegMid(net, a);
                Vector2 mb = SegMid(net, b);
                return Hypot(ma.x, ma.y).CompareTo(Hypot(mb.x, mb.y));
            });

            int maxAttempts = Mathf.Min(28, cands.Count * 2);
            for (int attempt = 0; attempt < maxAttempts; attempt++)
            {
                int ci = Mathf.Clamp(Mathf.FloorToInt(Mathf.Pow(sim.Rng.Next(), 1.6f) * cands.Count), 0, cands.Count - 1);
                EvoSeg s = cands[ci];
                EvoNode a = GetNode(net, s.A);
                EvoNode b = GetNode(net, s.B);
                if (a == null || b == null) continue;
                float dx = b.X - a.X, dy = b.Y - a.Y, len = Hypot(dx, dy);
                if (len < 10f) continue;

                float nx = -dy / len, ny = dx / len;
                float ang = Mathf.Atan2(dy, dx);
                int slotCount = Mathf.Max(2, Mathf.FloorToInt(len / 9.2f));
                float off = s.Kind == EvoRoadKind.L1Stone ? 8.8f : (s.Kind == EvoRoadKind.L1Dirt ? 7.0f : 5.6f);

                int firstSide = sim.Rng.Next() < 0.5f ? 1 : -1;
                int[] sides = { firstSide, -firstSide };
                for (int si = 0; si < 2; si++)
                {
                    int side = sides[si];
                    for (int k = 0; k < slotCount; k++)
                    {
                        float t = (k + 0.5f) / slotCount;
                        float bx = a.X + dx * t + nx * side * off;
                        float by = a.Y + dy * t + ny * side * off;
                        if (!IsSpotClearForBuilding(sim, bx, by, EvoConfig.BuildingMinGap)) continue;

                        float w = sim.Rng.Range(6.8f, 8.6f);
                        float h = sim.Rng.Range(5.8f, 7.6f);
                        int seed = sim.Rng.Int(10000);
                        if (wantCommercial)
                        {
                            sim.Shops.Add(new EvoShop
                            {
                                Id = sim.NextId++, X = bx, Y = by, W = w, H = h,
                                AngleRad = ang, Density = EvoDensity.Low, LandValue = 45f, WorkerCap = 6, VariantSeed = seed
                            });
                        }
                        else
                        {
                            sim.Houses.Add(new EvoHouse
                            {
                                Id = sim.NextId++, X = bx, Y = by, W = w, H = h,
                                AngleRad = ang, Density = EvoDensity.Low, LandValue = 35f, NearStoneRoad = false, VariantSeed = seed
                            });
                        }
                        return true;
                    }
                }
            }
            return false;
        }

        public static int DemolishAlongRoadSeg(EvoSimulation sim, EvoSeg seg, float maxD, string reason)
        {
            EvoNode a = GetNode(sim.RoadNet, seg.A);
            EvoNode b = GetNode(sim.RoadNet, seg.B);
            if (a == null || b == null) return 0;

            int removed = 0;
            for (int i = sim.Houses.Count - 1; i >= 0; i--)
            {
                EvoHouse h = sim.Houses[i];
                if (ProjectPointToSeg(new Vector2(h.X, h.Y), a.Pos, b.Pos).D < maxD)
                {
                    sim.DemolishFlashes.Add(new EvoDemolishFlash { X = h.X, Y = h.Y, Ttl = 2.2f });
                    sim.Houses.RemoveAt(i);
                    removed++;
                }
            }
            for (int i = sim.Shops.Count - 1; i >= 0; i--)
            {
                EvoShop sh = sim.Shops[i];
                if (ProjectPointToSeg(new Vector2(sh.X, sh.Y), a.Pos, b.Pos).D < maxD)
                {
                    sim.DemolishFlashes.Add(new EvoDemolishFlash { X = sh.X, Y = sh.Y, Ttl = 2.2f });
                    sim.Shops.RemoveAt(i);
                    removed++;
                }
            }
            if (removed > 0)
            {
                sim.DemolishedCount += removed;
                sim.PushAiLog(string.Format("{0}：破拆沿途紧贴建筑 {1} 栋（居民自动迁入外延街块）", reason, removed));
            }
            return removed;
        }
    }
}
