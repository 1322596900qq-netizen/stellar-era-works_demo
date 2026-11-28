using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace C4Blast.Core
{
    public enum BomberState { Idle, WalkTarget, Plant, Retreat, Countdown }
    public enum ExcState { Search, MoveRubble, Digging, MoveScale, Dumping, Flee }

    public sealed class C4BlastFx
    {
        public Vector3 Pos;
        public float Age;
        public float Life = 1.0f;
        public float Radius = 14f;
        public bool Soft;
    }

    /// <summary>
    /// C4 爆破 + 挖掘 + 3D 天平称重 的纯逻辑层（无 Unity 视图依赖，可在批处理里同步推进）。
    /// 与 JS 原型一致：固定上限子步长、休止角流散、体积守恒统计。
    /// </summary>
    public sealed class C4Simulation
    {
        public readonly C4Terrain Terrain = new C4Terrain();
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

        // ---- 体积 / 进度 ----
        public float BlastedTotal { get; private set; }
        /// <summary>软土塌方累计剥离体积（已计入 BlastedTotal）。</summary>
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
                return (GroundRubble + BucketVol + WeighedVol) / BlastedTotal * 100f;
            }
        }

        public float RubbleDensity => Scene == C4SceneType.SoftSoil ? C4Config.RubbleDensitySoil : C4Config.RubbleDensityRock;
        public float WeighedTons => WeighedVol * RubbleDensity;

        public readonly List<C4BlastFx> Fx = new List<C4BlastFx>();
        public event Action<Vector3, bool> OnBlast;

        // ---- 内部 ----
        readonly List<Vector2> _bomberPath = new List<Vector2>();
        readonly List<Vector2> _excPath = new List<Vector2>();
        float _idleTimer, _plantTimer, _retreatTimer, _countdown;
        float _clearWaitTimer;
        float _digTimer, _dumpTimer, _searchTimer;
        float _stuckTimer;
        Vector3 _stuckAnchor;
        int _targetIdx;
        int _jobCell = -1;
        float _bucketTargetYaw;
        readonly Dictionary<int, float> _skipUntil = new Dictionary<int, float>();
        bool _waitingAtSafe;
        Vector3 _lastBomberPos;
        float _snapshotTimer;
        int _watchdogHits;

        // ---- 遥测 ----
        public C4Telemetry Telemetry { get; set; }

        public void Reset(C4SceneType scene)
        {
            Scene = scene;
            Terrain.Init(scene);
            SimTime = 0f;
            StageIdx = 0;
            Finished = false;
            BlastedTotal = 0f;
            CollapseTotal = 0f;
            WeighedVol = 0f;
            BucketVol = 0f;
            BomberPos = new Vector3(12f, C4Config.BaseY, 50f);
            ExcPos = C4Config.SafeZonePos;
            BomberYaw = 200f * Mathf.Deg2Rad;
            ExcYaw = 180f * Mathf.Deg2Rad;
            TurretYaw = 0f;
            Bomber = BomberState.Idle;
            Exc = ExcState.Search;
            _idleTimer = 0.6f;
            _targetIdx = 0;
            _jobCell = -1;
            _skipUntil.Clear();
            Fx.Clear();
            _bomberPath.Clear();
            _excPath.Clear();
            C4Armed = false;
            Countdown01 = 0f;
            _stuckAnchor = ExcPos;
            _stuckTimer = 0f;
            _snapshotTimer = 0f;
            _watchdogHits = 0;
            _clearWaitTimer = 0f;
            _lastBomberPos = BomberPos;
            Telemetry?.Log(string.Format(
                "SCENE_RESET type={0} busted=0 ground={1:F1} bucket=0 scale=0 stage=0/{2}",
                scene, GroundRubble, C4Config.TunnelStages));
            Telemetry?.Log(string.Format(
                "TERRAIN_PARAMS base_y={0} grid={1}x{1}x{2}m sdf={3}x{4}x{5}x{6}m stages={7} density={8}",
                C4Config.BaseY, C4Config.GridN, C4Config.Cell, C4Config.SX, C4Config.SY, C4Config.SZ,
                C4Config.SdfStep, C4Config.TunnelStages, RubbleDensity));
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
                StepExcavator(subDt);
                Terrain.StepCollapses(subDt);
            }
            int iters = Mathf.Max(1, Mathf.Min(6, Mathf.CeilToInt(Speed * 0.35f)));
            Terrain.StepRubbleFlow(iters);

            // 软土塌方剥离量必须计入总剥离量，否则守恒率会超过 100%
            float collapseDrain = Terrain.CollapseVolAccum;
            if (collapseDrain > 0.01f)
            {
                Terrain.DrainCollapseVol();
                BlastedTotal += collapseDrain;
                CollapseTotal += collapseDrain;
                Telemetry?.Log(string.Format(
                    "COLLAPSE sim_t={0:F1} volume={1:F1} blasted_total={2:F1} ground={3:F1} cons={4:F2}%",
                    SimTime, collapseDrain, BlastedTotal, GroundRubble, ConservationPct));
            }

            for (int i = Fx.Count - 1; i >= 0; i--)
            {
                Fx[i].Age += totalSimDt;
                if (Fx[i].Age >= Fx[i].Life) Fx.RemoveAt(i);
            }

            if (Scene != C4SceneType.Plain && StageIdx >= C4Config.TunnelStages
                && GroundRubble < FinishGroundTolerance && BucketVol < 0.5f && !C4Armed && !Finished)
            {
                Finished = true;
                Telemetry?.Log(string.Format(
                    "FINISHED sim_t={0:F1} blasted={1:F1} ground={2:F1} weighed={3:F1} cons={4:F2}% stages={5}/{6}",
                    SimTime, BlastedTotal, GroundRubble, WeighedVol, ConservationPct, StageIdx, C4Config.TunnelStages));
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
                "{0} sim_t={1:F1} scene={2} stage={3}/{4} blasted={5:F1} ground={6:F1} bucket={7:F1} scale={8:F1} tons={17:F1} cons={9:F2}% " +
                "bomber={10} pos=({11:F1},{12:F1}) exc={13} epos=({14:F1},{15:F1}) hits={16}",
                tag, SimTime, Scene, StageIdx, C4Config.TunnelStages, BlastedTotal, GroundRubble, BucketVol, WeighedVol,
                ConservationPct, Bomber, BomberPos.x, BomberPos.z, Exc, ExcPos.x, ExcPos.z, _watchdogHits, WeighedTons);
        }

        // =========================================================
        // 爆破手
        // =========================================================
        Vector2 NextTarget()
        {
            if (Scene == C4SceneType.Plain)
            {
                var p = C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
                // 反复往下炸：当前坑没炸到底就一直炸同一个点
                if (Terrain.CanDeepen(p.x, p.y)) return p;
                _targetIdx++;
                p = C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
                return p;
            }
            var q = new Vector2(C4Config.MtnCx, C4Config.TunnelZ(Mathf.Min(_targetIdx, C4Config.TunnelStages - 1)));
            return q;
        }

        void SetBomberPath(Vector2 target)
        {
            _bomberPath.Clear();
            bool targetInTunnel = IsInTunnel(target.x, target.y);
            bool selfInTunnel = IsInTunnel(BomberPos.x, BomberPos.z);
            if (targetInTunnel && !selfInTunnel)
                _bomberPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
            else if (!targetInTunnel && selfInTunnel)
                _bomberPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
            _bomberPath.Add(target);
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
                    // 穿山 8 段完成后收工，避免在已炸空位置反复 NOOP 埋药
                    if (Scene != C4SceneType.Plain && StageIdx >= C4Config.TunnelStages
                        && !_manualTarget.HasValue) break;
                    // 地面残留过多时先等挖掘机清运，形成「爆破 → 清运 → 称重」闭环（有等待上限防死等）
                    if (AutoMode && GroundRubble > C4Config.ClearGateVol)
                    {
                        _clearWaitTimer += dt;
                        if (_clearWaitTimer < C4Config.ClearGateMaxWait) break;
                    }
                    _clearWaitTimer = 0f;
                    Vector2 target = _manualTarget ?? NextTarget();
                    _pendingTarget = target;
                    SetBomberPath(target);
                    Bomber = BomberState.WalkTarget;
                    break;

                case BomberState.WalkTarget:
                    if (MoveAlongPath(_bomberPath, ref _bomberPosMutable, C4Config.WalkSpeed, dt, ref _bomberYaw, out bool arrived)
                        && arrived)
                    {
                        _plantTimer = 0.75f;
                        Bomber = BomberState.Plant;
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
                        Telemetry?.Log(string.Format(
                            "C4_PLANTED stage={0} pos=({1:F1},{2:F1})", StageIdx + 1, C4Pos.x, C4Pos.z));
                    }
                    break;

                case BomberState.Retreat:
                    MoveAlongPath(_bomberPath, ref _bomberPosMutable, C4Config.WalkSpeed, dt, ref _bomberYaw, out bool reached);
                    float dist = Vector2.Distance(new Vector2(BomberPos.x, BomberPos.z), new Vector2(C4Pos.x, C4Pos.z));
                    if (reached || dist >= C4Config.SafetyRadius - 2f)
                    {
                        _countdown = 2.0f;
                        Countdown01 = 0f;
                        Bomber = BomberState.Countdown;
                        Telemetry?.Log(string.Format("COUNTDOWN start sim_t={0:F1} dist={1:F1}", SimTime, dist));
                    }
                    break;

                case BomberState.Countdown:
                    _countdown -= dt;
                    Countdown01 = Mathf.Clamp01(1f - _countdown / 2f);
                    if (_countdown <= 0f)
                    {
                        Detonate();
                        Bomber = BomberState.Idle;
                        _idleTimer = 0.8f;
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

        /// <summary>清运完成判定容差（m³）：机械无法再靠近的残渣按 2% 以内视为清运完毕。</summary>
        public const float FinishGroundTolerance = 30f;

        public void ClearManualTarget() => _manualTarget = null;

        /// <summary>平原场景：当前目标坑是否已经炸到底（用于录制/验收判定）。</summary>
        public bool PlainCurrentPointBottomed()
        {
            if (Scene != C4SceneType.Plain) return false;
            var p = C4Config.PlainPoints[_targetIdx % C4Config.PlainPoints.Length];
            return !Terrain.CanDeepen(p.x, p.y);
        }

        void Detonate()
        {
            bool soft = Scene == C4SceneType.SoftSoil;
            float removed;
            if (Scene == C4SceneType.Plain)
                removed = Terrain.BlastCrater(C4Pos.x, C4Pos.z);
            else
                removed = Terrain.BlastTunnel(C4Pos.x, C4Pos.z, soft);

            C4Armed = false;
            if (removed <= 0.01f)
            {
                Telemetry?.Log(string.Format("BLAST_NOOP pos=({0:F1},{1:F1})", C4Pos.x, C4Pos.z));
                return;
            }
            BlastedTotal += removed;
            StageIdx++;
            Fx.Add(new C4BlastFx { Pos = C4Pos, Age = 0f, Radius = Scene == C4SceneType.Plain ? 12f : 10f, Soft = soft });
            OnBlast?.Invoke(C4Pos, soft);
            Telemetry?.Log(string.Format(
                "BLAST n={0}/{1} sim_t={2:F1} pos=({3:F1},{4:F1}) removed={5:F1} blasted_total={6:F1} ground={7:F1} cons={8:F2}%",
                StageIdx, C4Config.TunnelStages, SimTime, C4Pos.x, C4Pos.z, removed, BlastedTotal, GroundRubble, ConservationPct));

            // 平原：不推进目标点下标——只要当前坑还能加深就继续扎在同一个点往下炸，
            // 直到炸到 MinCraterY 由 NextTarget 自己换点（修复“往下炸没法一直炸”）。
            if (Scene != C4SceneType.Plain)
            {
                _targetIdx++;
                if (_targetIdx > C4Config.TunnelStages) _targetIdx = C4Config.TunnelStages;
            }
            _manualTarget = null;
        }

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

        // =========================================================
        // 挖掘机
        // =========================================================
        void StepExcavator(float dt)
        {
            _excPosMutable = ExcPos;
            _excYaw = ExcYaw;
            if (!ExcEnabled)
            {
                Exc = ExcState.Search;
                return;
            }

            // 爆破避险：倒计时后段仍在 27m 内则撤到安全区
            if (C4Armed && Countdown01 > 0.5f)
            {
                float d = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(C4Pos.x, C4Pos.z));
                if (d < C4Config.SafetyRadius && Exc != ExcState.Flee)
                {
                    Exc = ExcState.Flee;
                    BuildExcPath(new Vector2(C4Config.SafeZonePos.x, C4Config.SafeZonePos.z));
                    Telemetry?.Log(string.Format("EXC_FLEE sim_t={0:F1} dist={1:F1} from=({2:F1},{3:F1})",
                        SimTime, d, ExcPos.x, ExcPos.z));
                }
            }

            switch (Exc)
            {
                case ExcState.Flee:
                    if (MoveAlongPath(_excPath, ref _excPosMutable, C4Config.ExcSpeed, dt, ref _excYaw, out bool fleeDone) && fleeDone)
                    {
                        Exc = ExcState.Search;
                        _searchTimer = 0.5f;
                    }
                    break;

                case ExcState.Search:
                    _searchTimer -= dt;
                    if (_searchTimer > 0f) break;
                    _jobCell = FindRubbleCell();
                    if (_jobCell < 0)
                    {
                        _searchTimer = 1.0f;
                        bool farFromSafe = Vector3.Distance(ExcPos, C4Config.SafeZonePos) > 6f;
                        if (farFromSafe && !_waitingAtSafe)
                        {
                            _waitingAtSafe = true;
                            BuildExcPath(new Vector2(C4Config.SafeZonePos.x, C4Config.SafeZonePos.z));
                            Exc = ExcState.Flee;
                        }
                        break;
                    }
                    _waitingAtSafe = false;
                    BuildExcPath(new Vector2(C4Config.G2WX(_jobCell % C4Config.VN), C4Config.G2WZ(_jobCell / C4Config.VN)));
                    _stuckAnchor = ExcPos;
                    _stuckTimer = 0f;
                    Exc = ExcState.MoveRubble;
                    break;

                case ExcState.MoveRubble:
                    MoveAlongPath(_excPath, ref _excPosMutable, C4Config.ExcSpeed, dt, ref _excYaw, out bool digArrived);
                    if (_jobCell >= 0)
                    {
                        float wx = C4Config.G2WX(_jobCell % C4Config.VN);
                        float wz = C4Config.G2WZ(_jobCell / C4Config.VN);
                        float d = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(wx, wz));
                        if (d <= C4Config.ArmReach - 1.2f || digArrived)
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
                        float got = Terrain.RemoveRubbleAt(wx, wz, 3.6f, Mathf.Min(room, C4Config.DigVolPerScoop));
                        if (got > 0.05f)
                        {
                            BucketVol += got;
                            Telemetry?.Log(string.Format(
                                "EXC_SCOOP sim_t={0:F1} cell=({1:F1},{2:F1}) got={3:F1} bucket={4:F1}",
                                SimTime, wx, wz, got, BucketVol));
                        }
                        else
                        {
                            SkipCell(_jobCell, "EMPTY");
                            _jobCell = -1;
                        }
                    }
                    if (BucketVol >= C4Config.BucketVolMax * 0.85f || _jobCell < 0)
                    {
                        BuildExcPath(new Vector2(C4Config.ScaleDumpPos.x, C4Config.ScaleDumpPos.z));
                        _stuckAnchor = ExcPos;
                        _stuckTimer = 0f;
                        Exc = ExcState.MoveScale;
                    }
                    else
                    {
                        _searchTimer = 0.1f;
                        Exc = ExcState.Search;
                    }
                    break;

                case ExcState.MoveScale:
                    MoveAlongPath(_excPath, ref _excPosMutable, C4Config.ExcSpeed, dt, ref _excYaw, out bool scaleArrived);
                    if (scaleArrived || Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z),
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
                    if (BucketVol > 0.05f)
                    {
                        WeighedVol += BucketVol;
                        Telemetry?.Log(string.Format(
                            "SCALE_DUMP sim_t={0:F1} bucket={1:F1} weighed={2:F1} tons={3:F1} cons={4:F2}%",
                            SimTime, BucketVol, WeighedVol, WeighedTons, ConservationPct));
                        BucketVol = 0f;
                    }
                    _jobCell = -1;
                    Exc = ExcState.Search;
                    _searchTimer = 0.3f;
                    break;
            }

            // 炮塔朝作业方向/倾倒地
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

        Vector3 _excPosMutable;

        void Watchdog(float dt)
        {
            _stuckTimer += dt;
            if (_stuckTimer < 1.2f) return;
            float moved = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(_stuckAnchor.x, _stuckAnchor.z));
            if (moved < 2.5f)
            {
                _watchdogHits++;
                if (_jobCell >= 0) SkipCell(_jobCell, "WATCHDOG");
                _jobCell = -1;
                Exc = ExcState.Search;
                _searchTimer = 0.2f;
                Telemetry?.Log(string.Format(
                    "EXC_WATCHDOG t={0:F1} moved={1:F2} pos=({2:F1},{3:F1}) hits={4}",
                    SimTime, moved, ExcPos.x, ExcPos.z, _watchdogHits));
            }
            _stuckTimer = 0f;
            _stuckAnchor = ExcPos;
        }

        void SkipCell(int cell, string reason)
        {
            _skipUntil[cell] = SimTime + 8f;
            Telemetry?.Log(string.Format("EXC_SKIP cell={0} until={1:F1} reason={2}",
                cell, SimTime + 8f, reason));
        }

        int FindRubbleCell()
        {
            float bestScore = 0f;
            int best = -1;
            for (int i = 0; i < Terrain.RubbleH.Length; i++)
            {
                float h = Terrain.RubbleH[i];
                if (h < 0.25f) continue;
                if (_skipUntil.TryGetValue(i, out float until) && SimTime < until) continue;
                int x = i % C4Config.VN, z = i / C4Config.VN;
                float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                float d = Vector2.Distance(new Vector2(ExcPos.x, ExcPos.z), new Vector2(wx, wz));
                float score = h * 4f - d * 0.06f;
                if (score > bestScore) { bestScore = score; best = i; }
            }
            return best;
        }

        void BuildExcPath(Vector2 target)
        {
            _excPath.Clear();
            bool targetInTunnel = IsInTunnel(target.x, target.y);
            bool selfInTunnel = IsInTunnel(ExcPos.x, ExcPos.z);
            if (targetInTunnel && !selfInTunnel)
                _excPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
            else if (!targetInTunnel && selfInTunnel)
                _excPath.Add(new Vector2(C4Config.MtnCx, C4Config.TunnelZ0 + 5f));
            _excPath.Add(target);
        }

        static string BomberLabelOf(BomberState s)
        {
            switch (s)
            {
                case BomberState.Idle: return "待命";
                case BomberState.WalkTarget: return "前往埋药点";
                case BomberState.Plant: return "蹲下安放C4";
                case BomberState.Retreat: return "撤至安全区";
                case BomberState.Countdown: return "起爆倒计时";
                default: return s.ToString();
            }
        }

        static string ExcLabelOf(ExcState s)
        {
            switch (s)
            {
                case ExcState.Search: return "寻找碎石";
                case ExcState.MoveRubble: return "驶向砂石堆";
                case ExcState.Digging: return "铲挖砂石";
                case ExcState.MoveScale: return "运往天平";
                case ExcState.Dumping: return "倾倒称重";
                case ExcState.Flee: return "爆破避险";
                default: return s.ToString();
            }
        }
    }

    /// <summary>结构化遥测日志：逐行追加并 flush，便于随交付包一起提供。</summary>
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
