using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 按需城镇生长 + 五种道路风格（审核修复版）：
    /// 1. 区域建设的核心是「按所选风格修建二级道路(3.5m) + 沿二级路建房」，绝不跳过二级路直接沿一级主干道塞满；
    /// 2. 住宅区尚无二级路时，必须先规划首段二级路（≤65m 接入最近一级路，或从穿过区域的一级路引出支路，否则生成独立内网）；
    /// 3. 只有当现有已建二级路旁没有空位时，先按所选风格（纽约/欧洲/郊区/巴黎/东方里坊）生长下一段二级路；
    /// 4. 仅当风格二级路彻底无法继续分支时，才启用 TryFallbackHouse 作为 100 人住满的最后兜底。
    /// </summary>
    public sealed class CityTownGrowth
    {
        static readonly int[] HouseAssets = { 0, 4, 8, 9, 12, 13, 15 };

        readonly CityRoadNetwork _net;
        readonly CityZoneManager _zones;
        readonly List<HouseRecord> _houses;

        int _nextHouseId = 1;
        float _acc;
        int _planCursor;

        public int PlannedHouses { get; private set; }
        public int PlannedRoads { get; private set; }
        public bool LastPlanWasFallback { get; private set; }

        // ------------------------------------------------------------------
        // 「测试无人口限制」模式：取消 50 栋总上限 / 分区配额 / 人口门槛，
        // 每个住宅区按自身风格把二级路网长满整块区域，再沿二级路把房子建满。
        // ------------------------------------------------------------------
        public bool Unlimited { get; private set; }
        /// <summary>无限模式下每个区多久（模拟秒）规划一步：一段二级路或一栋房。</summary>
        public float UnlimitedInterval = 0.12f;
        /// <summary>无限模式下每区同时排队的未建二级路上限。</summary>
        public int UnlimitedRoadQueue = 4;
        readonly HashSet<int> _fullZones = new HashSet<int>();

        public void SetUnlimited(bool on)
        {
            Unlimited = on;
            _fullZones.Clear();
            _acc = 0f;
        }

        /// <summary>无限模式下该区已无法再长路、再放房（已建满）。</summary>
        public bool IsZoneFull(int zoneId) => _fullZones.Contains(zoneId);

        public CityTownGrowth(CityRoadNetwork net, CityZoneManager zones, List<HouseRecord> houses)
        {
            _net = net;
            _zones = zones;
            _houses = houses;
        }

        public int DesiredHouses => Mathf.CeilToInt(CityConfig.TotalPopulation / (float)CityConfig.CapacityPerHouse);

        public int BuiltHouses
        {
            get
            {
                int n = 0;
                for (int i = 0; i < _houses.Count; i++) if (_houses[i].Built) n++;
                return n;
            }
        }

        public int QueuedHouses
        {
            get
            {
                int n = 0;
                for (int i = 0; i < _houses.Count; i++) if (!_houses[i].Built) n++;
                return n;
            }
        }

        public void Tick(float dt)
        {
            if (Unlimited) { TickUnlimited(dt); return; }
            _acc += dt;
            if (_acc < 0.25f) return;
            _acc = 0f;

            var zoneList = _zones.ConfirmedResidential();
            if (zoneList.Count == 0) return;

            int cap = DesiredHouses;
            if (BuiltHouses + QueuedHouses >= cap) return;

            int tries = Mathf.Min(zoneList.Count, 2);
            for (int i = 0; i < tries; i++)
            {
                var z = zoneList[(_planCursor + i) % zoneList.Count];
                if (z.HasPendingEdit) continue;

                CountZoneL2Roads(z.Id, out int l2Total, out int l2Planned);

                // [修复 1] 住宅区若尚未有任何二级路，必须优先规划首段二级路（接入一级路或内部起步），严禁跳过二级路！
                if (l2Total == 0)
                {
                    if (TryPlanRoad(z)) { _planCursor++; return; }
                }

                // [修复 2] 优先沿已建成的二级路建房（不再内置 TryFallbackHouse 截断二级路生长！）
                if (TryPlanHouseAlongRoads(z, l2Only: true)) { _planCursor++; return; }

                // [修复 3] 已建二级路旁没有空位时，按所选风格继续生长新的 3.5m 二级道路（每区最多同时排队 3 段未建路）
                if (l2Planned < 3 && TryPlanRoad(z)) { _planCursor++; return; }

                // [修复 4] 若二级路还在施工中，先等待居民把路修通，不急着乱放无路房子
                if (l2Planned > 0) continue;

                // [修复 5] 二级路网长满后，再允许利用区内一级路沿街空位（同时支持土路升石路拆迁演示）
                if (TryPlanHouseAlongRoads(z, l2Only: false)) { _planCursor++; return; }

                // [修复 6] 仅当风格二级路和沿街空位全部用尽，才启动剩余空地兜底，确保 100 人住满不卡死
                if (TryFallbackHouse(z)) { _planCursor++; return; }
            }
            _planCursor++;
        }

        /// <summary>
        /// 无限模式：所有已确认住宅区每步同时推进，不看 DesiredHouses、不看人口。
        /// 优先级同常规模式（沿二级路建房 → 按风格长二级路 → 等路修通 → 区内一级路沿街 → 补支路），
        /// 全部失败才标记该区「已建满」。
        /// </summary>
        void TickUnlimited(float dt)
        {
            _acc += dt;
            if (_acc < UnlimitedInterval) return;
            _acc = 0f;

            var zoneList = _zones.ConfirmedResidential();
            for (int i = 0; i < zoneList.Count; i++)
            {
                var z = zoneList[i];
                if (z.HasPendingEdit || _fullZones.Contains(z.Id)) continue;

                CountZoneL2Roads(z.Id, out int l2Total, out int l2Planned);
                if (l2Total == 0 && TryPlanRoad(z)) continue;
                // 巴黎放射环先把「放射线 + 同心环」骨架长出来，再沿路建房，避免房子先占位挡住环路
                if (z.Style == TownRoadStyle.Parisian && l2Planned < UnlimitedRoadQueue && TryPlanRoad(z)) continue;
                if (TryPlanHouseAlongRoads(z, l2Only: true)) continue;
                if (l2Planned < UnlimitedRoadQueue && TryPlanRoad(z)) continue;
                if (l2Planned > 0 || HasUnbuiltHouse(z.Id)) continue; // 路/房还在施工，下一步再判定
                if (TryPlanHouseAlongRoads(z, l2Only: false)) continue;
                if (TryFallbackSpur(z)) continue;
                _fullZones.Add(z.Id);
            }
        }

        bool HasUnbuiltHouse(int zoneId)
        {
            for (int i = 0; i < _houses.Count; i++)
                if (!_houses[i].Built && _houses[i].ZoneId == zoneId) return true;
            return false;
        }

        /// <summary>无限模式兜底：只补「从已建路伸向空地」的短支路，不放无路孤房，保证建满后房子仍全部沿路。</summary>
        bool TryFallbackSpur(ZonePolygon zone)
        {
            var bb = CityGeometry.BBox.Of(zone.Pts);
            float step = CityConfig.HouseSpacing;
            for (float z = bb.MinZ + 6f; z <= bb.MaxZ - 6f; z += step)
            {
                for (float x = bb.MinX + 6f; x <= bb.MaxX - 6f; x += step)
                {
                    Vector2 p = new Vector2(x, z);
                    if (!IsHouseSpotFree(zone, p)) continue;
                    float d = _net.DistToBuiltRoads(p, -1, out int nearSeg);
                    if (nearSeg < 0 || d <= 9f || d >= 60f) continue;
                    var s = _net.Seg(nearSeg);
                    CityGeometry.DistPointSegment(p, _net.NodePos(s.A), _net.NodePos(s.B), out Vector2 proj);
                    if (TryPlanRoadCandidate(zone, proj, p, false))
                    {
                        LastPlanWasFallback = true;
                        return true;
                    }
                }
            }
            return false;
        }

        void CountZoneL2Roads(int zoneId, out int total, out int planned)
        {
            total = 0;
            planned = 0;
            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (!s.IsL2 || s.ZoneId != zoneId) continue;
                total++;
                if (!s.Built) planned++;
            }
        }

        // ------------------------------------------------------------------
        // 房屋（严格沿已建成道路选址，不再偷偷调用 TryFallbackHouse）
        // ------------------------------------------------------------------
        public bool TryPlanHouseAlongRoads(ZonePolygon zone, bool l2Only)
        {
            var roads = _net.FindRoadsNearPolygon(zone.Pts, true, zone.Id);
            // 先把属于本区的 L2 二级路排在前面，一级路排后面
            roads.Sort((a, b) =>
            {
                int pa = (a.IsL2 && a.ZoneId == zone.Id) ? 0 : 1;
                int pb = (b.IsL2 && b.ZoneId == zone.Id) ? 0 : 1;
                return pa != pb ? pa.CompareTo(pb) : b.Id.CompareTo(a.Id);
            });

            for (int r = 0; r < roads.Count; r++)
            {
                var seg = roads[r];
                if (l2Only && !(seg.IsL2 && seg.ZoneId == zone.Id)) continue;

                Vector2 a = _net.NodePos(seg.A), b = _net.NodePos(seg.B);
                float len = Vector2.Distance(a, b);
                if (len < 7f) continue;
                Vector2 tangent = (b - a) / len;
                Vector2 normal = new Vector2(-tangent.y, tangent.x);
                int steps = Mathf.Max(1, Mathf.FloorToInt(len / CityConfig.HouseSpacing));
                for (int s = 0; s <= steps; s++)
                {
                    float t = Mathf.Clamp((s + 0.5f) / (steps + 1f), 0.10f, 0.90f);
                    Vector2 onRoad = Vector2.Lerp(a, b, t);
                    for (int side = -1; side <= 1; side += 2)
                    {
                        // 3.5m 土路中心偏移 1.75 + 3.65 = 5.40m < 6.70m（升级 7.0m 石路时必定触发清晰拆迁！）
                        float offset = seg.Width * 0.5f + 3.65f;
                        Vector2 pos = onRoad + normal * (side * offset);
                        if (!IsHouseSpotFree(zone, pos)) continue;

                        Vector2 toRoad = onRoad - pos;
                        float yaw = Mathf.Atan2(toRoad.x, toRoad.y) * Mathf.Rad2Deg;
                        AddHouse(zone.Id, pos, yaw);
                        return true;
                    }
                }
            }
            return false;
        }

        // 保留旧方法签名兼容外部调用
        public bool TryPlanHouse(ZonePolygon zone) => TryPlanHouseAlongRoads(zone, false);

        bool IsHouseSpotFree(ZonePolygon zone, Vector2 p)
        {
            if (!CityGeometry.PointInsideWithMargin(p, zone.Pts, 4.5f)) return false;
            if (Mathf.Abs(p.x) > CityConfig.WorldHalf - 10f || Mathf.Abs(p.y) > CityConfig.WorldHalf - 10f) return false;
            for (int i = 0; i < _houses.Count; i++)
            {
                if (Vector2.Distance(_houses[i].P, p) < CityConfig.HouseClearance) return false;
            }
            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (!s.Built) continue;
                float d = CityGeometry.DistPointSegment(p, _net.NodePos(s.A), _net.NodePos(s.B), out _);
                if (d < s.Width * 0.5f + 2.8f) return false;
            }
            return true;
        }

        /// <summary>最后兜底：仅当风格二级路网无法再扩展时，扫描剩余空地补支路或补房。</summary>
        bool TryFallbackHouse(ZonePolygon zone)
        {
            var bb = CityGeometry.BBox.Of(zone.Pts);
            float step = CityConfig.HouseSpacing;
            for (float z = bb.MinZ + 6f; z <= bb.MaxZ - 6f; z += step)
            {
                for (float x = bb.MinX + 6f; x <= bb.MaxX - 6f; x += step)
                {
                    Vector2 p = new Vector2(x, z);
                    if (!IsHouseSpotFree(zone, p)) continue;

                    float d = _net.DistToBuiltRoads(p, -1, out int nearSeg);
                    if (nearSeg >= 0 && d > 8f && d < 40f)
                    {
                        var s = _net.Seg(nearSeg);
                        CityGeometry.DistPointSegment(p, _net.NodePos(s.A), _net.NodePos(s.B), out Vector2 proj);
                        if (TryPlanRoadCandidate(zone, proj, p, false)) return true;
                    }
                    AddHouse(zone.Id, p, ((_houses.Count * 37) % 360));
                    LastPlanWasFallback = true;
                    return true;
                }
            }
            return false;
        }

        void AddHouse(int zoneId, Vector2 p, float yaw)
        {
            var h = new HouseRecord
            {
                Id = _nextHouseId++,
                ZoneId = zoneId,
                P = p,
                Yaw = yaw,
                AssetIndex = HouseAssets[(_nextHouseId + zoneId) % HouseAssets.Length],
                Progress = 0f,
                Built = false,
            };
            _houses.Add(h);
            PlannedHouses++;
        }

        // ------------------------------------------------------------------
        // 二级道路（按 5 种小镇风格生长）
        // ------------------------------------------------------------------
        public bool TryPlanRoad(ZonePolygon zone)
        {
            var existingL2 = new List<RoadSegment>();
            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (s.IsL2 && s.ZoneId == zone.Id) existingL2.Add(s);
            }

            if (existingL2.Count == 0 && TryPlanL1Connection(zone)) return true;

            // 优先从最新修建的二级路端点向外扩展，其次从质心起步
            var anchors = new List<Vector2>();
            for (int i = existingL2.Count - 1; i >= 0; i--)
            {
                var s = existingL2[i];
                Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                if (CityGeometry.PointInPolygon(b, zone.Pts)) anchors.Add(b);
                if (CityGeometry.PointInPolygon(a, zone.Pts)) anchors.Add(a);
                Vector2 mid = (a + b) * 0.5f;
                if (CityGeometry.PointInPolygon(mid, zone.Pts)) anchors.Add(mid);
            }
            anchors.Add(zone.Centroid);

            int maxAnchors = Unlimited ? anchors.Count : 16;
            for (int i = 0; i < anchors.Count && i < maxAnchors; i++)
            {
                if (TryStyleCandidates(zone, anchors[i], i)) return true;
            }
            return false;
        }

        /// <summary>首段二级路接入最近一级路（≤65m），兼容「一级路在区外」与「一级路穿过区内」两种情况。</summary>
        bool TryPlanL1Connection(ZonePolygon zone)
        {
            Vector2 centroid = zone.Centroid;
            float best = CityConfig.MaxL1ConnectDist;
            Vector2 bestPoint = Vector2.zero;
            Vector2 bestSegDir = Vector2.right;
            bool found = false;

            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (!s.Built || s.IsL2) continue;
                Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                CityGeometry.DistPointSegment(centroid, a, b, out Vector2 proj);
                float d = Vector2.Distance(centroid, proj);
                if (d < best)
                {
                    best = d;
                    bestPoint = proj;
                    bestSegDir = (b - a).normalized;
                    found = true;
                }
            }
            if (!found) return false;

            // 若投影点非常接近质心（一级路正穿过质心），沿一级路法线方向伸出首段二级路
            Vector2 dir = centroid - bestPoint;
            if (dir.magnitude < 4f) dir = new Vector2(-bestSegDir.y, bestSegDir.x);
            else dir.Normalize();

            Vector2 end = bestPoint + dir * Mathf.Clamp(best, 16f, 26f);
            for (float step = 12f; step <= best + 28f; step += 4f)
            {
                Vector2 p = bestPoint + dir * step;
                if (CityGeometry.PointInsideWithMargin(p, zone.Pts, 4f))
                {
                    end = p;
                    if (step >= 16f) break;
                }
            }
            // 巴黎放射环：首段直通质心（圆心），后续放射线与环路都以质心为圆心展开
            if (zone.Style == TownRoadStyle.Parisian && CityGeometry.PointInsideWithMargin(centroid, zone.Pts, 4f))
                end = centroid;
            if (Vector2.Distance(bestPoint, end) < 8f) return false;
            return TryPlanRoadCandidate(zone, bestPoint, end, true);
        }

        bool TryStyleCandidates(ZonePolygon zone, Vector2 anchor, int anchorIdx)
        {
            var cands = BuildCandidates(zone, anchor, anchorIdx);
            for (int i = 0; i + 1 < cands.Count; i += 2)
            {
                Vector2 a = cands[i], b = cands[i + 1];
                if (Vector2.Distance(a, b) < 9f) continue;
                if (TryPlanRoadCandidate(zone, a, b, false)) return true;
            }
            return false;
        }

        List<Vector2> BuildCandidates(ZonePolygon zone, Vector2 anchor, int anchorIdx)
        {
            var list = new List<Vector2>();
            // 引入 anchor 坐标与序号哈希，避免每个节点长出完全相同的角度
            int seed = Mathf.Abs(zone.Id * 131 + anchorIdx * 53 + Mathf.RoundToInt(anchor.x * 3 + anchor.y * 7));
            switch (zone.Style)
            {
                case TownRoadStyle.Manhattan: // 纽约网格：严格正交 0°/90°/180°/270°，22m 规整街块
                    for (int k = 0; k < 4; k++)
                    {
                        float ang = k * 90f * Mathf.Deg2Rad;
                        Vector2 dir = new Vector2(Mathf.Cos(ang), Mathf.Sin(ang));
                        list.Add(anchor);
                        list.Add(anchor + dir * 22f);
                    }
                    break;

                case TownRoadStyle.European: // 欧洲老城：微曲折有机小巷，带自然偏转角度与不规则短段
                {
                    float baseAng = ((seed * 29) % 360) * Mathf.Deg2Rad;
                    for (int k = 0; k < 5; k++)
                    {
                        float jitter = (((seed + k * 43) % 41) - 20) * Mathf.Deg2Rad;
                        float ang = baseAng + k * (Mathf.PI * 0.42f) + jitter;
                        float len = 15f + ((seed + k * 11) % 8);
                        list.Add(anchor);
                        list.Add(anchor + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * len);
                    }
                    break;
                }

                case TownRoadStyle.Suburban: // 美式郊区：微弯主支路 + 垂直短尽端胡同 (Cul-de-sac)
                {
                    float spineAng = ((zone.Id * 37) % 35 - 17) * Mathf.Deg2Rad;
                    float curve = (((seed % 21) - 10) * 1.4f) * Mathf.Deg2Rad;
                    Vector2 spine = new Vector2(Mathf.Cos(spineAng + curve), Mathf.Sin(spineAng + curve));
                    Vector2 perp = new Vector2(-spine.y, spine.x);
                    list.Add(anchor); list.Add(anchor + spine * 22f);
                    list.Add(anchor); list.Add(anchor + perp * 15f);
                    list.Add(anchor); list.Add(anchor - perp * 15f);
                    break;
                }

                case TownRoadStyle.Parisian: // 巴黎放射环：以质心为圆心，8 条 45° 放射线 + 每 18m 一圈同心环路
                {
                    const float ringStep = 18f;
                    const float dA = Mathf.PI / 4f;
                    Vector2 c = zone.Centroid;
                    Vector2 rel = anchor - c;
                    float r = rel.magnitude;
                    if (r < 3f)
                    {
                        // 圆心：放射线（从朝一级路的方向开始转一圈）
                        for (int k = 0; k < 8; k++)
                        {
                            float ang = k * dA + Mathf.PI * 0.5f;
                            list.Add(c); list.Add(c + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * ringStep);
                        }
                        break;
                    }
                    float th = Mathf.Atan2(rel.y, rel.x);
                    float thS = Mathf.Round(th / dA) * dA;
                    int ri = Mathf.Max(1, Mathf.RoundToInt(r / ringStep));
                    float rs = ri * ringStep;
                    Vector2 node = c + new Vector2(Mathf.Cos(thS), Mathf.Sin(thS)) * rs;
                    if (Vector2.Distance(anchor, node) > 3f) break; // 不在放射环节点上的锚点不生长
                    // 同心环：沿圆周连到相邻放射线（两侧）
                    list.Add(node); list.Add(c + new Vector2(Mathf.Cos(thS + dA), Mathf.Sin(thS + dA)) * rs);
                    list.Add(node); list.Add(c + new Vector2(Mathf.Cos(thS - dA), Mathf.Sin(thS - dA)) * rs);
                    // 放射线继续向外一圈
                    list.Add(node); list.Add(c + new Vector2(Mathf.Cos(thS), Mathf.Sin(thS)) * (rs + ringStep));
                    break;
                }

                default: // Courtyard 东方里坊：南北主街 + 东西错位细胡同/里弄
                {
                    list.Add(anchor); list.Add(anchor + new Vector2(0f, 22f));
                    list.Add(anchor); list.Add(anchor + new Vector2(0f, -22f));
                    float sign = (anchorIdx % 2 == 0) ? 1f : -1f;
                    list.Add(anchor); list.Add(anchor + new Vector2(sign * 18f, 0f));
                    list.Add(anchor); list.Add(anchor + new Vector2(-sign * 18f, 0f));
                    break;
                }
            }
            return list;
        }

        bool TryPlanRoadCandidate(ZonePolygon zone, Vector2 a, Vector2 b, bool fromL1)
        {
            if (!fromL1 && !CityGeometry.SegmentInsidePolygon(a, b, zone.Pts, 1.5f)) return false;
            if (fromL1)
            {
                if (!CityGeometry.PointInsideWithMargin(b, zone.Pts, 1.5f)) return false;
                Vector2 nearEnd = Vector2.Lerp(a, b, 0.75f);
                if (!CityGeometry.PointInPolygon(nearEnd, zone.Pts)) return false;
            }
            // 避免与已有二级路过于贴近平行堆叠
            Vector2 mid = (a + b) * 0.5f;
            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (!s.IsL2) continue;
                float dm = CityGeometry.DistPointSegment(mid, _net.NodePos(s.A), _net.NodePos(s.B), out _);
                float db = CityGeometry.DistPointSegment(b, _net.NodePos(s.A), _net.NodePos(s.B), out _);
                if (dm < 7.5f) return false;
                if (db < 7.0f)
                {
                    // 无限模式允许终点吸附到已有路口/路面形成闭合街块（网格、环路需要），常规模式保持原规则
                    if (!Unlimited && zone.Style != TownRoadStyle.Parisian) return false;
                    var sn = _net.SnapPoint(b, true);
                    if (!sn.HasNode && sn.SplitSegId < 0) return false;
                }
            }
            // 避免压在已规划房屋上
            for (int i = 0; i < _houses.Count; i++)
            {
                if (CityGeometry.DistPointSegment(_houses[i].P, a, b, out _) < 4.8f) return false;
            }

            if (!_net.TryAddRoad(a, b, RoadKind.L2Dirt, zone.Id, false, out RoadOpResult res, true))
            {
                return false;
            }
            var seg = _net.Seg(res.SegId);
            seg.ZoneId = zone.Id;
            PlannedRoads++;
            LastPlanWasFallback = false;
            return true;
        }
    }
}
