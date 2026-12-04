using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace C4Blast.Core
{
    public enum BomberState { Idle, WalkTarget, Plant, ThrowC4, Retreat, Countdown }
    public enum ExcState { Search, MoveRubble, Digging, MoveScale, Dumping, Airlifted, PitDigging }
    public enum HeliState
    {
        Idle,
        FlyToPickupExc,
        LiftExcToPit,
        LowerExcToPit,
        HoverWaitLoad,
        FlyToScale,
        DumpAtScale,
        ReturnToPit,
        LiftExcOut
    }

    public sealed class C4BlastFx
    {
        public Vector3 Pos;
        public float Age;
        public float Life = 1.0f;
        public float Radius = 14f;
        public bool Soft;
    }

    /// <summary>
    /// C4 爆破 + 底层 NavGrid A* 寻路（严禁挖掘机越过 >45° 红色禁行区）+ 按需出动重型运输直升机。
    /// 核心修复：
    /// 1. 挖掘机地面移动 100% 走 C4NavGrid A*（复用 V83NavGrid 坡度 <= 45° 规则），绝不跨红区；
    /// 2. 直升机仅在 A* 返回不可达（目标被红区围死）时才出动吊放挖掘机，能自己开进去绝不叫直升机；
    /// 3. 世界下限深至地表下 300m（-294m），爆破手可站在坑边抛物线向坑底丢 C4，挖掘机不避险、不炸碎。
    /// </summary>
    public sealed class C4Simulation
    {
        public readonly C4Terrain Terrain = new C4Terrain();
        public readonly C4NavGrid Nav = new C4NavGrid();
        public readonly C4AirspaceNav3D Airspace = new C4AirspaceNav3D();
        public C4SceneType Scene { get; private set; }

        public float Speed = 1f;
        public bool AutoMode = true;
        public bool ExcEnabled = true;
        public float SimTime { get; private set; }
        public float AvgSimMs { get; private set; }
        public int WatchdogHits => _watchdogHits;

        // ---- 爆破手 ----
        public BomberState Bomber { get; private set; }
        public Vector3 BomberPos { get; private set; }
        public float BomberYaw { get; private set; }
        public bool C4Armed { get; private set; }
        public Vector3 C4Pos { get; private set; }
        public float Countdown01 { get; private set; }
        public string BomberLabel => BomberLabelOf(Bomber);

        // ---- 挖掘机 ----
        public ExcState Exc { get; private set; }
        public Vector3 ExcPos { get; private set; }
        public float ExcYaw { get; private set; }
        public float TurretYaw { get; private set; }
        public float BucketFill01 => Mathf.Clamp01(BucketVol / C4Config.BucketVolMax);
        public string ExcLabel => ExcLabelOf(Exc);

        // ---- 重型运输直升机（仅在 NavGrid 判定不可达时出动）----
        public HeliState Heli { get; private set; }
        public Vector3 HeliPos { get; private set; }
        public float HeliYaw { get; private set; }
        public float HeliPitch { get; private set; }
        public float HeliCargoVol { get; private set; }
        public float HeliCargoFill01 => Mathf.Clamp01(HeliCargoVol / C4Config.HeliCargoVolMax);
        public bool HeliCarryingExc => Heli == HeliState.LiftExcToPit || Heli == HeliState.LowerExcToPit || Heli == HeliState.LiftExcOut;
        public bool HeliHasCargoBucket => Heli == HeliState.HoverWaitLoad || Heli == HeliState.FlyToScale || Heli == HeliState.DumpAtScale || Heli == HeliState.ReturnToPit;
        public Vector3 HeliBucketPos => new Vector3(HeliPos.x, Mathf.Max(Terrain.SampleDriveHeight(HeliPos.x, HeliPos.z) + 0.6f, HeliPos.y - 6.8f), HeliPos.z);
        public bool ExcInDeepPit { get; private set; }
        public string HeliLabel => HeliLabelOf(Heli);

        // ---- 体积 / 进度 ----
        public float BlastedTotal { get; private set; }
        public float CollapseTotal { get; private set; }
        public float WeighedVol { get; private set; }
        public float BucketVol { get; private set; }
        public float GroundRubble => Terrain.GroundRubbleVol;
        public int StageIdx { get; private set; }
        public int StageCount => C4Config.TunnelStages;
        public bool Finished { get; private set; }

        public float ConservationPct
        {
            get
            {
                if (BlastedTotal < 0.01f) return 100f;
                return (GroundRubble + BucketVol + HeliCargoVol + WeighedVol) / BlastedTotal * 100f;
            }
        }

        public float RubbleDensity => C4Config.IsRockScene(Scene) ? C4Config.RubbleDensityRock : C4Config.RubbleDensitySoil;
        public float WeighedTons => WeighedVol * RubbleDensity;

        public readonly List<C4BlastFx> Fx = new List<C4BlastFx>();
        public event Action<Vector3, bool> OnBlast;

        // ---- 内部 ----
        readonly List<Vector2> _bomberPath = new List<Vector2>();
        readonly List<Vector2> _excPath = new List<Vector2>();
        float _idleTimer, _plantTimer, _countdown;
        float _throwT, _throwDur;
        Vector3 _throwStart, _throwEnd;
        float _clearWaitTimer;
        float _digTimer, _dumpTimer, _searchTimer, _heliDumpTimer;
        float _stuckTimer;
        Vector3 _stuckAnchor;
        int _targetIdx;
        int _jobCell = -1;
        readonly Dictionary<int, float> _skipUntil = new Dictionary<int, float>();
        float _snapshotTimer;
        int _watchdogHits;

        bool _heliRequested;
        Vector2 _pitWorkCenter;
        readonly List<Vector3> _heliPath = new List<Vector3>(16);
        Vector3 _heliGoalCached = new Vector3(1e5f, 1e5f, 1e5f);
        bool _heliArrived;

        public C4Telemetry Telemetry { get; set; }

        public void Reset(C4SceneType scene)
        {
            Scene = scene;
            Terrain.Init(scene);
            Nav.Rebuild(Terrain);
            SimTime = 0f;
            StageIdx = 0;
            Finished = false;
            BlastedTotal = 0f;
            CollapseTotal = 0f;
            WeighedVol = 0f;
            BucketVol = 0f;
            HeliCargoVol = 0f;

            BomberPos = new Vector3(12f, C4Config.BaseY, 50f);
            ExcPos = C4Config.SafeZonePos;
            HeliPos = C4Config.HeliPadPos + Vector3.up * 0.5f;
            BomberYaw = 200f * Mathf.Deg2Rad;
            ExcYaw = 180f * Mathf.Deg2Rad;
            HeliYaw = 210f * Mathf.Deg2Rad;
            HeliPitch = 0f;
            TurretYaw = 0f;

            Bomber = BomberState.Idle;
            Exc = ExcState.Search;
            Heli = HeliState.Idle;
            ExcInDeepPit = false;
            _heliRequested = false;

            _idleTimer = 0.5f;
            _targetIdx = 0;
            _jobCell = -1;
            _skipUntil.Clear();
            Fx.Clear();
            _bomberPath.Clear();
            _excPath.Clear();
            _heliPath.Clear();
            _heliGoalCached = new Vector3(1e5f, 1e5f, 1e5f);
            _heliArrived = false;
            C4Armed = false;
            Countdown01 = 0f;
            _stuckAnchor = ExcPos;
            _stuckTimer = 0f;
            _snapshotTimer = 0f;
            _watchdogHits = 0;
            _clearWaitTimer = 0f;

            Telemetry?.Log(string.Format(
                "SCENE_RESET type={0} min_y={1} blasted=0 ground={2:F1} cons=100.00%",
                scene, C4Config.MinCraterY, GroundRubble));
        }

        public void StepFrame(float dt)
        {
            float raw = Mathf.Min(0.05f, Mathf.Max(0f, dt));
            if (raw <= 0f) return;
            float t0 = Time.realtimeSinceStartup;

            float totalSimDt = raw * Speed;
            int sub = Mathf.Max(1, Mathf.Min(C4Config.MaxSubSteps, Mathf.CeilToInt(totalSimDt / C4Config.MaxSubDt)));
            float subDt = totalSimDt / sub;
            for (int s = 0; s < sub; s++)
            {
                SimTime += subDt;
                StepBomber(subDt);
                StepHelicopter(subDt);
                StepExcavator(subDt);
                Terrain.StepCollapses(subDt);
            }
            int iters = Mathf.Max(1, Mathf.Min(6, Mathf.CeilToInt(Speed * 0.35f)));
            Terrain.StepRubbleFlow(iters);

            float collapseDrain = Terrain.CollapseVolAccum;
            if (collapseDrain > 0.01f)
            {
                Terrain.DrainCollapseVol();
                BlastedTotal += collapseDrain;
                CollapseTotal += collapseDrain;
                Nav.Rebuild(Terrain);
            }

            for (int i = Fx.Count - 1; i >= 0; i--)
            {
                Fx[i].Age += totalSimDt;
                if (Fx[i].Age >= Fx[i].Life) Fx.RemoveAt(i);
            }

            if (!C4Config.IsPlainScene(Scene) && StageIdx >= C4Config.TunnelStages
                && GroundRubble < FinishGroundTolerance && BucketVol < 0.5f && HeliCargoVol < 0.5f && !C4Armed && !Finished)
            {
                Finished = true;
                Telemetry?.Log(string.Format(
                    "FINISHED sim_t={0:F1} blasted={1:F1} weighed={2:F1} cons={3:F2}%",
                    SimTime, BlastedTotal, WeighedVol, ConservationPct));
            }

            _snapshotTimer += totalSimDt;
            if (_snapshotTimer >= 2f)
            {
                _snapshotTimer = 0f;
                Telemetry?.Log(Snapshot("CONSERVATION"));
            }

            float ms = (Time.realtimeSinceStartup - t0) * 1000f;
            AvgSimMs = AvgSimMs <= 0f ? ms : Mathf.Lerp(AvgSimMs, ms, 0.05f);
        }

        public string Snapshot(string tag)
        {
            return string.Format(
                "{0} sim_t={1:F1} scene={2} stage={3}/{4} blasted={5:F1} ground={6:F1} bucket={7:F1} heli={18:F1} scale={8:F1} tons={17:F1} cons={9:F2}% " +
                "bomber={10} exc={13} heli_st={19} hits={16}",
                tag, SimTime, Scene, StageIdx, C4Config.TunnelStages, BlastedTotal, GroundRubble, BucketVol, WeighedVol,
                ConservationPct, Bomber, BomberPos.x, BomberPos.z, Exc, ExcPos.x, ExcPos.z, _watchdogHits, WeighedTons,
                HeliCargoVol, Heli);
        }

        // =========================================================
        // 爆破手（平原/硬岩深坑：站在坑边抛物线丢 C4，一直往 300m 深处炸！）
        // =========================================================
        Vector2 NextTarget()
        {
            if (C4Config.IsPlainScene(Scene))
            {
                var p = C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
                if (Terrain.CanDeepen(p.x, p.y)) return p;
                _targetIdx++;
                return C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
            }
            return new Vector2(C4Config.MtnCx, C4Config.TunnelZ(Mathf.Min(_targetIdx, C4Config.TunnelStages - 1)));
        }

        static bool IsInTunnel(float wx, float wz)
        {
            return Mathf.Abs(wx - C4Config.MtnCx) < 9f && wz > C4Config.TunnelZ1 - 3f && wz < C4Config.TunnelZ0 + 3f;
        }

        void StepBomber(float dt)
        {
            _bomberPosMutable = BomberPos;
            _bomberYaw = BomberYaw;
            switch (Bomber)
            {
                case BomberState.Idle:
                    _idleTimer -= dt;
                    if (_idleTimer > 0f) break;
                    if (!AutoMode && !_manualTarget.HasValue) break;
                    if (!C4Config.IsPlainScene(Scene) && StageIdx >= C4Config.TunnelStages && !_manualTarget.HasValue) break;

                    // 先等地面粉末清干净再续炸（不用等挖掘机逃跑，也不怕炸碎挖掘机）
                    bool waitingClear = GroundRubble > C4Config.ClearGateVol || BucketVol > 0.5f || HeliCargoVol > 0.5f;
                    if (AutoMode && waitingClear)
                    {
                        _clearWaitTimer += dt;
                        if (_clearWaitTimer < C4Config.ClearGateMaxWait) break;
                    }
                    _clearWaitTimer = 0f;

                    Vector2 target = _manualTarget ?? NextTarget();
                    _pendingTarget = target;
                    _bomberPath.Clear();

                    if (C4Config.IsPlainScene(Scene))
                    {
                        // 站在坑边投掷点（离坑中心 ~12m 的可通行平地），往坑里丢 C4！
                        var pathToRim = Nav.FindPathToReach(Terrain, BomberPos, target.x, target.y, C4Config.ThrowRange);
                        if (pathToRim != null && pathToRim.Count > 0)
                            _bomberPath.AddRange(pathToRim);
                        else
                            _bomberPath.Add(new Vector2(target.x + 12f, target.y + 8f));
                    }
                    else
                    {
                        if (IsInTunnel(target.x, target.y) != IsInTunnel(BomberPos.x, BomberPos.z))
                            _bomberPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
                        _bomberPath.Add(target);
                    }
                    Bomber = BomberState.WalkTarget;
                    break;

                case BomberState.WalkTarget:
                    bool arrived;
                    MoveAlongPath(_bomberPath, ref _bomberPosMutable, C4Config.WalkSpeed, dt, ref _bomberYaw, out arrived);
                    float dToTarget = Vector2.Distance(new Vector2(_bomberPosMutable.x, _bomberPosMutable.z), _pendingTarget);
                    if (C4Config.IsPlainScene(Scene) && (arrived || dToTarget <= C4Config.ThrowRange))
                    {
                        // 朝向坑心，抛物线丢出 C4！
                        _bomberYaw = Mathf.Atan2(_pendingTarget.x - _bomberPosMutable.x, _pendingTarget.y - _bomberPosMutable.z);
                        _throwStart = _bomberPosMutable + Vector3.up * 1.5f;
                        float pitY = Terrain.SampleDriveHeight(_pendingTarget.x, _pendingTarget.y);
                        _throwEnd = new Vector3(_pendingTarget.x, pitY + 0.2f, _pendingTarget.y);
                        _throwT = 0f;
                        _throwDur = 0.55f;
                        C4Armed = true;
                        C4Pos = _throwStart;
                        Bomber = BomberState.ThrowC4;
                    }
                    else if (!C4Config.IsPlainScene(Scene) && arrived)
                    {
                        _plantTimer = 0.65f;
                        Bomber = BomberState.Plant;
                    }
                    break;

                case BomberState.ThrowC4:
                    _throwT += dt / _throwDur;
                    float u = Mathf.Clamp01(_throwT);
                    Vector3 pos = Vector3.Lerp(_throwStart, _throwEnd, u);
                    pos.y += Mathf.Sin(u * Mathf.PI) * 5.5f; // 明显抛物线弧度
                    C4Pos = pos;
                    if (u >= 1f)
                    {
                        _countdown = 1.2f;
                        Countdown01 = 0f;
                        Bomber = BomberState.Countdown;
                        Telemetry?.Log(string.Format("C4_THROWN stage={0} pos=({1:F1},{2:F1},{3:F1})",
                            StageIdx + 1, C4Pos.x, C4Pos.y, C4Pos.z));
                    }
                    break;

                case BomberState.Plant:
                    _plantTimer -= dt;
                    if (_plantTimer <= 0f)
                    {
                        C4Armed = true;
                        C4Pos = new Vector3(_pendingTarget.x, Terrain.SampleDriveHeight(_pendingTarget.x, _pendingTarget.y), _pendingTarget.y);
                        _bomberPath.Clear();
                        _bomberPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
                        _bomberPath.Add(new Vector2(C4Config.SafeZonePos.x, C4Config.SafeZonePos.z));
                        Bomber = BomberState.Retreat;
                    }
                    break;

                case BomberState.Retreat:
                    MoveAlongPath(_bomberPath, ref _bomberPosMutable, C4Config.WalkSpeed, dt, ref _bomberYaw, out bool reached);
                    float dist = Vector2.Distance(new Vector2(BomberPos.x, BomberPos.z), new Vector2(C4Pos.x, C4Pos.z));
                    if (reached || dist >= C4Config.SafetyRadius - 2f)
                    {
                        _countdown = 1.4f;
                        Countdown01 = 0f;
                        Bomber = BomberState.Countdown;
                    }
                    break;

                case BomberState.Countdown:
                    _countdown -= dt;
                    Countdown01 = Mathf.Clamp01(1f - _countdown / 1.4f);
                    if (_countdown <= 0f)
                    {
                        Detonate();
                        Bomber = BomberState.Idle;
                        _idleTimer = 0.6f;
                        Countdown01 = 0f;
                    }
                    break;
            }
            BomberPos = _bomberPosMutable;
            BomberYaw = _bomberYaw;
        }

        Vector3 _bomberPosMutable;
        float _bomberYaw;
        float _excYaw;
        Vector2? _manualTarget;
        Vector2 _pendingTarget;

        public void PlantAt(float wx, float wz)
        {
            _manualTarget = new Vector2(
                Mathf.Clamp(wx, -C4Config.HalfWorld + 4f, C4Config.HalfWorld - 4f),
                Mathf.Clamp(wz, -C4Config.HalfWorld + 4f, C4Config.HalfWorld - 4f));
        }

        public const float FinishGroundTolerance = 10f;
        public void ClearManualTarget() => _manualTarget = null;

        public bool PlainCurrentPointBottomed()
        {
            if (!C4Config.IsPlainScene(Scene)) return false;
            var p = C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
            return !Terrain.CanDeepen(p.x, p.y);
        }

        void Detonate()
        {
            bool soft = Scene == C4SceneType.SoftSoil;
            float removed;
            if (C4Config.IsPlainScene(Scene))
                removed = Terrain.BlastCrater(C4Pos.x, C4Pos.z);
            else
                removed = Terrain.BlastTunnel(C4Pos.x, C4Pos.z, soft);

            C4Armed = false;
            Nav.Rebuild(Terrain); // 爆破改变地形坡度后，立刻刷新底层 NavGrid 通行性！

            if (removed <= 0.01f) return;

            BlastedTotal += removed;
            StageIdx++;
            Fx.Add(new C4BlastFx { Pos = C4Pos, Age = 0f, Radius = C4Config.IsPlainScene(Scene) ? 12f : 10f, Soft = soft });
            OnBlast?.Invoke(C4Pos, soft);
            Telemetry?.Log(string.Format(
                "BLAST n={0} sim_t={1:F1} pos=({2:F1},{3:F1},{4:F1}) removed={5:F1} blasted_total={6:F1} cons={7:F2}%",
                StageIdx, SimTime, C4Pos.x, C4Pos.y, C4Pos.z, removed, BlastedTotal, ConservationPct));

            if (!C4Config.IsPlainScene(Scene))
            {
                _targetIdx++;
                if (_targetIdx > C4Config.TunnelStages) _targetIdx = C4Config.TunnelStages;
            }
            _manualTarget = null;
        }

        // =========================================================
        // 重型运输直升机（唯一触发条件：NavGrid A* 判定挖掘机无法进入！）
        // =========================================================
        bool FlyHeliToward(Vector3 target, float dt)
        {
            bool allowLanding = (Heli == HeliState.Idle);

            // 关键修复：到达目标后锁死稳态悬停/停放，严禁下一帧重新规划导致上下起伏晃动！
            if (_heliArrived && Vector3.Distance(_heliGoalCached, target) <= 3.0f)
            {
                HeliPitch = Mathf.Lerp(HeliPitch, 0f, 1f - Mathf.Exp(-8f * dt));
                return true;
            }

            // 仅当目标真正变化或尚未规划时，才调用 3D 空间寻路器规划一次航线
            if ((!_heliArrived && _heliPath.Count == 0) || Vector3.Distance(_heliGoalCached, target) > 3.0f)
            {
                _heliGoalCached = target;
                _heliArrived = false;
                _heliPath.Clear();
                var planned = Airspace.FindFlightPath(Terrain, HeliPos, target, allowLanding);
                if (planned != null && planned.Count > 0) _heliPath.AddRange(planned);
                else _heliPath.Add(target);
            }

            if (_heliPath.Count == 0)
            {
                _heliArrived = true;
                HeliPitch = Mathf.Lerp(HeliPitch, 0f, 1f - Mathf.Exp(-8f * dt));
                return true;
            }

            Vector3 wp = _heliPath[0];
            Vector3 d = wp - HeliPos;
            float dist = d.magnitude;
            if (dist < 0.65f)
            {
                HeliPos = wp;
                _heliPath.RemoveAt(0);
                if (_heliPath.Count == 0)
                {
                    _heliArrived = true;
                    HeliPitch = Mathf.Lerp(HeliPitch, 0f, 1f - Mathf.Exp(-8f * dt));
                    return true;
                }
                return false;
            }

            Vector2 horiz = new Vector2(d.x, d.z);
            float hDist = horiz.magnitude;
            if (hDist > 2.5f)
            {
                float wantYaw = Mathf.Atan2(horiz.x, horiz.y);
                HeliYaw = Mathf.LerpAngle(HeliYaw * Mathf.Rad2Deg, wantYaw * Mathf.Rad2Deg, 1f - Mathf.Exp(-5f * dt)) * Mathf.Deg2Rad;
            }

            float spd = hDist > 2f ? C4Config.HeliSpeed : C4Config.HeliVertSpeed;
            float step = Mathf.Min(dist, spd * dt);
            Vector3 nextPos = HeliPos + (d / dist) * step;

            bool atPad = Vector2.Distance(new Vector2(nextPos.x, nextPos.z), new Vector2(C4Config.HeliPadPos.x, C4Config.HeliPadPos.z)) < 3.5f
                         && Heli == HeliState.Idle;
            if (!atPad)
            {
                float minSafeY = Terrain.SampleDriveHeight(nextPos.x, nextPos.z) + C4AirspaceNav3D.ClearanceY;
                if (nextPos.y < minSafeY) nextPos.y = minSafeY;
            }

            HeliPos = nextPos;
            HeliPitch = Mathf.Lerp(HeliPitch, hDist > 3.5f ? 0.12f : 0f, 1f - Mathf.Exp(-7f * dt));
            return false;
        }

        void StepHelicopter(float dt)
        {
            switch (Heli)
            {
                case HeliState.Idle:
                    if (_heliRequested && ExcEnabled)
                    {
                        _heliRequested = false;
                        if (!ExcInDeepPit)
                        {
                            Heli = HeliState.FlyToPickupExc;
                            Telemetry?.Log(string.Format("HELI_DISPATCH_UNREACHABLE sim_t={0:F1} pit=({1:F1},{2:F1})",
                                SimTime, _pitWorkCenter.x, _pitWorkCenter.y));
                        }
                        else
                        {
                            Heli = HeliState.HoverWaitLoad;
                        }
                    }
                    else
                    {
                        FlyHeliToward(C4Config.HeliPadPos + Vector3.up * 0.5f, dt);
                    }
                    break;

                case HeliState.FlyToPickupExc:
                {
                    Vector3 overExc = new Vector3(ExcPos.x, Mathf.Max(C4Config.HeliCruiseY, ExcPos.y + C4Config.HeliHoverHeight), ExcPos.z);
                    if (FlyHeliToward(overExc, dt))
                    {
                        Exc = ExcState.Airlifted;
                        Heli = HeliState.LiftExcToPit;
                    }
                    break;
                }

                case HeliState.LiftExcToPit:
                {
                    Vector3 overPit = new Vector3(_pitWorkCenter.x, C4Config.HeliCruiseY, _pitWorkCenter.y);
                    bool arrived = FlyHeliToward(overPit, dt);
                    ExcPos = HeliPos + Vector3.down * 7.2f;
                    if (arrived) Heli = HeliState.LowerExcToPit;
                    break;
                }

                case HeliState.LowerExcToPit:
                {
                    float pitFloor = Terrain.SampleDriveHeight(_pitWorkCenter.x, _pitWorkCenter.y);
                    Vector3 lowHover = new Vector3(_pitWorkCenter.x, pitFloor + C4Config.HeliHoverHeight, _pitWorkCenter.y);
                    bool arrived = FlyHeliToward(lowHover, dt);
                    ExcPos = new Vector3(HeliPos.x, Mathf.Max(pitFloor, HeliPos.y - 7.2f), HeliPos.z);
                    if (arrived)
                    {
                        ExcPos = new Vector3(_pitWorkCenter.x, pitFloor, _pitWorkCenter.y);
                        ExcInDeepPit = true;
                        Exc = ExcState.PitDigging;
                        _digTimer = C4Config.DigTime;
                        Heli = HeliState.HoverWaitLoad;
                    }
                    break;
                }

                case HeliState.HoverWaitLoad:
                {
                    float pitFloor = C4Config.SampleBilinear(Terrain.EffFloor, _pitWorkCenter.x, _pitWorkCenter.y);
                    Vector3 hoverPos = new Vector3(_pitWorkCenter.x + 2.8f, pitFloor + C4Config.HeliHoverHeight + 1.5f, _pitWorkCenter.y);
                    FlyHeliToward(hoverPos, dt);

                    bool full = HeliCargoVol >= C4Config.HeliCargoVolMax - 0.2f;
                    bool pitEmpty = GroundRubble < 0.4f && BucketVol < 0.2f;
                    if (full || (pitEmpty && HeliCargoVol > 0.1f))
                    {
                        Heli = HeliState.FlyToScale;
                    }
                    else if (pitEmpty && HeliCargoVol <= 0.1f)
                    {
                        // 坑内清完，如果继续在同一坑往下炸，挖掘机可以留在坑底不用吊出来（不怕炸碎）
                        Heli = HeliState.Idle;
                    }
                    break;
                }

                case HeliState.FlyToScale:
                {
                    Vector3 overScale = new Vector3(C4Config.ScalePos.x - 4.4f, C4Config.BaseY + 12.5f, C4Config.ScalePos.z);
                    if (FlyHeliToward(overScale, dt))
                    {
                        _heliDumpTimer = 0.6f;
                        Heli = HeliState.DumpAtScale;
                    }
                    break;
                }

                case HeliState.DumpAtScale:
                    _heliDumpTimer -= dt;
                    if (_heliDumpTimer <= 0f)
                    {
                        if (HeliCargoVol > 0.05f)
                        {
                            WeighedVol += HeliCargoVol;
                            Telemetry?.Log(string.Format(
                                "HELI_SCALE_DUMP sim_t={0:F1} cargo={1:F1} weighed={2:F1} tons={3:F1} cons={4:F2}%",
                                SimTime, HeliCargoVol, WeighedVol, WeighedTons, ConservationPct));
                            HeliCargoVol = 0f;
                        }
                        if (GroundRubble > 0.4f || BucketVol > 0.2f)
                            Heli = HeliState.ReturnToPit;
                        else
                            Heli = HeliState.Idle;
                    }
                    break;

                case HeliState.ReturnToPit:
                {
                    if (Terrain.TryGetDeepestRubblePit(out Vector2 np, out _)) _pitWorkCenter = np;
                    float pitFloor = Terrain.SampleDriveHeight(_pitWorkCenter.x, _pitWorkCenter.y);
                    Vector3 overPit = new Vector3(_pitWorkCenter.x + 2.8f, pitFloor + C4Config.HeliHoverHeight + 1.5f, _pitWorkCenter.y);
                    if (FlyHeliToward(overPit, dt))
                        Heli = HeliState.HoverWaitLoad;
                    break;
                }

                case HeliState.LiftExcOut:
                {
                    if (Exc != ExcState.Airlifted)
                    {
                        Vector3 overExc = new Vector3(ExcPos.x, ExcPos.y + C4Config.HeliHoverHeight, ExcPos.z);
                        if (FlyHeliToward(overExc, dt)) Exc = ExcState.Airlifted;
                        break;
                    }
                    Vector3 overSafe = new Vector3(C4Config.SafeZonePos.x, C4Config.BaseY + C4Config.HeliHoverHeight, C4Config.SafeZonePos.z);
                    bool arrived = FlyHeliToward(overSafe, dt);
                    ExcPos = new Vector3(HeliPos.x, Mathf.Max(C4Config.BaseY, HeliPos.y - 7.2f), HeliPos.z);
                    if (arrived)
                    {
                        ExcPos = C4Config.SafeZonePos;
                        ExcInDeepPit = false;
                        Exc = ExcState.Search;
                        Heli = HeliState.Idle;
                    }
                    break;
                }
            }
        }

        // =========================================================
        // 挖掘机（100% 走 NavGrid A*，严禁跨红区；不可达时呼叫直升机）
        // =========================================================
        bool MoveAlongPath(List<Vector2> path, ref Vector3 pos, float speed, float dt, ref float yaw, out bool arrived)
        {
            arrived = path.Count == 0;
            if (arrived) return false;
            var target = path[0];
            var p2 = new Vector2(pos.x, pos.z);
            var delta = target - p2;
            float d = delta.magnitude;
            if (d < 0.35f)
            {
                path.RemoveAt(0);
                arrived = path.Count == 0;
                return arrived;
            }
            float step = speed * dt;
            var dir = delta / d;
            float moved = Mathf.Min(step, d);
            pos.x += dir.x * moved;
            pos.z += dir.y * moved;
            pos.y = Terrain.SampleDriveHeight(pos.x, pos.z);
            float targetYaw = Mathf.Atan2(dir.x, dir.y);
            yaw = Mathf.LerpAngle(yaw * Mathf.Rad2Deg, targetYaw * Mathf.Rad2Deg, 1f - Mathf.Exp(-12f * dt)) * Mathf.Deg2Rad;
            return true;
        }

        void StepExcavator(float dt)
        {
            if (Exc == ExcState.Airlifted) return;

            _excPosMutable = ExcPos;
            _excYaw = ExcYaw;
            if (!ExcEnabled)
            {
                Exc = ExcState.Search;
                return;
            }

            // 坑底直升机协同模式（挖掘机已在红区围死的深坑内）
            if (ExcInDeepPit)
            {
                Exc = ExcState.PitDigging;
                _excPosMutable.y = Terrain.SampleDriveHeight(_excPosMutable.x, _excPosMutable.z);

                // 若坑内又新炸出散料且直升机在待命，召回直升机悬停接料
                if ((GroundRubble > 0.4f || BucketVol > 0.2f) && Heli == HeliState.Idle)
                {
                    if (Terrain.TryGetDeepestRubblePit(out Vector2 np, out _)) _pitWorkCenter = np;
                    _heliRequested = true;
                }

                if (BucketVol > 0.05f && Heli == HeliState.HoverWaitLoad)
                {
                    float space = C4Config.HeliCargoVolMax - HeliCargoVol;
                    if (space > 0.05f)
                    {
                        float transfer = Mathf.Min(BucketVol, space);
                        HeliCargoVol += transfer;
                        BucketVol -= transfer;
                    }
                }

                if (BucketVol < C4Config.BucketVolMax - 0.1f)
                {
                    _digTimer -= dt;
                    if (_digTimer <= 0f)
                    {
                        _digTimer = C4Config.DigTime;
                        int cell = FindRubbleCell();
                        if (cell >= 0)
                        {
                            float wx = C4Config.G2WX(cell % C4Config.VN);
                            float wz = C4Config.G2WZ(cell / C4Config.VN);
                            float got = Terrain.RemoveRubbleAt(wx, wz, 5.2f, C4Config.BucketVolMax - BucketVol);
                            if (got > 0.01f)
                            {
                                BucketVol += got;
                                float wantY = Mathf.Atan2(wx - _excPosMutable.x, wz - _excPosMutable.z) - _excYaw;
                                TurretYaw = Mathf.LerpAngle(TurretYaw * Mathf.Rad2Deg, wantY * Mathf.Rad2Deg, 0.4f) * Mathf.Deg2Rad;
                            }
                        }
                    }
                }
                ExcPos = _excPosMutable;
                ExcYaw = _excYaw;
                return;
            }

            // 常规地面模式：严格使用底层 NavGrid A* 寻路，绝不越过红色禁行区！
            switch (Exc)
            {
                case ExcState.Search:
                    _searchTimer -= dt;
                    if (_searchTimer > 0f) break;
                    _jobCell = FindRubbleCell();
                    if (_jobCell < 0)
                    {
                        if (BucketVol > 0.05f) TryRouteToScale();
                        else _searchTimer = 0.4f;
                        break;
                    }
                    {
                        float wx = C4Config.G2WX(_jobCell % C4Config.VN);
                        float wz = C4Config.G2WZ(_jobCell / C4Config.VN);
                        var path = Nav.FindPathToReach(Terrain, ExcPos, wx, wz, C4Config.ArmReach - 0.8f);
                        if (path != null)
                        {
                            // A* 可达：挖掘机自己走安全路径进去，绝对不叫直升机！
                            _excPath.Clear();
                            _excPath.AddRange(path);
                            _stuckAnchor = ExcPos;
                            _stuckTimer = 0f;
                            Exc = ExcState.MoveRubble;
                        }
                        else
                        {
                            // A* 返回 null：被红色 >45° 禁行区围死，无法进入 → 呼叫直升机空投！
                            _pitWorkCenter = new Vector2(wx, wz);
                            _heliRequested = true;
                            _searchTimer = 0.5f;
                        }
                    }
                    break;

                case ExcState.MoveRubble:
                    MoveAlongPath(_excPath, ref _excPosMutable, C4Config.ExcSpeed, dt, ref _excYaw, out bool digArrived);
                    if (_jobCell >= 0)
                    {
                        float wx = C4Config.G2WX(_jobCell % C4Config.VN);
                        float wz = C4Config.G2WZ(_jobCell / C4Config.VN);
                        float d = Vector2.Distance(new Vector2(_excPosMutable.x, _excPosMutable.z), new Vector2(wx, wz));
                        if (d <= C4Config.ArmReach || digArrived)
                        {
                            _digTimer = C4Config.DigTime;
                            Exc = ExcState.Digging;
                            break;
                        }
                    }
                    Watchdog(dt);
                    break;

                case ExcState.Digging:
                    _digTimer -= dt;
                    if (_digTimer > 0f) break;
                    if (_jobCell >= 0)
                    {
                        float wx = C4Config.G2WX(_jobCell % C4Config.VN);
                        float wz = C4Config.G2WZ(_jobCell / C4Config.VN);
                        float room = C4Config.BucketVolMax - BucketVol;
                        float got = Terrain.RemoveRubbleAt(wx, wz, 4.4f, Mathf.Min(room, C4Config.DigVolPerScoop));
                        if (got > 0.02f) BucketVol += got;
                        else { SkipCell(_jobCell); _jobCell = -1; }
                    }
                    if (BucketVol >= C4Config.BucketVolMax * 0.85f || FindRubbleCell() < 0)
                        TryRouteToScale();
                    else
                    {
                        _searchTimer = 0.08f;
                        Exc = ExcState.Search;
                    }
                    break;

                case ExcState.MoveScale:
                    MoveAlongPath(_excPath, ref _excPosMutable, C4Config.ExcSpeed, dt, ref _excYaw, out bool scaleArrived);
                    if (scaleArrived || Vector2.Distance(new Vector2(_excPosMutable.x, _excPosMutable.z),
                            new Vector2(C4Config.ScaleDumpPos.x, C4Config.ScaleDumpPos.z)) < 5.5f)
                    {
                        _dumpTimer = C4Config.DumpTime;
                        Exc = ExcState.Dumping;
                        break;
                    }
                    Watchdog(dt);
                    break;

                case ExcState.Dumping:
                    _dumpTimer -= dt;
                    if (_dumpTimer > 0f) break;
                    if (BucketVol > 0.02f)
                    {
                        WeighedVol += BucketVol;
                        Telemetry?.Log(string.Format(
                            "SCALE_DUMP sim_t={0:F1} bucket={1:F1} weighed={2:F1} tons={3:F1} cons={4:F2}%",
                            SimTime, BucketVol, WeighedVol, WeighedTons, ConservationPct));
                        BucketVol = 0f;
                    }
                    _jobCell = -1;
                    Exc = ExcState.Search;
                    _searchTimer = 0.2f;
                    break;
            }

            float wantYaw = ExcYaw;
            if (Exc == ExcState.Digging && _jobCell >= 0)
                wantYaw = Mathf.Atan2(C4Config.G2WX(_jobCell % C4Config.VN) - ExcPos.x,
                                      C4Config.G2WZ(_jobCell / C4Config.VN) - ExcPos.z) - ExcYaw;
            else if (Exc == ExcState.Dumping)
                wantYaw = Mathf.Atan2(C4Config.ScalePos.x - ExcPos.x, C4Config.ScalePos.z - ExcPos.z) - ExcYaw;
            TurretYaw = Mathf.LerpAngle(TurretYaw * Mathf.Rad2Deg, wantYaw * Mathf.Rad2Deg, 1f - Mathf.Exp(-6f * dt)) * Mathf.Deg2Rad;
            ExcPos = _excPosMutable;
            ExcYaw = _excYaw;
        }

        void TryRouteToScale()
        {
            var path = Nav.FindPathToReach(Terrain, ExcPos, C4Config.ScaleDumpPos.x, C4Config.ScaleDumpPos.z, 4.5f);
            if (path != null)
            {
                _excPath.Clear();
                _excPath.AddRange(path);
                _stuckAnchor = ExcPos;
                _stuckTimer = 0f;
                Exc = ExcState.MoveScale;
            }
            else
            {
                // 如果回天平的路也被红区封死了，直接转为坑底模式让直升机来接料
                ExcInDeepPit = true;
                _pitWorkCenter = new Vector2(ExcPos.x, ExcPos.z);
                _heliRequested = true;
            }
        }

        Vector3 _excPosMutable;

        void Watchdog(float dt)
        {
            _stuckTimer += dt;
            if (_stuckTimer < 1.2f) return;
            float moved = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(_stuckAnchor.x, _stuckAnchor.z));
            if (moved < 2.0f)
            {
                _watchdogHits++;
                if (_jobCell >= 0) SkipCell(_jobCell);
                _jobCell = -1;
                Exc = ExcState.Search;
                _searchTimer = 0.2f;
            }
            _stuckTimer = 0f;
            _stuckAnchor = ExcPos;
        }

        void SkipCell(int cell) => _skipUntil[cell] = SimTime + 8f;

        int FindRubbleCell()
        {
            float bestScore = -1e9f;
            int best = -1;
            for (int i = 0; i < Terrain.RubbleH.Length; i++)
            {
                float h = Terrain.RubbleH[i];
                if (h < 0.04f) continue;
                if (_skipUntil.TryGetValue(i, out float until) && SimTime < until) continue;
                int x = i % C4Config.VN, z = i / C4Config.VN;
                float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                float d = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(wx, wz));
                float score = h * 4f - d * 0.06f;
                if (score > bestScore) { bestScore = score; best = i; }
            }
            return best;
        }

        static string BomberLabelOf(BomberState s)
        {
            switch (s)
            {
                case BomberState.Idle: return "待命";
                case BomberState.WalkTarget: return "前往坑边/埋药点";
                case BomberState.Plant: return "安放C4";
                case BomberState.ThrowC4: return "向坑底投掷C4";
                case BomberState.Retreat: return "撤至安全区";
                case BomberState.Countdown: return "起爆倒计时";
                default: return s.ToString();
            }
        }

        static string ExcLabelOf(ExcState s)
        {
            switch (s)
            {
                case ExcState.Search: return "寻找散料";
                case ExcState.MoveRubble: return "A*驶向散料";
                case ExcState.Digging: return "铲挖散料";
                case ExcState.MoveScale: return "A*运往天平";
                case ExcState.Dumping: return "倾倒称重";
                case ExcState.Airlifted: return "直升机吊运中";
                case ExcState.PitDigging: return "坑底装入直升机";
                default: return s.ToString();
            }
        }

        static string HeliLabelOf(HeliState s)
        {
            switch (s)
            {
                case HeliState.Idle: return "停机坪待命";
                case HeliState.FlyToPickupExc: return "前往吊运挖机";
                case HeliState.LiftExcToPit: return "吊运挖机至深坑";
                case HeliState.LowerExcToPit: return "下放挖机至坑底";
                case HeliState.HoverWaitLoad: return "坑顶悬停装料";
                case HeliState.FlyToScale: return "吊运至天平";
                case HeliState.DumpAtScale: return "天平卸料称重";
                case HeliState.ReturnToPit: return "返航深坑";
                case HeliState.LiftExcOut: return "吊离挖机";
                default: return s.ToString();
            }
        }
    }

    public sealed class C4Telemetry
    {
        readonly string _path;
        public string Path => _path;

        public C4Telemetry(string path)
        {
            _path = path;
            try
            {
                var dir = System.IO.Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllText(path, "");
            }
            catch { }
        }

        public void Log(string line)
        {
            try
            {
                File.AppendAllText(_path, "[" + DateTime.Now.ToString("HH:mm:ss.fff") + "] " + line + "\n");
            }
            catch { }
        }
    }
}
