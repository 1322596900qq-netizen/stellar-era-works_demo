using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 城镇模拟总控：道路 / 分区 / 寻路 / 生长 / 经济 + 100 名居民状态机。
    /// 高倍速采用 ≤0.05s 固定子步进，避免 20× 下穿帧。
    /// </summary>
    public sealed class CitySimulation
    {
        public readonly CityRoadNetwork Roads = new CityRoadNetwork();
        public readonly CityZoneManager Zones = new CityZoneManager();
        public readonly CityNavGrid Nav = new CityNavGrid();
        public readonly CityEconomy Economy = new CityEconomy();
        public readonly List<HouseRecord> Houses = new List<HouseRecord>();
        public readonly List<TreeSite> Trees = new List<TreeSite>();
        public readonly List<CityAgent> Agents = new List<CityAgent>();

        public CityTownGrowth Growth;

        public Vector2 Depot;
        public float Speed = 1f;
        public bool Paused;
        public float SimTime;
        public bool NavDirty = true;
        public int Seed;

        /// <summary>「测试无人口限制」：开启后忽略人口/木材/建造工上限，蓝图按固定工时自动施工。</summary>
        public bool NoPopLimit { get; private set; }
        public float AutoRoadSeconds = 0.45f;
        public float AutoHouseSeconds = 0.9f;

        public void SetNoPopulationLimit(bool on)
        {
            NoPopLimit = on;
            if (Growth != null) Growth.SetUnlimited(on);
        }

        public int ActiveBuilders { get; private set; }
        public int ActiveChoppers { get; private set; }

        System.Random _rng = new System.Random(7);
        int _jobCursor;
        float _shortageTimer;

        int _nextTreeId = 1;

        public void Init(int seed, Vector2 depot)
        {
            Seed = seed;
            Depot = depot;
            _rng = new System.Random(seed);
            Economy.Reset();
            Roads.Clear();
            Zones.Reset();
            Houses.Clear();
            Trees.Clear();
            Agents.Clear();
            _nextTreeId = 1;
            SimTime = 0f;
            Growth = new CityTownGrowth(Roads, Zones, Houses);
            GenerateTrees();
            SpawnAgents();
            Nav.BuildTerrain();
            NavDirty = true;
        }

        // ------------------------------------------------------------------
        // 初始化内容
        // ------------------------------------------------------------------
        void SpawnAgents()
        {
            for (int i = 0; i < CityConfig.TotalPopulation; i++)
            {
                float ang = (float)(_rng.NextDouble() * Mathf.PI * 2f);
                float rad = 6f + (float)_rng.NextDouble() * 46f;
                Vector2 p = Depot + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * rad;
                p.x = Mathf.Clamp(p.x, -CityConfig.WorldHalf + 12f, CityConfig.WorldHalf - 12f);
                p.y = Mathf.Clamp(p.y, -CityConfig.WorldHalf + 12f, CityConfig.WorldHalf - 12f);
                Agents.Add(new CityAgent
                {
                    Id = i,
                    Pos = p,
                    Yaw = (float)(_rng.NextDouble() * 360f),
                    State = AgentState.Idle,
                    IdleTimer = (float)_rng.NextDouble() * 3f,
                });
            }
        }

        void GenerateTrees()
        {
            Vector2[] centers =
            {
                new Vector2(110f, 30f), new Vector2(168f, -26f), new Vector2(74f, 96f),
                new Vector2(196f, 72f), new Vector2(-332f, 238f), new Vector2(-152f, -262f),
                new Vector2(256f, -146f), new Vector2(-40f, 306f), new Vector2(306f, 92f),
                new Vector2(-300f, -80f),
            };
            for (int c = 0; c < centers.Length; c++)
            {
                int count = 34 + _rng.Next(30);
                for (int i = 0; i < count; i++)
                {
                    float ang = (float)(_rng.NextDouble() * Mathf.PI * 2f);
                    float rad = Mathf.Sqrt((float)_rng.NextDouble()) * 46f;
                    Vector2 p = centers[c] + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * rad;
                    if (Mathf.Abs(p.x) > CityConfig.WorldHalf - 12f || Mathf.Abs(p.y) > CityConfig.WorldHalf - 12f) continue;
                    // 预留城镇地块，避免树木压在道路上
                    if (p.x > -260f && p.x < -20f && p.y > -80f && p.y < 180f) continue;
                    if (Vector2.Distance(p, Depot) < 14f) continue;
                    AddTree(p);
                }
            }
        }

        void AddTree(Vector2 p)
        {
            Trees.Add(new TreeSite
            {
                Id = _nextTreeId++,
                P = p,
                Scale = 0.82f + (float)_rng.NextDouble() * 0.55f,
                Species = _rng.Next(0, 6),
                Yaw = (float)_rng.NextDouble() * 360f,
            });
        }

        // ------------------------------------------------------------------
        // 推进
        // ------------------------------------------------------------------
        public void Tick(float realDt)
        {
            if (Paused) return;
            float dt = realDt * Speed;
            if (dt <= 0f) return;

            int steps = Mathf.Clamp(Mathf.CeilToInt(dt / 0.05f), 1, 240);
            float stepDt = dt / steps;
            // 寻路预算按「渲染帧」发放：20× 时一帧有十几步，若每步都发 6 次会把帧时间打爆
            Nav.BeginFrame();
            for (int i = 0; i < steps; i++) Step(stepDt);

            if (NavDirty)
            {
                Nav.RebuildRoads(Roads);
                NavDirty = false;
            }
        }

        void Step(float dt)
        {
            SimTime += dt;
            Growth.Tick(dt);
            if (NoPopLimit) AutoConstruct(dt);
            AssignJobs();
            UpdateAgents(dt);

            if (_shortageTimer > 0f) _shortageTimer -= dt;
            int built = Growth.BuiltHouses;
            Economy.Recompute(built, ActiveBuilders + ActiveChoppers, _shortageTimer > 0f);
        }

        public HouseRecord FindHouse(int id)
        {
            for (int i = 0; i < Houses.Count; i++) if (Houses[i].Id == id) return Houses[i];
            return null;
        }

        public TreeSite FindTree(int id)
        {
            for (int i = 0; i < Trees.Count; i++) if (Trees[i].Id == id) return Trees[i];
            return null;
        }

        // ------------------------------------------------------------------
        // 工作分派
        // ------------------------------------------------------------------
        void AssignJobs()
        {
            int builders = 0, choppers = 0;
            for (int i = 0; i < Agents.Count; i++)
            {
                var st = Agents[i].Job;
                if (st == AgentJob.BuildHouse || st == AgentJob.BuildRoad) builders++;
                else if (st == AgentJob.Chop) choppers++;
            }
            ActiveBuilders = builders;
            ActiveChoppers = choppers;

            int n = Agents.Count;
            int scanned = 0, assignedCount = 0;
            bool pendingChecked = false, hasPending = false;
            for (int k = 0; k < n && scanned < 40 && assignedCount < 4; k++)
            {
                var a = Agents[(_jobCursor + k) % n];
                if (a.State != AgentState.Idle || a.Job != AgentJob.None) continue;
                scanned++;

                bool assigned = false;
                // 木材告急时优先伐木
                if ((Economy.Wood < CityConfig.WoodPerHouse && choppers < 10) || choppers < 2)
                {
                    if (choppers < 10 && TryAssignChop(a)) { choppers++; assigned = true; }
                }
                if (!assigned && !NoPopLimit && builders < 14)
                {
                    if (TryAssignBuild(a)) { builders++; assigned = true; }
                    else
                    {
                        if (!pendingChecked)
                        {
                            hasPending = HasPendingBuildTask();
                            pendingChecked = true;
                        }
                        if (hasPending) _shortageTimer = 3f;
                    }
                }
                if (!assigned && choppers < 10 && Economy.Wood < 45)
                {
                    if (TryAssignChop(a)) { choppers++; assigned = true; }
                }
                if (assigned) assignedCount++;
            }
            _jobCursor = (_jobCursor + 5) % Mathf.Max(1, n);
        }

        /// <summary>测试模式：所有无人认领的蓝图按固定工时自动长高完工（不耗木材、不占居民）。</summary>
        void AutoConstruct(float dt)
        {
            float roadRate = 100f / Mathf.Max(0.05f, AutoRoadSeconds);
            float houseRate = 100f / Mathf.Max(0.05f, AutoHouseSeconds);
            foreach (var kv in Roads.Segments)
            {
                var s = kv.Value;
                if (s.Built || s.Builder >= 0) continue;
                s.Progress = Mathf.Min(100f, s.Progress + roadRate * dt);
                if (s.Progress >= 100f)
                {
                    s.Built = true;
                    NavDirty = true;
                }
            }
            for (int i = 0; i < Houses.Count; i++)
            {
                var h = Houses[i];
                if (h.Built || h.Builder >= 0) continue;
                h.Progress = Mathf.Min(100f, h.Progress + houseRate * dt);
                if (h.Progress >= 100f)
                {
                    h.Built = true;
                    h.Residents = CityConfig.CapacityPerHouse;
                    AssignHome(h);
                }
            }
        }

        bool HasPendingBuildTask()
        {
            foreach (var kv in Roads.Segments)
            {
                var s = kv.Value;
                if (!s.Built && s.Builder < 0) return true;
            }
            for (int i = 0; i < Houses.Count; i++)
            {
                var h = Houses[i];
                if (!h.Built && h.Builder < 0) return true;
            }
            return false;
        }

        bool TryAssignBuild(CityAgent a)
        {
            // 1. 未修的二级路优先
            RoadSegment bestSeg = null;
            float bestD = float.MaxValue;
            foreach (var kv in Roads.Segments)
            {
                var s = kv.Value;
                if (s.Built || s.Builder >= 0) continue;
                Vector2 mid = Vector2.Lerp(Roads.NodePos(s.A), Roads.NodePos(s.B), 0.5f);
                float d = Vector2.Distance(a.Pos, mid);
                if (d < bestD) { bestD = d; bestSeg = s; }
            }
            if (bestSeg != null)
            {
                if (Economy.Wood < CityConfig.WoodPerRoad) return false;
                Economy.Wood -= CityConfig.WoodPerRoad;
                bestSeg.Builder = a.Id;
                a.Job = AgentJob.BuildRoad;
                a.TargetId = bestSeg.Id;
                Vector2 mid = Vector2.Lerp(Roads.NodePos(bestSeg.A), Roads.NodePos(bestSeg.B), 0.5f);
                SetDestination(a, mid);
                a.State = AgentState.ToTarget;
                return true;
            }

            // 2. 未完工的住宅
            HouseRecord bestHouse = null;
            bestD = float.MaxValue;
            for (int i = 0; i < Houses.Count; i++)
            {
                var h = Houses[i];
                if (h.Built || h.Builder >= 0) continue;
                float d = Vector2.Distance(a.Pos, h.P);
                if (d < bestD) { bestD = d; bestHouse = h; }
            }
            if (bestHouse != null)
            {
                if (Economy.Wood < CityConfig.WoodPerHouse) return false;
                Economy.Wood -= CityConfig.WoodPerHouse;
                bestHouse.Builder = a.Id;
                a.Job = AgentJob.BuildHouse;
                a.TargetId = bestHouse.Id;
                SetDestination(a, bestHouse.P);
                a.State = AgentState.ToTarget;
                return true;
            }
            return false;
        }

        bool TryAssignChop(CityAgent a)
        {
            TreeSite best = null;
            float bestD = float.MaxValue;
            for (int i = 0; i < Trees.Count; i++)
            {
                var t = Trees[i];
                if (t.Harvested || t.Chopper >= 0) continue;
                if (Zones.ZoneAt(t.P, ZoneKind.Tree) < 0) continue;
                float d = Vector2.Distance(a.Pos, t.P);
                if (d < bestD) { bestD = d; best = t; }
            }
            if (best == null) return false;

            best.Chopper = a.Id;
            a.Job = AgentJob.Chop;
            a.TargetId = best.Id;
            SetDestination(a, best.P);
            a.State = AgentState.ToTarget;
            return true;
        }

        void SetDestination(CityAgent a, Vector2 target)
        {
            a.TargetPos = target;
            a.Path.Clear();
            a.PathIdx = 0;
            if (!Nav.TryFindPath(a.Pos, target, a.Path))
            {
                a.Path.Clear();
                a.Path.Add(target);
            }
            if (a.Path.Count > 0) a.Path[a.Path.Count - 1] = target;
            a.SpeedMul = 1f;
        }

        // ------------------------------------------------------------------
        // 居民移动 / 工作
        // ------------------------------------------------------------------
        void UpdateAgents(float dt)
        {
            for (int i = 0; i < Agents.Count; i++)
            {
                var a = Agents[i];
                switch (a.State)
                {
                    case AgentState.ToTarget:
                        if (MoveAlong(a, dt))
                        {
                            if (a.Job == AgentJob.Chop) { a.WorkTotal = CityConfig.ChopSeconds; a.WorkTimer = a.WorkTotal; a.State = AgentState.Working; }
                            else if (a.Job == AgentJob.BuildRoad) { a.WorkTotal = CityConfig.RoadBuildSeconds; a.WorkTimer = a.WorkTotal; a.State = AgentState.Working; }
                            else if (a.Job == AgentJob.BuildHouse) { a.WorkTotal = CityConfig.HouseBuildSeconds; a.WorkTimer = a.WorkTotal; a.State = AgentState.Working; }
                            else { a.State = AgentState.Idle; a.IdleTimer = 1.5f + (float)_rng.NextDouble() * 3f; }
                        }
                        break;

                    case AgentState.Working:
                        a.WorkTimer -= dt;
                        WriteBackProgress(a);
                        if (a.WorkTimer <= 0f) CompleteWork(a);
                        break;

                    case AgentState.Carrying:
                        if (MoveAlong(a, dt))
                        {
                            Economy.Wood += CityConfig.WoodPerTree;
                            Economy.WoodDelivered += CityConfig.WoodPerTree;
                            a.CarryWood = 0;
                            a.Job = AgentJob.None;
                            a.State = AgentState.Idle;
                            a.IdleTimer = 1f;
                        }
                        break;

                    case AgentState.Idle:
                        a.IdleTimer -= dt;
                        a.GaitWeight = Mathf.MoveTowards(a.GaitWeight, 0f, dt * 3f);
                        if (a.IdleTimer <= 0f) Wander(a);
                        break;
                }
            }
        }

        bool MoveAlong(CityAgent a, float dt)
        {
            float remain = CityConfig.WalkSpeed * a.SpeedMul * dt;
            a.GaitWeight = Mathf.MoveTowards(a.GaitWeight, 1f, dt * 4f);
            if (a.PathIdx >= a.Path.Count) return true;

            while (remain > 0f && a.PathIdx < a.Path.Count)
            {
                Vector2 target = a.Path[a.PathIdx];
                Vector2 delta = target - a.Pos;
                float d = delta.magnitude;
                if (d <= remain)
                {
                    a.Pos = target;
                    remain -= d;
                    a.PathIdx++;
                }
                else
                {
                    a.Pos += delta / d * remain;
                    remain = 0f;
                }
                if (d > 1e-4f)
                {
                    float targetYaw = Mathf.Atan2(delta.x, delta.y) * Mathf.Rad2Deg;
                    a.Yaw = Mathf.MoveTowardsAngle(a.Yaw, targetYaw, 360f * dt);
                }
            }
            a.GaitPhase += dt * 9f;
            return a.PathIdx >= a.Path.Count;
        }

        /// <summary>施工中把剩余工时换算成 0~99 的进度写回记录，蓝图逐级长高可见。</summary>
        void WriteBackProgress(CityAgent a)
        {
            if (a.WorkTotal <= 0.01f) return;
            float pct = Mathf.Clamp((1f - a.WorkTimer / a.WorkTotal) * 100f, 0f, 99f);
            if (a.Job == AgentJob.BuildRoad)
            {
                var seg = Roads.Seg(a.TargetId);
                // 路面没有「半成品」形态，进度只用于 HUD/日志，不触发整幅重网格化
                if (seg != null) seg.Progress = pct;
            }
            else if (a.Job == AgentJob.BuildHouse)
            {
                var h = FindHouse(a.TargetId);
                if (h != null) h.Progress = pct;
            }
        }

        void CompleteWork(CityAgent a)
        {
            switch (a.Job)
            {
                case AgentJob.BuildRoad:
                {
                    var seg = Roads.Seg(a.TargetId);
                    if (seg != null)
                    {
                        seg.Built = true;
                        seg.Progress = 100f;
                        seg.Builder = -1;
                        NavDirty = true;
                    }
                    break;
                }
                case AgentJob.BuildHouse:
                {
                    var h = FindHouse(a.TargetId);
                    if (h != null)
                    {
                        h.Built = true;
                        h.Progress = 100f;
                        h.Builder = -1;
                        h.Residents = CityConfig.CapacityPerHouse;
                        AssignHome(h);
                    }
                    break;
                }
                case AgentJob.Chop:
                {
                    var t = FindTree(a.TargetId);
                    if (t != null)
                    {
                        t.Harvested = true;
                        t.Chopper = -1;
                        Economy.TreesCut++;
                    }
                    a.CarryWood = 1;
                    a.Job = AgentJob.None;
                    a.State = AgentState.Carrying;
                    SetDestination(a, Depot);
                    return;
                }
            }
            a.Job = AgentJob.None;
            a.State = AgentState.Idle;
            a.IdleTimer = 0.6f;
        }

        void AssignHome(HouseRecord h)
        {
            CityAgent best = null;
            float bestD = float.MaxValue;
            for (int i = 0; i < Agents.Count; i++)
            {
                var a = Agents[i];
                if (a.HasHome) continue;
                float d = Vector2.Distance(a.Pos, h.P);
                if (d < bestD) { bestD = d; best = a; }
            }
            if (best == null) return;
            best.HasHome = true;
            best.HomeHouseId = h.Id;
            best.Home = h.P;
        }

        void Wander(CityAgent a)
        {
            float ang = (float)(_rng.NextDouble() * Mathf.PI * 2f);
            float rad = 8f + (float)_rng.NextDouble() * 34f;
            Vector2 p = (a.HasHome ? a.Home : Depot) + new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)) * rad;
            p.x = Mathf.Clamp(p.x, -CityConfig.WorldHalf + 12f, CityConfig.WorldHalf - 12f);
            p.y = Mathf.Clamp(p.y, -CityConfig.WorldHalf + 12f, CityConfig.WorldHalf - 12f);
            SetDestination(a, p);
            a.SpeedMul = 0.62f;
            a.State = AgentState.ToTarget;
        }

        // ------------------------------------------------------------------
        // 外部操作（UI / 录制脚本共用）
        // ------------------------------------------------------------------
        public int UpgradeAt(Vector2 p, out RoadSegment seg, out int demolished)
        {
            seg = null;
            demolished = 0;
            int id = Roads.SegAtPoint(p, 3f);
            if (id < 0) return -1;
            var s = Roads.Seg(id);
            if (s == null || s.IsL2 || s.Kind == RoadKind.StoneL1) return -1;
            seg = Roads.UpgradeSegment(id);
            if (seg == null) return -1;

            for (int i = Houses.Count - 1; i >= 0; i--)
            {
                var h = Houses[i];
                float d = CityGeometry.DistPointSegment(h.P, Roads.NodePos(seg.A), Roads.NodePos(seg.B), out _);
                if (d < CityConfig.UpgradeDemolishDist)
                {
                    int hid = h.Id;
                    // [修复] 释放正在施工该房屋的居民 + 重置住在该房屋的居民住房状态，避免幽灵任务与人口统计失真
                    for (int a = 0; a < Agents.Count; a++)
                    {
                        var ag = Agents[a];
                        if (ag.Job == AgentJob.BuildHouse && ag.TargetId == hid)
                        {
                            ag.Job = AgentJob.None;
                            ag.State = AgentState.Idle;
                            ag.TargetId = -1;
                            ag.IdleTimer = 0.2f;
                        }
                        if (ag.HasHome && ag.HomeHouseId == hid)
                        {
                            ag.HasHome = false;
                            ag.HomeHouseId = -1;
                        }
                    }
                    Houses.RemoveAt(i);
                    demolished++;
                }
            }
            NavDirty = true;
            return id;
        }

        /// <summary>区域是否处于待编辑状态（待编辑则暂停派发任务）。</summary>
        public bool ZonePaused(int zoneId)
        {
            var z = Zones.Zone(zoneId);
            return z != null && z.HasPendingEdit;
        }
    }
}
