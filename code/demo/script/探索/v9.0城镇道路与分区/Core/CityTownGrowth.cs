using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 按需城镇生长 + 五种道路风格：
    /// 仅在已确认且无待提交编辑的住宅区中，按「无房人口」需求逐段/逐栋规划；
    /// 首段二级路 ≤65m 内接入最近一级路，否则生成独立内网；
    /// 端点被堵死时对区域剩余空地兜底播种，保证 100 人能住满。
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
            _acc += dt;
            if (_acc < 0.25f) return;
            _acc = 0f;

            var zoneList = _zones.ConfirmedResidential();
            if (zoneList.Count == 0) return;

            int cap = DesiredHouses;
            if (BuiltHouses + QueuedHouses >= cap) return;

            // 轮流给每个区域一次规划机会，避免单个区域独占
            int tries = Mathf.Min(zoneList.Count, 2);
            for (int i = 0; i < tries; i++)
            {
                var z = zoneList[(_planCursor + i) % zoneList.Count];
                if (z.HasPendingEdit) continue;
                if (TryPlanHouse(z)) return;
                if (TryPlanRoad(z)) return;
            }
            _planCursor++;
        }

        // ------------------------------------------------------------------
        // 房屋
        // ------------------------------------------------------------------
        public bool TryPlanHouse(ZonePolygon zone)
        {
            var roads = _net.FindRoadsNearPolygon(zone.Pts, true, zone.Id);
            for (int r = 0; r < roads.Count; r++)
            {
                var seg = roads[r];
                Vector2 a = _net.NodePos(seg.A), b = _net.NodePos(seg.B);
                float len = Vector2.Distance(a, b);
                if (len < 7f) continue;
                Vector2 tangent = (b - a) / len;
                Vector2 normal = new Vector2(-tangent.y, tangent.x);
                int steps = Mathf.Max(1, Mathf.FloorToInt(len / CityConfig.HouseSpacing));
                for (int s = 0; s <= steps; s++)
                {
                    float t = Mathf.Clamp((s + 0.5f) / (steps + 1f), 0.08f, 0.92f);
                    Vector2 onRoad = Vector2.Lerp(a, b, t);
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float offset = seg.Width * 0.5f + 3.95f;
                        Vector2 pos = onRoad + normal * (side * offset);
                        if (!IsHouseSpotFree(zone, pos)) continue;

                        Vector2 toRoad = onRoad - pos;
                        float yaw = Mathf.Atan2(toRoad.x, toRoad.y) * Mathf.Rad2Deg;
                        AddHouse(zone.Id, pos, yaw);
                        return true;
                    }
                }
            }
            return TryFallbackHouse(zone);
        }

        bool IsHouseSpotFree(ZonePolygon zone, Vector2 p)
        {
            if (!CityGeometry.PointInsideWithMargin(p, zone.Pts, 5.2f)) return false;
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
                if (d < s.Width * 0.5f + 2.9f) return false;
            }
            return true;
        }

        /// <summary>剩余空地兜底：端点被房屋堵死时在区域内部重新找空位并补一段支路。</summary>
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

                    // 先尝试从最近已建道路引一段 3.5m 支路过去
                    float d = _net.DistToBuiltRoads(p, -1, out int nearSeg);
                    bool roadOk = false;
                    if (nearSeg >= 0)
                    {
                        var s = _net.Seg(nearSeg);
                        Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                        CityGeometry.DistPointSegment(p, a, b, out Vector2 proj);
                        if (d > 6f && d < 40f)
                        {
                            roadOk = TryPlanRoadCandidate(zone, proj, p, false);
                        }
                    }
                    if (!roadOk)
                    {
                        // 最后兜底：直接沿空地放房，保证人口不卡死
                        AddHouse(zone.Id, p, ((_houses.Count * 37) % 360));
                        LastPlanWasFallback = true;
                    }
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
        }

        // ------------------------------------------------------------------
        // 道路
        // ------------------------------------------------------------------
        public bool TryPlanRoad(ZonePolygon zone)
        {
            var existing = _net.FindRoadsNearPolygon(zone.Pts, false, zone.Id);
            bool hasL2 = false;
            for (int i = 0; i < existing.Count; i++)
                if (existing[i].IsL2) { hasL2 = true; break; }

            if (!hasL2 && TryPlanL1Connection(zone)) return true;

            // 锚点：区域内已有二级路端点优先，其次质心
            var anchors = new List<Vector2>();
            for (int i = 0; i < existing.Count; i++)
            {
                var s = existing[i];
                Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                if (CityGeometry.PointInPolygon(a, zone.Pts)) anchors.Add(a);
                if (CityGeometry.PointInPolygon(b, zone.Pts)) anchors.Add(b);
            }
            anchors.Add(zone.Centroid);

            for (int i = 0; i < anchors.Count && i < 5; i++)
            {
                if (TryStyleCandidates(zone, anchors[i])) return true;
            }
            return false;
        }

        /// <summary>首段二级路接入最近一级路（≤65m），否则返回 false 走独立内网。</summary>
        bool TryPlanL1Connection(ZonePolygon zone)
        {
            Vector2 centroid = zone.Centroid;
            float best = CityConfig.MaxL1ConnectDist;
            Vector2 bestPoint = Vector2.zero;
            bool found = false;

            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                if (!s.Built || s.Kind == RoadKind.L2Dirt) continue;
                Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                CityGeometry.DistPointSegment(centroid, a, b, out Vector2 proj);
                float d = Vector2.Distance(centroid, proj);
                if (d < best) { best = d; bestPoint = proj; found = true; }
            }
            if (!found) return false;

            // 从一级路投影点向区域内部推进 12m 作为接入点
            Vector2 dir = centroid - bestPoint;
            if (dir.sqrMagnitude < 1e-4f) return false;
            dir.Normalize();
            Vector2 end = bestPoint;
            for (float step = 6f; step <= best + 30f; step += 6f)
            {
                Vector2 p = bestPoint + dir * step;
                if (CityGeometry.PointInsideWithMargin(p, zone.Pts, 4f)) { end = p; break; }
            }
            if (Vector2.Distance(bestPoint, end) < 8f) return false;

            return TryPlanRoadCandidate(zone, bestPoint, end, true);
        }

        bool TryStyleCandidates(ZonePolygon zone, Vector2 anchor)
        {
            var cands = BuildCandidates(zone, anchor);
            for (int i = 0; i + 1 < cands.Count; i += 2)
            {
                Vector2 a = cands[i], b = cands[i + 1];
                if (Vector2.Distance(a, b) < 8f) continue;
                if (TryPlanRoadCandidate(zone, a, b, false)) return true;
            }
            return false;
        }

        List<Vector2> BuildCandidates(ZonePolygon zone, Vector2 anchor)
        {
            var list = new List<Vector2>();
            int seed = zone.Id * 131 + 17;
            switch (zone.Style)
            {
                case TownRoadStyle.Manhattan:
                    for (int k = 0; k < 4; k++)
                    {
                        float ang = k * 90f * Mathf.Deg2Rad;
                        Vector2 dir = new Vector2(Mathf.Cos(ang), Mathf.Sin(ang));
                        float[] lens = { 20f, 30f, 40f, 55f };
                        for (int i = 0; i < lens.Length; i++)
                        {
                            list.Add(anchor);
                            list.Add(anchor + dir * lens[i]);
                        }
                    }
                    break;

                case TownRoadStyle.European:
                {
                    float baseAng = (seed % 360) * Mathf.Deg2Rad;
                    for (int k = 0; k < 4; k++)
                    {
                        float jitter = (((seed + k * 37) % 31) - 15) * Mathf.Deg2Rad;
                        float ang = baseAng + k * Mathf.PI * 0.5f + jitter;
                        float len = 15f + ((seed + k * 7) % 7);
                        list.Add(anchor);
                        list.Add(anchor + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * len);
                    }
                    break;
                }

                case TownRoadStyle.Suburban:
                {
                    float[] perp = { Mathf.PI * 0.5f, -Mathf.PI * 0.5f };
                    for (int k = 0; k < 2; k++)
                    {
                        float ang = (seed % 45) * Mathf.Deg2Rad + perp[k];
                        Vector2 dir = new Vector2(Mathf.Cos(ang), Mathf.Sin(ang));
                        Vector2 far = anchor + dir * 15f;
                        list.Add(anchor);
                        list.Add(far);
                        list.Add(far);
                        list.Add(far + new Vector2(dir.y, -dir.x) * 12f);
                    }
                    break;
                }

                case TownRoadStyle.Parisian:
                {
                    float baseAng = (seed % 60) * Mathf.Deg2Rad;
                    for (int k = 0; k < 6; k++)
                    {
                        float ang = baseAng + k * Mathf.PI / 3f;
                        float len = 35f + ((seed + k * 11) % 21);
                        list.Add(anchor);
                        list.Add(anchor + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * len);
                    }
                    break;
                }

                default: // Courtyard 东方里坊：南北主街 + 东西错位胡同
                {
                    list.Add(anchor + new Vector2(0f, -28f));
                    list.Add(anchor + new Vector2(0f, 28f));
                    for (int k = 0; k < 5; k++)
                    {
                        float dz = (k - 2) * 11f;
                        float len = 16f + ((seed + k * 5) % 9);
                        Vector2 start = anchor + new Vector2((k % 2 == 0 ? -1f : 1f) * 2f, dz);
                        list.Add(start);
                        list.Add(start + new Vector2((k % 2 == 0 ? 1f : -1f) * len, 0f));
                    }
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
                // 接入段：只要求终点在区域内且末段在区域内
                if (!CityGeometry.PointInsideWithMargin(b, zone.Pts, 1.5f)) return false;
                Vector2 nearEnd = Vector2.Lerp(a, b, 0.75f);
                if (!CityGeometry.PointInPolygon(nearEnd, zone.Pts)) return false;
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
