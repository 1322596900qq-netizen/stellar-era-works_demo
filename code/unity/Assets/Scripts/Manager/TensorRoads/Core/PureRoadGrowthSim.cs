using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 simulation/road_growth.js：
    /// 纯道路双时代「真·按月波前增量生长」模拟器（中世纪古城 + 现代15km多中心 + 无缝双时代转型 + 成熟期持续稀疏外扩 + 灾后重建）。
    /// </summary>
    public sealed class PureRoadGrowthSim : IHighwaySimContext
    {
        public readonly TensorField field;
        public readonly StreamlineRoadGenerator gen;

        RoadParams _lastParams = new RoadParams(175f, 92f, 50f);
        Func<float> _rng;
        int _runSeq;
        uint _runNonce;

        public bool isMedieval;
        public int year = 1;
        public int month = 1;
        public int totalMonths = 1;
        float _dayAccum;
        public float treasury = 90f;
        public float monthlyIncome = 24f;
        public float builtR = 0.06f;
        public float horizonR = 0.09f;

        public List<CorridorTarget> activeCorridors = new List<CorridorTarget>();
        public List<PlannedSegment> plannedSegments = new List<PlannedSegment>();
        // v9.12 轻量活跃待建列表 + O(1) 增量统计 + 增量渲染推送缓冲 + 59x59 增量道路密度网格
        public List<PlannedSegment> activePlannedSegments = new List<PlannedSegment>(2048);
        public readonly HashSet<int> builtRoadIds = new HashSet<int>();
        public readonly List<PlannedSegment> newlyBuiltSegs = new List<PlannedSegment>(256);
        public bool builtCacheDirty = true;
        public int cacheEpoch = 1;
        public int budgetClamps;
        int _builtSegCount;
        float _maxBuiltR = 140f;
        int _hwPlanNextTryMonth;
        int _nextSubcenterTryMonth;
        int _corridorsVersion = 1;

        const float IncGridCell = 220f;
        const float IncGridHalf = 6380f;
        const int IncGridDim = 59; // FloorToInt((6380*2)/220) + 1 = 59
        readonly float[] _incRoadCount = new float[IncGridDim * IncGridDim];
        readonly float[] _incMajorCount = new float[IncGridDim * IncGridDim];
        readonly List<StreamlineRoadGenerator.HorizonTip> _matureTipsScratch = new List<StreamlineRoadGenerator.HorizonTip>(8);

        public List<RoadLine> timedRoads = new List<RoadLine>();
        public List<HighwayNetwork.HighwayEdge> timedHighways = new List<HighwayNetwork.HighwayEdge>();
        public List<HighwayNetwork.HighwayNode> timedInterchanges = new List<HighwayNetwork.HighwayNode>();
        public List<HighwayNetwork.ServiceIC> timedServiceICs = new List<HighwayNetwork.ServiceIC>();
        public List<HighwayNetwork.PlannedHighwayCorridor> plannedHighways = new List<HighwayNetwork.PlannedHighwayCorridor>();

        public List<TradeRoad> tradeRoads = new List<TradeRoad>();
        public List<RoadLine> playerRoads = new List<RoadLine>();
        public ReplanBox lastReplanBox;
        public List<FarmlandLane> farmlandLanes = new List<FarmlandLane>();
        public bool farmlandLanesPlanned;
        public List<ArchivedRoad> upgradedTradeRoads = new List<ArchivedRoad>();
        public MedievalWall medievalWall;
        public List<MedievalGate> medievalGates = new List<MedievalGate>();
        public List<ArchivedRoad> medievalRoadsArchive = new List<ArchivedRoad>();
        public List<ArchivedRoad> ringBoulevardRoads = new List<ArchivedRoad>();

        public bool isEraEvolution;
        public string eraPhase = "medieval";
        public int eraModernStartMonth;
        public float historicCoreRadius;
        public float historicQuarterAngle;
        public int coreUpgradePct;
        public List<SubcenterInfo> subcenters = new List<SubcenterInfo>();
        public List<int> corridorOrder = new List<int>();

        readonly HashSet<int> _trackedRoadIds = new HashSet<int>();
        public readonly HashSet<int> activatedHubIndices = new HashSet<int> { 0 };
        readonly HashSet<int> _unlockedTradeHubIdx = new HashSet<int>();
        bool _farmRoadsBuilt;
        int _lastHwDoneMonth;
        int _matureSpawnedCount;

        public readonly UnifiedRoadGraph roadGraph = new UnifiedRoadGraph();
        public readonly EraTimelineManager timeline = new EraTimelineManager();
        public readonly BlueprintSectorScheduler scheduler;
        public readonly ReconstructionManager recon = new ReconstructionManager();

        public bool fastOneShot;
        public int activeBuildingStreets;
        bool _graphDirty = true;

        public sealed class SimPerfBreakdown
        {
            public bool enabled;
            public double subcenterMs, hwAdvanceMs, hwPlannerMs, commitModernMs, expandHorizonMs, matureOuterMs, updateParksMs, updateStatsMs, reconMs, timelineMs;
            public int subcenterCalls, hwAdvanceCalls, hwPlannerCalls, commitModernCalls, expandHorizonCalls, matureOuterCalls, updateParksCalls, updateStatsCalls;
            public double subcenterMax, hwAdvanceMax, hwPlannerMax, commitModernMax, expandHorizonMax, matureOuterMax, updateParksMax, updateStatsMax;

            public void Reset()
            {
                subcenterMs = hwAdvanceMs = hwPlannerMs = commitModernMs = expandHorizonMs = matureOuterMs = updateParksMs = updateStatsMs = reconMs = timelineMs = 0;
                subcenterCalls = hwAdvanceCalls = hwPlannerCalls = commitModernCalls = expandHorizonCalls = matureOuterCalls = updateParksCalls = updateStatsCalls = 0;
                subcenterMax = hwAdvanceMax = hwPlannerMax = commitModernMax = expandHorizonMax = matureOuterMax = updateParksMax = updateStatsMax = 0;
            }
        }

        public readonly SimPerfBreakdown perf = new SimPerfBreakdown();

        public SimStats stats = new SimStats();

        // IHighwaySimContext
        public TensorField Field => field;
        public bool IsMedieval => isMedieval;
        public bool IsEraEvolution => isEraEvolution;
        public float HistoricCoreRadius => historicCoreRadius;
        public MedievalWall MedievalWall => medievalWall;
        public List<SubcenterInfo> Subcenters => subcenters;
        public List<RoadLine> TimedRoads => timedRoads;
        public HashSet<int> ActivatedHubIndices => activatedHubIndices;
        public float[] IncRoadCount => _incRoadCount;
        public float[] IncMajorCount => _incMajorCount;
        int IHighwaySimContext.IncGridDim => IncGridDim;

        public PureRoadGrowthSim(TensorField field, StreamlineRoadGenerator gen)
        {
            this.field = field;
            this.gen = gen;
            _rng = TensorNoise.Mulberry32(2026);
            scheduler = new BlueprintSectorScheduler(field);
            if (field != null) field.recon = recon;
        }

        public void MarkGraphDirty() => _graphDirty = true;

        public void MarkDirtyAndUpdateStats()
        {
            _graphDirty = true;
            UpdateStats();
        }

        public void RebuildFromTensorField(RoadParams p = null)
        {
            if (p != null) _lastParams = p.Clone();
            _graphDirty = true;

            _runSeq++;
            uint ticks = unchecked((uint)(DateTime.UtcNow.Ticks & 0x0fffffffL));
            uint randBits = unchecked((uint)UnityEngine.Random.Range(1, int.MaxValue));
            _runNonce = unchecked(ticks ^ randBits ^ (uint)(_runSeq * 2654435761L));
            if (!field.randConfig.AnyEnabled())
            {
                _runNonce = 0u;
                _rng = TensorNoise.Mulberry32(field.seed + 77);
            }
            else
            {
                _rng = TensorNoise.Mulberry32(unchecked((uint)(field.seed + 77) ^ _runNonce));
            }

            field.InitRunStochasticity(_runNonce);
            gen.SetRunNonce(_runNonce);
            scheduler.SetRunNonce(_runNonce);

            field.cityScale = 1.0f;
            isEraEvolution = field.isEraEvolution;
            if (isEraEvolution)
            {
                field.isMedieval = true;
                if (field.hubs.Count > 0) field.hubs[0].radius = 760f;
                field.noiseAmount = field.eraInitNoise;
                if (field.eraBaseElementCount > 0 && field.basisFields.Count > field.eraBaseElementCount)
                    field.basisFields.RemoveRange(field.eraBaseElementCount, field.basisFields.Count - field.eraBaseElementCount);
                field.highwayNet.Clear();
                field.interchanges.Clear();
            }

            isMedieval = field.isMedieval;
            eraPhase = isMedieval ? "medieval" : "modern";

            year = 1;
            month = 1;
            totalMonths = 1;
            _dayAccum = 0f;
            _lastHwDoneMonth = 0;
            _hwPlanNextTryMonth = 0;
            _nextSubcenterTryMonth = 0;
            _matureSpawnedCount = 0;
            budgetClamps = 0;

            activeCorridors.Clear();
            plannedSegments.Clear();
            activePlannedSegments.Clear();
            builtRoadIds.Clear();
            newlyBuiltSegs.Clear();
            _builtSegCount = 0;
            _maxBuiltR = 140f;
            builtCacheDirty = true;
            cacheEpoch++;
            Array.Clear(_incRoadCount, 0, _incRoadCount.Length);
            Array.Clear(_incMajorCount, 0, _incMajorCount.Length);
            timedRoads.Clear();
            timedHighways.Clear();
            timedInterchanges.Clear();
            timedServiceICs.Clear();
            plannedHighways.Clear();
            tradeRoads.Clear();
            playerRoads.Clear();
            lastReplanBox = null;
            farmlandLanes.Clear();
            farmlandLanesPlanned = false;
            upgradedTradeRoads.Clear();
            medievalWall = null;
            medievalGates.Clear();
            medievalRoadsArchive.Clear();
            ringBoulevardRoads.Clear();
            eraModernStartMonth = 0;
            historicCoreRadius = 0f;
            historicQuarterAngle = 0f;
            coreUpgradePct = 0;
            subcenters.Clear();
            field.subcentersRef = subcenters;
            corridorOrder.Clear();
            field.medievalWallRef = null;
            field.medievalTradeRoadsRef = tradeRoads;

            _trackedRoadIds.Clear();
            activatedHubIndices.Clear();
            activatedHubIndices.Add(0);
            _unlockedTradeHubIdx.Clear();
            _farmRoadsBuilt = false;

            if (field.playerPlan != null)
            {
                for (int i = 0; i < field.playerPlan.roads.Count; i++)
                    field.playerPlan.roads[i].hRegistered = false;
            }

            string tlMode = isEraEvolution ? "era_evolution" : (isMedieval ? "medieval" : "modern");
            timeline.Reset(tlMode);
            scheduler.Reset();
            recon.Clear();

            if (isMedieval) InitMedievalOnline(_lastParams);
            else InitModernOnline(_lastParams);
        }

        public void ResetTime() => RebuildFromTensorField(_lastParams);

        public void MarkSegmentBuilt(PlannedSegment s)
        {
            if (s == null || s.state == "built") return;
            s.state = "built";
            s.a.birthT = 0f; s.b.birthT = 0f;
            s.a.state = "built"; s.b.state = "built";
            _builtSegCount++;
            if (s.road != null) builtRoadIds.Add(s.road.id);
            Vec2 mhD = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            float d = Vec2.Hypot(s.b.x - mhD.x, s.b.y - mhD.y);
            if (d > _maxBuiltR) _maxBuiltR = d;
            newlyBuiltSegs.Add(s);

            // v9.12 O(1) 增量维护 59×59 道路密度网格
            int gx = Mathf.Clamp(Mathf.FloorToInt((s.b.x + IncGridHalf) / IncGridCell), 0, IncGridDim - 1);
            int gy = Mathf.Clamp(Mathf.FloorToInt((s.b.y + IncGridHalf) / IncGridCell), 0, IncGridDim - 1);
            int idx = gy * IncGridDim + gx;
            float w = s.tier == "major" ? 1.5f : (s.tier == "arterial" ? 1.0f : 0.7f);
            _incRoadCount[idx] += w;
            if (s.tier == "major") _incMajorCount[idx] += 1f;
        }

        public void RecountBuiltStats()
        {
            int built = 0;
            float maxR = 140f;
            activePlannedSegments.Clear();
            builtRoadIds.Clear();
            newlyBuiltSegs.Clear();
            Array.Clear(_incRoadCount, 0, _incRoadCount.Length);
            Array.Clear(_incMajorCount, 0, _incMajorCount.Length);
            Vec2 mhD = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);

            for (int i = 0; i < plannedSegments.Count; i++)
            {
                var s = plannedSegments[i];
                if (s.a.pruned || s.b.pruned) { s.state = "cancelled"; continue; }
                if (s.state == "built")
                {
                    built++;
                    if (s.road != null) builtRoadIds.Add(s.road.id);
                    float d = Vec2.Hypot(s.b.x - mhD.x, s.b.y - mhD.y);
                    if (d > maxR) maxR = d;
                    int gx = Mathf.Clamp(Mathf.FloorToInt((s.b.x + IncGridHalf) / IncGridCell), 0, IncGridDim - 1);
                    int gy = Mathf.Clamp(Mathf.FloorToInt((s.b.y + IncGridHalf) / IncGridCell), 0, IncGridDim - 1);
                    int idx = gy * IncGridDim + gx;
                    _incRoadCount[idx] += (s.tier == "major" ? 1.5f : (s.tier == "arterial" ? 1.0f : 0.7f));
                    if (s.tier == "major") _incMajorCount[idx] += 1f;
                }
                else if (s.state == "planned")
                {
                    s.cachedWaveVer = -1;
                    activePlannedSegments.Add(s);
                }
            }
            _builtSegCount = built;
            _maxBuiltR = maxR;
            builtCacheDirty = true;
            cacheEpoch++;
            _hwPlanNextTryMonth = totalMonths;
        }

        public void IngestPlanned(List<PlannedSegment> segs)
        {
            if (segs == null) return;
            for (int i = 0; i < segs.Count; i++)
            {
                var s = segs[i];
                if (s.plannedMonth == 0) s.plannedMonth = totalMonths;
                plannedSegments.Add(s);
                if (s.state == "planned") activePlannedSegments.Add(s);
                if (_trackedRoadIds.Add(s.road.id))
                    timedRoads.Add(s.road);
            }
        }

        public int OnPlayerPlanChanged()
        {
            int cancelled = 0;
            for (int i = activePlannedSegments.Count - 1; i >= 0; i--)
            {
                var s = activePlannedSegments[i];
                if (s.a.pruned || s.b.pruned)
                {
                    s.state = "cancelled";
                    int last = activePlannedSegments.Count - 1; activePlannedSegments[i] = activePlannedSegments[last]; activePlannedSegments.RemoveAt(last);
                    continue;
                }
                if (s.state != "planned")
                {
                    int last = activePlannedSegments.Count - 1; activePlannedSegments[i] = activePlannedSegments[last]; activePlannedSegments.RemoveAt(last);
                    continue;
                }
                float mx = (s.a.x + s.b.x) * 0.5f, my = (s.a.y + s.b.y) * 0.5f;
                if (field.InPlayerZone(mx, my, 4f) || field.InPlayerZone(s.b.x, s.b.y, 4f))
                {
                    s.state = "cancelled";
                    int last = activePlannedSegments.Count - 1; activePlannedSegments[i] = activePlannedSegments[last]; activePlannedSegments.RemoveAt(last);
                    cancelled++;
                }
            }
            int hwC = field.highwayNet.OnPlayerZoneChanged(this);
            if (hwC > 0) SyncHighwaysFromNet();

            gen.InjectPlayerPortalsHorizon();
            IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
            _graphDirty = true;
            UpdateStats();
            return cancelled;
        }

        public void StepDays(float days, float maxMs = 6f)
        {
            _dayAccum += days;
            long t0 = maxMs > 0f ? System.Diagnostics.Stopwatch.GetTimestamp() : 0L;
            int guard = 0;
            while (_dayAccum >= 30f && guard < 40)
            {
                _dayAccum -= 30f;
                StepMonth();
                guard++;
                if (maxMs > 0f && ElapsedMs(t0) >= maxMs)
                {
                    if (_dayAccum > 29.9f) _dayAccum = 29.9f;
                    budgetClamps++;
                    break;
                }
            }
        }

        public void StepMonths(int count)
        {
            int n = Mathf.Clamp(count, 1, 120);
            for (int i = 0; i < n; i++) StepMonth();
        }

        public void StepMonth()
        {
            totalMonths++;
            month++;
            if (month > 12) { month = 1; year++; }
            _graphDirty = true;

            if (isMedieval)
            {
                StepMedievalMonth();
            }
            else
            {
                StepModernMonth();
                if (isEraEvolution) StepCoreModernization();
            }
            recon.Tick(this);
            timeline.Tick(this);
            long tSt = perf.enabled ? System.Diagnostics.Stopwatch.GetTimestamp() : 0L;
            UpdateStats();
            if (perf.enabled) { double d = ElapsedMs(tSt); perf.updateStatsMs += d; perf.updateStatsCalls++; if (d > perf.updateStatsMax) perf.updateStatsMax = d; }
        }

        public bool IsCurrentStageBlueprintsDone() => scheduler == null || scheduler.IsCurrentBatchComplete();

        public BlueprintSectorScheduler.ReplanResult AddPlayerRoads(List<RoadLine> newRoads)
        {
            if (newRoads == null || newRoads.Count == 0) return default;
            for (int i = 0; i < newRoads.Count; i++) playerRoads.Add(newRoads[i]);
            var res = scheduler.ReplanAfterPlayerRoadEdit(this, newRoads);
            _graphDirty = true;
            UpdateStats();
            return res;
        }

        public void ClearPlayerRoads()
        {
            playerRoads.Clear();
            lastReplanBox = null;
            _graphDirty = true;
            UpdateStats();
        }

        public void RunOneShotFullMap()
        {
            RebuildFromTensorField(_lastParams);
            fastOneShot = true;
            int transM = field.eraParams.eraTransitionMonth;
            int steps = isEraEvolution ? (transM + 175) : (isMedieval ? 56 : 145);
            for (int i = 0; i < steps; i++) StepMonth();
            fastOneShot = false;
        }

        /* ===================== 1. 中世纪古城纯路网真增量引擎 ===================== */
        void InitMedievalOnline(RoadParams p)
        {
            treasury = 60f;
            monthlyIncome = 18f;
            builtR = 0.22f;
            horizonR = 0.27f;

            corridorOrder.Clear();
            for (int i = 1; i < field.hubs.Count; i++)
            {
                if (field.hubs[i].era == "modern_far") continue;
                corridorOrder.Add(i);
            }
            if (field.randConfig.townOrder) ShuffleInts(corridorOrder);

            if (corridorOrder.Count > 0)
            {
                var h1 = field.hubs[corridorOrder[0]];
                activeCorridors.Add(new CorridorTarget { x = h1.x, y = h1.y, weight = 0.88f, hubIdx = corridorOrder[0], activatedHub = false });
            }
            if (corridorOrder.Count > 1)
            {
                var h2 = field.hubs[corridorOrder[1]];
                activeCorridors.Add(new CorridorTarget { x = h2.x, y = h2.y, weight = 0.45f, hubIdx = corridorOrder[1], activatedHub = false });
            }

            gen.InitHorizonOnline(p ?? new RoadParams(96f, 54f, 28f));
            IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
            CommitMedievalSegments();
            UpdateStats();
        }

        void ShuffleInts(List<int> list)
        {
            for (int i = list.Count - 1; i > 0; i--)
            {
                int j = Mathf.Min(i, Mathf.FloorToInt(_rng() * (i + 1)));
                int tmp = list[i]; list[i] = list[j]; list[j] = tmp;
            }
        }

        void CommitMedievalSegments()
        {
            var mw = field.medievalWallRef;
            Vec2 mhC = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            int curWaveVer = (_corridorsVersion * 1009) ^ (field.FieldVersion * 37) ^ (activeCorridors.Count << 12) ^ 0x4D4544;
            var res = scheduler.StepBuildStreets(this, true, (s, mx, my) =>
            {
                float ws;
                if (s.cachedWaveVer == curWaveVer) ws = s.cachedWaveScore;
                else
                {
                    ws = gen.GetWaveScore(mx, my, s.tier, activeCorridors);
                    s.cachedWaveScore = ws;
                    s.cachedWaveVer = curWaveVer;
                }
                if (timeline.IsAt("T01") && s.tier == "minor") return 0;
                bool nearActVillage = false;
                foreach (int hIdx in _unlockedTradeHubIdx)
                {
                    if (hIdx >= 0 && hIdx < field.hubs.Count && Vec2.Hypot(mx - field.hubs[hIdx].x, my - field.hubs[hIdx].y) < 290f)
                    {
                        nearActVillage = true; break;
                    }
                }
                if (!nearActVillage && ws > builtR) return 0;

                float dCore = Vec2.Hypot(mx - mhC.x, my - mhC.y);
                if (dCore > 240f && s.tier != "major" && !s.hitCross)
                {
                    if (gen.HasCrossRoadNear(mx, my, s.road.id, 72f)) s.hitCross = true;
                    else return 0;
                }

                if (mw != null && mw.innerPoly != null && mw.outerPoly != null)
                {
                    bool aIn = TensorPolyClip.PointInConvexPoly(s.a.x, s.a.y, mw.innerPoly);
                    bool bIn = TensorPolyClip.PointInConvexPoly(s.b.x, s.b.y, mw.innerPoly);
                    bool aOut = TensorPolyClip.PointInConvexPoly(s.a.x, s.a.y, mw.outerPoly);
                    bool bOut = TensorPolyClip.PointInConvexPoly(s.b.x, s.b.y, mw.outerPoly);
                    if (aIn != bIn || (!aIn && aOut) || (!bIn && bOut)) return -1;
                    if (!aIn)
                    {
                        float dOuterHub = 1e9f;
                        for (int hi = 1; hi < field.hubs.Count; hi++)
                        {
                            float dh = Vec2.Hypot(mx - field.hubs[hi].x, my - field.hubs[hi].y);
                            if (dh < dOuterHub) dOuterHub = dh;
                        }
                        bool nearGateSuburb = false;
                        for (int gi = 0; gi < medievalGates.Count; gi++)
                        {
                            var g = medievalGates[gi];
                            if (Vec2.Hypot(mx - (g.x + g.nx * 90f), my - (g.y + g.ny * 90f)) < 175f) { nearGateSuburb = true; break; }
                        }
                        float angSk = Mathf.Atan2(my, mx);
                        float skLim = 475f * (1f + 0.20f * Mathf.Sin(angSk * 2f + field.seed * 0.73f) + 0.13f * Mathf.Cos(angSk * 3f - field.seed * 0.41f));
                        bool inOuterSkirt = dCore < skLim && s.tier == "major";
                        if (dOuterHub > 250f && !nearGateSuburb && !inOuterSkirt) return -1;
                    }
                }
                return 1;
            });
            activeBuildingStreets = res.builtStreets;
        }

        bool IsMedievalTerrainBlocked(float x, float y, float pad = 22f)
        {
            return field.terrain != null && field.terrain.IsRoadBlocked(x, y, pad);
        }

        List<RoadPoint> FindDryMedievalPath(float ax, float ay, float bx, float by)
        {
            float cx = (ax + bx) * 0.5f, cy = (ay + by) * 0.5f;
            const float step = 55f;
            const float half = 2400f;
            int dim = Mathf.FloorToInt((half * 2f) / step) + 1;
            int ToGX(float v) => Mathf.Clamp(Mathf.RoundToInt((v - cx + half) / step), 1, dim - 2);
            int ToGY(float v) => Mathf.Clamp(Mathf.RoundToInt((v - cy + half) / step), 1, dim - 2);
            float ToWX(int g) => cx + g * step - half;
            float ToWY(int g) => cy + g * step - half;

            int sx = ToGX(ax), sy = ToGY(ay), ex = ToGX(bx), ey = ToGY(by);
            int sIdx = sy * dim + sx, eIdx = ey * dim + ex;
            int[] prev = new int[dim * dim];
            for (int i = 0; i < prev.Length; i++) prev[i] = -1;
            int[] q = new int[dim * dim];
            int h = 0, t = 0;
            q[t++] = sIdx; prev[sIdx] = sIdx;
            bool found = false;
            int[] dirs = { 1, -1, dim, -dim, dim + 1, dim - 1, -dim + 1, -dim - 1 };
            while (h < t)
            {
                int u = q[h++];
                if (u == eIdx) { found = true; break; }
                int ux = u % dim, uy = u / dim;
                for (int di = 0; di < 8; di++)
                {
                    int v = u + dirs[di];
                    int vx = v % dim, vy = v / dim;
                    if (vx < 1 || vx >= dim - 1 || vy < 1 || vy >= dim - 1) continue;
                    if (Mathf.Abs(vx - ux) > 1 || Mathf.Abs(vy - uy) > 1) continue;
                    if (prev[v] != -1) continue;
                    if (v != eIdx && (IsMedievalTerrainBlocked(ToWX(vx), ToWY(vy), 26f) ||
                                      IsMedievalTerrainBlocked((ToWX(ux) + ToWX(vx)) * 0.5f, (ToWY(uy) + ToWY(vy)) * 0.5f, 22f)))
                        continue;
                    prev[v] = u;
                    q[t++] = v;
                }
            }
            if (!found) return null;
            var raw = new List<RoadPoint>();
            int cur = eIdx;
            while (cur != sIdx && raw.Count < 300)
            {
                raw.Add(new RoadPoint(ToWX(cur % dim), ToWY(cur / dim), 0f, "built"));
                cur = prev[cur];
            }
            raw.Add(new RoadPoint(ax, ay, 0f, "built"));
            raw.Reverse();
            for (int i = 1; i < raw.Count - 1; i++)
            {
                float nx = (raw[i - 1].x + raw[i].x * 2f + raw[i + 1].x) * 0.25f;
                float ny = (raw[i - 1].y + raw[i].y * 2f + raw[i + 1].y) * 0.25f;
                if (!IsMedievalTerrainBlocked(nx, ny, 18f)) { raw[i].x = nx; raw[i].y = ny; }
            }
            return raw;
        }

        void UnlockEarlyMedievalTradeRoad(int hubIdx)
        {
            if (_unlockedTradeHubIdx.Contains(hubIdx)) return;
            if (hubIdx < 0 || hubIdx >= field.hubs.Count) return;
            var oh = field.hubs[hubIdx];
            _unlockedTradeHubIdx.Add(hubIdx);

            Vec2 mh = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            float dirLen = Vec2.Hypot(oh.x - mh.x, oh.y - mh.y); if (dirLen < 1e-4f) dirLen = 1f;
            float ux = (oh.x - mh.x) / dirLen, uy = (oh.y - mh.y) / dirLen;
            float startX = mh.x + ux * 95f, startY = mh.y + uy * 95f;
            float endX = oh.x + ux * 75f, endY = oh.y + uy * 75f;
            var pts = new List<RoadPoint>(19);
            float dx = endX - startX, dy = endY - startY;
            float len = Vec2.Hypot(dx, dy); if (len < 1e-4f) len = 1f;
            float px = -dy / len, py = dx / len;
            for (int s = 0; s <= 18; s++)
            {
                float f = s / 18f;
                float bend = Mathf.Sin(f * Mathf.PI) * 34f * (hubIdx % 2 == 0 ? 1f : -1f);
                pts.Add(new RoadPoint(startX + dx * f + px * bend, startY + dy * f + py * bend, 0f, "built"));
            }

            var finalPts = pts;
            var tmT = field.terrain;
            if (tmT != null && ((tmT.bayField != null && tmT.bayField.active) || tmT.features.Count > 0))
            {
                bool hitWater = false;
                for (int k = 0; k < pts.Count - 1 && !hitWater; k++)
                {
                    for (int sub = 0; sub <= 4; sub++)
                    {
                        float f = sub / 4f;
                        if (IsMedievalTerrainBlocked(pts[k].x + (pts[k + 1].x - pts[k].x) * f, pts[k].y + (pts[k + 1].y - pts[k].y) * f, 22f))
                        {
                            hitWater = true; break;
                        }
                    }
                }
                if (hitWater)
                {
                    var dryPath = FindDryMedievalPath(mh.x, mh.y, oh.x, oh.y);
                    if (dryPath == null || dryPath.Count < 2) return;
                    finalPts = dryPath;
                }
            }

            tradeRoads.Add(new TradeRoad
            {
                birthT = 0f, pts = finalPts, hubIdx = hubIdx, kind = "resource",
                state = "planned", plannedMonth = totalMonths, builtIdx = 0, villageActivated = false,
            });
            field.medievalTradeRoadsRef = tradeRoads;
        }

        void BuildMedievalFarmAccessRoads()
        {
            if (_farmRoadsBuilt) return;
            _farmRoadsBuilt = true;
            Vec2 mhF0 = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            var hubAngles = new List<float>();
            for (int i = 1; i < field.hubs.Count; i++)
                hubAngles.Add(Mathf.Atan2(field.hubs[i].y - mhF0.y, field.hubs[i].x - mhF0.x));
            hubAngles.Sort();

            var gaps = new List<(float mid, float span)>();
            for (int i = 0; i < hubAngles.Count; i++)
            {
                float a1 = hubAngles[i];
                float a2 = i + 1 < hubAngles.Count ? hubAngles[i + 1] : hubAngles[0] + Mathf.PI * 2f;
                gaps.Add((a1 + (a2 - a1) * 0.5f, a2 - a1));
            }
            gaps.Sort((a, b) => b.span.CompareTo(a.span));

            var tmF = field.terrain;
            bool isTerrain = tmF != null && ((tmF.bayField != null && tmF.bayField.active) || tmF.features.Count > 0);
            var farmAngles = new List<float>();
            int lim = Mathf.Min(gaps.Count, isTerrain ? 6 : 2);
            float minSpan = isTerrain ? 0.45f : 0.72f;
            for (int i = 0; i < lim; i++)
                if (gaps[i].span > minSpan) farmAngles.Add(gaps[i].mid);
            if (farmAngles.Count == 0) farmAngles.Add(-1.54f);

            int addedFarm = 0;
            for (int fi = 0; fi < farmAngles.Count; fi++)
            {
                if (isTerrain && addedFarm >= 2) break;
                float ang = farmAngles[fi];
                float ux = Mathf.Cos(ang), uy = Mathf.Sin(ang);
                float px = -uy, py = ux;
                var pts = new List<RoadPoint>(13);
                for (int s = 0; s <= 12; s++)
                {
                    float f = s / 12f;
                    float r = 110f + f * 640f;
                    float bend = Mathf.Sin(f * Mathf.PI) * 24f * (fi == 0 ? 1f : -1f);
                    float wx = mhF0.x + ux * r + px * bend, wy = mhF0.y + uy * r + py * bend;
                    if (isTerrain && IsMedievalTerrainBlocked(wx, wy, 24f)) break;
                    pts.Add(new RoadPoint(wx, wy, 0f, "built"));
                }
                if (isTerrain)
                {
                    if (pts.Count < 5) continue;
                    if (Vec2.Hypot(pts[pts.Count - 1].x - pts[0].x, pts[pts.Count - 1].y - pts[0].y) < 200f) continue;
                }
                tradeRoads.Add(new TradeRoad
                {
                    birthT = 0f, pts = pts, hubIdx = -1, kind = "farm",
                    state = "planned", plannedMonth = totalMonths, builtIdx = 0, villageActivated = true,
                });
                addedFarm++;
            }
            field.medievalTradeRoadsRef = tradeRoads;
        }

        void BuildDynamicNonCircularMedievalWall()
        {
            int sides = field.wallSidesCount > 0 ? field.wallSidesCount : 10;
            float wallAxis = field.wallAxisAngle;
            Vec2 mhW = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);

            float townMaxR = 320f;
            for (int i = 0; i < plannedSegments.Count; i++)
            {
                var s = plannedSegments[i];
                if (s.state != "built") continue;
                float d = Vec2.Hypot(s.b.x - mhW.x, s.b.y - mhW.y);
                if (d < 850f && d > townMaxR) townMaxR = d;
            }
            float maxCoreR = Mathf.Clamp(townMaxR * 0.62f, 220f, 440f);
            var sectorMinorPts = new List<float>[sides];
            var sectorAllPts = new List<float>[sides];
            for (int i = 0; i < sides; i++) { sectorMinorPts[i] = new List<float>(); sectorAllPts[i] = new List<float>(); }

            for (int i = 0; i < plannedSegments.Count; i++)
            {
                var s = plannedSegments[i];
                if (s.state != "built") continue;
                float d = Vec2.Hypot(s.b.x - mhW.x, s.b.y - mhW.y);
                if (d < 45f || d > maxCoreR) continue;
                float a = Mathf.Atan2(s.b.y - mhW.y, s.b.x - mhW.x);
                if (a < 0f) a += Mathf.PI * 2f;
                int idx = Mathf.FloorToInt((a / (Mathf.PI * 2f)) * sides) % sides;
                sectorAllPts[idx].Add(d);
                if (s.tier == "minor") sectorMinorPts[idx].Add(d);
            }

            float[] sectorR = new float[sides];
            for (int i = 0; i < sides; i++)
            {
                var arr = sectorMinorPts[i].Count >= 2 ? sectorMinorPts[i] : sectorAllPts[i];
                if (arr.Count > 0)
                {
                    arr.Sort();
                    sectorR[i] = arr[Mathf.Min(arr.Count - 1, Mathf.FloorToInt(arr.Count * 0.90f))];
                }
            }

            bool hasTerrain = field.terrain != null && ((field.terrain.bayField != null && field.terrain.bayField.active) || field.terrain.features.Count > 0);
            var wallVerts = new List<Vec2>(sides);
            for (int i = 0; i < sides; i++)
            {
                float prev = sectorR[(i + sides - 1) % sides];
                float cur = sectorR[i];
                float next = sectorR[(i + 1) % sides];
                float a = ((float)i / sides) * Mathf.PI * 2f + 0.14f;
                float neighborAvg = (prev + next) * 0.5f;
                float axisStretch = 1.0f + 0.20f * Mathf.Cos((a - wallAxis) * 2f) + 0.08f * Mathf.Sin((a + wallAxis) * 3f);
                float measured = cur > 40f ? Mathf.Max(cur * axisStretch, neighborAvg * 0.58f) : Mathf.Max(165f, neighborAvg * 0.78f * axisStretch);
                float r = Mathf.Clamp(measured + 18f + (_rng() - 0.5f) * 14f, 155f, maxCoreR * 1.18f);
                if (hasTerrain)
                {
                    while (r > 55f && IsMedievalTerrainBlocked(mhW.x + Mathf.Cos(a) * r, mhW.y + Mathf.Sin(a) * r, 28f))
                        r -= 14f;
                }
                wallVerts.Add(new Vec2(mhW.x + Mathf.Cos(a) * r, mhW.y + Mathf.Sin(a) * r));
            }

            // Monotone chain convex hull
            var sorted = new List<Vec2>(wallVerts);
            sorted.Sort((p, q) => Mathf.Approximately(p.x, q.x) ? p.y.CompareTo(q.y) : p.x.CompareTo(q.x));
            float Cross(Vec2 o, Vec2 a, Vec2 b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
            var lo = new List<Vec2>();
            var hi = new List<Vec2>();
            for (int i = 0; i < sorted.Count; i++)
            {
                while (lo.Count >= 2 && Cross(lo[lo.Count - 2], lo[lo.Count - 1], sorted[i]) <= 0f) lo.RemoveAt(lo.Count - 1);
                lo.Add(sorted[i]);
            }
            for (int i = sorted.Count - 1; i >= 0; i--)
            {
                while (hi.Count >= 2 && Cross(hi[hi.Count - 2], hi[hi.Count - 1], sorted[i]) <= 0f) hi.RemoveAt(hi.Count - 1);
                hi.Add(sorted[i]);
            }
            if (lo.Count > 0) lo.RemoveAt(lo.Count - 1);
            if (hi.Count > 0) hi.RemoveAt(hi.Count - 1);
            lo.AddRange(hi);
            if (lo.Count >= 6) wallVerts = lo;

            if (hasTerrain && wallVerts.Count >= 4)
            {
                for (int pass = 0; pass < 8; pass++)
                {
                    bool adjusted = false;
                    for (int ei = 0; ei < wallVerts.Count; ei++)
                    {
                        int ej = (ei + 1) % wallVerts.Count;
                        Vec2 va = wallVerts[ei], vb = wallVerts[ej];
                        bool edgeWet = false;
                        for (int s = 1; s <= 7; s++)
                        {
                            float t = s / 8f;
                            if (IsMedievalTerrainBlocked(va.x + (vb.x - va.x) * t, va.y + (vb.y - va.y) * t, 20f)) { edgeWet = true; break; }
                        }
                        if (edgeWet)
                        {
                            wallVerts[ei] = new Vec2(mhW.x + (va.x - mhW.x) * 0.90f, mhW.y + (va.y - mhW.y) * 0.90f);
                            wallVerts[ej] = new Vec2(mhW.x + (vb.x - mhW.x) * 0.90f, mhW.y + (vb.y - mhW.y) * 0.90f);
                            adjusted = true;
                        }
                    }
                    if (!adjusted) break;
                }
            }

            int wallSides = wallVerts.Count;
            float sumR = 0f;
            for (int i = 0; i < wallSides; i++) sumR += Vec2.Hypot(wallVerts[i].x - mhW.x, wallVerts[i].y - mhW.y);
            float avgRadius = sumR / Mathf.Max(1, wallSides);

            var usedEdges = new HashSet<int>();
            medievalGates.Clear();
            for (int ti = 0; ti < tradeRoads.Count; ti++)
            {
                var tr = tradeRoads[ti];
                int hitEdge = -1;
                Vec2 hitPt = default;
                for (int pi = 0; pi < tr.pts.Count - 1 && hitEdge < 0; pi++)
                {
                    for (int ei = 0; ei < wallSides; ei++)
                    {
                        if (usedEdges.Contains(ei)) continue;
                        var va = wallVerts[ei]; var vb = wallVerts[(ei + 1) % wallSides];
                        var res = TensorPolyClip.SegIntersect(tr.pts[pi].x, tr.pts[pi].y, tr.pts[pi + 1].x, tr.pts[pi + 1].y,
                            va.x, va.y, vb.x, vb.y, 0f, 1f, 0.08f, 0.92f);
                        if (res.hit) { hitEdge = ei; hitPt = new Vec2(res.x, res.y); break; }
                    }
                }
                if (hitEdge < 0 && tr.pts.Count > 0)
                {
                    var endPt = tr.pts[tr.pts.Count - 1];
                    float targetAng = Mathf.Atan2(endPt.y, endPt.x);
                    float bestDiff = 1e9f;
                    for (int ei = 0; ei < wallSides; ei++)
                    {
                        if (usedEdges.Contains(ei)) continue;
                        Vec2 a = wallVerts[ei], b = wallVerts[(ei + 1) % wallSides];
                        float mx = (a.x + b.x) * 0.5f, my = (a.y + b.y) * 0.5f;
                        float diff = Mathf.Abs(Mathf.Atan2(my, mx) - targetAng);
                        if (diff > Mathf.PI) diff = Mathf.PI * 2f - diff;
                        if (diff < bestDiff) { bestDiff = diff; hitEdge = ei; hitPt = new Vec2(mx, my); }
                    }
                }
                if (hitEdge >= 0)
                {
                    usedEdges.Add(hitEdge);
                    Vec2 a = wallVerts[hitEdge], b = wallVerts[(hitEdge + 1) % wallSides];
                    float len = Vec2.Dist(a, b); if (len < 1e-4f) len = 1f;
                    float tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
                    float nx = -ty, ny = tx;
                    if (nx * hitPt.x + ny * hitPt.y < 0f) { nx = -nx; ny = -ny; }
                    medievalGates.Add(new MedievalGate { edgeIdx = hitEdge, hubIdx = tr.hubIdx, x = hitPt.x, y = hitPt.y, tx = tx, ty = ty, nx = nx, ny = ny, gateWidth = 42f });
                }
            }

            var innerPoly = TensorPolyClip.InsetConvexPoly(wallVerts, 14f);
            var outerPoly = TensorPolyClip.InsetConvexPoly(wallVerts, -14f);
            medievalWall = new MedievalWall
            {
                birthT = 0f, verts = wallVerts, innerPoly = innerPoly, outerPoly = outerPoly,
                avgRadius = avgRadius, gates = medievalGates, builtSides = 1,
            };
            field.medievalWallRef = medievalWall;

            ClipMedievalRoadsByWall(innerPoly, outerPoly);
            for (int i = 0; i < medievalGates.Count; i++)
            {
                var g = medievalGates[i];
                float gx = g.x + g.nx * 88f, gy = g.y + g.ny * 88f;
                if (!IsMedievalTerrainBlocked(gx, gy, 20f))
                    gen.ActivateHubHorizon(gx, gy);
            }
        }

        void ClipMedievalRoadsByWall(List<Vec2> innerPoly, List<Vec2> outerPoly)
        {
            var newTimedRoads = new List<RoadLine>();
            for (int ri = 0; ri < timedRoads.Count; ri++)
            {
                var r = timedRoads[ri];
                if (r.pts == null || r.pts.Count < 2) continue;
                int curZone = 0;
                var curPts = new List<RoadPoint>();
                void Flush()
                {
                    if (curPts.Count >= 2)
                        newTimedRoads.Add(new RoadLine { id = gen.nextStreamId++, tier = r.tier, pts = curPts });
                    curPts = new List<RoadPoint>();
                }
                for (int pi = 0; pi < r.pts.Count; pi++)
                {
                    var p = r.pts[pi];
                    int z = TensorPolyClip.PointInConvexPoly(p.x, p.y, innerPoly) ? 1
                        : (!TensorPolyClip.PointInConvexPoly(p.x, p.y, outerPoly) ? 2 : 0);
                    if (z == 0) { Flush(); curZone = 0; }
                    else if (z != curZone) { Flush(); curZone = z; curPts.Add(p); }
                    else curPts.Add(p);
                }
                Flush();
            }
            timedRoads = newTimedRoads;

            for (int i = 0; i < plannedSegments.Count; i++)
            {
                var s = plannedSegments[i];
                if (s.state == "cancelled") continue;
                bool aIn = TensorPolyClip.PointInConvexPoly(s.a.x, s.a.y, innerPoly);
                bool bIn = TensorPolyClip.PointInConvexPoly(s.b.x, s.b.y, innerPoly);
                if (aIn && bIn) continue;
                if (!aIn && !bIn && !TensorPolyClip.PointInConvexPoly(s.a.x, s.a.y, outerPoly) && !TensorPolyClip.PointInConvexPoly(s.b.x, s.b.y, outerPoly))
                    continue;
                s.state = "cancelled";
            }
            RecountBuiltStats();
        }

        void AdvanceMedievalTradeRoads()
        {
            for (int i = 0; i < tradeRoads.Count; i++)
            {
                var tr = tradeRoads[i];
                if (tr.state == "built") continue;
                if (totalMonths - tr.plannedMonth < 1) continue;
                tr.builtIdx = Mathf.Min(tr.pts.Count - 1, tr.builtIdx + 6);
                if (tr.builtIdx >= tr.pts.Count - 1)
                {
                    tr.state = "built";
                    if (!tr.villageActivated && tr.hubIdx > 0 && tr.hubIdx < field.hubs.Count)
                    {
                        tr.villageActivated = true;
                        var oh = field.hubs[tr.hubIdx];
                        activatedHubIndices.Add(tr.hubIdx);
                        CorridorTarget existing = null;
                        for (int c = 0; c < activeCorridors.Count; c++)
                            if (activeCorridors[c].hubIdx == tr.hubIdx) { existing = activeCorridors[c]; break; }
                        if (existing != null) { existing.weight = 1.0f; existing.activatedHub = true; }
                        else activeCorridors.Add(new CorridorTarget { x = oh.x, y = oh.y, weight = 1.0f, hubIdx = tr.hubIdx, activatedHub = true });
                        gen.ActivateHubHorizon(oh.x, oh.y);
                    }
                }
            }
            for (int i = 0; i < farmlandLanes.Count; i++)
            {
                var fl = farmlandLanes[i];
                if (fl.state == "built") continue;
                if (totalMonths - fl.plannedMonth < 1) continue;
                fl.builtIdx = Mathf.Min(fl.pts.Count - 1, fl.builtIdx + 4);
                if (fl.builtIdx >= fl.pts.Count - 1) fl.state = "built";
            }
        }

        struct AnchorCand { public float x, y, ux, uy, ang, r; }

        void PlanMedievalFarmlandEnclosures()
        {
            if (farmlandLanesPlanned) return;
            farmlandLanesPlanned = true;

            Vec2 mhE = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            var candidates = new List<AnchorCand>();
            for (int ri = 0; ri < timedRoads.Count; ri++)
            {
                var r = timedRoads[ri];
                if (r.tier == "minor") continue;
                var builtPts = new List<RoadPoint>();
                for (int pi = 0; pi < r.pts.Count; pi++)
                    if (r.pts[pi].state == "built") builtPts.Add(r.pts[pi]);
                if (builtPts.Count < 2) continue;

                int[] endIndices = { 0, builtPts.Count - 1 };
                for (int ei = 0; ei < 2; ei++)
                {
                    int endIdx = endIndices[ei];
                    var p = builtPts[endIdx];
                    var prev = endIdx == 0 ? builtPts[1] : builtPts[builtPts.Count - 2];
                    float d = Vec2.Hypot(p.x - mhE.x, p.y - mhE.y);
                    if (d < 340f || d > 660f) continue;
                    float dx = p.x - prev.x, dy = p.y - prev.y;
                    float dl = Vec2.Hypot(dx, dy); if (dl < 1e-4f) dl = 1f;
                    if ((dx * (p.x - mhE.x) + dy * (p.y - mhE.y)) / (dl * d) < 0.25f) continue;
                    candidates.Add(new AnchorCand { x = p.x, y = p.y, ux = dx / dl, uy = dy / dl, ang = Mathf.Atan2(p.y - mhE.y, p.x - mhE.x), r = d });
                }
            }
            if (candidates.Count < 4) return;
            candidates.Sort((a, b) => b.r.CompareTo(a.r));

            var anchors = new List<AnchorCand>();
            for (int i = 0; i < candidates.Count && anchors.Count < 7; i++)
            {
                var c = candidates[i];
                bool close = false;
                for (int j = 0; j < anchors.Count; j++)
                {
                    float da = Mathf.Abs(anchors[j].ang - c.ang);
                    if (da > Mathf.PI) da = Mathf.PI * 2f - da;
                    if (da < 0.56f || Vec2.Hypot(anchors[j].x - c.x, anchors[j].y - c.y) < 220f) { close = true; break; }
                }
                if (!close) anchors.Add(c);
            }
            anchors.Sort((a, b) => a.ang.CompareTo(b.ang));
            if (anchors.Count < 3) return;

            var tips = new List<Vec2>();
            for (int i = 0; i < anchors.Count; i++)
            {
                var a = anchors[i];
                float extLen = 140f + _rng() * 115f;
                float curveSign = i % 2 == 0 ? 1f : -1f;
                float turnBias = (0.24f + _rng() * 0.28f) * curveSign;
                float endAng = Mathf.Atan2(a.uy, a.ux) + turnBias;
                float ex = a.x + Mathf.Cos(endAng) * extLen;
                float ey = a.y + Mathf.Sin(endAng) * extLen;
                float mx = (a.x + ex) * 0.5f - Mathf.Sin(endAng) * (24f + _rng() * 24f) * curveSign;
                float my = (a.y + ey) * 0.5f + Mathf.Cos(endAng) * (24f + _rng() * 24f) * curveSign;

                var pts = new List<RoadPoint>(11);
                for (int s = 0; s <= 10; s++)
                {
                    float t = s / 10f, omt = 1f - t;
                    float fx = omt * omt * a.x + 2f * omt * t * mx + t * t * ex;
                    float fy = omt * omt * a.y + 2f * omt * t * my + t * t * ey;
                    if (IsMedievalTerrainBlocked(fx, fy, 18f)) break;
                    pts.Add(new RoadPoint(fx, fy, 0f, "built"));
                }
                if (pts.Count < 4) continue;
                var lastP = pts[pts.Count - 1];
                farmlandLanes.Add(new FarmlandLane { pts = pts, kind = "explore", state = "planned", plannedMonth = totalMonths, builtIdx = 0 });
                tips.Add(new Vec2(lastP.x, lastP.y));
            }

            if (tips.Count < 2) return;
            int skipIdx = Mathf.Min(tips.Count - 1, Mathf.FloorToInt(_rng() * tips.Count));
            for (int i = 0; i < tips.Count; i++)
            {
                if (i == skipIdx) continue;
                Vec2 t1 = tips[i], t2 = tips[(i + 1) % tips.Count];
                float span = Vec2.Dist(t1, t2);
                if (span > 620f || span < 120f) continue;
                float mx0 = (t1.x + t2.x) * 0.5f, my0 = (t1.y + t2.y) * 0.5f;
                float ml = Vec2.Hypot(mx0, my0); if (ml < 1e-4f) ml = 1f;
                float bulge = (i % 2 == 0 ? 1f : -0.45f) * (28f + _rng() * 38f);
                float cx = mx0 + (mx0 / ml) * bulge, cy = my0 + (my0 / ml) * bulge;

                var pts = new List<RoadPoint>(13);
                bool encWet = false;
                for (int s = 0; s <= 12; s++)
                {
                    float t = s / 12f, omt = 1f - t;
                    float fx = omt * omt * t1.x + 2f * omt * t * cx + t * t * t2.x;
                    float fy = omt * omt * t1.y + 2f * omt * t * cy + t * t * t2.y;
                    if (IsMedievalTerrainBlocked(fx, fy, 18f)) { encWet = true; break; }
                    pts.Add(new RoadPoint(fx, fy, 0f, "built"));
                }
                if (encWet || pts.Count < 4) continue;
                farmlandLanes.Add(new FarmlandLane { pts = pts, kind = "enclosure", state = "planned", plannedMonth = totalMonths + 1, builtIdx = 0 });
            }
        }

        void StepMedievalMonth()
        {
            AdvanceMedievalTradeRoads();
            bool hasT02 = timeline.HasReached("T02");
            bool hasT03 = timeline.HasReached("T03");
            bool hasT04 = timeline.HasReached("T04");

            if (hasT03)
            {
                var t03 = timeline.FindStage("T03");
                int t03Start = (t03 != null && t03.triggerMonth > 0) ? t03.triggerMonth : 10;
                int ageT03 = totalMonths - t03Start;
                for (int k = 0; k < corridorOrder.Count; k++)
                {
                    int hIdx = corridorOrder[k];
                    if (ageT03 >= k * 2 && !_unlockedTradeHubIdx.Contains(hIdx))
                        UnlockEarlyMedievalTradeRoad(hIdx);
                }
                if (ageT03 >= 3 && !_farmRoadsBuilt) BuildMedievalFarmAccessRoads();
            }

            float maxHorizon = hasT04 ? 0.72f : (hasT03 ? 0.56f : (hasT02 ? 0.44f : 0.30f));
            CommitMedievalSegments();
            if (fastOneShot || scheduler.IsCurrentBatchComplete())
            {
                float stepDelta = hasT03 ? 0.036f : 0.044f;
                if (builtR < maxHorizon)
                {
                    builtR = Mathf.Min(maxHorizon, builtR + stepDelta);
                    horizonR = Mathf.Min(maxHorizon + 0.035f, builtR + 0.032f);
                }
                if (field.terrain != null && field.terrain.portPortals.Count > 0)
                {
                    for (int i = 0; i < field.terrain.portPortals.Count; i++)
                    {
                        var pt = field.terrain.portPortals[i];
                        gen.SpawnOutwardContinuation(pt.x, pt.y, pt.dx, pt.dy, "major", true);
                    }
                }
                IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
            }

            if (hasT04)
            {
                if (medievalWall == null)
                    BuildDynamicNonCircularMedievalWall();
                else if (medievalWall.builtSides < medievalWall.verts.Count)
                    medievalWall.builtSides = Mathf.Min(medievalWall.verts.Count, medievalWall.builtSides + 2);

                if (medievalWall != null && medievalWall.builtSides >= 4 && !farmlandLanesPlanned)
                    PlanMedievalFarmlandEnclosures();
            }
            // v9.12 StepMonth() 结尾已统一调用 UpdateStats()，此处不再重复调用
        }

        /* ===================== 2. 现代 15km 多中心纯路网真增量引擎 ===================== */
        void InitModernOnline(RoadParams p)
        {
            field.highwayNet.Clear();
            field.interchanges.Clear();
            timedHighways.Clear();
            timedInterchanges.Clear();
            timedServiceICs.Clear();
            plannedHighways.Clear();
            field.highwayPull = 0.0f;

            treasury = 90f;
            monthlyIncome = 24f;
            builtR = 0.055f;
            horizonR = 0.082f;

            corridorOrder.Clear();
            for (int i = 1; i < field.hubs.Count; i++) corridorOrder.Add(i);
            if (field.randConfig.townOrder) ShuffleInts(corridorOrder);
            if (corridorOrder.Count > 0)
            {
                var h1 = field.hubs[corridorOrder[0]];
                activeCorridors.Add(new CorridorTarget { x = h1.x, y = h1.y, weight = 0.80f, hubIdx = corridorOrder[0], activatedHub = false });
            }

            gen.InitHorizonOnline(p ?? new RoadParams(175f, 92f, 50f));
            IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
            UpdateStats();
        }

        bool IsHighwayDemandReady()
        {
            int mAge = totalMonths - eraModernStartMonth;
            if (mAge < 14) return false;
            return timeline.HasReached("T09");
        }

        public void SyncHighwaysFromNet()
        {
            var net = field.highwayNet;
            field.interchanges = net.GetInterchanges();
            timedHighways = new List<HighwayNetwork.HighwayEdge>(net.edges);
            timedInterchanges = new List<HighwayNetwork.HighwayNode>(field.interchanges);
            timedServiceICs = net.GetServiceICs();
            plannedHighways = new List<HighwayNetwork.PlannedHighwayCorridor>(net.plannedCorridors.Count);
            for (int i = 0; i < net.plannedCorridors.Count; i++)
            {
                var bp = net.plannedCorridors[i];
                int st = Mathf.Clamp(bp.builtIdx, 0, Mathf.Max(0, bp.pts.Count - 1));
                plannedHighways.Add(new HighwayNetwork.PlannedHighwayCorridor
                {
                    id = bp.id, kind = bp.kind, purpose = bp.purpose, state = bp.state,
                    pts = bp.pts.GetRange(st, bp.pts.Count - st),
                });
            }
            if (timedHighways.Count > 0)
                field.highwayPull = Mathf.Min(0.62f, 0.20f + timedHighways.Count * 0.06f);
            _graphDirty = true;
        }

        bool StepDynamicHighwayPlanner()
        {
            bool built = field.highwayNet.PlanNextCorridor(this);
            if (built) SyncHighwaysFromNet();
            return built;
        }

        void UnlockModernHighwayForHub(int hubIdx)
        {
            if (hubIdx < 0 || hubIdx >= field.hubs.Count) return;
            var hub = field.hubs[hubIdx];
            activatedHubIndices.Add(hubIdx);
            CorridorTarget ex = null;
            for (int i = 0; i < activeCorridors.Count; i++)
                if (activeCorridors[i].hubIdx == hubIdx) { ex = activeCorridors[i]; break; }
            if (ex != null) { ex.weight = 1.0f; ex.activatedHub = true; }
            else activeCorridors.Add(new CorridorTarget { x = hub.x, y = hub.y, weight = 1.0f, hubIdx = hubIdx, activatedHub = true });
            _corridorsVersion++;
            gen.ActivateHubHorizon(hub.x, hub.y);
            _hwPlanNextTryMonth = totalMonths;
            if (IsHighwayDemandReady()) StepDynamicHighwayPlanner();
        }

        void CommitModernSegments()
        {
            Vec2 mhC = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            bool wallIntact = medievalWall != null && (medievalWall.destroyedSides == null || !Array.Exists(medievalWall.destroyedSides, b => b));
            int curWaveVer = (_corridorsVersion * 1009) ^ (field.FieldVersion * 37) ^ (activeCorridors.Count << 12) ^ (Mathf.RoundToInt(field.matureOuterBoost * 1000f) << 4) ^ (field.highwayNet.edgesVersion * 13);
            var res = scheduler.StepBuildStreets(this, false, (s, mx, my) =>
            {
                float ws;
                if (s.cachedWaveVer == curWaveVer) ws = s.cachedWaveScore;
                else
                {
                    ws = gen.GetWaveScore(mx, my, s.tier, activeCorridors);
                    s.cachedWaveScore = ws;
                    s.cachedWaveVer = curWaveVer;
                }
                if (ws > builtR) return 0;
                float dCore = Vec2.Hypot(mx - mhC.x, my - mhC.y);
                for (int i = 0; i < subcenters.Count; i++)
                {
                    if (subcenters[i].level == 1)
                    {
                        float d1 = Vec2.Hypot(mx - subcenters[i].x, my - subcenters[i].y);
                        if (d1 < dCore) dCore = d1;
                    }
                }
                if (isEraEvolution && wallIntact && medievalWall.verts.Count >= 3 && TensorPolyClip.PointInPoly(mx, my, medievalWall.verts))
                    return -1;
                if (dCore > 900f && s.tier != "major" && !s.hitCross)
                {
                    if (gen.HasCrossRoadNear(mx, my, s.road.id, 115f)) s.hitCross = true;
                    else return 0;
                }
                return 1;
            });
            activeBuildingStreets = res.builtStreets;
        }

        static double ElapsedMs(long t0) => (System.Diagnostics.Stopwatch.GetTimestamp() - t0) * 1000.0 / System.Diagnostics.Stopwatch.Frequency;

        void StepModernMonth()
        {
            bool prof = perf.enabled;
            int connectedRes = Mathf.Max(0, activatedHubIndices.Count - 1);
            monthlyIncome = 24f + connectedRes * 32f + Mathf.Round(totalMonths * 2.5f);
            treasury += monthlyIncome;

            bool hasT08 = timeline.HasReached("T08");
            bool hasT09 = timeline.HasReached("T09");

            if (hasT08)
            {
                var t08 = timeline.FindStage("T08");
                int t08Start = (t08 != null && t08.triggerMonth > 0) ? t08.triggerMonth : 1;
                int ageT08 = totalMonths - t08Start;
                for (int k = 0; k < corridorOrder.Count; k++)
                {
                    int hIdx = corridorOrder[k];
                    if (ageT08 >= k * 2 && !activatedHubIndices.Contains(hIdx))
                        UnlockModernHighwayForHub(hIdx);
                }
                long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                MaybeSpawnModernSubcenter();
                if (prof) { double d = ElapsedMs(ts); perf.subcenterMs += d; perf.subcenterCalls++; if (d > perf.subcenterMax) perf.subcenterMax = d; }
            }

            if (hasT09)
            {
                if (field.highwayNet.plannedCorridors.Count > 0)
                {
                    bool canAfford = fastOneShot || treasury >= 55f;
                    if (canAfford)
                    {
                        if (!fastOneShot) treasury = Mathf.Max(0f, treasury - 48f);
                        long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                        field.highwayNet.AdvanceBlueprints(this, fastOneShot ? 0.55f : 0.10f);
                        SyncHighwaysFromNet();
                        if (field.highwayNet.plannedCorridors.Count == 0) _lastHwDoneMonth = totalMonths;
                        if (prof) { double d = ElapsedMs(ts); perf.hwAdvanceMs += d; perf.hwAdvanceCalls++; if (d > perf.hwAdvanceMax) perf.hwAdvanceMax = d; }
                    }
                }
                else
                {
                    int cool = fastOneShot ? 1 : 5;
                    int sinceLast = totalMonths - _lastHwDoneMonth;
                    bool backoffReady = fastOneShot || totalMonths >= _hwPlanNextTryMonth;
                    if (backoffReady && sinceLast >= cool && (fastOneShot || treasury >= 140f))
                    {
                        long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                        bool ok = StepDynamicHighwayPlanner();
                        if (ok)
                        {
                            if (!fastOneShot) treasury = Mathf.Max(0f, treasury - 90f);
                        }
                        else
                        {
                            // v9.12 全部高速建完或暂无高分走廊时退避 24 个月（新副中心/新镇/灾损会清零重检），消灭后 180 年空转建代价场
                            _hwPlanNextTryMonth = totalMonths + 24;
                        }
                        if (prof) { double d = ElapsedMs(ts); perf.hwPlannerMs += d; perf.hwPlannerCalls++; if (d > perf.hwPlannerMax) perf.hwPlannerMax = d; }
                    }
                }
            }

            float slowDown = builtR > 0.62f ? 0.45f : 1.0f;
            float delta = (hasT08 ? 0.017f : 0.013f) * slowDown;

            long tCm = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
            CommitModernSegments();
            if (prof) { double d = ElapsedMs(tCm); perf.commitModernMs += d; perf.commitModernCalls++; if (d > perf.commitModernMax) perf.commitModernMax = d; }

            bool hasActiveRecon = false;
            for (int i = 0; i < recon.zones.Count; i++)
                if (recon.zones[i].state == "rebuilding") { hasActiveRecon = true; break; }

            if (fastOneShot || hasActiveRecon || scheduler.IsCurrentBatchComplete())
            {
                if (builtR < 0.945f)
                {
                    builtR = Mathf.Min(0.945f, builtR + Mathf.Max(delta, 0.028f));
                    horizonR = Mathf.Min(0.975f, builtR + 0.036f);
                    long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                    IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
                    if (prof) { double d = ElapsedMs(ts); perf.expandHorizonMs += d; perf.expandHorizonCalls++; if (d > perf.expandHorizonMax) perf.expandHorizonMax = d; }
                }
                else if (hasActiveRecon)
                {
                    long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                    IngestPlanned(gen.ExpandHorizonTo(Mathf.Max(horizonR, 0.975f), activeCorridors));
                    if (prof) { double d = ElapsedMs(ts); perf.expandHorizonMs += d; perf.expandHorizonCalls++; if (d > perf.expandHorizonMax) perf.expandHorizonMax = d; }
                }
                else if (!fastOneShot && totalMonths % 6 == 0)
                {
                    long ts = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
                    StepMatureSlowOuterExpansion();
                    if (prof) { double d = ElapsedMs(ts); perf.matureOuterMs += d; perf.matureOuterCalls++; if (d > perf.matureOuterMax) perf.matureOuterMax = d; }
                }
            }

            long tPk = prof ? System.Diagnostics.Stopwatch.GetTimestamp() : 0;
            field.terrain?.UpdateUrbanParks(this);
            if (prof) { double d = ElapsedMs(tPk); perf.updateParksMs += d; perf.updateParksCalls++; if (d > perf.updateParksMax) perf.updateParksMax = d; }
            // v9.12 StepMonth() 结尾已统一调用 UpdateStats()，此处不再重复调用
        }

        struct FrontierTip { public float x, y, ux, uy, distCenter; }

        void StepMatureSlowOuterExpansion()
        {
            if (_matureSpawnedCount >= 420) return;

            builtR = Mathf.Min(0.985f, Mathf.Max(builtR, 0.92f) + 0.004f);
            horizonR = Mathf.Min(0.995f, builtR + 0.015f);
            field.matureOuterBoost = Mathf.Min(0.18f, field.matureOuterBoost + 0.0045f);

            Vec2 hb0 = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            var b = gen.bounds;
            var frontier = new List<FrontierTip>(128);
            // v9.12 有界跨步抽样（至多抽查 220 条主/次干道），避免后期遍历与排序 4,400+ 条历史道路
            int totalRoads = timedRoads.Count;
            int stride = Mathf.Max(1, totalRoads / 220);
            int startOff = Mathf.Min(stride - 1, Mathf.FloorToInt(_rng() * stride));
            for (int i = startOff; i < totalRoads; i += stride)
            {
                var r = timedRoads[i];
                if (r.tier != "major" && r.tier != "arterial") continue;
                var pts = r.pts;
                if (pts == null || pts.Count < 2) continue;
                for (int e = 0; e < 2; e++)
                {
                    bool isEnd = e == 1;
                    var tip = isEnd ? pts[pts.Count - 1] : pts[0];
                    if (tip.birthT > 0.5f) continue;
                    var prev = isEnd ? pts[pts.Count - 2] : pts[1];
                    float dx = tip.x - prev.x, dy = tip.y - prev.y;
                    float dl = Vec2.Hypot(dx, dy);
                    if (dl < 5f) continue;
                    float ux = dx / dl, uy = dy / dl;
                    float nx = tip.x + ux * 65f, ny = tip.y + uy * 65f;
                    if (Mathf.Abs(nx) > b.halfW - 220f || Mathf.Abs(ny) > b.halfH - 220f) continue;
                    if (field.InPlayerZone(nx, ny, 16f)) continue;
                    if (field.InPlayerZone(tip.x + ux * 130f, tip.y + uy * 130f, 16f)) continue;
                    float distCenter = Vec2.Hypot(tip.x - hb0.x, tip.y - hb0.y);
                    if (distCenter < 1100f) continue;
                    frontier.Add(new FrontierTip { x = tip.x, y = tip.y, ux = ux, uy = uy, distCenter = distCenter });
                }
            }
            if (frontier.Count == 0) return;

            frontier.Sort((a, b2) => b2.distCenter.CompareTo(a.distCenter));
            int poolLen = Mathf.Max(6, Mathf.FloorToInt(frontier.Count * 0.45f));
            int spawned = 0;
            _matureTipsScratch.Clear();
            for (int tries = 0; tries < 14 && spawned < 3; tries++)
            {
                int idx = Mathf.Min(frontier.Count - 1, Mathf.FloorToInt(_rng() * Mathf.Min(poolLen, frontier.Count)));
                var pick = frontier[idx];
                var created = gen.SpawnOutwardContinuation(pick.x, pick.y, pick.ux, pick.uy, "major", true);
                if (created != null)
                {
                    spawned++;
                    _matureSpawnedCount++;
                    if (created.spawnedTip is StreamlineRoadGenerator.HorizonTip hTip)
                        _matureTipsScratch.Add(hTip);
                }
            }
            if (_matureTipsScratch.Count > 0)
                IngestPlanned(gen.ExpandSpecificTips(_matureTipsScratch, horizonR, activeCorridors, 22));
            else if (spawned > 0)
                IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
        }

        struct AnchorInfo { public string id; public float x, y; public string label; }

        void MaybeSpawnModernSubcenter()
        {
            var st = field.runStoch;
            int primaryTarget = (field.randConfig.subcenterPersona && st != null && st.primaryExtraTarget > 0) ? st.primaryExtraTarget : 1;
            int secondaryTarget = (field.randConfig.subcenterPersona && st != null && st.secondaryTarget > 0) ? st.secondaryTarget : 7;

            var curPrimary = new List<SubcenterInfo>(4);
            var curSecondary = new List<SubcenterInfo>(10);
            for (int i = 0; i < subcenters.Count; i++)
            {
                if (subcenters[i].level == 1) curPrimary.Add(subcenters[i]);
                else curSecondary.Add(subcenters[i]);
            }
            if (curPrimary.Count >= primaryTarget && curSecondary.Count >= secondaryTarget) return;
            // v9.12 若上轮未能落地，退避 6 个月再复检，杜绝海湾地形 150 年每月空扫全图道路
            if (!fastOneShot && totalMonths < _nextSubcenterTryMonth) return;

            int mAgeSub = totalMonths - eraModernStartMonth;
            bool needPrimary = curPrimary.Count < primaryTarget;
            if (needPrimary)
            {
                if (mAgeSub < 4 + curPrimary.Count * 4) return;
            }
            else
            {
                if (mAgeSub < 10 + curSecondary.Count * 2) return;
            }

            Vec2 mainHub = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            var bnd = gen.bounds;

            bool IsSpotClear(float x, float y, bool isPrimary, bool allowNearSatTown = false)
            {
                if (Mathf.Abs(x) > bnd.halfW - 650f || Mathf.Abs(y) > bnd.halfH - 650f) return false;
                float padPark = isPrimary ? 300f : 220f;
                if (field.InPlayerZone(x, y, 180f)) return false;
                if (field.terrain != null)
                {
                    if (field.terrain.IsFeatureBlocked(x, y, padPark)) return false;
                    if (field.terrain.bayField != null && field.terrain.bayField.active && field.terrain.bayField.IsRoadBlocked(x, y, padPark)) return false;
                }
                for (int i = 0; i < timedInterchanges.Count; i++)
                    if (Vec2.Hypot(x - timedInterchanges[i].x, y - timedInterchanges[i].y) < (isPrimary ? 440f : 380f)) return false;
                // v9.12 走空间哈希 O(1) 检测，告别暴力遍历 88 条高速！
                if (field.IsNearHighway(x, y, isPrimary ? 340f : 290f)) return false;
                if (!allowNearSatTown)
                {
                    for (int hi = 1; hi < field.hubs.Count; hi++)
                    {
                        var hb = field.hubs[hi];
                        if (hb.era == "medieval_near") continue;
                        if (Vec2.Hypot(x - hb.x, y - hb.y) < 1350f) return false;
                    }
                }
                if (isPrimary && field.terrain != null)
                {
                    int openDirs = 0;
                    if (!field.terrain.IsRoadBlocked(x + 650f, y, 60f)) openDirs++;
                    if (!field.terrain.IsRoadBlocked(x - 650f, y, 60f)) openDirs++;
                    if (!field.terrain.IsRoadBlocked(x, y + 650f, 60f)) openDirs++;
                    if (!field.terrain.IsRoadBlocked(x, y - 650f, 60f)) openDirs++;
                    if (openDirs < 3) return false;
                }
                return true;
            }

            if (curPrimary.Count < primaryTarget)
            {
                string[] primaryNames = { "高新一级中心", "天府一级中心", "滨海一级中心", "新城一级中心" };
                for (int k = 0; k < 24; k++)
                {
                    float ang = (k / 24f) * Mathf.PI * 2f + (_rng() - 0.5f) * 0.22f;
                    float r = 3150f + _rng() * 1150f;
                    float cx = mainHub.x + Mathf.Cos(ang) * r;
                    float cy = mainHub.y + Mathf.Sin(ang) * r;
                    if (!IsSpotClear(cx, cy, true)) continue;
                    if (Vec2.Hypot(cx - mainHub.x, cy - mainHub.y) < 3020f) continue;
                    bool tooCloseP = false;
                    for (int i = 0; i < curPrimary.Count; i++)
                        if (Vec2.Hypot(cx - curPrimary[i].x, cy - curPrimary[i].y) < 3020f) { tooCloseP = true; break; }
                    if (tooCloseP) continue;

                    var sc1 = new SubcenterInfo
                    {
                        x = Mathf.Round(cx), y = Mathf.Round(cy), level = 1,
                        label = primaryNames[curPrimary.Count % primaryNames.Length], weight = 0.96f,
                    };
                    subcenters.Add(sc1);
                    field.InvalidateFieldRegion(sc1.x, sc1.y, 4200f);
                    _hwPlanNextTryMonth = totalMonths;
                    if (gen.hCfgs.ContainsKey("major"))
                    {
                        gen.hCfgs["major"].maxRoads += 520;
                        gen.hCfgs["arterial"].maxRoads += 780;
                        gen.hCfgs["minor"].maxRoads += 1500;
                    }
                    gen.ActivateHubHorizon(sc1.x, sc1.y);
                    for (int ring = 0; ring < 6; ring++)
                    {
                        float ra = (ring / 6f) * Mathf.PI * 2f + 0.25f;
                        float rx = sc1.x + Mathf.Cos(ra) * 380f, ry = sc1.y + Mathf.Sin(ra) * 380f;
                        if (!field.InPlayerZone(rx, ry, 20f))
                        {
                            gen.SpawnHorizonStream(rx, ry, ring % 2 == 0, "major", true, 0f);
                            gen.SpawnHorizonStream(rx, ry, ring % 2 == 1, "arterial", true, 0f);
                            gen.SpawnHorizonStream(rx, ry, true, "minor", true, 0f);
                        }
                        float ox = sc1.x + Mathf.Cos(ra + 0.3f) * 860f, oy = sc1.y + Mathf.Sin(ra + 0.3f) * 860f;
                        if (!field.InPlayerZone(ox, oy, 20f))
                            gen.SpawnHorizonStream(ox, oy, ring % 2 == 0, "major", true, 0f);
                    }
                    gen.SpawnHorizonStream(sc1.x, sc1.y, true, "arterial", true, 0f);
                    gen.SpawnHorizonStream(sc1.x, sc1.y, false, "arterial", true, 0f);
                    gen.SpawnHorizonStream(sc1.x + 40f, sc1.y + 40f, true, "minor", true, 0f);
                    gen.SpawnHorizonStream(sc1.x - 40f, sc1.y - 40f, false, "minor", true, 0f);

                    float cdx = mainHub.x - sc1.x, cdy = mainHub.y - sc1.y;
                    float clen = Vec2.Hypot(cdx, cdy); if (clen < 1e-4f) clen = 1f;
                    float[] fracs = { 0.22f, 0.45f, 0.68f };
                    for (int fi = 0; fi < fracs.Length; fi++)
                    {
                        float px = sc1.x + cdx * fracs[fi], py = sc1.y + cdy * fracs[fi];
                        if (!field.InPlayerZone(px, py, 24f))
                            gen.SpawnOutwardContinuation(px, py, cdx / clen, cdy / clen, "major", true);
                    }
                    IngestPlanned(gen.ExpandHorizonTo(Mathf.Max(horizonR, 0.94f), activeCorridors));
                    return;
                }
            }

            if (curSecondary.Count < secondaryTarget)
            {
                string[] secNames =
                {
                    "商业副中心", "科技副中心", "枢纽副中心", "文创副中心", "金融副中心",
                    "生态副中心", "科教副中心", "智造副中心", "会展副中心", "港务副中心",
                };
                var anchors = new List<AnchorInfo>(4) { new AnchorInfo { id = "main", x = mainHub.x, y = mainHub.y, label = "主城区" } };
                for (int idx = 0; idx < curPrimary.Count; idx++)
                    anchors.Add(new AnchorInfo { id = "p1_" + idx, x = curPrimary[idx].x, y = curPrimary[idx].y, label = curPrimary[idx].label });

                var ownedCnt = new Dictionary<string, int>(8);
                for (int i = 0; i < anchors.Count; i++) ownedCnt[anchors[i].id] = 0;
                for (int i = 0; i < curSecondary.Count; i++)
                {
                    string pid = string.IsNullOrEmpty(curSecondary[i].parentId) ? "main" : curSecondary[i].parentId;
                    ownedCnt[pid] = (ownedCnt.TryGetValue(pid, out int v) ? v : 0) + 1;
                }

                int maxPerMain = Mathf.Clamp(secondaryTarget - curPrimary.Count * 2, 2, 4);
                var orderedAnchors = new List<AnchorInfo>(anchors);
                orderedAnchors.Sort((a, b) =>
                {
                    int ca = ownedCnt.TryGetValue(a.id, out int va) ? va : 0;
                    int cb = ownedCnt.TryGetValue(b.id, out int vb) ? vb : 0;
                    if (ca != cb) return ca.CompareTo(cb);
                    return (a.id == "main" ? 1 : 0).CompareTo(b.id == "main" ? 1 : 0);
                });

                int rTotal = timedRoads.Count;
                int rStride = Mathf.Max(1, rTotal / 260);
                int rOff = Mathf.Min(rStride - 1, Mathf.FloorToInt(_rng() * rStride));

                for (int ai = 0; ai < orderedAnchors.Count; ai++)
                {
                    var targetAnc = orderedAnchors[ai];
                    if (targetAnc.id == "main" && curPrimary.Count > 0 && ownedCnt["main"] >= maxPerMain) continue;

                    var roadCands = new List<Vec2>(128);
                    for (int i = rOff; i < rTotal; i += rStride)
                    {
                        var r = timedRoads[i];
                        if (r.tier != "major" && !(targetAnc.id != "main" && r.tier == "arterial")) continue;
                        var pts = r.pts;
                        for (int k = 2; k < pts.Count - 1; k += 3)
                        {
                            var pt = pts[k];
                            if (pt.birthT > 0.5f) continue;
                            float dTarget = Vec2.Hypot(pt.x - targetAnc.x, pt.y - targetAnc.y);
                            if (dTarget < 1540f || dTarget > 2850f) continue;

                            float minPrimaryD = dTarget;
                            string nearestId = targetAnc.id;
                            for (int j = 0; j < anchors.Count; j++)
                            {
                                float dA = Vec2.Hypot(pt.x - anchors[j].x, pt.y - anchors[j].y);
                                if (dA < minPrimaryD) { minPrimaryD = dA; nearestId = anchors[j].id; }
                            }
                            if (nearestId != targetAnc.id || minPrimaryD < 1540f) continue;
                            if (targetAnc.id == "main" && field.UrbanDensity(pt.x, pt.y) > 0.72f) continue;
                            roadCands.Add(new Vec2(pt.x, pt.y));
                        }
                    }

                    for (int i = roadCands.Count - 1; i > 0; i--)
                    {
                        int j = Mathf.Min(i, Mathf.FloorToInt(_rng() * (i + 1)));
                        var tmp = roadCands[i]; roadCands[i] = roadCands[j]; roadCands[j] = tmp;
                    }

                    int limC = Mathf.Min(56, roadCands.Count);
                    for (int ci = 0; ci < limC; ci++)
                    {
                        var c = roadCands[ci];
                        if (!IsSpotClear(c.x, c.y, false)) continue;
                        bool tooClose = false;
                        for (int ei = 0; ei < subcenters.Count; ei++)
                        {
                            float minGap = subcenters[ei].level == 1 ? 1660f : 1120f;
                            if (Vec2.Hypot(c.x - subcenters[ei].x, c.y - subcenters[ei].y) < minGap) { tooClose = true; break; }
                        }
                        if (tooClose) continue;

                        var sc2 = new SubcenterInfo
                        {
                            x = Mathf.Round(c.x), y = Mathf.Round(c.y), level = 2,
                            parentId = targetAnc.id, hasParent = true, parentX = targetAnc.x, parentY = targetAnc.y,
                            label = secNames[curSecondary.Count % secNames.Length],
                            weight = Mathf.Round((0.58f + _rng() * 0.14f) * 100f) / 100f,
                        };
                        subcenters.Add(sc2);
                        field.InvalidateFieldRegion(sc2.x, sc2.y, 1200f);
                        _hwPlanNextTryMonth = totalMonths;
                        gen.SpawnHorizonStream(sc2.x, sc2.y, true, "arterial", true, 0f);
                        gen.SpawnHorizonStream(sc2.x, sc2.y, false, "arterial", true, 0f);
                        gen.SpawnHorizonStream(sc2.x + 28f, sc2.y + 28f, true, "minor", true, 0f);
                        gen.SpawnHorizonStream(sc2.x - 28f, sc2.y - 28f, false, "minor", true, 0f);
                        return;
                    }
                }

                // v9.10 阶段二溢出：当所有一级中心各自拥有 >= 2 座二级中心后，剩余名额溢出到外围资源小镇
                bool allPrimarySatisfied = true;
                for (int i = 0; i < anchors.Count; i++)
                {
                    if ((ownedCnt.TryGetValue(anchors[i].id, out int cntA) ? cntA : 0) < 2)
                    {
                        allPrimarySatisfied = false; break;
                    }
                }
                if (allPrimarySatisfied && curSecondary.Count < secondaryTarget)
                {
                    for (int hi = 1; hi < field.hubs.Count; hi++)
                    {
                        var hb = field.hubs[hi];
                        if (hb.era == "medieval_near" || !activatedHubIndices.Contains(hi)) continue;
                        if (!IsSpotClear(hb.x, hb.y, false, true)) continue;
                        bool tooClose = false;
                        for (int ei = 0; ei < subcenters.Count; ei++)
                            if (Vec2.Hypot(hb.x - subcenters[ei].x, hb.y - subcenters[ei].y) < 1100f) { tooClose = true; break; }
                        if (tooClose) continue;

                        var scOv = new SubcenterInfo
                        {
                            x = Mathf.Round(hb.x), y = Mathf.Round(hb.y), level = 2,
                            parentId = "town_overflow",
                            label = secNames[curSecondary.Count % secNames.Length],
                            weight = 0.65f,
                        };
                        subcenters.Add(scOv);
                        field.InvalidateFieldRegion(scOv.x, scOv.y, 1200f);
                        _hwPlanNextTryMonth = totalMonths;
                        gen.SpawnHorizonStream(scOv.x, scOv.y, true, "arterial", true, 0f);
                        gen.SpawnHorizonStream(scOv.x, scOv.y, false, "arterial", true, 0f);
                        gen.SpawnHorizonStream(scOv.x + 28f, scOv.y + 28f, true, "minor", true, 0f);
                        return;
                    }
                }
            }

            // 本月未找到可落址点：退避 6 个月再试
            _nextSubcenterTryMonth = totalMonths + 6;
        }

        /* ===================== 3. 中世纪→现代无缝转型 ===================== */
        struct OuterTip { public float x, y, dx, dy, r; }

        public void TransitionMedievalToModern()
        {
            var ep = field.eraParams;
            var plan = field.modernExpansionPlan;
            if (plan == null) return;

            if (medievalWall == null) BuildDynamicNonCircularMedievalWall();
            if (medievalWall != null && medievalWall.verts.Count > 0)
            {
                medievalWall.builtSides = medievalWall.verts.Count;
                float sumR = 0f;
                Vec2 mhH = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
                for (int i = 0; i < medievalWall.verts.Count; i++)
                    sumR += Vec2.Hypot(medievalWall.verts[i].x - mhH.x, medievalWall.verts[i].y - mhH.y);
                historicCoreRadius = Mathf.Max(580f, sumR / medievalWall.verts.Count);
            }
            else historicCoreRadius = 780f;

            historicQuarterAngle = plan.historicQuarterAngle;
            float preserveRatio = Mathf.Clamp(ep.historicPreserveRatio, 0.15f, 1.0f);
            float halfSpan = Mathf.PI * preserveRatio;
            Vec2 mhSq = field.hubs.Count > 0 ? new Vec2(field.hubs[0].x, field.hubs[0].y) : new Vec2(0f, 0f);
            bool InPreservedSector(float x, float y)
            {
                if (Vec2.Hypot(x - mhSq.x, y - mhSq.y) < 240f) return true;
                float dAng = Mathf.Abs(Mathf.Atan2(y, x) - historicQuarterAngle);
                if (dAng > Mathf.PI) dAng = Mathf.PI * 2f - dAng;
                return dAng <= halfSpan;
            }

            string outerMode = string.IsNullOrEmpty(ep.outerSuburbMode) ? "inherit_arterial" : ep.outerSuburbMode;
            var wallVerts = medievalWall?.verts;
            medievalRoadsArchive.Clear();

            for (int ri = 0; ri < timedRoads.Count; ri++)
            {
                var r = timedRoads[ri];
                var cur = new List<RoadPoint>();
                void Flush()
                {
                    if (cur.Count >= 2)
                    {
                        var mid = cur[cur.Count / 2];
                        bool insideWall = wallVerts != null && wallVerts.Count >= 3
                            ? TensorPolyClip.PointInPoly(mid.x, mid.y, wallVerts)
                            : Vec2.Hypot(mid.x, mid.y) <= historicCoreRadius;
                        if (insideWall)
                        {
                            bool preserved = InPreservedSector(mid.x, mid.y);
                            var copyPts = new List<RoadPoint>(cur.Count);
                            for (int k = 0; k < cur.Count; k++) copyPts.Add(new RoadPoint(cur[k].x, cur[k].y, 0f, "built"));
                            medievalRoadsArchive.Add(new ArchivedRoad
                            {
                                id = "med_arch_" + medievalRoadsArchive.Count, tier = r.tier, pts = copyPts,
                                eraTag = "medieval", insideWall = true, preservedHistoric = preserved, upgraded = false,
                                upgradePriority = (r.tier == "major" ? 3 : (r.tier == "arterial" ? 2 : 1)) + (preserved ? -5 : 0),
                            });
                        }
                        else if (outerMode == "inherit_arterial" && (r.tier == "major" || r.tier == "arterial"))
                        {
                            var copyPts = new List<RoadPoint>(cur.Count);
                            for (int k = 0; k < cur.Count; k++) copyPts.Add(new RoadPoint(cur[k].x, cur[k].y, 0f, "built"));
                            medievalRoadsArchive.Add(new ArchivedRoad
                            {
                                id = "med_outer_up_" + medievalRoadsArchive.Count, tier = "major", pts = copyPts,
                                eraTag = "inherited_outer", insideWall = false, preservedHistoric = false, upgraded = true,
                            });
                        }
                    }
                    cur = new List<RoadPoint>();
                }
                for (int pi = 0; pi < r.pts.Count; pi++)
                {
                    if (r.pts[pi].birthT <= 0.5f) cur.Add(r.pts[pi]);
                    else Flush();
                }
                Flush();
            }

            upgradedTradeRoads.Clear();
            var keptInnerTrade = new List<TradeRoad>();
            for (int ti = 0; ti < tradeRoads.Count; ti++)
            {
                var tr = tradeRoads[ti];
                if (tr.pts == null || tr.pts.Count < 2) continue;
                var innerSeg = new List<RoadPoint>();
                var outerSeg = new List<RoadPoint>();
                void FlushIn()
                {
                    if (innerSeg.Count >= 2)
                        keptInnerTrade.Add(new TradeRoad { birthT = tr.birthT, pts = innerSeg, hubIdx = tr.hubIdx, kind = tr.kind, state = tr.state, plannedMonth = tr.plannedMonth, builtIdx = innerSeg.Count - 1, villageActivated = tr.villageActivated });
                    innerSeg = new List<RoadPoint>();
                }
                void FlushOut()
                {
                    if (outerSeg.Count >= 2)
                        upgradedTradeRoads.Add(new ArchivedRoad { id = "up_tr_" + upgradedTradeRoads.Count, tier = "arterial", pts = outerSeg });
                    outerSeg = new List<RoadPoint>();
                }
                for (int i = 0; i < tr.pts.Count; i++)
                {
                    var pt = tr.pts[i];
                    bool inW = wallVerts != null && wallVerts.Count >= 3
                        ? TensorPolyClip.PointInPoly(pt.x, pt.y, wallVerts)
                        : Vec2.Hypot(pt.x, pt.y) <= historicCoreRadius;
                    if (inW) { if (outerSeg.Count > 0) { outerSeg.Add(pt); FlushOut(); } innerSeg.Add(pt); }
                    else { if (innerSeg.Count > 0) { innerSeg.Add(pt); FlushIn(); } outerSeg.Add(pt); }
                }
                FlushIn(); FlushOut();
            }
            tradeRoads = keptInnerTrade;
            field.medievalTradeRoadsRef = tradeRoads;
            farmlandLanes.Clear();

            ringBoulevardRoads.Clear();
            if (medievalWall != null && medievalWall.verts.Count >= 3)
            {
                var verts = medievalWall.verts;
                float wallRet = Mathf.Clamp01(ep.wallRetention);
                float halfWallSpan = Mathf.PI * wallRet;
                var preservedSides = new bool[verts.Count];
                for (int i = 0; i < verts.Count; i++)
                {
                    Vec2 a = verts[i], b = verts[(i + 1) % verts.Count];
                    float mx = (a.x + b.x) * 0.5f, my = (a.y + b.y) * 0.5f;
                    float dAng = Mathf.Abs(Mathf.Atan2(my, mx) - historicQuarterAngle);
                    if (dAng > Mathf.PI) dAng = Mathf.PI * 2f - dAng;
                    bool keepWall = wallRet >= 0.98f || (wallRet > 0.02f && dAng <= halfWallSpan);
                    preservedSides[i] = keepWall;
                    if (!keepWall)
                    {
                        ringBoulevardRoads.Add(new ArchivedRoad
                        {
                            id = "ring_blvd_" + i, tier = "major",
                            pts = new List<RoadPoint> { new RoadPoint(a.x, a.y, 0f, "built"), new RoadPoint(b.x, b.y, 0f, "built") },
                        });
                    }
                }
                medievalWall.preservedSides = preservedSides;
            }

            eraPhase = "modern_sprawl";
            eraModernStartMonth = totalMonths;
            isMedieval = false;
            field.isMedieval = false;
            field.medievalWallRef = null;
            field.noiseAmount = plan.modernNoise > 0f ? plan.modernNoise : 0.12f;

            if (field.hubs.Count > 0) field.hubs[0].radius = 1950f;
            for (int i = 0; i < plan.outerGrids.Count; i++)
            {
                var og = plan.outerGrids[i];
                field.AddGrid(og.x, og.y, og.radius, og.decay, og.deg);
            }

            plannedSegments.Clear();
            activePlannedSegments.Clear();
            builtRoadIds.Clear();
            newlyBuiltSegs.Clear();
            _builtSegCount = 0;
            _maxBuiltR = 140f;
            builtCacheDirty = true;
            cacheEpoch++;
            _hwPlanNextTryMonth = 0;
            _nextSubcenterTryMonth = 0;
            Array.Clear(_incRoadCount, 0, _incRoadCount.Length);
            Array.Clear(_incMajorCount, 0, _incMajorCount.Length);
            field.InvalidateFieldCache();
            timedRoads.Clear();
            _trackedRoadIds.Clear();
            activatedHubIndices.Clear();
            activatedHubIndices.Add(0);
            activeCorridors.Clear();
            corridorOrder.Clear();
            for (int i = 1; i < field.hubs.Count; i++)
                if (field.hubs[i].era == "modern_far") corridorOrder.Add(i);
            if (field.randConfig.townOrder) ShuffleInts(corridorOrder);
            if (corridorOrder.Count > 0)
            {
                var h1 = field.hubs[corridorOrder[0]];
                activeCorridors.Add(new CorridorTarget { x = h1.x, y = h1.y, weight = 0.85f, hubIdx = corridorOrder[0], activatedHub = false });
            }

            builtR = 0.25f;
            horizonR = 0.31f;
            if (plan.modernMorphParams != null) field.morphParams.CopyFrom(plan.modernMorphParams);
            var mRP = plan.modernRoadParams != null ? plan.modernRoadParams.Clone() : new RoadParams(175f, 92f, 50f);
            mRP.skipMainHubSeed = true;
            gen.InitHorizonOnline(mRP);

            var inheritedForGrid = new List<List<RoadPoint>>();
            for (int i = 0; i < medievalRoadsArchive.Count; i++)
                if (!medievalRoadsArchive[i].insideWall) inheritedForGrid.Add(medievalRoadsArchive[i].pts);
            for (int i = 0; i < ringBoulevardRoads.Count; i++) inheritedForGrid.Add(ringBoulevardRoads[i].pts);
            for (int i = 0; i < upgradedTradeRoads.Count; i++) inheritedForGrid.Add(upgradedTradeRoads[i].pts);
            gen.RegisterInheritedRoads(inheritedForGrid, medievalWall?.verts);

            var outerTips = new List<OuterTip>();
            if (outerMode == "inherit_arterial")
            {
                var outerRoads = new List<List<RoadPoint>>();
                for (int i = 0; i < medievalRoadsArchive.Count; i++)
                    if (!medievalRoadsArchive[i].insideWall) outerRoads.Add(medievalRoadsArchive[i].pts);
                for (int i = 0; i < upgradedTradeRoads.Count; i++) outerRoads.Add(upgradedTradeRoads[i].pts);

                for (int ri = 0; ri < outerRoads.Count; ri++)
                {
                    var pts = outerRoads[ri];
                    if (pts.Count < 2) continue;
                    var pStart = pts[0]; var pEnd = pts[pts.Count - 1];
                    float rStart = Vec2.Hypot(pStart.x, pStart.y), rEnd = Vec2.Hypot(pEnd.x, pEnd.y);
                    if (rEnd >= rStart && rEnd > historicCoreRadius * 0.92f)
                    {
                        var prev = pts[pts.Count - 2];
                        outerTips.Add(new OuterTip { x = pEnd.x, y = pEnd.y, dx = pEnd.x - prev.x, dy = pEnd.y - prev.y, r = rEnd });
                    }
                    else if (rStart > historicCoreRadius * 0.92f)
                    {
                        var next = pts[1];
                        outerTips.Add(new OuterTip { x = pStart.x, y = pStart.y, dx = pStart.x - next.x, dy = pStart.y - next.y, r = rStart });
                    }
                }
                outerTips.Sort((a, b) => b.r.CompareTo(a.r));
                var chosen = new List<OuterTip>();
                for (int i = 0; i < outerTips.Count && chosen.Count < 64; i++)
                {
                    var t = outerTips[i];
                    bool close = false;
                    for (int j = 0; j < chosen.Count; j++)
                        if (Vec2.Hypot(chosen[j].x - t.x, chosen[j].y - t.y) < 75f) { close = true; break; }
                    if (close) continue;
                    chosen.Add(t);
                    gen.SpawnOutwardContinuation(t.x, t.y, t.dx, t.dy, "major");
                }
            }

            var seededAngles = new List<float>(outerTips.Count + medievalGates.Count);
            for (int i = 0; i < outerTips.Count; i++) seededAngles.Add(Mathf.Atan2(outerTips[i].y, outerTips[i].x));
            for (int i = 0; i < medievalGates.Count; i++)
            {
                var g = medievalGates[i];
                float r = Vec2.Hypot(g.x, g.y); if (r < 1e-4f) r = 1f;
                float gx = g.x + (g.x / r) * 24f, gy = g.y + (g.y / r) * 24f;
                bool nearTip = false;
                for (int j = 0; j < outerTips.Count; j++)
                    if (Vec2.Hypot(outerTips[j].x - gx, outerTips[j].y - gy) < 260f) { nearTip = true; break; }
                if (outerMode == "clear_regrid" || !nearTip)
                {
                    gen.SpawnOutwardContinuation(gx, gy, g.x / r, g.y / r, "major");
                    seededAngles.Add(Mathf.Atan2(gy, gx));
                }
            }

            float baseWallR = Mathf.Max(360f, historicCoreRadius > 0f ? historicCoreRadius : 420f);
            for (int sIdx = 0; sIdx < 8; sIdx++)
            {
                float ang = (sIdx / 8f) * Mathf.PI * 2f - Mathf.PI;
                bool covered = false;
                for (int j = 0; j < seededAngles.Count; j++)
                {
                    float diff = Mathf.Abs(seededAngles[j] - ang);
                    if (diff > Mathf.PI) diff = Mathf.PI * 2f - diff;
                    if (diff < 0.42f) { covered = true; break; }
                }
                if (!covered)
                {
                    gen.SpawnOutwardContinuation(Mathf.Cos(ang) * (baseWallR + 40f), Mathf.Sin(ang) * (baseWallR + 40f), Mathf.Cos(ang), Mathf.Sin(ang), "major");
                }
            }

            IngestPlanned(gen.ExpandHorizonTo(horizonR, activeCorridors));
            CommitModernSegments();
            UpdateStats();
        }

        void StepCoreModernization()
        {
            int mAge = totalMonths - eraModernStartMonth;
            if (mAge < 6 || medievalRoadsArchive.Count == 0) return;
            float rate = field.eraParams.coreUpgradeRate;

            var upgradable = new List<ArchivedRoad>();
            var remaining = new List<ArchivedRoad>();
            for (int i = 0; i < medievalRoadsArchive.Count; i++)
            {
                var r = medievalRoadsArchive[i];
                if (!r.preservedHistoric && (r.tier == "major" || r.tier == "arterial"))
                {
                    upgradable.Add(r);
                    if (!r.upgraded) remaining.Add(r);
                }
            }
            if (upgradable.Count == 0) { coreUpgradePct = 0; return; }
            remaining.Sort((a, b) => b.upgradePriority.CompareTo(a.upgradePriority));
            int batch = Mathf.Max(1, Mathf.RoundToInt(upgradable.Count * 0.045f * rate));
            for (int i = 0; i < Mathf.Min(batch, remaining.Count); i++) remaining[i].upgraded = true;

            int done = 0;
            for (int i = 0; i < upgradable.Count; i++) if (upgradable[i].upgraded) done++;
            coreUpgradePct = Mathf.RoundToInt((float)done / upgradable.Count * 100f);
            if (mAge >= 24 && eraPhase == "modern_sprawl") eraPhase = "modern_metropolis";
        }

        public void UpdateStats()
        {
            _graphDirty = true;
            // v9.12 O(1) 增量统计（告别每月 2 次全表扫描 60,000+ 段 plannedSegments！）
            int builtSegs = _builtSegCount;
            int plannedSegs = activePlannedSegments.Count;
            int diamM = Mathf.RoundToInt(_maxBuiltR * 2f);
            string km = diamM >= 1000 ? $"{diamM / 1000f:F1}km" : $"{diamM}m";
            string stageLabel;
            if (timeline.Current != null)
            {
                var curSt = timeline.Current;
                stageLabel = $"[{curSt.id}] {curSt.name} ({km})";
            }
            else stageLabel = isMedieval ? $"中世纪古城 ({km})" : $"现代多中心路网 ({km})";

            var ds = field.highwayNet.demandStats;
            stats = new SimStats
            {
                builtSegs = builtSegs,
                plannedSegs = plannedSegs,
                highways = timedHighways.Count,
                jct3Way = ds.jct3Way,
                jct4Way = ds.jct4Way,
                serviceICs = ds.serviceICs,
                elevatedPct = ds.elevatedPct,
                tunnelPct = ds.tunnelPct,
                tradeRoads = tradeRoads.Count,
                diameterM = diamM,
                stageLabel = stageLabel,
            };
        }

        public UnifiedRoadGraph EnsureRoadGraph()
        {
            if (_graphDirty)
            {
                roadGraph.BuildFromSim(this);
                _graphDirty = false;
            }
            return roadGraph;
        }

        public UnifiedRoadGraph.PathResult FindPath(Vec2 startPt, Vec2 endPt)
        {
            EnsureRoadGraph();
            return roadGraph.FindPath(startPt, endPt);
        }
    }
}
