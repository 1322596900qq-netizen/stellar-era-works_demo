using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 planning/blueprint_scheduler.js：
    /// 6 板块蓝图批处理调度器 + 玩家自修道路模板（拉线/#井字/⊞田字/✚十字/○环岛）+ 精准局部区域蓝图重算引擎。
    /// </summary>
    public sealed class BlueprintSectorScheduler
    {
        const int NumSectors = 6;

        public struct StepBuildResult
        {
            public int builtStreets;
            public int remainingRoads;
        }

        public struct ReplanResult
        {
            public int cancelledCount;
            public int newBlueprintSegs;
            public int portalCount;
            public ReplanBox box;
        }

        sealed class RoadBuildGroup
        {
            public int id;
            public readonly List<PlannedSegment> segs = new List<PlannedSegment>(16);
            public readonly List<PlannedSegment> matureSegs = new List<PlannedSegment>(16);
            public bool inProg;
            public bool inPrimaryZone;
            public int sectorIdx;
            public float sectorWeight;
            public float density;
            public int tierScore;

            public void Reset(int roadId, bool inProgress, bool primaryZone, int sIdx, float sWeight, float dens, int tScore)
            {
                id = roadId;
                segs.Clear();
                matureSegs.Clear();
                inProg = inProgress;
                inPrimaryZone = primaryZone;
                sectorIdx = sIdx;
                sectorWeight = sWeight;
                density = dens;
                tierScore = tScore;
            }
        }

        public readonly TensorField field;
        public int activeSectorIdx;
        public readonly float[] sectorWeights = new float[NumSectors];
        public int buildableRoadCount;
        public int buildingNowCount;
        public int batchId = 1;
        public int stallMonths;

        readonly float[] _sectorRunBias = new float[NumSectors];
        Func<float> _schedRng;

        // v9.12 持久化对象池：消灭每月 StepBuildStreets 的 Dictionary / List / Group GC 分配
        readonly Dictionary<int, RoadBuildGroup> _byRoad = new Dictionary<int, RoadBuildGroup>(128);
        readonly List<RoadBuildGroup> _matureGroups = new List<RoadBuildGroup>(128);
        readonly List<RoadBuildGroup> _groupPool = new List<RoadBuildGroup>(128);
        int _groupPoolUsed;

        RoadBuildGroup RentGroup(int roadId, bool inProgress, bool primaryZone, int sIdx, float sWeight, float dens, int tScore)
        {
            RoadBuildGroup g;
            if (_groupPoolUsed < _groupPool.Count)
            {
                g = _groupPool[_groupPoolUsed++];
            }
            else
            {
                g = new RoadBuildGroup();
                _groupPool.Add(g);
                _groupPoolUsed++;
            }
            g.Reset(roadId, inProgress, primaryZone, sIdx, sWeight, dens, tScore);
            return g;
        }

        public BlueprintSectorScheduler(TensorField field)
        {
            this.field = field;
            Reset();
        }

        public void SetRunNonce(uint nonce)
        {
            uint a = unchecked(nonce ^ 0x9e3779b9u);
            _schedRng = TensorNoise.Mulberry32(a);
            for (int i = 0; i < NumSectors; i++)
                _sectorRunBias[i] = (_schedRng() - 0.48f) * 0.32f;
        }

        public void Reset()
        {
            activeSectorIdx = 0;
            for (int i = 0; i < NumSectors; i++) sectorWeights[i] = 0.5f;
            buildableRoadCount = 0;
            buildingNowCount = 0;
            batchId = 1;
            stallMonths = 0;
        }

        public int GetSectorIndex(float x, float y)
        {
            float ang = Mathf.Atan2(y, x) + Mathf.PI;
            return Mathf.Clamp(Mathf.FloorToInt((ang / (Mathf.PI * 2f)) * NumSectors), 0, NumSectors - 1);
        }

        public void UpdateSectorWeights(PureRoadGrowthSim sim)
        {
            for (int i = 0; i < NumSectors; i++) sectorWeights[i] = 0.35f;
            var hubs = field.hubs;
            for (int i = 1; i < hubs.Count; i++)
            {
                var h = hubs[i];
                if (sim.isMedieval && h.era == "modern_far") continue;
                int sIdx = GetSectorIndex(h.x, h.y);
                float boost = sim.activatedHubIndices.Contains(i) ? 0.55f : 0.25f;
                sectorWeights[sIdx] = Mathf.Min(1.0f, sectorWeights[sIdx] + boost);
            }
            for (int i = 0; i < sim.subcenters.Count; i++)
            {
                int sIdx = GetSectorIndex(sim.subcenters[i].x, sim.subcenters[i].y);
                sectorWeights[sIdx] = Mathf.Min(1.0f, sectorWeights[sIdx] + 0.45f);
            }
            if (field.randConfig.sectorWave)
            {
                for (int k = 0; k < NumSectors; k++)
                    sectorWeights[k] = Mathf.Clamp(sectorWeights[k] + _sectorRunBias[k], 0.18f, 1.0f);
            }
        }

        public bool IsCurrentBatchComplete() => buildableRoadCount == 0 || stallMonths >= 2;

        public StepBuildResult StepBuildStreets(PureRoadGrowthSim sim, bool isMedieval, Func<PlannedSegment, float, float, int> filterSegmentFn)
        {
            // filterSegmentFn returns: 0 = skip, 1 = buildable, -1 = cancel
            UpdateSectorWeights(sim);
            _byRoad.Clear();
            _matureGroups.Clear();
            _groupPoolUsed = 0;

            var roadHasBuilt = sim.builtRoadIds;
            var active = sim.activePlannedSegments;

            // v9.12 仅扫描轻量活跃待建列表 activePlannedSegments，建成/取消/剪枝即 O(1) swap-pop 移出
            for (int i = active.Count - 1; i >= 0; i--)
            {
                var s = active[i];
                if (s.state != "planned")
                {
                    if (s.state == "built" && s.road != null) roadHasBuilt.Add(s.road.id);
                    int last = active.Count - 1;
                    active[i] = active[last];
                    active.RemoveAt(last);
                    continue;
                }
                if (s.a.pruned || s.b.pruned)
                {
                    s.state = "cancelled";
                    int last = active.Count - 1;
                    active[i] = active[last];
                    active.RemoveAt(last);
                    continue;
                }
                float mx = (s.a.x + s.b.x) * 0.5f, my = (s.a.y + s.b.y) * 0.5f;
                if (field.InPlayerZone(mx, my, 4f))
                {
                    s.state = "cancelled";
                    int last = active.Count - 1;
                    active[i] = active[last];
                    active.RemoveAt(last);
                    continue;
                }

                int decision = filterSegmentFn(s, mx, my);
                if (decision < 0)
                {
                    s.state = "cancelled";
                    int last = active.Count - 1;
                    active[i] = active[last];
                    active.RemoveAt(last);
                    continue;
                }
                if (decision == 0) continue;

                bool mature = sim.fastOneShot || sim.totalMonths == 0 || (sim.totalMonths - s.plannedMonth) >= 1;

                if (!_byRoad.TryGetValue(s.road.id, out var grp))
                {
                    int sIdx = GetSectorIndex(mx, my);
                    float dVal = field.UrbanDensity(mx, my);
                    int tierScore = s.tier == "major" ? 3 : (s.tier == "arterial" ? 2 : 1);
                    float primaryBoost = 0f;
                    bool inPrimaryZone = false;
                    if (!isMedieval && sim.subcenters.Count > 0)
                    {
                        for (int scIdx = 0; scIdx < sim.subcenters.Count; scIdx++)
                        {
                            var sc = sim.subcenters[scIdx];
                            if (sc.level == 1 && Vec2.Hypot(mx - sc.x, my - sc.y) < 2750f)
                            {
                                primaryBoost = 1.2f;
                                inPrimaryZone = true;
                                break;
                            }
                        }
                    }
                    grp = RentGroup(
                        s.road.id,
                        roadHasBuilt.Contains(s.road.id),
                        inPrimaryZone,
                        sIdx,
                        Mathf.Min(2.2f, sectorWeights[sIdx] + primaryBoost),
                        dVal + primaryBoost * 0.5f,
                        tierScore
                    );
                    _byRoad[s.road.id] = grp;
                }
                grp.segs.Add(s);
                if (mature) grp.matureSegs.Add(s);
            }

            buildableRoadCount = _byRoad.Count;
            if (_byRoad.Count == 0)
            {
                buildingNowCount = 0;
                stallMonths++;
                return new StepBuildResult { builtStreets = 0, remainingRoads = 0 };
            }

            foreach (var g in _byRoad.Values)
                if (g.matureSegs.Count > 0) _matureGroups.Add(g);

            if (_matureGroups.Count == 0)
            {
                buildingNowCount = 0;
                stallMonths = 0;
                return new StepBuildResult { builtStreets = 0, remainingRoads = _byRoad.Count };
            }

            bool hasInActive = false;
            for (int i = 0; i < _matureGroups.Count; i++)
                if (_matureGroups[i].sectorIdx == activeSectorIdx) { hasInActive = true; break; }

            if (!hasInActive)
            {
                int bestS = _matureGroups[0].sectorIdx;
                float bestW = -1f;
                bool doWave2 = field.randConfig.sectorWave;
                for (int i = 0; i < _matureGroups.Count; i++)
                {
                    var g = _matureGroups[i];
                    float jitter = (doWave2 && _schedRng != null) ? (_schedRng() - 0.5f) * 0.14f : 0f;
                    float score = g.sectorWeight + g.density * 0.35f + jitter;
                    if (score > bestW) { bestW = score; bestS = g.sectorIdx; }
                }
                activeSectorIdx = bestS;
            }

            int activeSec = activeSectorIdx;
            _matureGroups.Sort((a, b) =>
            {
                if (a.inProg != b.inProg) return a.inProg ? -1 : 1;
                if (a.inPrimaryZone != b.inPrimaryZone) return a.inPrimaryZone ? -1 : 1;
                int aFocus = a.sectorIdx == activeSec ? 1 : 0;
                int bFocus = b.sectorIdx == activeSec ? 1 : 0;
                if (aFocus != bFocus) return bFocus.CompareTo(aFocus);
                if (Mathf.Abs(a.sectorWeight - b.sectorWeight) > 0.08f) return b.sectorWeight.CompareTo(a.sectorWeight);
                if (a.tierScore != b.tierScore) return b.tierScore.CompareTo(a.tierScore);
                return b.density.CompareTo(a.density);
            });

            var lead = _matureGroups[0];
            float effWeight = Mathf.Max(lead.density, lead.sectorWeight);
            int maxStreets;
            if (sim.fastOneShot) maxStreets = 999;
            else if (sim.totalMonths == 0) maxStreets = 2;
            else if (isMedieval) maxStreets = effWeight >= 0.72f ? 3 : (effWeight >= 0.48f ? 2 : 1);
            else maxStreets = effWeight >= 0.72f ? 5 : (effWeight >= 0.48f ? 3 : 2);

            int builtStreets = 0;
            bool builtAny = false;
            for (int gi = 0; gi < _matureGroups.Count && builtStreets < maxStreets; gi++)
            {
                var g = _matureGroups[gi];
                builtStreets++;
                int segQuota = sim.fastOneShot
                    ? 999
                    : (isMedieval ? (g.density >= 0.65f ? 8 : 5) : (g.density >= 0.68f ? 10 : (g.density >= 0.45f ? 7 : 5)));
                int n = Mathf.Min(segQuota, g.matureSegs.Count);
                for (int i = 0; i < n; i++)
                {
                    sim.MarkSegmentBuilt(g.matureSegs[i]);
                    builtAny = true;
                }
            }

            int rem = 0;
            foreach (var g in _byRoad.Values)
            {
                for (int i = 0; i < g.segs.Count; i++)
                    if (g.segs[i].state == "planned") { rem++; break; }
            }
            if (builtAny)
            {
                for (int i = active.Count - 1; i >= 0; i--)
                {
                    if (active[i].state != "planned")
                    {
                        int last = active.Count - 1;
                        active[i] = active[last];
                        active.RemoveAt(last);
                    }
                }
            }
            buildableRoadCount = rem;
            buildingNowCount = builtStreets;
            stallMonths = builtAny ? 0 : (stallMonths + 1);
            return new StepBuildResult { builtStreets = builtStreets, remainingRoads = rem };
        }

        static List<RoadPoint> SampleLinePts(float x1, float y1, float x2, float y2, float step = 24f)
        {
            float d = Vec2.Hypot(x2 - x1, y2 - y1);
            int n = Mathf.Max(2, Mathf.CeilToInt(d / step));
            var pts = new List<RoadPoint>(n + 1);
            for (int i = 0; i <= n; i++)
            {
                float t = (float)i / n;
                pts.Add(new RoadPoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0f, "built"));
            }
            return pts;
        }

        static Vec2 RotPt(float lx, float ly, float cx, float cy, float cosA, float sinA)
        {
            return new Vec2(cx + lx * cosA - ly * sinA, cy + lx * sinA + ly * cosA);
        }

        public static List<RoadLine> BuildStampTemplate(string type, float cx, float cy, float angleDeg = 0f, float scale = 260f, string tier = "major")
        {
            float rad = angleDeg * Mathf.Deg2Rad;
            float cosA = Mathf.Cos(rad), sinA = Mathf.Sin(rad);

            RoadLine MkRoad(float ax, float ay, float bx, float by, bool hasStartPortal = true, bool hasEndPortal = true)
            {
                Vec2 p1 = RotPt(ax, ay, cx, cy, cosA, sinA);
                Vec2 p2 = RotPt(bx, by, cx, cy, cosA, sinA);
                var pts = SampleLinePts(p1.x, p1.y, p2.x, p2.y, 24f);
                float dx = p2.x - p1.x, dy = p2.y - p1.y;
                var portals = new List<RoadPortal>();
                if (hasStartPortal) portals.Add(new RoadPortal { x = p1.x, y = p1.y, dx = -dx, dy = -dy });
                if (hasEndPortal) portals.Add(new RoadPortal { x = p2.x, y = p2.y, dx = dx, dy = dy });
                return new RoadLine { tier = tier, pts = pts, portals = portals, isPlayerRoad = true };
            }

            float h = scale * 0.5f;
            if (type == "hash")
            {
                float o = scale * 0.24f;
                float ext = scale * 0.68f;
                return new List<RoadLine>
                {
                    MkRoad(-ext, -o, ext, -o, true, true),
                    MkRoad(-ext, o, ext, o, true, true),
                    MkRoad(-o, -ext, -o, ext, true, true),
                    MkRoad(o, -ext, o, ext, true, true),
                };
            }
            if (type == "grid_tian")
            {
                float ext = h * 1.24f;
                return new List<RoadLine>
                {
                    MkRoad(-h, -h, h, -h, false, false),
                    MkRoad(-h, h, h, h, false, false),
                    MkRoad(-h, -h, -h, h, false, false),
                    MkRoad(h, -h, h, h, false, false),
                    MkRoad(-ext, 0f, ext, 0f, true, true),
                    MkRoad(0f, -ext, 0f, ext, true, true),
                };
            }
            if (type == "cross")
            {
                float ext = scale * 0.68f;
                return new List<RoadLine>
                {
                    MkRoad(-ext, 0f, ext, 0f, true, true),
                    MkRoad(0f, -ext, 0f, ext, true, true),
                };
            }
            if (type == "roundabout")
            {
                float rRing = scale * 0.27f;
                float rOut = scale * 0.72f;
                var ringPts = new List<RoadPoint>(17);
                for (int i = 0; i <= 16; i++)
                {
                    float a = ((float)i / 16f) * Mathf.PI * 2f + rad;
                    ringPts.Add(new RoadPoint(cx + Mathf.Cos(a) * rRing, cy + Mathf.Sin(a) * rRing, 0f, "built"));
                }
                var roads = new List<RoadLine> { new RoadLine { tier = tier, pts = ringPts, portals = new List<RoadPortal>(), isPlayerRoad = true } };
                for (int k = 0; k < 4; k++)
                {
                    float a = k * Mathf.PI * 0.5f;
                    roads.Add(MkRoad(Mathf.Cos(a) * rRing, Mathf.Sin(a) * rRing, Mathf.Cos(a) * rOut, Mathf.Sin(a) * rOut, false, true));
                }
                return roads;
            }
            return new List<RoadLine>();
        }

        public static List<RoadLine> BuildLineRoad(float x1, float y1, float x2, float y2, string tier = "major")
        {
            var pts = SampleLinePts(x1, y1, x2, y2, 24f);
            float dx = x2 - x1, dy = y2 - y1;
            return new List<RoadLine>
            {
                new RoadLine
                {
                    tier = tier, pts = pts, isPlayerRoad = true,
                    portals = new List<RoadPortal>
                    {
                        new RoadPortal { x = x1, y = y1, dx = -dx, dy = -dy },
                        new RoadPortal { x = x2, y = y2, dx = dx, dy = dy },
                    }
                }
            };
        }

        public ReplanResult ReplanAfterPlayerRoadEdit(PureRoadGrowthSim sim, List<RoadLine> newPlayerRoads)
        {
            if (newPlayerRoads == null || newPlayerRoads.Count == 0) return default;

            float minX = 1e9f, minY = 1e9f, maxX = -1e9f, maxY = -1e9f;
            for (int r = 0; r < newPlayerRoads.Count; r++)
            {
                var pts = newPlayerRoads[r].pts;
                for (int i = 0; i < pts.Count; i++)
                {
                    if (pts[i].x < minX) minX = pts[i].x;
                    if (pts[i].y < minY) minY = pts[i].y;
                    if (pts[i].x > maxX) maxX = pts[i].x;
                    if (pts[i].y > maxY) maxY = pts[i].y;
                }
            }
            float pad = sim.isMedieval ? 160f : 280f;
            var box = new ReplanBox { minX = minX - pad, minY = minY - pad, maxX = maxX + pad, maxY = maxY + pad, createdMonth = sim.totalMonths };

            float conflictR = sim.isMedieval ? 68f : 108f;
            int cancelledCount = 0;
            var act = sim.activePlannedSegments;
            for (int si = act.Count - 1; si >= 0; si--)
            {
                var s = act[si];
                if (s.state != "planned")
                {
                    int last = act.Count - 1; act[si] = act[last]; act.RemoveAt(last);
                    continue;
                }
                float mx = (s.a.x + s.b.x) * 0.5f, my = (s.a.y + s.b.y) * 0.5f;
                if (mx < box.minX || mx > box.maxX || my < box.minY || my > box.maxY) continue;
                bool hit = false;
                for (int r = 0; r < newPlayerRoads.Count && !hit; r++)
                {
                    var pts = newPlayerRoads[r].pts;
                    for (int i = 0; i < pts.Count - 1; i++)
                    {
                        if (TensorPolyClip.DistToSegment(mx, my, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y).dist < conflictR)
                        {
                            hit = true; break;
                        }
                    }
                }
                if (hit)
                {
                    s.state = "cancelled";
                    int last = act.Count - 1; act[si] = act[last]; act.RemoveAt(last);
                    cancelledCount++;
                }
            }

            var ptLists = new List<List<RoadPoint>>(newPlayerRoads.Count);
            for (int i = 0; i < newPlayerRoads.Count; i++) ptLists.Add(newPlayerRoads[i].pts);
            sim.gen.RegisterInheritedRoads(ptLists, sim.medievalWall?.verts);

            int portalCount = 0;
            for (int r = 0; r < newPlayerRoads.Count; r++)
            {
                var pr = newPlayerRoads[r];
                string tier = string.IsNullOrEmpty(pr.tier) ? "major" : pr.tier;
                var portals = pr.portals;
                if ((portals == null || portals.Count == 0) && pr.pts.Count >= 2)
                {
                    portals = new List<RoadPortal>
                    {
                        new RoadPortal { x = pr.pts[0].x, y = pr.pts[0].y, dx = pr.pts[0].x - pr.pts[1].x, dy = pr.pts[0].y - pr.pts[1].y },
                        new RoadPortal { x = pr.pts[pr.pts.Count - 1].x, y = pr.pts[pr.pts.Count - 1].y, dx = pr.pts[pr.pts.Count - 1].x - pr.pts[pr.pts.Count - 2].x, dy = pr.pts[pr.pts.Count - 1].y - pr.pts[pr.pts.Count - 2].y },
                    };
                }
                if (portals != null)
                {
                    for (int p = 0; p < portals.Count; p++)
                    {
                        sim.gen.SpawnOutwardContinuation(portals[p].x, portals[p].y, portals[p].dx, portals[p].dy, tier);
                        portalCount++;
                    }
                }
            }

            batchId++;
            stallMonths = 0;
            float cx = (minX + maxX) * 0.5f, cy = (minY + maxY) * 0.5f;
            activeSectorIdx = GetSectorIndex(cx, cy);
            float localHorizon = Mathf.Max(sim.horizonR, Mathf.Min(0.92f, sim.builtR + 0.14f));
            var extra = sim.gen.ExpandHorizonTo(localHorizon, sim.activeCorridors);
            sim.IngestPlanned(extra);
            sim.lastReplanBox = box;

            return new ReplanResult
            {
                cancelledCount = cancelledCount,
                newBlueprintSegs = extra.Count,
                portalCount = portalCount,
                box = box,
            };
        }
    }
}
