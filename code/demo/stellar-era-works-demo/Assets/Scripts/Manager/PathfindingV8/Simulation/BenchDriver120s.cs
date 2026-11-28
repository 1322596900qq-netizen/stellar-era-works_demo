using System;
using PathfindingV8.Core;

namespace PathfindingV8.Simulation
{
    /// <summary>固定 seed 的 120s 自动化压测世界（纯逻辑，可被 UnityView 驱动）。</summary>
    public sealed class BenchDriver120s
    {
        public const int DefaultSeed = 20261126;
        public const int AgentCount = 100;
        public const float Duration = 120f;

        public readonly int Seed;
        public readonly FlatChunkGridSpace Space;
        public readonly TownGenerator7Zones Town;
        public readonly PathRequestPipeline Pipe;
        public readonly AgentNavigation Agents;
        public readonly MutationRecovery Mutator;
        public readonly StructuredBenchLogger Log;
        public readonly DeterministicRng Rng;
        public readonly FramePathJobBarrier Barrier;

        public float Time;
        int _mutIndex;
        static readonly (float t, MutationMode mode)[] Schedule =
        {
            (30f, MutationMode.Mountain), (40f, MutationMode.Chasm), (50f, MutationMode.Road),
            (60f, MutationMode.Mountain), (70f, MutationMode.Chasm), (80f, MutationMode.Road),
            (90f, MutationMode.Mountain), (100f, MutationMode.Chasm), (110f, MutationMode.Road),
        };

        /// <summary>已触发的突变次数（用于表现层判断是否需要重建地形网格）。</summary>
        public int MutationCount => _mutIndex;
        /// <summary>最近一次触发的突变类型。</summary>
        public MutationMode LastMutationMode { get; private set; }

        float _nextTick = 1f;
        int _warnCount;
        float _hitAt30 = -1;
        readonly System.Collections.Generic.List<int> _valleyHits = new System.Collections.Generic.List<int>();

        public BenchDriver120s(string logPath, int seed = DefaultSeed, int workerThreads = 2)
        {
            Seed = seed;
            Rng = new DeterministicRng(seed);
            Space = new FlatChunkGridSpace();
            Town = new TownGenerator7Zones(Space, Rng);
            Town.Generate();

            Barrier = new FramePathJobBarrier();
            var pool = new PathfinderWorkspacePool(Space.NodeCount, Math.Max(2, workerThreads));
            var cost = new MedievalPedestrianCostProvider();
            var strat = new HpaStarPathfinder(new LightweightChunkMicroRefiner());
            var cache = new VersionedLruPathCache(512);
            Pipe = new PathRequestPipeline(Space, cost, strat, cache, pool, Barrier)
            {
                FrameQuota = 6,
                WorkerThreads = workerThreads,
                ConcurrentMode = "FrameQuota+WorkspacePool"
            };
            Agents = new AgentNavigation(Pipe);
            Agents.Spawn(AgentCount, Town, new DeterministicRng(seed ^ 0x5F3759D));
            Mutator = new MutationRecovery(Space, Barrier, new DeterministicRng(seed ^ 0x85EBCA6), Town.RoadCells);
            Log = new StructuredBenchLogger(logPath);
        }

        public bool BootAndSelfTest()
        {
            var tests = new CoreSelfTests().RunAll();
            int pass = 0;
            for (int i = 0; i < tests.Length; i++)
            {
                var t = tests[i];
                if (t.Pass) pass++;
                Log.Line("SELFTEST", (i + 1) + "/5 " + (t.Pass ? "PASS" : "FAIL") + " " + t.Name + " | " + t.Detail);
            }
            Log.Line("SELFTEST", "RESULT " + pass + "/5 " + (pass == 5 ? "PASS" : "FAIL"));
            if (pass != 5) return false;

            Log.Line("INIT", string.Format(
                "seed={0} grid={1}x{1} cells={2} chunks={3} buildings={4} agents={5} lruCap={6} frameQuota={7} ConcurrentMode={8} WorkerThreads={9} zones=core:{10}/com:{11}/res:{12}/for:{13}/ind:{14}/agr:{15}/ht:{16}",
                Seed, Space.GridW, FlatChunkGridSpace.WorldCells, Space.NodeCount, Town.AllBuildings.Count, Agents.Agents.Count,
                Pipe.Cache.Capacity, Pipe.FrameQuota, Pipe.ConcurrentMode, Pipe.WorkerThreads,
                Town.Zones["core"].Count, Town.Zones["commercial"].Count, Town.Zones["residential"].Count,
                Town.Zones["forest"].Count, Town.Zones["industrial"].Count, Town.Zones["agriculture"].Count, Town.Zones["hightech"].Count));
            return true;
        }

        public void Tick(float dt)
        {
            Time += dt;
            Pipe.ProcessFrame();
            Agents.Update(dt);

            // 突变档期无限循环：30/40/…/110s 为一轮，之后按 120s 周期复读，
            // 保证长时间运行（不再有 120s 上限）时山体/天堑/道路持续变化。
            while (true)
            {
                int idx = _mutIndex % Schedule.Length;
                float at = Schedule[idx].t + (_mutIndex / Schedule.Length) * Duration;
                if (Time + 1e-4f < at) break;

                var mode = Schedule[idx].mode;
                var r = Mutator.Mutate10Percent(mode, Agents);
                int round = _mutIndex / 3 + 1;
                Log.Line("EVENT", string.Format(
                    "t={0:F1}s round={1} type={2} changed={3} pct~10 relocated={4} regionMs={5:F2} versionsBumped={3}",
                    at, round, r.Label, r.Changed, r.Relocated, r.RegionRebuildMs));
                LastMutationMode = mode;
                _mutIndex++;
            }

            if (Time >= _nextTick)
            {
                WriteTick();
                if (Math.Abs(Time - 30f) < 1.1f && _hitAt30 < 0)
                    _hitAt30 = Pipe.RecentHitRatePercent();
                if (_mutIndex > 0)
                {
                    int rh = Pipe.RecentHitRatePercent();
                    if (rh < 40)
                    {
                        _warnCount++;
                        Log.Line("WARN", "t=" + Time.ToString("F1") + "s recent200HitRate=" + rh + "% < 40");
                    }
                }
                if (Pipe.LastFramePfMs > 4f)
                {
                    _warnCount++;
                    Log.Line("WARN", "t=" + Time.ToString("F1") + "s pfMs=" + Pipe.LastFramePfMs.ToString("F2") + " > 4.0");
                }
                _nextTick += 1f;
            }
        }

        void WriteTick()
        {
            int onRoad = Agents.CountOnRoad();
            int cool = Agents.CountCooldown();
            int onWild = Agents.Agents.Count - onRoad;
            Log.Line("TICK", string.Format(
                "t={0:F0}s totalReq={1} lruHits={2} coalesced={3} cumHitRate={4}% recent200HitRate={5}% stale={6} queueLen={7} pfMs={8:F2} lruSize={9}/{10} onRoad={11} onWild={12} cooldown={13} macroSolves={14}",
                Math.Floor(Time), Pipe.TotalRequests, Pipe.LruHits, Pipe.CoalescedHits,
                Pipe.CumHitRatePercent(), Pipe.RecentHitRatePercent(), Pipe.Cache.StaleInvalidations,
                Pipe.QueueLength, Pipe.LastFramePfMs, Pipe.Cache.Count, Pipe.Cache.Capacity,
                onRoad, onWild, cool, Pipe.MacroSolves));
        }

        public void Finish()
        {
            WriteTick();
            Log.Line("SUMMARY", string.Format(
                "duration={0:F0}s hitAt30s={1}% finalCum={2}% finalRecent200={3}% totalReq={4} lruHits={5} coalesced={6} stale={7} macroSolves={8} warns={9} agents={10} buildings={11} seed={12}",
                Time, _hitAt30, Pipe.CumHitRatePercent(), Pipe.RecentHitRatePercent(),
                Pipe.TotalRequests, Pipe.LruHits, Pipe.CoalescedHits, Pipe.Cache.StaleInvalidations,
                Pipe.MacroSolves, _warnCount, Agents.Agents.Count, Town.AllBuildings.Count, Seed));
            Log.Flush();
        }
    }
}
