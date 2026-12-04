using System.Collections.Generic;
using UnityEngine;
using ExcavationV83.Core;

namespace ExcavationV83.Simulation
{
    public enum V83DigMode { HardRock, SoftSoil }
    public enum V83FleetMode { Pickup, Mix, Mega }
    public enum V83ExcState { MoveToDig, Digging, WaitTruck, Pouring, Done }
    public enum V83TruckState { ToQueue, Loading, ToDump, Dumping, Return }
    public enum V83BallState { Hover, Falling, Pouring, Respawning }

    public sealed class V83DigTask
    {
        public int ix, iz;
        public float wx, wy, wz;
        public int remainScoops, totalScoops;
    }

    public sealed class V83Truck
    {
        public int id;
        public string name;
        public bool isMega;
        public float capacity;
        public Vector3 pos;
        public float yaw;
        public V83TruckState state = V83TruckState.ToQueue;
        public float load;
        public float timer;
        public Vector3 dumpTarget;
        public DumpCell dumpCell;
        public V83NavPath navPath;
        public int navGoal = -1;
        public int navStep;
        public float bedTip, tailTip, soilFill, soilSlump;
        public int trips;
        public float totalHauled;
        public float waitTimer;
    }

    /// <summary>
    /// v8.3 模拟总控：SDF 开挖任务 + 车队状态机 + 天空水球注水 + 浅水推进。
    /// 1:1 移植自 water_sdf_sim_v6.0_signed_off.html 第 7/8/10/11 节。
    /// </summary>
    public sealed class V83Simulation
    {
        public readonly V83TerrainCore Terrain = new V83TerrainCore();
        public readonly V83NavGrid Nav = new V83NavGrid();
        public readonly V83ShallowWater Water = new V83ShallowWater();

        public V83DigMode Mode { get; private set; } = V83DigMode.HardRock;
        public V83FleetMode FleetMode { get; private set; } = V83FleetMode.Mix;
        public V83BallState BallState { get; private set; } = V83BallState.Hover;

        public float Speed = 1f;
        public bool ExcEnabled;
        public bool ShowOverlay;

        public float DugVolume, DumpedVolume, ExcavatorBucketVol;
        public float TotalInitialDigVol = 1f;
        public float DropVolume = V83Config.DefaultDropVolume;
        public float BallY = V83Config.BallHoverY;

        public readonly List<V83DigTask> DigTasks = new List<V83DigTask>();
        public readonly List<V83Truck> Trucks = new List<V83Truck>();
        public readonly List<V83Truck> LoadingQueue = new List<V83Truck>();

        public V83ExcState ExcState { get; private set; } = V83ExcState.MoveToDig;
        public Vector3 ExcPos;
        public float ExcYaw = Mathf.PI, ExcTurretYaw;
        public float ExcBoomX, ExcStickX;
        public float ExcTimer;
        public float MaxTruckPitchDeg;

        public bool SdfDirty = true;
        public bool PlainDirty = true;
        public bool WaterVisualDirty = true;

        public int ExcScoopsDone, ExcScoopsTotal;

        float _ballVy, _ballPourTimer, _ballRespawnTimer;
        readonly List<int> _pourCells = new List<int>();
        readonly List<float> _pourWeights = new List<float>();
        float _pourWeightSum = 1f;
        float _simAcc;
        float _vehMsSmooth, _waterMsSmooth;
        readonly List<float> _ballDropX = new List<float>();

        public V83Truck LoadingTruck;
        public V83DigTask CurTask;
        public V83NavPath ExcNavPath;
        public int ExcNavGoal = -1;
        public int ExcNavStep;

        public float AvgSimMs { get; private set; }
        public bool Finished { get; private set; }

        public void Reset(V83DigMode mode, V83FleetMode fleet)
        {
            Mode = mode;
            FleetMode = fleet;
            Speed = 1f;
            ExcEnabled = false;
            Finished = false;
            DugVolume = DumpedVolume = ExcavatorBucketVol = 0;
            ExcScoopsDone = ExcScoopsTotal = 0;
            MaxTruckPitchDeg = 0;
            BallState = V83BallState.Hover;
            BallY = V83Config.BallHoverY;
            _ballVy = 0;
            _ballPourTimer = 0;
            _ballRespawnTimer = 0;
            _simAcc = 0;
            AvgSimMs = 0;
            _vehMsSmooth = 0;
            _waterMsSmooth = 0;

            Terrain.BuildBaseFields();
            Terrain.InitDensityField();
            Terrain.SyncEffFloorFromSDF();
            Water.Reset(Terrain);
            Nav.Rebuild(Terrain, Water.D);

            BuildDigTasks();
            BuildPourWeights();
            RebuildFleet();
            ResetUnits();

            SdfDirty = true;
            PlainDirty = true;
            WaterVisualDirty = true;
        }

        void BuildDigTasks()
        {
            DigTasks.Clear();
            bool soft = Mode == V83DigMode.SoftSoil;
            const int totalSlices = 18;
            float startZ = V83Config.GridToWorldZ(V83Config.CutZ1) + 2.0f;
            float endZ = V83Config.GridToWorldZ(V83Config.CutZ0) - 2.0f;
            for (int k = 0; k < totalSlices; k++)
            {
                float frac = k / (totalSlices - 1f);
                float wz = startZ + (endZ - startZ) * frac;
                float floorY = 2.4f + frac * 5.0f;
                int iz = Mathf.RoundToInt(V83Config.WorldToGridF(wz));
                DigTasks.Add(new V83DigTask
                {
                    ix = V83Config.BasinIX,
                    iz = iz,
                    wx = V83Config.BasinWX,
                    wy = floorY + 3.2f,
                    wz = wz,
                    remainScoops = soft ? 6 : 4,
                    totalScoops = soft ? 6 : 4
                });
            }
            float total = 0;
            for (int i = 0; i < DigTasks.Count; i++) total += DigTasks[i].remainScoops * V83Config.ScoopVol;
            TotalInitialDigVol = total;
            ExcScoopsTotal = 0;
            for (int i = 0; i < DigTasks.Count; i++) ExcScoopsTotal += DigTasks[i].totalScoops;
        }

        void BuildPourWeights()
        {
            _pourCells.Clear();
            _pourWeights.Clear();
            _pourWeightSum = 0;
            const int rCells = 4;
            for (int dz = -rCells; dz <= rCells; dz++)
            {
                for (int dx = -rCells; dx <= rCells; dx++)
                {
                    int r2 = dx * dx + dz * dz;
                    if (r2 <= rCells * rCells)
                    {
                        float w = Mathf.Exp(-r2 / 9.0f);
                        _pourCells.Add(V83Config.VIdx(V83Config.BasinIX + dx, V83Config.BasinIZ + dz));
                        _pourWeights.Add(w);
                        _pourWeightSum += w;
                    }
                }
            }
        }

        void RebuildFleet()
        {
            Trucks.Clear();
            if (FleetMode == V83FleetMode.Mega)
            {
                Trucks.Add(NewTruck(0, "巨无霸#1", true, 48f));
                Trucks.Add(NewTruck(1, "巨无霸#2", true, 48f));
            }
            else if (FleetMode == V83FleetMode.Mix)
            {
                Trucks.Add(NewTruck(0, "皮卡#1", false, 8f));
                Trucks.Add(NewTruck(1, "皮卡#2", false, 8f));
                Trucks.Add(NewTruck(2, "皮卡#3", false, 8f));
                Trucks.Add(NewTruck(3, "巨卡797F", true, 48f));
            }
            else
            {
                Trucks.Add(NewTruck(0, "皮卡#1", false, 8f));
                Trucks.Add(NewTruck(1, "皮卡#2", false, 8f));
                Trucks.Add(NewTruck(2, "皮卡#3", false, 8f));
                Trucks.Add(NewTruck(3, "皮卡#4", false, 8f));
            }
            LoadingQueue.Clear();
            LoadingQueue.AddRange(Trucks);
        }

        static V83Truck NewTruck(int id, string name, bool mega, float cap)
        {
            return new V83Truck { id = id, name = name, isMega = mega, capacity = cap };
        }

        void ResetUnits()
        {
            ExcPos = new Vector3(V83Config.BasinWX, 0, V83Config.GridToWorldZ(34));
            ExcPos.y = Terrain.SampleEffFloor(ExcPos.x, ExcPos.z);
            ExcYaw = Mathf.PI;
            ExcTurretYaw = 0;
            ExcState = V83ExcState.MoveToDig;
            ExcTimer = 0;
            CurTask = null;
            LoadingTruck = null;
            ExcNavPath = null;
            ExcNavGoal = -1;
            ExcNavStep = 0;
            ExcBoomX = 0;
            ExcStickX = 0;

            for (int i = 0; i < Trucks.Count; i++)
            {
                var t = Trucks[i];
                t.pos = new Vector3(V83Config.GridToWorldX(28 + i * 2), 0, V83Config.GridToWorldZ(35 + (i % 2) * 2));
                t.pos.y = Terrain.SampleEffFloor(t.pos.x, t.pos.z);
                t.state = V83TruckState.ToQueue;
                t.load = 0;
                t.timer = 0;
                t.navPath = null;
                t.navGoal = -1;
                t.navStep = 0;
                t.bedTip = 0;
                t.tailTip = 0;
                t.soilFill = 0;
                t.soilSlump = 0;
                t.trips = 0;
                t.totalHauled = 0;
            }
        }

        // =========================================================
        // 主步进
        // =========================================================
        public void Step(float dt)
        {
            float t0 = Time.realtimeSinceStartup;
            StepBall(dt);
            StepVehicles(dt);

            // 高倍速挖掘期间水体降速但不停：30× 若照常推进，隧道刚挖通水就在几秒墙钟内排空，
            // 第三阶段 1× 泄洪时坑内已无水；但完全冻结又会让水在塌陷后的坑壁上悬成竖直水幕。
            // 因此 Speed>4 时按 0.25× 让水就地铺平，同时关闭海洋边界吸收（水不排海），
            // 回到 1× 后恢复正常速度与吸收，泄洪过程才真正发生在放水镜头里。
            float waterScale = Speed <= 4f ? Speed : 0.25f;
            Water.OceanAbsorbScale = Speed <= 4f ? 1f : 0f;
            _simAcc += dt * waterScale;
            int wSteps = 0;
            while (_simAcc >= V83Config.FixedWaterDt && wSteps < 40)
            {
                Water.Step(V83Config.FixedWaterDt, Terrain);
                _simAcc -= V83Config.FixedWaterDt;
                wSteps++;
            }
            if (_simAcc > V83Config.FixedWaterDt * 4) _simAcc = 0;
            if (wSteps > 0 && Water.VisualDirty)
            {
                WaterVisualDirty = true;
                Water.VisualDirty = false;
            }

            ExcPos.y = Terrain.SampleEffFloor(ExcPos.x, ExcPos.z);
            for (int i = 0; i < Trucks.Count; i++)
            {
                var t = Trucks[i];
                t.pos.y = Terrain.SampleEffFloor(t.pos.x, t.pos.z);
                float fx = Mathf.Sin(t.yaw) * 1.8f, fz = Mathf.Cos(t.yaw) * 1.8f;
                float dh = Terrain.SampleEffFloor(t.pos.x + fx, t.pos.z + fz) - Terrain.SampleEffFloor(t.pos.x - fx, t.pos.z - fz);
                float pitch = -Mathf.Atan2(dh, 3.6f) * Mathf.Rad2Deg;
                float absP = Mathf.Abs(pitch);
                if (absP > MaxTruckPitchDeg) MaxTruckPitchDeg = absP;
            }

            float ms = (Time.realtimeSinceStartup - t0) * 1000f;
            AvgSimMs = AvgSimMs <= 0 ? ms : AvgSimMs * 0.92f + ms * 0.08f;

            if (!Finished && ExcState == V83ExcState.Done)
            {
                bool anyLoad = ExcavatorBucketVol > 0.05f;
                for (int i = 0; i < Trucks.Count; i++) if (Trucks[i].load > 0.05f) anyLoad = true;
                if (!anyLoad && NextValidDigTask() == null) Finished = true;
            }
        }

        public V83DigTask NextValidDigTask()
        {
            while (DigTasks.Count > 0)
            {
                if (DigTasks[0].remainScoops > 0) return DigTasks[0];
                DigTasks.RemoveAt(0);
            }
            return null;
        }

        // =========================================================
        // 天空水球
        // =========================================================
        public void DropBallNow()
        {
            if (BallState == V83BallState.Hover)
            {
                BallState = V83BallState.Falling;
                _ballVy = 0;
                BallY = V83Config.BallHoverY;
            }
        }

        public float BallRadius => V83Config.SphereRadius(DropVolume);

        void StepBall(float dt)
        {
            float rTrue = BallRadius;
            int basinId = V83Config.VIdx(V83Config.BasinIX, V83Config.BasinIZ);
            float targetY = Terrain.EffFloor[basinId] + Water.D[basinId];

            if (BallState == V83BallState.Hover)
            {
                BallY = V83Config.BallHoverY + Mathf.Sin(Time.time * 3f) * 1.2f;
            }
            else if (BallState == V83BallState.Falling)
            {
                _ballVy -= V83Config.BallGravity * dt;
                BallY += _ballVy * dt;
                if (BallY <= targetY + rTrue * 0.6f)
                {
                    BallState = V83BallState.Pouring;
                    _ballPourTimer = 0;
                }
            }
            else if (BallState == V83BallState.Pouring)
            {
                float stepDt = Mathf.Min(dt * Mathf.Min(Speed, 4f), V83Config.BallPourDuration - _ballPourTimer);
                float frac = stepDt / V83Config.BallPourDuration;
                _ballPourTimer += stepDt;
                if (frac > 0) InjectWaterFraction(frac);
                if (_ballPourTimer >= V83Config.BallPourDuration - 1e-4f)
                {
                    BallState = V83BallState.Respawning;
                    _ballRespawnTimer = 1f;
                }
            }
            else if (BallState == V83BallState.Respawning)
            {
                _ballRespawnTimer -= dt;
                if (_ballRespawnTimer <= 0)
                {
                    BallState = V83BallState.Hover;
                    BallY = V83Config.BallHoverY;
                }
            }
        }

        void InjectWaterFraction(float fraction)
        {
            float volStep = DropVolume * fraction;
            float injected = 0;
            for (int k = 0; k < _pourCells.Count; k++)
            {
                float addV = volStep * (_pourWeights[k] / _pourWeightSum);
                int id = _pourCells[k];
                Water.D[id] += addV / V83Config.CellArea;
                injected += addV;
                Water.WakeChunkAtNode(id % V83Config.VN, id / V83Config.VN);
            }
            Water.TotalInjectedVol += injected;
            WaterVisualDirty = true;
        }

        // =========================================================
        // 车队状态机（严格按 JS 移植）
        // =========================================================
        void StepVehicles(float dt)
        {
            if (!ExcEnabled) return;
            int subSteps = Mathf.Max(1, Mathf.Min(20, Mathf.CeilToInt(Speed)));
            float subDt = dt * Speed / subSteps;

            for (int s = 0; s < subSteps; s++)
            {
                int loadNode = GetSafeLoadNode();

                if (ExcState == V83ExcState.MoveToDig)
                {
                    CurTask = NextValidDigTask();
                    if (CurTask == null)
                    {
                        ExcState = V83ExcState.Done;
                    }
                    else
                    {
                        int standNode = Nav.FindNearestPassableNode(CurTask.ix, CurTask.iz + 2, 6);
                        var res = FollowNavPath(ref ExcPos, ref ExcYaw, ref ExcNavPath, ref ExcNavGoal, ref ExcNavStep, standNode, 8.5f, subDt);
                        if (!res.arrived)
                        {
                            ExcYaw = res.yaw;
                        }
                        else
                        {
                            ExcYaw = Mathf.Atan2(CurTask.wx - ExcPos.x, CurTask.wz - ExcPos.z);
                            ExcState = V83ExcState.Digging;
                            ExcTimer = 0;
                        }
                    }
                }
                else if (ExcState == V83ExcState.Digging)
                {
                    ExcTimer += subDt;
                    ExcTurretYaw += (0 - ExcTurretYaw) * Mathf.Min(1, subDt * 6f);
                    ExcBoomX = Mathf.Sin(ExcTimer * 4.5f) * 0.28f + 0.15f;
                    ExcStickX = -Mathf.Sin(ExcTimer * 4.5f) * 0.35f;
                    if (ExcTimer >= 0.70f)
                    {
                        float scooped = ExcavateSDFScoop(CurTask);
                        if (scooped > 0.01f)
                        {
                            DugVolume += scooped;
                            ExcavatorBucketVol = scooped;
                            ExcState = V83ExcState.WaitTruck;
                        }
                        else
                        {
                            ExcState = V83ExcState.MoveToDig;
                        }
                    }
                }
                else if (ExcState == V83ExcState.WaitTruck)
                {
                    ExcBoomX += (-0.28f - ExcBoomX) * Mathf.Min(1, subDt * 6f);
                    ExcStickX += (0.12f - ExcStickX) * Mathf.Min(1, subDt * 6f);
                    var tr = LoadingTruck;
                    if (tr != null)
                    {
                        float backOff = tr.isMega ? -0.8f : -0.95f;
                        float bedX = tr.pos.x + Mathf.Sin(tr.yaw) * backOff;
                        float bedZ = tr.pos.z + Mathf.Cos(tr.yaw) * backOff;
                        float dx = bedX - ExcPos.x, dz = bedZ - ExcPos.z;
                        float desired = Mathf.Atan2(dx, dz) - ExcYaw;
                        float normDiff = Mathf.Atan2(Mathf.Sin(desired - ExcTurretYaw), Mathf.Cos(desired - ExcTurretYaw));
                        ExcTurretYaw += normDiff * Mathf.Min(1, subDt * 6f);
                        // v6.2 统一交接协议：只要主装车已切入 Loading，立刻进入 Pouring，取消二次距离否决防止死锁
                        if (tr.state == V83TruckState.Loading)
                        {
                            ExcState = V83ExcState.Pouring;
                            ExcTimer = 0;
                        }
                    }
                }
                else if (ExcState == V83ExcState.Pouring)
                {
                    var tr = LoadingTruck;
                    if (tr == null)
                    {
                        ExcState = V83ExcState.WaitTruck;
                    }
                    else
                    {
                        float backOff = tr.isMega ? -0.8f : -0.95f;
                        float bedX = tr.pos.x + Mathf.Sin(tr.yaw) * backOff;
                        float bedZ = tr.pos.z + Mathf.Cos(tr.yaw) * backOff;
                        float dx = bedX - ExcPos.x, dz = bedZ - ExcPos.z;
                        float distToBed = Mathf.Sqrt(dx * dx + dz * dz);
                        float desired = Mathf.Atan2(dx, dz) - ExcYaw;
                        float normDiff = Mathf.Atan2(Mathf.Sin(desired - ExcTurretYaw), Mathf.Cos(desired - ExcTurretYaw));
                        ExcTurretYaw += normDiff * Mathf.Min(1, subDt * 10f);

                        float reachFrac = Mathf.Clamp01((distToBed - 3.0f) / 5.5f);
                        float wantBoom = (tr.isMega ? -0.44f : -0.05f) + reachFrac * 0.24f;
                        float wantStick = (tr.isMega ? -0.32f : 0.14f) - reachFrac * 0.48f;
                        ExcBoomX += (wantBoom - ExcBoomX) * Mathf.Min(1, subDt * 8f);
                        ExcStickX += (wantStick - ExcStickX) * Mathf.Min(1, subDt * 8f);

                        if (Mathf.Abs(normDiff) < 0.22f) ExcTimer += subDt;
                        if (ExcTimer >= 0.40f)
                        {
                            float canTake = Mathf.Min(ExcavatorBucketVol, tr.capacity - tr.load);
                            tr.load += canTake;
                            ExcavatorBucketVol -= canTake;
                            tr.soilFill = tr.load / tr.capacity;
                            if (tr.load >= tr.capacity - 0.15f || NextValidDigTask() == null)
                            {
                                tr.state = V83TruckState.ToDump;
                                var dp = GetRampDumpPos(tr.id);
                                tr.dumpTarget = dp.pos;
                                tr.dumpCell = dp.cell;
                                LoadingTruck = null;
                            }
                            if (ExcavatorBucketVol <= 0.05f)
                            {
                                ExcavatorBucketVol = 0;
                                ExcState = V83ExcState.MoveToDig;
                            }
                            else
                            {
                                ExcState = V83ExcState.WaitTruck;
                            }
                        }
                    }
                }

                if (LoadingTruck == null && ExcState != V83ExcState.Done)
                {
                    while (LoadingQueue.Count > 0 && LoadingQueue[0].state != V83TruckState.ToQueue) LoadingQueue.RemoveAt(0);
                    if (LoadingQueue.Count > 0)
                    {
                        LoadingTruck = LoadingQueue[0];
                        LoadingQueue.RemoveAt(0);
                    }
                }

                for (int i = 0; i < Trucks.Count; i++)
                {
                    var tr = Trucks[i];
                    if (tr.state == V83TruckState.ToQueue)
                    {
                        if (LoadingTruck == tr)
                        {
                            float distExc = Mathf.Sqrt((tr.pos.x - ExcPos.x) * (tr.pos.x - ExcPos.x) + (tr.pos.z - ExcPos.z) * (tr.pos.z - ExcPos.z));
                            float spd = tr.isMega ? 9.5f : 10.0f;
                            tr.waitTimer += subDt;
                            bool readyToLoad = false;
                            if (distExc <= 14.0f)
                            {
                                // v6.2 末段平滑直驱：进入 14m 内绕过 4m A* 格心取整，直接驶向挖掘机侧后方接土点
                                float spotX = ExcPos.x + 1.8f;
                                float spotZ = ExcPos.z + 5.6f;
                                float sdx = spotX - tr.pos.x, sdz = spotZ - tr.pos.z;
                                float sdist = Mathf.Sqrt(sdx * sdx + sdz * sdz);
                                if (sdist > 0.6f)
                                {
                                    float step = Mathf.Min(sdist, spd * subDt);
                                    tr.pos.x += sdx / sdist * step;
                                    tr.pos.z += sdz / sdist * step;
                                    tr.pos.y = Terrain.SampleEffFloor(tr.pos.x, tr.pos.z);
                                    tr.yaw = Mathf.Atan2(sdx, sdz);
                                }
                                float newDistExc = Mathf.Sqrt((tr.pos.x - ExcPos.x) * (tr.pos.x - ExcPos.x) + (tr.pos.z - ExcPos.z) * (tr.pos.z - ExcPos.z));
                                if (sdist <= 1.2f || newDistExc <= 7.8f || tr.waitTimer > 8f) readyToLoad = true;
                            }
                            else
                            {
                                var res = FollowNavPath(ref tr.pos, ref tr.yaw, ref tr.navPath, ref tr.navGoal, ref tr.navStep, loadNode, spd, subDt);
                                tr.yaw = res.yaw;
                                float newDistExc = Mathf.Sqrt((tr.pos.x - ExcPos.x) * (tr.pos.x - ExcPos.x) + (tr.pos.z - ExcPos.z) * (tr.pos.z - ExcPos.z));
                                if ((res.arrived && newDistExc <= 13.5f) || newDistExc <= 7.8f || tr.waitTimer > 10f) readyToLoad = true;
                            }
                            if (readyToLoad)
                            {
                                tr.state = V83TruckState.Loading;
                                tr.yaw = ExcYaw;
                                tr.waitTimer = 0;
                            }
                        }
                        else
                        {
                            if (!LoadingQueue.Contains(tr)) LoadingQueue.Add(tr);
                            int qIdx = LoadingQueue.IndexOf(tr);
                            int waitNode = Nav.FindNearestPassableNode((loadNode % V83Config.VN) + 3 + qIdx * 2, loadNode / V83Config.VN + 2, 10);
                            var res = FollowNavPath(ref tr.pos, ref tr.yaw, ref tr.navPath, ref tr.navGoal, ref tr.navStep, waitNode, tr.isMega ? 10.5f : 12f, subDt);
                            if (!res.arrived) tr.yaw = res.yaw;
                        }
                    }
                    else if (tr.state == V83TruckState.Loading)
                    {
                        tr.pos.y = Terrain.SampleEffFloor(tr.pos.x, tr.pos.z);
                        float distExc = Mathf.Sqrt((tr.pos.x - ExcPos.x) * (tr.pos.x - ExcPos.x) + (tr.pos.z - ExcPos.z) * (tr.pos.z - ExcPos.z));
                        if (distExc > 15.5f && ExcState != V83ExcState.Done)
                        {
                            LoadingTruck = tr;
                            tr.state = V83TruckState.ToQueue;
                        }
                        else if (ExcState == V83ExcState.Done && tr.load > 0.05f)
                        {
                            tr.state = V83TruckState.ToDump;
                            var dp = GetRampDumpPos(tr.id);
                            tr.dumpTarget = dp.pos;
                            tr.dumpCell = dp.cell;
                            LoadingTruck = null;
                        }
                    }
                    else if (tr.state == V83TruckState.ToDump)
                    {
                        int dumpGoalNode = Nav.FindNearestPassableNode(Mathf.RoundToInt(V83Config.WorldToGridF(tr.dumpTarget.x)), Mathf.RoundToInt(V83Config.WorldToGridF(tr.dumpTarget.z)), 6);
                        var res = FollowNavPath(ref tr.pos, ref tr.yaw, ref tr.navPath, ref tr.navGoal, ref tr.navStep, dumpGoalNode, 15f, subDt);
                        tr.yaw = res.yaw;
                        if (res.arrived)
                        {
                            tr.state = V83TruckState.Dumping;
                            tr.timer = 0;
                            tr.yaw = -Mathf.PI * 0.5f;
                        }
                    }
                    else if (tr.state == V83TruckState.Dumping)
                    {
                        tr.timer += subDt;
                        float tip = Mathf.Min(1f, tr.timer / 0.68f);
                        tr.bedTip = tip * 0.70f;
                        tr.tailTip = -tip * 0.70f;
                        tr.soilFill = (tr.load / tr.capacity) * (1f - tip * 0.85f);
                        tr.soilSlump = tip;
                        if (tr.timer >= 0.68f)
                        {
                            Terrain.DepositSoilVolume(tr.load, tr.dumpCell.id);
                            Water.WakeChunkAtNode(tr.dumpCell.ix, tr.dumpCell.iz);
                            DumpedVolume += tr.load;
                            tr.totalHauled += tr.load;
                            tr.trips++;
                            tr.load = 0;
                            tr.soilFill = 0;
                            tr.soilSlump = 0;
                            tr.state = V83TruckState.Return;
                            PlainDirty = true;
                        }
                    }
                    else if (tr.state == V83TruckState.Return)
                    {
                        tr.bedTip = Mathf.Min(0, tr.bedTip + subDt * 2.2f);
                        tr.tailTip = -tr.bedTip;
                        int midNode = Nav.FindNearestPassableNode((loadNode % V83Config.VN) + 3, loadNode / V83Config.VN + 2, 8);
                        var res = FollowNavPath(ref tr.pos, ref tr.yaw, ref tr.navPath, ref tr.navGoal, ref tr.navStep, midNode, 16f, subDt);
                        tr.yaw = res.yaw;
                        if (res.arrived)
                        {
                            tr.state = V83TruckState.ToQueue;
                            if (!LoadingQueue.Contains(tr)) LoadingQueue.Add(tr);
                        }
                    }
                }
            }
        }

        struct MoveResult
        {
            public bool arrived;
            public float yaw;
        }

        MoveResult FollowNavPath(ref Vector3 pos, ref float yaw, ref V83NavPath navPath, ref int navGoal, ref int navStep, int goalNode, float speed, float dt)
        {
            int curNode = Nav.WorldToNode(pos.x, pos.z);
            if (Nav.Passable[goalNode] == 0)
                goalNode = Nav.FindNearestPassableNode(goalNode % V83Config.VN, goalNode / V83Config.VN);

            bool needPlan = navPath == null || navGoal != goalNode || navStep >= navPath.Nodes.Count;
            if (!needPlan && navPath != null)
            {
                int upTo = Mathf.Min(navPath.Nodes.Count, navStep + 5);
                for (int k = navStep; k < upTo; k++)
                {
                    if (Nav.Passable[navPath.Nodes[k]] == 0 || Nav.Version[navPath.Nodes[k]] != navPath.Versions[k]) { needPlan = true; break; }
                }
            }
            if (needPlan)
            {
                navPath = Nav.FindPath(curNode, goalNode, Terrain);
                navGoal = goalNode;
                navStep = (navPath != null && navPath.Nodes.Count > 1) ? 1 : 0;
            }
            if (navPath == null || navPath.Nodes.Count == 0)
            {
                // 兜底：无可行路径时直线逼近目标（防止走廊被淹后永久卡死）
                float gxw = V83Config.GridToWorldX(goalNode % V83Config.VN);
                float gzw = V83Config.GridToWorldZ(goalNode / V83Config.VN);
                float ddx = gxw - pos.x, ddz = gzw - pos.z;
                float ddist = Mathf.Sqrt(ddx * ddx + ddz * ddz);
                if (ddist < 2.5f) return new MoveResult { arrived = true, yaw = yaw };
                float dstep = Mathf.Min(ddist, speed * 0.55f * dt);
                pos.x += ddx / ddist * dstep;
                pos.z += ddz / ddist * dstep;
                pos.y = Terrain.SampleEffFloor(pos.x, pos.z);
                return new MoveResult { arrived = false, yaw = Mathf.Atan2(ddx, ddz) };
            }

            int targetNode = navPath.Nodes[Mathf.Min(navStep, navPath.Nodes.Count - 1)];
            float tx = V83Config.GridToWorldX(targetNode % V83Config.VN);
            float tz = V83Config.GridToWorldZ(targetNode / V83Config.VN);
            float dx = tx - pos.x, dz = tz - pos.z;
            float dist = Mathf.Sqrt(dx * dx + dz * dz);

            if (dist < 0.45f)
            {
                if (navStep < navPath.Nodes.Count - 1)
                {
                    navStep++;
                    return new MoveResult { arrived = false, yaw = yaw };
                }
                return new MoveResult { arrived = true, yaw = yaw };
            }
            float step = Mathf.Min(dist, speed * dt);
            pos.x += dx / dist * step;
            pos.z += dz / dist * step;
            pos.y = Terrain.SampleEffFloor(pos.x, pos.z);
            return new MoveResult { arrived = false, yaw = Mathf.Atan2(dx, dz) };
        }

        int GetSafeLoadNode()
        {
            int ex = Mathf.RoundToInt(V83Config.WorldToGridF(ExcPos.x));
            int ez = Mathf.RoundToInt(V83Config.WorldToGridF(ExcPos.z));
            // v6.2 优先贴近挖掘机 1 格处接土，避免默认选到 2 格（8m+）外触发停滞
            int[,] cands =
            {
                {ex, ez + 1}, {ex + 1, ez + 1}, {ex - 1, ez + 1},
                {ex + 1, ez}, {ex - 1, ez}, {ex, ez + 2}, {ex + 1, ez + 2}, {ex - 1, ez + 2}
            };
            for (int i = 0; i < cands.GetLength(0); i++)
            {
                int cx = cands[i, 0], cz = cands[i, 1];
                if (cx >= 2 && cx < V83Config.GridN - 1 && cz >= 2 && cz < V83Config.GridN - 1 && Nav.Passable[V83Config.VIdx(cx, cz)] != 0)
                    return V83Config.VIdx(cx, cz);
            }
            return Nav.FindNearestPassableNode(ex, ez + 3, 10);
        }

        public struct DumpPos
        {
            public Vector3 pos;
            public DumpCell cell;
        }

        public DumpPos GetRampDumpPos(int truckId)
        {
            var c = FindNextLocalDumpCell();
            float standIx = Mathf.Max(V83Config.DumpX0 - 0.8f, c.ix - 1.15f);
            float standIz = Mathf.Max(V83Config.DumpZ0 + 1, Mathf.Min(V83Config.DumpZ1 - 1, c.iz + ((truckId % 2) != 0 ? 0.35f : -0.35f)));
            float wx = standIx * V83Config.Cell - V83Config.HalfWorld;
            float wz = standIz * V83Config.Cell - V83Config.HalfWorld;
            return new DumpPos { pos = new Vector3(wx, Terrain.SampleEffFloor(wx, wz), wz), cell = c };
        }

        DumpCell FindNextLocalDumpCell()
        {
            for (int i = 0; i < Terrain.DumpCells.Count; i++)
            {
                var c = Terrain.DumpCells[i];
                if (Terrain.DumpTargetHeights[c.id] - Terrain.PlainHeights[c.id] > 0.15f) return c;
            }
            return Terrain.DumpCells[Terrain.DumpCells.Count - 1];
        }

        float ExcavateSDFScoop(V83DigTask task)
        {
            if (task == null || task.remainScoops <= 0) return 0f;
            task.remainScoops--;
            ExcScoopsDone++;
            float stepProg = (task.totalScoops - task.remainScoops) / (float)task.totalScoops;
            float rx = 2.6f + stepProg * 2.8f;
            float ry = 2.4f + stepProg * 2.0f;
            float rz = 2.8f + stepProg * 2.4f;
            Terrain.CarveBrush(task.wx, task.wy, task.wz, rx, ry, rz, Mode == V83DigMode.SoftSoil);
            Water.WakeChunkAtNode(task.ix, task.iz);
            Water.WakeChunkAtNode(V83Config.BasinIX, V83Config.BasinIZ);
            SdfDirty = true;
            return V83Config.ScoopVol;
        }

        public float Progress01 => Mathf.Clamp01(DugVolume / Mathf.Max(1f, TotalInitialDigVol));
        public float TransitVol => ExcavatorBucketVol;
        public float WaterLandPlusOcean => Water.AuditedVolume;
    }
}
