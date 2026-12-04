using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 planning/reconstruction_manager.js：
    /// 框选拆除、战乱废墟、战术核打击（永久核弹坑天堑地形）与延迟 3 波蓝图自动灾后重建引擎。
    /// </summary>
    public sealed class ReconstructionManager
    {
        public struct RoadStub
        {
            public float x, y, dx, dy;
            public string tier;
        }

        public sealed class ReconZone
        {
            public string id;
            public string type; // "demolish" | "war" | "nuke"
            public string shape; // "rect" | "circle"
            public float minX, minY, maxX, maxY;
            public float cx, cy, radius, craterR;
            public List<RoadStub> stubs = new List<RoadStub>();
            public List<(Vec2 a, Vec2 b)> severedHighwayPairs = new List<(Vec2, Vec2)>();
            public int cooldownWaves = 3;
            public int lastSeenBatchId = 1;
            public int monthsSinceTick;
            public string state = "waiting"; // "waiting" | "rebuilding" | "done"
            public int createdMonth;
            public int rebuildStartMonth;
            public int hwRerouteOk;
            public int hwAbandoned;
        }

        public struct DamageResult
        {
            public int removedSegs;
            public int stubCount;
            public ReconZone zone;
        }

        public readonly List<ReconZone> zones = new List<ReconZone>();
        int _seq = 1;

        public void Clear() => zones.Clear();

        void DestroyRoadsInArea(PureRoadGrowthSim sim, Func<float, float, bool> pred, float partialKeepProb,
            out int removedSegs, out List<RoadStub> dedupStubs, out List<(Vec2 a, Vec2 b)> severedHighwayPairs)
        {
            var stubs = new List<RoadStub>();
            removedSegs = 0;

            var segs = sim.plannedSegments;
            for (int i = 0; i < segs.Count; i++)
            {
                var s = segs[i];
                if (s.state == "cancelled") continue;
                bool aHit = pred(s.a.x, s.a.y);
                bool bHit = pred(s.b.x, s.b.y);
                if (!aHit && !bHit) continue;
                if (partialKeepProb > 0f && s.state == "built" && ((((s.road.id * 37 + i * 17) % 100) + 100) % 100) / 100f < partialKeepProb)
                    continue;

                if (s.state == "built" && aHit != bHit)
                {
                    var outPt = aHit ? s.b : s.a;
                    var inPt = aHit ? s.a : s.b;
                    stubs.Add(new RoadStub { x = outPt.x, y = outPt.y, dx = inPt.x - outPt.x, dy = inPt.y - outPt.y, tier = s.tier ?? "major" });
                }
                s.state = "cancelled";
                s.a.pruned = true;
                s.b.pruned = true;
                removedSegs++;
            }

            var nextTimed = new List<RoadLine>(sim.timedRoads.Count);
            for (int ri = 0; ri < sim.timedRoads.Count; ri++)
            {
                var r = sim.timedRoads[ri];
                var cur = new List<RoadPoint>();
                for (int pi = 0; pi < r.pts.Count; pi++)
                {
                    var p = r.pts[pi];
                    bool dead = pred(p.x, p.y) && !(partialKeepProb > 0f && ((((r.id * 29 + Mathf.RoundToInt(p.x)) % 100) + 100) % 100) < partialKeepProb * 100f);
                    if (dead)
                    {
                        if (cur.Count >= 2)
                            nextTimed.Add(new RoadLine { id = r.id, tier = r.tier, isMajor = r.isMajor, isStarter = r.isStarter, priority = r.priority, pts = cur });
                        cur = new List<RoadPoint>();
                    }
                    else cur.Add(p);
                }
                if (cur.Count >= 2)
                    nextTimed.Add(new RoadLine { id = r.id, tier = r.tier, isMajor = r.isMajor, isStarter = r.isStarter, priority = r.priority, pts = cur });
            }
            sim.timedRoads = nextTimed;
            sim.RecountBuiltStats();

            if (sim.medievalRoadsArchive.Count > 0)
            {
                var nextArch = new List<ArchivedRoad>();
                for (int ri = 0; ri < sim.medievalRoadsArchive.Count; ri++)
                {
                    var r = sim.medievalRoadsArchive[ri];
                    var cur = new List<RoadPoint>();
                    for (int pi = 0; pi < r.pts.Count; pi++)
                    {
                        var p = r.pts[pi];
                        if (pred(p.x, p.y))
                        {
                            if (cur.Count >= 2) nextArch.Add(CloneArchived(r, cur));
                            cur = new List<RoadPoint>();
                        }
                        else cur.Add(p);
                    }
                    if (cur.Count >= 2) nextArch.Add(CloneArchived(r, cur));
                }
                sim.medievalRoadsArchive = nextArch;
            }

            if (sim.playerRoads.Count > 0)
            {
                sim.playerRoads.RemoveAll(pr =>
                {
                    if (pr.pts == null || pr.pts.Count == 0) return true;
                    var mid = pr.pts[pr.pts.Count / 2];
                    return pred(mid.x, mid.y);
                });
            }

            sim.ringBoulevardRoads = ClipArchivedList(sim.ringBoulevardRoads, pred);
            sim.upgradedTradeRoads = ClipArchivedList(sim.upgradedTradeRoads, pred);
            sim.tradeRoads = ClipTradeList(sim.tradeRoads, pred);
            sim.farmlandLanes = ClipFarmlandList(sim.farmlandLanes, pred);

            if (sim.medievalWall != null && sim.medievalWall.verts.Count >= 3)
            {
                var w = sim.medievalWall;
                if (w.destroyedSides == null || w.destroyedSides.Length != w.verts.Count)
                    w.destroyedSides = new bool[w.verts.Count];
                for (int i = 0; i < w.verts.Count; i++)
                {
                    Vec2 a = w.verts[i], b = w.verts[(i + 1) % w.verts.Count];
                    float mx = (a.x + b.x) * 0.5f, my = (a.y + b.y) * 0.5f;
                    if (pred(a.x, a.y) || pred(b.x, b.y) || pred(mx, my)) w.destroyedSides[i] = true;
                }
                w.gates?.RemoveAll(g => pred(g.x, g.y));
            }

            var hwDestroyed = sim.field.highwayNet.DestroyHighwaysInArea(sim, pred);
            if (hwDestroyed.removedEdges > 0) sim.SyncHighwaysFromNet();
            severedHighwayPairs = hwDestroyed.severedPairs ?? new List<(Vec2, Vec2)>();

            sim.gen.ClearSpatialGridsInArea(pred);
            if (removedSegs > 0)
            {
                int rel = Mathf.Max(4, Mathf.CeilToInt(removedSegs / 8f));
                sim.gen.ReleaseRoadQuota("major", rel);
                sim.gen.ReleaseRoadQuota("arterial", rel);
                sim.gen.ReleaseRoadQuota("minor", rel * 2);
            }

            dedupStubs = new List<RoadStub>();
            for (int i = 0; i < stubs.Count && dedupStubs.Count < 26; i++)
            {
                bool close = false;
                for (int j = 0; j < dedupStubs.Count; j++)
                    if (Vec2.Hypot(dedupStubs[j].x - stubs[i].x, dedupStubs[j].y - stubs[i].y) < 65f) { close = true; break; }
                if (!close) dedupStubs.Add(stubs[i]);
            }
        }

        static ArchivedRoad CloneArchived(ArchivedRoad r, List<RoadPoint> pts)
        {
            return new ArchivedRoad
            {
                id = r.id, tier = r.tier, pts = pts, eraTag = r.eraTag,
                insideWall = r.insideWall, preservedHistoric = r.preservedHistoric,
                upgraded = r.upgraded, upgradePriority = r.upgradePriority,
            };
        }

        static List<ArchivedRoad> ClipArchivedList(List<ArchivedRoad> list, Func<float, float, bool> pred)
        {
            var res = new List<ArchivedRoad>();
            for (int ri = 0; ri < list.Count; ri++)
            {
                var r = list[ri];
                var cur = new List<RoadPoint>();
                for (int i = 0; i < r.pts.Count; i++)
                {
                    if (pred(r.pts[i].x, r.pts[i].y))
                    {
                        if (cur.Count >= 2) res.Add(CloneArchived(r, cur));
                        cur = new List<RoadPoint>();
                    }
                    else cur.Add(r.pts[i]);
                }
                if (cur.Count >= 2) res.Add(CloneArchived(r, cur));
            }
            return res;
        }

        static List<TradeRoad> ClipTradeList(List<TradeRoad> list, Func<float, float, bool> pred)
        {
            var res = new List<TradeRoad>();
            for (int ri = 0; ri < list.Count; ri++)
            {
                var r = list[ri];
                var cur = new List<RoadPoint>();
                for (int i = 0; i < r.pts.Count; i++)
                {
                    if (pred(r.pts[i].x, r.pts[i].y))
                    {
                        if (cur.Count >= 2)
                            res.Add(new TradeRoad { birthT = r.birthT, pts = cur, hubIdx = r.hubIdx, kind = r.kind, state = r.state, plannedMonth = r.plannedMonth, builtIdx = Mathf.Min(r.builtIdx, cur.Count - 1), villageActivated = r.villageActivated });
                        cur = new List<RoadPoint>();
                    }
                    else cur.Add(r.pts[i]);
                }
                if (cur.Count >= 2)
                    res.Add(new TradeRoad { birthT = r.birthT, pts = cur, hubIdx = r.hubIdx, kind = r.kind, state = r.state, plannedMonth = r.plannedMonth, builtIdx = Mathf.Min(r.builtIdx, cur.Count - 1), villageActivated = r.villageActivated });
            }
            return res;
        }

        static List<FarmlandLane> ClipFarmlandList(List<FarmlandLane> list, Func<float, float, bool> pred)
        {
            var res = new List<FarmlandLane>();
            for (int ri = 0; ri < list.Count; ri++)
            {
                var r = list[ri];
                var cur = new List<RoadPoint>();
                for (int i = 0; i < r.pts.Count; i++)
                {
                    if (pred(r.pts[i].x, r.pts[i].y))
                    {
                        if (cur.Count >= 2)
                            res.Add(new FarmlandLane { pts = cur, kind = r.kind, state = r.state, plannedMonth = r.plannedMonth, builtIdx = Mathf.Min(r.builtIdx, cur.Count - 1) });
                        cur = new List<RoadPoint>();
                    }
                    else cur.Add(r.pts[i]);
                }
                if (cur.Count >= 2)
                    res.Add(new FarmlandLane { pts = cur, kind = r.kind, state = r.state, plannedMonth = r.plannedMonth, builtIdx = Mathf.Min(r.builtIdx, cur.Count - 1) });
            }
            return res;
        }

        public DamageResult DemolishRect(PureRoadGrowthSim sim, float x1, float y1, float x2, float y2)
        {
            float minX = Mathf.Min(x1, x2), maxX = Mathf.Max(x1, x2);
            float minY = Mathf.Min(y1, y2), maxY = Mathf.Max(y1, y2);
            DestroyRoadsInArea(sim, (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY, 0f,
                out int removed, out var stubs, out var severedPairs);

            var zone = new ReconZone
            {
                id = "recon_" + (_seq++), type = "demolish", shape = "rect",
                minX = minX, minY = minY, maxX = maxX, maxY = maxY,
                cx = (minX + maxX) * 0.5f, cy = (minY + maxY) * 0.5f,
                radius = Vec2.Hypot(maxX - minX, maxY - minY) * 0.5f,
                stubs = stubs, severedHighwayPairs = severedPairs,
                cooldownWaves = 3, lastSeenBatchId = sim.scheduler.batchId,
                state = "waiting", createdMonth = sim.totalMonths,
            };
            zones.Add(zone);
            sim.MarkDirtyAndUpdateStats();
            return new DamageResult { removedSegs = removed, stubCount = stubs.Count, zone = zone };
        }

        public DamageResult ApplyWarDamage(PureRoadGrowthSim sim, float cx, float cy, float radius = 260f)
        {
            DestroyRoadsInArea(sim, (x, y) => Vec2.Hypot(x - cx, y - cy) <= radius, 0.34f,
                out int removed, out var stubs, out var severedPairs);

            var zone = new ReconZone
            {
                id = "war_" + (_seq++), type = "war", shape = "circle",
                cx = cx, cy = cy, radius = radius,
                stubs = stubs, severedHighwayPairs = severedPairs,
                cooldownWaves = 3, lastSeenBatchId = sim.scheduler.batchId,
                state = "waiting", createdMonth = sim.totalMonths,
            };
            zones.Add(zone);
            sim.MarkDirtyAndUpdateStats();
            return new DamageResult { removedSegs = removed, stubCount = stubs.Count, zone = zone };
        }

        public DamageResult ApplyTacticalNuke(PureRoadGrowthSim sim, float cx, float cy, float craterR = 135f, float blastR = 340f)
        {
            sim.field.terrain?.AddCrater(cx, cy, craterR, blastR, sim.field.seed + sim.totalMonths * 13);
            DestroyRoadsInArea(sim, (x, y) => Vec2.Hypot(x - cx, y - cy) <= blastR, 0f,
                out int removed, out var stubs, out var severedPairs);

            var zone = new ReconZone
            {
                id = "nuke_" + (_seq++), type = "nuke", shape = "circle",
                cx = cx, cy = cy, radius = blastR, craterR = craterR,
                stubs = stubs, severedHighwayPairs = severedPairs,
                cooldownWaves = 3, lastSeenBatchId = sim.scheduler.batchId,
                state = "waiting", createdMonth = sim.totalMonths,
            };
            zones.Add(zone);
            sim.MarkDirtyAndUpdateStats();
            return new DamageResult { removedSegs = removed, stubCount = stubs.Count, zone = zone };
        }

        public bool IsInCooldownProtection(float x, float y)
        {
            for (int i = 0; i < zones.Count; i++)
            {
                var z = zones[i];
                if (z.state != "waiting") continue;
                if (z.shape == "rect")
                {
                    if (x >= z.minX && x <= z.maxX && y >= z.minY && y <= z.maxY) return true;
                }
                else if (Vec2.Hypot(x - z.cx, y - z.cy) <= z.radius) return true;
            }
            return false;
        }

        public void Tick(PureRoadGrowthSim sim)
        {
            if (zones.Count == 0) return;
            int curBatchId = sim.scheduler.batchId;
            bool batchIdle = sim.scheduler.IsCurrentBatchComplete();

            for (int i = 0; i < zones.Count; i++)
            {
                var z = zones[i];
                if (z.state == "done") continue;
                if (z.state == "waiting")
                {
                    z.monthsSinceTick++;
                    bool wavePassed = false;
                    if (curBatchId > z.lastSeenBatchId) { z.lastSeenBatchId = curBatchId; wavePassed = true; }
                    else if (batchIdle && z.monthsSinceTick >= 3) wavePassed = true;
                    else if (z.monthsSinceTick >= 5) wavePassed = true;

                    if (wavePassed)
                    {
                        z.monthsSinceTick = 0;
                        z.cooldownWaves = Mathf.Max(0, z.cooldownWaves - 1);
                    }
                    if (z.cooldownWaves <= 0) TriggerReconstruction(sim, z);
                }
                else if (z.state == "rebuilding")
                {
                    if (sim.totalMonths - z.rebuildStartMonth >= 14) z.state = "done";
                }
            }
            zones.RemoveAll(z => z.state == "done");
        }

        void TriggerReconstruction(PureRoadGrowthSim sim, ReconZone zone)
        {
            zone.state = "rebuilding";
            zone.rebuildStartMonth = sim.totalMonths;

            if (zone.type == "nuke" && zone.craterR > 0f)
            {
                float ringR = zone.craterR + 42f;
                for (int k = 0; k < 6; k++)
                {
                    float a = (k / 6f) * Mathf.PI * 2f + 0.25f;
                    sim.gen.SpawnOutwardContinuation(
                        zone.cx + Mathf.Cos(a) * ringR,
                        zone.cy + Mathf.Sin(a) * ringR,
                        -Mathf.Sin(a), Mathf.Cos(a), "major", true);
                }
            }

            for (int i = 0; i < zone.stubs.Count; i++)
            {
                var st = zone.stubs[i];
                sim.gen.SpawnOutwardContinuation(st.x, st.y, st.dx, st.dy, st.tier ?? "major", true);
            }

            for (int i = 0; i < sim.playerRoads.Count; i++)
            {
                var pr = sim.playerRoads[i];
                if (pr.pts == null || pr.pts.Count == 0) continue;
                var mid = pr.pts[pr.pts.Count / 2];
                if (Vec2.Hypot(mid.x - zone.cx, mid.y - zone.cy) < zone.radius + 260f && pr.portals != null)
                {
                    for (int p = 0; p < pr.portals.Count; p++)
                    {
                        var pt = pr.portals[p];
                        sim.gen.SpawnOutwardContinuation(pt.x, pt.y, pt.dx, pt.dy, pr.tier ?? "major", true);
                    }
                }
            }

            zone.hwRerouteOk = 0;
            zone.hwAbandoned = 0;
            if (zone.severedHighwayPairs != null && zone.severedHighwayPairs.Count > 0)
            {
                for (int i = 0; i < zone.severedHighwayPairs.Count; i++)
                {
                    var pair = zone.severedHighwayPairs[i];
                    var rr = sim.field.highwayNet.TryRerouteSeveredHighway(sim, pair.a, pair.b);
                    if (rr.ok) zone.hwRerouteOk++;
                    else zone.hwAbandoned++;
                }
                if (zone.hwRerouteOk > 0) sim.SyncHighwaysFromNet();
            }

            sim.scheduler.activeSectorIdx = sim.scheduler.GetSectorIndex(zone.cx, zone.cy);
            sim.scheduler.stallMonths = 0;
            float localH = Mathf.Max(sim.horizonR, Mathf.Min(0.92f, sim.builtR + 0.16f));
            sim.IngestPlanned(sim.gen.ExpandHorizonTo(localH, sim.activeCorridors));
            sim.MarkGraphDirty();
        }
    }
}
