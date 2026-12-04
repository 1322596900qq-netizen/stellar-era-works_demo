using System;
using System.Collections.Generic;
using ExcavationV82.Core;
using ExcavationV82.Nav;
using UnityEngine;

namespace ExcavationV82.Simulation
{
    public struct DigTask
    {
        public int Ix, Iz, Id;
        public float TargetH;
    }

    public struct DumpCell
    {
        public int Ix, Iz, Id;
    }

    public enum ExcState { MoveToDig, Digging, WaitTruck, Pouring, Done }
    public enum TruckState { ToQueue, Loading, ToDump, Dumping, Return }

    public sealed class ExcavatorUnit
    {
        public Vector3 Pos;
        public float Yaw, TurretYaw, Timer;
        public ExcState State = ExcState.MoveToDig;
        public DigTask? CurTask;
        public TruckUnit LoadingTruck;
        public NavPathResult NavPath;
        public int NavGoal = -1, NavStep;
        public float BoomX, StickX, BucketX, BucketFill;
    }

    public sealed class TruckUnit
    {
        public int Id;
        public string Name;
        public bool IsMega;
        public float Capacity, Load, Timer;
        public Vector3 Pos, DumpTarget;
        public float Yaw, BedTip, TailTip, SoilFill, SoilSlump;
        public DumpCell? DumpCell;
        public TruckState State = TruckState.ToQueue;
        public NavPathResult NavPath;
        public int NavGoal = -1, NavStep;
        public int Trips;
        public int FullTrips;
        public float TotalHauled;
    }

    /// <summary>1:1 对照 JS excavation_and_dumping_3d_sim 的逻辑步进。</summary>
    public sealed class ExcavationSimulation
    {
        /// <summary>挖掘机机械臂有效作业半径（米），卡车必须进入该半径内才允许装土。</summary>
        public const float ArmReachRadius = 8.8f;

        public LogicalTerrain Terrain { get; }
        public ExcavationGridPathfinder Pathfinder { get; }
        public DigMode Mode = DigMode.Cut;
        public FleetMode Fleet = FleetMode.Mix;
        public bool InstantCollapse = true;
        public bool ShowOverlay = true;
        public float Speed = 20f;
        public float DugVolume, DumpedVolume, BucketVol, TotalInitialDigVol = 1f;
        public bool MeshDirty = true;
        public ExcavatorUnit Excavator = new ExcavatorUnit();
        public readonly List<TruckUnit> Trucks = new List<TruckUnit>();
        public readonly List<TruckUnit> LoadingQueue = new List<TruckUnit>();
        public readonly List<DigTask> DigTasks = new List<DigTask>();
        public readonly List<DumpCell> DumpCells = new List<DumpCell>();
        public DumpCell ActiveDumpFront;
        public bool Finished;

        float _meshBatchTimer;
        readonly System.Random _rng = new System.Random(20261126);

        public ExcavationSimulation()
        {
            Terrain = new LogicalTerrain();
            Pathfinder = new ExcavationGridPathfinder(Terrain);
        }

        public void Reset(DigMode mode, FleetMode fleet)
        {
            Mode = mode;
            Fleet = fleet;
            DugVolume = DumpedVolume = BucketVol = 0;
            Finished = false;
            MeshDirty = true;
            DigTasks.Clear();
            LoadingQueue.Clear();
            Trucks.Clear();
            InitTerrainAndTasks();
            SpawnFleet();
            Excavator = new ExcavatorUnit
            {
                Pos = new Vector3(ExcavationConstants.GridToWorldX(16), 0, ExcavationConstants.GridToWorldZ(28)),
                State = ExcState.MoveToDig
            };
            Excavator.Pos.y = Terrain.SampleHeight(Excavator.Pos.x, Excavator.Pos.z);
            Terrain.RebuildNavGrid();
        }

        void SpawnFleet()
        {
            void Add(string name, bool mega, float cap, float wx, float wz)
            {
                var t = new TruckUnit
                {
                    Id = Trucks.Count, Name = name, IsMega = mega, Capacity = cap,
                    Pos = new Vector3(wx, 0, wz), Yaw = 0, State = TruckState.ToQueue
                };
                t.Pos.y = Terrain.SampleHeight(wx, wz);
                Trucks.Add(t);
                LoadingQueue.Add(t);
            }
            if (Fleet == FleetMode.Mega)
            {
                Add("MegaA", true, ExcavationConstants.MegaCap, ExcavationConstants.GridToWorldX(22), ExcavationConstants.GridToWorldZ(30));
                Add("MegaB", true, ExcavationConstants.MegaCap, ExcavationConstants.GridToWorldX(24), ExcavationConstants.GridToWorldZ(32));
            }
            else if (Fleet == FleetMode.Pickup)
            {
                for (int i = 0; i < 4; i++)
                    Add("Pickup" + i, false, ExcavationConstants.PickupCap,
                        ExcavationConstants.GridToWorldX(20 + i), ExcavationConstants.GridToWorldZ(30 + (i % 2)));
            }
            else
            {
                for (int i = 0; i < 3; i++)
                    Add("Pickup" + i, false, ExcavationConstants.PickupCap,
                        ExcavationConstants.GridToWorldX(20 + i), ExcavationConstants.GridToWorldZ(30));
                Add("Mega797F", true, ExcavationConstants.MegaCap,
                    ExcavationConstants.GridToWorldX(24), ExcavationConstants.GridToWorldZ(32));
            }
        }

        void InitTerrainAndTasks()
        {
            Array.Clear(Terrain.Heights, 0, Terrain.Heights.Length);
            Array.Clear(Terrain.ExposedSoil, 0, Terrain.ExposedSoil.Length);
            int vn = ExcavationConstants.Vn;
            float cell = ExcavationConstants.Cell;
            float tan60 = ExcavationConstants.Tan60;
            float frontTan = (float)Math.Tan(47 * Math.PI / 180);
            const int mCx = 13, mCz = 19;
            const float peakH = 15f;
            // 上一版 tanh 剖面把山体收成了「尖锥」：只有 3 格顶点有高度，挖穿中间 3 格山就没了，
            // 画面上看到的是一片被削平的散土。改成幂函数圆锥：底径 44m、峰高 15m、山坡 40° 上下
            // （黄），只有新切出来的槽壁 >45°（红），红黄膜才有意义。
            const float hillR = 22f;
            const float hillP = 1.4f;

            for (int iz = 0; iz < vn; iz++)
            for (int ix = 0; ix < vn; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                float dx = (ix - mCx) * cell;
                float dz = (iz - mCz) * cell;
                float angle = (float)Math.Atan2(dz, dx);
                float organicR = 1f + 0.09f * (float)Math.Sin(angle * 3 + 0.6) + 0.05f * (float)Math.Cos(angle * 5 - 0.4);
                float effDz = ((dz >= 0 ? dz * frontTan : dz * tan60) / organicR);
                float effDx = (dx * 0.95f) / organicR;
                float dist = (float)Math.Sqrt(effDx * effDx + effDz * effDz);
                float t = 1f - dist / hillR;
                Terrain.Heights[id] = t > 0f ? peakH * (float)Math.Pow(t, hillP) : 0f;
                if (Terrain.Heights[id] > 1.8f) Terrain.ExposedSoil[id] = 0.72f;
            }

            BuildDumpWedge();
            DigTasks.Clear();
            if (Mode == DigMode.Cut)
            {
                // 切坡：沿山体中线（顶点 12/13/14 = 8m 宽槽底）从山前 iz26 一路切到峰顶 iz19，
                // 两侧山体保留下来形成 6~7m 高的槽壁——这才是「切坡开路」而不是把山削平。
                for (int iz = 26; iz >= 19; iz--)
                for (int ix = 12; ix <= 14; ix++)
                {
                    int id = ExcavationConstants.VIdx(ix, iz);
                    if (Terrain.Heights[id] > 0.2f)
                        DigTasks.Add(new DigTask { Ix = ix, Iz = iz, Id = id, TargetH = 0f });
                }
            }
            else
            {
                float stepDrop = cell * ExcavationConstants.Tan30;
                for (int layer = 1; layer <= 3; layer++)
                {
                    float layerDepth = -layer * stepDrop;
                    for (int iz = 31; iz >= 25; iz--)
                    {
                        float rampLimit = -(31 - iz) * stepDrop;
                        float targetH = Math.Max(layerDepth, rampLimit);
                        if (targetH >= -0.1f) continue;
                        for (int ix = 10; ix <= 16; ix++)
                        {
                            float distSide = Math.Min(ix - 10, 16 - ix);
                            float sideLimit = -(distSide + 1) * (cell * 0.90f);
                            float finalH = Math.Max(targetH, sideLimit);
                            if (finalH < -0.1f)
                                DigTasks.Add(new DigTask { Ix = ix, Iz = iz, Id = ExcavationConstants.VIdx(ix, iz), TargetH = finalH });
                        }
                    }
                }
            }

            var maxDrop = new Dictionary<int, float>();
            foreach (var t in DigTasks)
            {
                float drop = Math.Max(0, Terrain.Heights[t.Id] - t.TargetH);
                if (!maxDrop.TryGetValue(t.Id, out float prev) || drop > prev) maxDrop[t.Id] = drop;
            }
            TotalInitialDigVol = 0;
            foreach (var kv in maxDrop) TotalInitialDigVol += kv.Value * ExcavationConstants.CellArea;
            TotalInitialDigVol = Math.Max(1f, TotalInitialDigVol);
            Terrain.RebuildNavGrid();
        }

        void GetActiveDumpBounds(out int x0, out int x1, out int z0, out int z1, out float dumpPeak, out float dumpRim)
        {
            x0 = ExcavationConstants.DumpX0;
            if (Mode == DigMode.Pit)
            {
                // 分层基坑总方量约 3600 m³，放宽倾倒区至 11×11 顶点（40×40m，半径 20m）防止满挖后沿溢出成尖刺
                x1 = Math.Min(ExcavationConstants.GridN - 2, ExcavationConstants.DumpX1 + 3);
                z0 = Math.Max(2, ExcavationConstants.DumpZ0 - 1);
                z1 = Math.Min(ExcavationConstants.GridN - 2, ExcavationConstants.DumpZ1 + 2);
                dumpPeak = 14.5f;
                dumpRim = 20f;
            }
            else
            {
                x1 = ExcavationConstants.DumpX1;
                z0 = ExcavationConstants.DumpZ0;
                z1 = ExcavationConstants.DumpZ1;
                dumpPeak = 13.5f;
                dumpRim = 14f;
            }
        }

        void BuildDumpWedge()
        {
            Array.Clear(Terrain.IsDumpZone, 0, Terrain.IsDumpZone.Length);
            Array.Clear(Terrain.DumpTargetHeights, 0, Terrain.DumpTargetHeights.Length);
            DumpCells.Clear();
            float cell = ExcavationConstants.Cell;
            GetActiveDumpBounds(out int x0, out int x1, out int z0, out int z1, out float dumpPeak, out float dumpRim);
            float cx = (x0 + x1) * 0.5f;
            float cz = (z0 + z1) * 0.5f;
            for (int iz = z0; iz <= z1; iz++)
            for (int ix = x0; ix <= x1; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                Terrain.IsDumpZone[id] = 1;
                // 锥形土丘包络：切坡模式 14m 半径保证显著堆高，基坑模式自动扩至 20m 半径避免 3600m³ 溢出
                float dx = (ix - cx) * cell;
                float dz = (iz - cz) * cell;
                float r = (float)Math.Sqrt(dx * dx + dz * dz) / dumpRim;
                float envH = dumpPeak * Math.Max(0f, 1f - r);
                Terrain.DumpTargetHeights[id] = envH;
                if (envH > 0.1f) DumpCells.Add(new DumpCell { Ix = ix, Iz = iz, Id = id });
            }
            DumpCells.Sort((a, b) =>
            {
                int c = a.Ix.CompareTo(b.Ix);
                if (c != 0) return c;
                return Math.Abs(a.Iz - ExcavationConstants.DumpMidZ).CompareTo(Math.Abs(b.Iz - ExcavationConstants.DumpMidZ));
            });
            ActiveDumpFront = DumpCells.Count > 0 ? DumpCells[0] : new DumpCell { Ix = ExcavationConstants.DumpX0 + 1, Iz = ExcavationConstants.DumpMidZ };
        }

        DigTask? NextValidDigTask()
        {
            for (int i = 0; i < DigTasks.Count; i++)
            {
                var t = DigTasks[i];
                if (Terrain.Heights[t.Id] - t.TargetH > 0.08f) return t;
            }
            return null;
        }

        float ExcavateScoop(DigTask task, float maxVol)
        {
            float budget = maxVol, harvested = 0;
            float cell = ExcavationConstants.Cell;
            float area = ExcavationConstants.CellArea;
            if (InstantCollapse)
            {
                float maxDiff = Mode == DigMode.Cut ? cell * ExcavationConstants.Tan60 : cell * ExcavationConstants.Tan45;
                int[] dxs = { 1, -1, 0, 0 }, dzs = { 0, 0, 1, -1 };
                for (int d = 0; d < 4 && budget > 0.05f; d++)
                {
                    int nx = task.Ix + dxs[d], nz = task.Iz + dzs[d];
                    if (nx < 1 || nx >= ExcavationConstants.GridN || nz < 1 || nz >= ExcavationConstants.GridN) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (Terrain.IsDumpZone[nid] != 0) continue;
                    float excess = (Terrain.Heights[nid] - Terrain.Heights[task.Id]) - maxDiff;
                    if (excess > 0.05f)
                    {
                        float takeH = Math.Min(excess, budget / area);
                        Terrain.Heights[nid] -= takeH;
                        Terrain.ExposedSoil[nid] = 1f;
                        float v = takeH * area;
                        harvested += v; budget -= v;
                    }
                }
            }
            if (budget > 0.05f)
            {
                float rem = Terrain.Heights[task.Id] - task.TargetH;
                if (rem > 0.02f)
                {
                    float takeH = Math.Min(rem, budget / area);
                    Terrain.Heights[task.Id] -= takeH;
                    Terrain.ExposedSoil[task.Id] = 1f;
                    harvested += takeH * area;
                }
            }
            if (harvested > 0.01f) MeshDirty = true;
            return harvested;
        }

        DumpCell FindNextLocalDumpCell()
        {
            foreach (var c in DumpCells)
                if (Terrain.DumpTargetHeights[c.Id] - Terrain.Heights[c.Id] > 0.15f) return c;
            return DumpCells[DumpCells.Count - 1];
        }

        void DepositSoilVolume(float vol, DumpCell? target)
        {
            var c = target ?? FindNextLocalDumpCell();
            Terrain.Heights[c.Id] += vol / ExcavationConstants.CellArea;
            Terrain.ExposedSoil[c.Id] = 1f;
            float cell = ExcavationConstants.Cell;
            var dirs = new[]
            {
                new[] { -1f, 0f, cell * ExcavationConstants.Tan30 },
                new[] { 1f, 0f, cell * ExcavationConstants.Tan60 },
                new[] { 0f, -1f, cell * 0.90f },
                new[] { 0f, 1f, cell * 0.90f },
            };
            GetActiveDumpBounds(out int dx0, out int dx1, out int dz0, out int dz1, out _, out _);
            for (int iter = 0; iter < 5; iter++)
            for (int iz = dz0; iz <= dz1; iz++)
            for (int ix = dx0; ix <= dx1; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                if (Terrain.Heights[id] <= 0.05f) continue;
                foreach (var dir in dirs)
                {
                    int nx = ix + (int)dir[0], nz = iz + (int)dir[1];
                    if (nx < dx0 || nx > dx1 || nz < dz0 || nz > dz1) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    float excess = (Terrain.Heights[id] - Terrain.Heights[nid]) - dir[2];
                    if (excess > 0.04f)
                    {
                        float transfer = excess * 0.45f;
                        Terrain.Heights[id] -= transfer;
                        Terrain.Heights[nid] += transfer;
                        Terrain.ExposedSoil[nid] = 1f;
                    }
                }
            }
            ActiveDumpFront = FindNextLocalDumpCell();
            MeshDirty = true;
        }

        (Vector3 pos, DumpCell cell) GetRampDumpPos(int truckId)
        {
            var c = FindNextLocalDumpCell();
            ActiveDumpFront = c;
            GetActiveDumpBounds(out int rx0, out _, out int rz0, out int rz1, out _, out _);
            float standIx = Math.Max(rx0 - 0.8f, c.Ix - 1.15f);
            float standIz = Math.Max(rz0 + 1, Math.Min(rz1 - 1, c.Iz + ((truckId % 2) != 0 ? 0.35f : -0.35f)));
            float wx = ExcavationConstants.GridToWorldX(standIx);
            float wz = ExcavationConstants.GridToWorldZ(standIz);
            return (new Vector3(wx, Terrain.SampleHeight(wx, wz), wz), c);
        }

        int WorldToNode(float wx, float wz)
        {
            int ix = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(wx)), 1, ExcavationConstants.GridN - 1);
            int iz = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(wz)), 1, ExcavationConstants.GridN - 1);
            return ExcavationConstants.VIdx(ix, iz);
        }

        int GetSafeLoadNode()
        {
            int ex = Mathf.RoundToInt(ExcavationConstants.WorldToGridF(Excavator.Pos.x));
            int ez = Mathf.RoundToInt(ExcavationConstants.WorldToGridF(Excavator.Pos.z));
            // 优先在机械臂有效半径（ArmReachRadius = 8.8m）内找最近的可通行装土位
            int[,] offsets =
            {
                { 0, 2 }, { 1, 1 }, { -1, 1 }, { 1, 2 }, { -1, 2 },
                { 1, 0 }, { -1, 0 }, { 0, 1 }, { 2, 1 }, { -2, 1 }
            };
            int bestNode = -1;
            float bestDist = float.PositiveInfinity;
            for (int i = 0; i < offsets.GetLength(0); i++)
            {
                int cx = ex + offsets[i, 0];
                int cz = ez + offsets[i, 1];
                if (cx < 1 || cx >= ExcavationConstants.GridN || cz < 1 || cz >= ExcavationConstants.GridN) continue;
                int nid = ExcavationConstants.VIdx(cx, cz);
                if (Terrain.NavPassable[nid] == 0) continue;
                float wx = ExcavationConstants.GridToWorldX(cx);
                float wz = ExcavationConstants.GridToWorldZ(cz);
                float d = Vector2.Distance(new Vector2(wx, wz), new Vector2(Excavator.Pos.x, Excavator.Pos.z));
                // 优先停在 5.6m~8.8m 的机械臂舒适装土环内，避免巨卡紧贴骑到挖掘机履带上
                if (d >= 5.6f && d <= ArmReachRadius && d < bestDist)
                {
                    bestDist = d;
                    bestNode = nid;
                }
            }
            if (bestNode >= 0) return bestNode;
            return Pathfinder.FindNearestPassable(ex, ez + 2, 10);
        }

        struct FollowRes { public bool Arrived; public float Yaw; }

        FollowRes FollowNavPath(object unit, int goalNode, float speed, float dt, ref Vector3 pos, ref float yaw, ref NavPathResult path, ref int navGoal, ref int navStep)
        {
            if (path == null || navGoal != goalNode)
            {
                int start = WorldToNode(pos.x, pos.z);
                path = Pathfinder.FindPath(start, goalNode);
                navGoal = goalNode;
                navStep = 0;
                if (path == null) return new FollowRes { Arrived = false, Yaw = yaw };
            }
            // version replan look-ahead
            for (int i = navStep; i < Math.Min(navStep + 5, path.Nodes.Count); i++)
            {
                int nid = path.Nodes[i];
                if (Terrain.NavPassable[nid] == 0 || Terrain.NavVersion[nid] != path.Versions[i])
                {
                    Terrain.ReplanCount++;
                    path = Pathfinder.FindPath(WorldToNode(pos.x, pos.z), goalNode);
                    navStep = 0;
                    if (path == null) return new FollowRes { Arrived = false, Yaw = yaw };
                    break;
                }
            }
            if (navStep >= path.Nodes.Count - 1)
            {
                pos.y = Terrain.SampleHeight(pos.x, pos.z);
                return new FollowRes { Arrived = true, Yaw = yaw };
            }
            int next = path.Nodes[Math.Min(navStep + 1, path.Nodes.Count - 1)];
            float tx = ExcavationConstants.GridToWorldX(next % ExcavationConstants.Vn);
            float tz = ExcavationConstants.GridToWorldZ(next / ExcavationConstants.Vn);
            Vector3 target = new Vector3(tx, Terrain.SampleHeight(tx, tz), tz);
            Vector3 delta = target - pos;
            delta.y = 0;
            float dist = delta.magnitude;
            float step = speed * dt;
            if (dist <= step + 0.15f)
            {
                pos = target;
                navStep++;
                yaw = Mathf.Atan2(delta.x, delta.z);
            }
            else
            {
                pos += delta.normalized * step;
                pos.y = Terrain.SampleHeight(pos.x, pos.z);
                yaw = Mathf.Atan2(delta.x, delta.z);
            }
            return new FollowRes { Arrived = navStep >= path.Nodes.Count - 1, Yaw = yaw };
        }

        public void Step(float dt)
        {
            if (Finished) return;
            int subSteps = Math.Max(1, (int)Math.Ceiling(Speed));
            float subDt = (dt * Speed) / subSteps;

            for (int s = 0; s < subSteps; s++)
            {
                int loadNode = GetSafeLoadNode();
                StepExcavator(subDt, loadNode);
                DispatchFifo();
                foreach (var tr in Trucks) StepTruck(tr, subDt, loadNode);
            }

            _meshBatchTimer += dt;
            if (MeshDirty && _meshBatchTimer >= 0.08f)
            {
                _meshBatchTimer = 0;
                Terrain.RebuildNavGrid();
                MeshDirty = false;
            }

            if (Excavator.State == ExcState.Done && Trucks.TrueForAll(t => t.Load < 0.05f && t.State != TruckState.Dumping && t.State != TruckState.ToDump))
            {
                // wait until dump queues empty
                bool busy = false;
                foreach (var t in Trucks)
                    if (t.State == TruckState.Dumping || t.State == TruckState.ToDump || t.State == TruckState.Return || t.Load > 0.05f) { busy = true; break; }
                if (!busy && NextValidDigTask() == null) Finished = true;
            }
        }

        void DispatchFifo()
        {
            if (Excavator.LoadingTruck != null || Excavator.State == ExcState.Done) return;
            while (LoadingQueue.Count > 0 && LoadingQueue[0].State != TruckState.ToQueue)
                LoadingQueue.RemoveAt(0);
            if (LoadingQueue.Count > 0)
            {
                Excavator.LoadingTruck = LoadingQueue[0];
                LoadingQueue.RemoveAt(0);
            }
        }

        void StepExcavator(float subDt, int loadNode)
        {
            var ex = Excavator;
            if (ex.State == ExcState.MoveToDig)
            {
                ex.BoomX += (-0.18f - ex.BoomX) * Math.Min(1f, subDt * 5f);
                ex.StickX += (0.15f - ex.StickX) * Math.Min(1f, subDt * 5f);
                ex.BucketX += (0.10f - ex.BucketX) * Math.Min(1f, subDt * 5f);
                var task = NextValidDigTask();
                if (task == null) { ex.State = ExcState.Done; return; }
                ex.CurTask = task;
                int stand = Pathfinder.FindNearestPassable(task.Value.Ix, task.Value.Iz + 2, 6);
                var pos = ex.Pos; float yaw = ex.Yaw; var path = ex.NavPath; int ng = ex.NavGoal, ns = ex.NavStep;
                var res = FollowNavPath(ex, stand, 8f, subDt, ref pos, ref yaw, ref path, ref ng, ref ns);
                ex.Pos = pos; ex.NavPath = path; ex.NavGoal = ng; ex.NavStep = ns;
                if (!res.Arrived) ex.Yaw = res.Yaw;
                else
                {
                    float dx = ExcavationConstants.GridToWorldX(task.Value.Ix) - ex.Pos.x;
                    float dz = ExcavationConstants.GridToWorldZ(task.Value.Iz) - ex.Pos.z;
                    ex.Yaw = Mathf.Atan2(dx, dz);
                    ex.State = ExcState.Digging;
                    ex.Timer = 0;
                }
            }
            else if (ex.State == ExcState.Digging)
            {
                ex.Timer += subDt;
                ex.TurretYaw += (0 - ex.TurretYaw) * Math.Min(1f, subDt * 6f);
                ex.BoomX = Mathf.Sin(ex.Timer * 4.5f) * 0.28f + 0.15f;
                ex.StickX = -Mathf.Sin(ex.Timer * 4.5f) * 0.35f;
                ex.BucketX = Mathf.Cos(ex.Timer * 4.5f) * 0.45f - 0.12f;
                if (ex.Timer >= 0.75f && ex.CurTask.HasValue)
                {
                    float scooped = ExcavateScoop(ex.CurTask.Value, ExcavationConstants.ScoopVol);
                    if (scooped > 0.01f)
                    {
                        DugVolume += scooped;
                        BucketVol = scooped;
                        ex.BucketFill = 1f;
                        ex.State = ExcState.WaitTruck;
                    }
                    else ex.State = ExcState.MoveToDig;
                }
            }
            else if (ex.State == ExcState.WaitTruck)
            {
                ex.BoomX += (-0.28f - ex.BoomX) * Math.Min(1f, subDt * 6f);
                ex.StickX += (0.12f - ex.StickX) * Math.Min(1f, subDt * 6f);
                ex.BucketX += (-0.32f - ex.BucketX) * Math.Min(1f, subDt * 6f);
                var tr = ex.LoadingTruck;
                if (tr != null)
                {
                    float backOff = tr.IsMega ? -0.8f : -0.95f;
                    float bedX = tr.Pos.x + Mathf.Sin(tr.Yaw) * backOff;
                    float bedZ = tr.Pos.z + Mathf.Cos(tr.Yaw) * backOff;
                    float dx = bedX - ex.Pos.x, dz = bedZ - ex.Pos.z;
                    float dist = Mathf.Sqrt(dx * dx + dz * dz);
                    float desired = Mathf.Atan2(dx, dz) - ex.Yaw;
                    float norm = Mathf.Atan2(Mathf.Sin(desired - ex.TurretYaw), Mathf.Cos(desired - ex.TurretYaw));
                    ex.TurretYaw += norm * Math.Min(1f, subDt * 6f);
                    // 仅当卡车处于 Loading 且车斗进入机械臂半径内才开始伸臂倒土
                    if (tr.State == TruckState.Loading && dist <= ArmReachRadius + 1.2f)
                    {
                        ex.State = ExcState.Pouring;
                        ex.Timer = 0;
                    }
                }
            }
            else if (ex.State == ExcState.Pouring)
            {
                var tr = ex.LoadingTruck;
                if (tr == null) { ex.State = ExcState.WaitTruck; return; }
                float backOff = tr.IsMega ? -0.8f : -0.95f;
                float bedX = tr.Pos.x + Mathf.Sin(tr.Yaw) * backOff;
                float bedZ = tr.Pos.z + Mathf.Cos(tr.Yaw) * backOff;
                float dx = bedX - ex.Pos.x, dz = bedZ - ex.Pos.z;
                float dist = Mathf.Sqrt(dx * dx + dz * dz);
                if (dist > ArmReachRadius + 1.8f)
                {
                    ex.State = ExcState.WaitTruck;
                    return;
                }
                float desired = Mathf.Atan2(dx, dz) - ex.Yaw;
                float norm = Mathf.Atan2(Mathf.Sin(desired - ex.TurretYaw), Mathf.Cos(desired - ex.TurretYaw));
                ex.TurretYaw += norm * Math.Min(1f, subDt * 10f);
                float reachFrac = Mathf.Clamp01((dist - 3f) / 5.5f);
                float targetBoom = (tr.IsMega ? -0.44f : -0.05f) + reachFrac * 0.24f;
                float targetStick = (tr.IsMega ? -0.32f : 0.14f) - reachFrac * 0.48f;
                ex.BoomX += (targetBoom - ex.BoomX) * Math.Min(1f, subDt * 8f);
                ex.StickX += (targetStick - ex.StickX) * Math.Min(1f, subDt * 8f);
                float pourFrac = Mathf.Clamp01(ex.Timer / 0.45f);
                float targetBucket = Mathf.Lerp(-0.25f, 0.58f, pourFrac);
                ex.BucketX += (targetBucket - ex.BucketX) * Math.Min(1f, subDt * 10f);
                if (Mathf.Abs(norm) < 0.22f) ex.Timer += subDt;
                if (ex.Timer >= 0.45f)
                {
                    float canTake = Math.Min(BucketVol, tr.Capacity - tr.Load);
                    tr.Load += canTake;
                    BucketVol -= canTake;
                    tr.SoilFill = tr.Load / tr.Capacity;
                    if (tr.Load >= tr.Capacity - 0.15f || NextValidDigTask() == null)
                    {
                        tr.State = TruckState.ToDump;
                        var dp = GetRampDumpPos(tr.Id);
                        tr.DumpTarget = dp.pos; tr.DumpCell = dp.cell;
                        ex.LoadingTruck = null;
                    }
                    if (BucketVol <= 0.05f)
                    {
                        BucketVol = 0; ex.BucketFill = 0; ex.State = ExcState.MoveToDig;
                    }
                    else ex.State = ExcState.WaitTruck;
                }
            }
        }

        void StepTruck(TruckUnit tr, float subDt, int loadNode)
        {
            if (tr.State == TruckState.ToQueue)
            {
                if (Excavator.LoadingTruck == tr)
                {
                    var pos = tr.Pos; float yaw = tr.Yaw; var path = tr.NavPath; int ng = tr.NavGoal, ns = tr.NavStep;
                    var res = FollowNavPath(tr, loadNode, tr.IsMega ? 11.5f : 14f, subDt, ref pos, ref yaw, ref path, ref ng, ref ns);
                    tr.Pos = pos; tr.Yaw = res.Yaw; tr.NavPath = path; tr.NavGoal = ng; tr.NavStep = ns;
                    float distExc = Vector2.Distance(new Vector2(tr.Pos.x, tr.Pos.z), new Vector2(Excavator.Pos.x, Excavator.Pos.z));
                    if ((res.Arrived && distExc <= ArmReachRadius + 0.4f) || distExc <= 6.2f)
                    {
                        tr.State = TruckState.Loading;
                        tr.Yaw = Excavator.Yaw;
                    }
                }
                else
                {
                    if (!LoadingQueue.Contains(tr)) LoadingQueue.Add(tr);
                    int qIdx = LoadingQueue.IndexOf(tr);
                    int waitNode = Pathfinder.FindNearestPassable((loadNode % ExcavationConstants.Vn) + 3 + qIdx * 2,
                        loadNode / ExcavationConstants.Vn + 3, 10);
                    var pos = tr.Pos; float yaw = tr.Yaw; var path = tr.NavPath; int ng = tr.NavGoal, ns = tr.NavStep;
                    var res = FollowNavPath(tr, waitNode, tr.IsMega ? 10.5f : 12f, subDt, ref pos, ref yaw, ref path, ref ng, ref ns);
                    tr.Pos = pos; tr.NavPath = path; tr.NavGoal = ng; tr.NavStep = ns;
                    if (!res.Arrived) tr.Yaw = res.Yaw;
                }
            }
            else if (tr.State == TruckState.Loading)
            {
                tr.Pos.y = Terrain.SampleHeight(tr.Pos.x, tr.Pos.z);
                float distExc = Vector2.Distance(new Vector2(tr.Pos.x, tr.Pos.z), new Vector2(Excavator.Pos.x, Excavator.Pos.z));
                if (distExc > ArmReachRadius + 0.6f && Excavator.State != ExcState.Done)
                {
                    Excavator.LoadingTruck = tr;
                    tr.State = TruckState.ToQueue;
                }
                else if (Excavator.State == ExcState.Done && tr.Load > 0.05f)
                {
                    tr.State = TruckState.ToDump;
                    var dp = GetRampDumpPos(tr.Id);
                    tr.DumpTarget = dp.pos; tr.DumpCell = dp.cell;
                    Excavator.LoadingTruck = null;
                }
            }
            else if (tr.State == TruckState.ToDump)
            {
                int dumpGoal = Pathfinder.FindNearestPassable(
                    Mathf.RoundToInt(ExcavationConstants.WorldToGridF(tr.DumpTarget.x)),
                    Mathf.RoundToInt(ExcavationConstants.WorldToGridF(tr.DumpTarget.z)), 6);
                var pos = tr.Pos; float yaw = tr.Yaw; var path = tr.NavPath; int ng = tr.NavGoal, ns = tr.NavStep;
                var res = FollowNavPath(tr, dumpGoal, 15f, subDt, ref pos, ref yaw, ref path, ref ng, ref ns);
                tr.Pos = pos; tr.Yaw = res.Yaw; tr.NavPath = path; tr.NavGoal = ng; tr.NavStep = ns;
                if (res.Arrived)
                {
                    tr.State = TruckState.Dumping; tr.Timer = 0; tr.Yaw = -Mathf.PI * 0.5f;
                    tr.Pos.y = Terrain.SampleHeight(tr.Pos.x, tr.Pos.z);
                }
            }
            else if (tr.State == TruckState.Dumping)
            {
                tr.Timer += subDt;
                float tip = Math.Min(1f, tr.Timer / 0.70f);
                tr.BedTip = -tip * 0.70f;
                tr.TailTip = tip * 0.70f;
                tr.SoilFill = (tr.Load / tr.Capacity) * (1f - tip * 0.85f);
                tr.SoilSlump = tip;
                if (tr.Timer >= 0.70f)
                {
                    if (tr.Load >= tr.Capacity - 0.20f) tr.FullTrips++;
                    tr.TotalHauled += tr.Load;
                    DepositSoilVolume(tr.Load, tr.DumpCell);
                    DumpedVolume += tr.Load;
                    tr.Load = 0; tr.SoilFill = 0; tr.SoilSlump = 0;
                    tr.Trips++;
                    tr.State = TruckState.Return;
                }
            }
            else if (tr.State == TruckState.Return)
            {
                tr.BedTip = Math.Min(0, tr.BedTip + subDt * 2.2f);
                tr.TailTip = -tr.BedTip;
                int mid = Pathfinder.FindNearestPassable((loadNode % ExcavationConstants.Vn) + 3, loadNode / ExcavationConstants.Vn + 3, 8);
                var pos = tr.Pos; float yaw = tr.Yaw; var path = tr.NavPath; int ng = tr.NavGoal, ns = tr.NavStep;
                var res = FollowNavPath(tr, mid, 16f, subDt, ref pos, ref yaw, ref path, ref ng, ref ns);
                tr.Pos = pos; tr.Yaw = res.Yaw; tr.NavPath = path; tr.NavGoal = ng; tr.NavStep = ns;
                if (res.Arrived)
                {
                    tr.State = TruckState.ToQueue;
                    if (!LoadingQueue.Contains(tr)) LoadingQueue.Add(tr);
                }
            }
        }

        public float Progress01 => Mathf.Clamp01(DugVolume / TotalInitialDigVol);
        public float TransitVol
        {
            get
            {
                float t = BucketVol;
                foreach (var tr in Trucks) t += tr.Load;
                return t;
            }
        }
    }
}
