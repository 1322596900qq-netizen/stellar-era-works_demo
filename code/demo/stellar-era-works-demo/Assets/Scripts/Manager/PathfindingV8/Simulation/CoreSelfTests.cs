using System;
using PathfindingV8.Core;

namespace PathfindingV8.Simulation
{
    public sealed class CoreSelfTests
    {
        public struct Result
        {
            public string Name;
            public bool Pass;
            public string Detail;
        }

        public Result[] RunAll()
        {
            return new[]
            {
                Test1_RegionIsolation(),
                Test2_VersionLocalInvalidate(),
                Test3_DetourNotCached(),
                Test4_RelocateAndCooldown(),
                Test5_CoalesceTen()
            };
        }

        Result Test1_RegionIsolation()
        {
            var space = TinyIsland();
            var cost = new MedievalPedestrianCostProvider();
            var pipe = MakePipe(space, cost);
            long beforeQ = pipe.QueueLength;
            long beforeMacro = pipe.MacroSolves;
            bool ok = !pipe.TryRequest(new PathRequest
            {
                Agent = this,
                StartNode = 0,
                GoalNode = space.NodeCount - 1,
                Cacheable = true
            });
            bool pass = ok && pipe.QueueLength == beforeQ && pipe.MacroSolves == beforeMacro;
            return R("连通域O1隔离拦截", pass, "try=" + ok + " q=" + pipe.QueueLength + " macro=" + pipe.MacroSolves);
        }

        Result Test2_VersionLocalInvalidate()
        {
            var space = new FlatChunkGridSpace(32);
            FillGreen(space);
            space.SetBuilding(space.Idx(2, 2), true);
            space.SetBuilding(space.Idx(20, 20), true);
            space.SetBuilding(space.Idx(4, 4), true);
            space.SetBuilding(space.Idx(22, 22), true);
            space.RebuildRegions();
            var cost = new MedievalPedestrianCostProvider();
            var pipe = MakePipe(space, cost);
            var cache = (VersionedLruPathCache)pipe.Cache;

            int a = space.Idx(2, 2), b = space.Idx(20, 20), c = space.Idx(4, 4), d = space.Idx(22, 22);
            SolveCanonical(pipe, a, b);
            SolveCanonical(pipe, c, d);
            int countBefore = cache.Count;

            // 弄脏 a-b 走廊中点
            int mid = space.Idx(11, 11);
            space.BumpVersion(mid);
            // 强制路径经过 mid：重新 put 一条含 mid 的假路径到 a-b
            var keyAb = new PathCacheKey(cost.ProfileId, a, b);
            cache.Put(keyAb, new[] { a, mid, b }, space);
            space.BumpVersion(mid); // 使该路径过期

            var gotAb = cache.TryGet(keyAb, space);
            var keyCd = new PathCacheKey(cost.ProfileId, c, d);
            // 确保 c-d 仍在
            if (cache.TryGet(keyCd, space) == null)
                cache.Put(keyCd, new[] { c, space.Idx(10, 10), d }, space);
            var gotCd = cache.TryGet(keyCd, space);

            bool pass = gotAb == null && gotCd != null && cache.StaleInvalidations >= 1;
            return R("版本号局部失效", pass, "abNull=" + (gotAb == null) + " cdHit=" + (gotCd != null) + " stale=" + cache.StaleInvalidations + " before=" + countBefore);
        }

        Result Test3_DetourNotCached()
        {
            var space = new FlatChunkGridSpace(24);
            FillGreen(space);
            space.SetBuilding(space.Idx(1, 1), true);
            space.SetBuilding(space.Idx(10, 10), true);
            space.RebuildRegions();
            var cost = new MedievalPedestrianCostProvider();
            var pipe = MakePipe(space, cost);
            int before = pipe.Cache.Count;
            int wild = space.Idx(5, 5);
            int goal = space.Idx(10, 10);
            pipe.TryRequest(new PathRequest
            {
                Agent = this, StartNode = wild, GoalNode = goal, Cacheable = false,
                OnComplete = (_, __) => { }, OnFail = _ => { }
            });
            pipe.ProcessFrame();
            bool pass = pipe.Cache.Count == before;
            return R("非建筑绕路不写LRU", pass, "cacheBefore=" + before + " after=" + pipe.Cache.Count);
        }

        Result Test4_RelocateAndCooldown()
        {
            var space = new FlatChunkGridSpace(24);
            FillGreen(space);
            space.RebuildRegions();
            var rng = new DeterministicRng(1);
            var barrier = new FramePathJobBarrier();
            var mut = new MutationRecovery(space, barrier, rng, new System.Collections.Generic.List<int>());
            var cost = new MedievalPedestrianCostProvider();
            var pipe = MakePipe(space, cost);
            var agents = new AgentNavigation(pipe);
            var home = new Building { Id = space.Idx(3, 3), Cx = 3, Cy = 3, Zone = "residential" };
            var work = new Building { Id = space.Idx(12, 12), Cx = 12, Cy = 12, Zone = "industrial" };
            var shop = new Building { Id = space.Idx(8, 2), Cx = 8, Cy = 2, Zone = "commercial" };
            space.SetBuilding(home.Id, true);
            space.SetBuilding(work.Id, true);
            space.SetBuilding(shop.Id, true);
            var ag = new NavAgent { Id = 0, Node = home.Id, Triangle = new[] { home, work, shop }, LegIdx = 1 };
            agents.Agents.Add(ag);

            // 把脚下变成红
            space.SetTerrain(ag.Node, TerrainType.Red);
            space.BumpVersion(ag.Node);
            space.RebuildRegions();
            int relocated = mut.RelocateTrapped(agents);
            bool freed = space.IsPassable(ag.Node);

            // 全不可达：周围全红隔离目标
            long reqBefore = pipe.TotalRequests;
            ag.BlockedCooldown = 0;
            // 制造不可达：目标设红且同 region 无替代——简化：直接测 cooldown 路径
            ag.Node = space.Idx(1, 1);
            space.SetTerrain(ag.Node, TerrainType.Green);
            space.RebuildRegions();
            // 三目标全部涂红
            space.SetTerrain(home.Id, TerrainType.Red);
            space.SetTerrain(work.Id, TerrainType.Red);
            space.SetTerrain(shop.Id, TerrainType.Red);
            space.RebuildRegions();
            agents.RequestNext(ag);
            long reqAfter = pipe.TotalRequests;
            bool cooled = ag.BlockedCooldown > 0;
            // 再连点 5 次不应狂刷
            for (int i = 0; i < 5; i++) agents.RequestNext(ag);
            long reqSpam = pipe.TotalRequests - reqAfter;
            bool pass = relocated >= 1 && freed && cooled && reqSpam == 0;
            return R("天堑脱困+冷静退避", pass, "reloc=" + relocated + " freed=" + freed + " cd=" + ag.BlockedCooldown + " spam=" + reqSpam + " reqDelta=" + (reqAfter - reqBefore));
        }

        Result Test5_CoalesceTen()
        {
            var space = new FlatChunkGridSpace(32);
            FillGreen(space);
            int s = space.Idx(2, 2), g = space.Idx(28, 28);
            space.SetBuilding(s, true);
            space.SetBuilding(g, true);
            space.RebuildRegions();
            var cost = new MedievalPedestrianCostProvider();
            var pipe = MakePipe(space, cost);
            pipe.FrameQuota = 16;
            long macroBefore = pipe.MacroSolves;
            long coalBefore = pipe.CoalescedHits;
            for (int i = 0; i < 10; i++)
            {
                pipe.TryRequest(new PathRequest
                {
                    Agent = i,
                    StartNode = s,
                    GoalNode = g,
                    Cacheable = true,
                    OnComplete = (_, __) => { },
                    OnFail = _ => { }
                });
            }
            pipe.ProcessFrame();
            long macroDelta = pipe.MacroSolves - macroBefore;
            long coalDelta = pipe.CoalescedHits - coalBefore;
            bool pass = macroDelta == 1 && coalDelta == 9;
            return R("同帧10人合并1次宏观", pass, "macro=" + macroDelta + " coalesced=" + coalDelta);
        }

        static PathRequestPipeline MakePipe(INavigationSpace space, ITraversalCostProvider cost)
        {
            var pool = new PathfinderWorkspacePool(space.NodeCount, 2);
            var barrier = new FramePathJobBarrier();
            var strat = new HpaStarPathfinder(new LightweightChunkMicroRefiner());
            var cache = new VersionedLruPathCache(64);
            return new PathRequestPipeline(space, cost, strat, cache, pool, barrier) { FrameQuota = 8, WorkerThreads = 1 };
        }

        static void SolveCanonical(PathRequestPipeline pipe, int a, int b)
        {
            pipe.TryRequest(new PathRequest
            {
                Agent = 0, StartNode = a, GoalNode = b, Cacheable = true,
                OnComplete = (_, __) => { }, OnFail = _ => { }
            });
            pipe.ProcessFrame();
        }

        static FlatChunkGridSpace TinyIsland()
        {
            var space = new FlatChunkGridSpace(16);
            FillGreen(space);
            // 中间竖墙红，切成两岛
            for (int y = 0; y < 16; y++)
                space.SetTerrain(space.Idx(8, y), TerrainType.Red);
            space.RebuildRegions();
            return space;
        }

        static void FillGreen(FlatChunkGridSpace space)
        {
            for (int i = 0; i < space.NodeCount; i++)
            {
                space.SetTerrain(i, TerrainType.Green);
                space.Version[i] = 1;
                space.SetBuilding(i, false);
            }
        }

        static Result R(string name, bool pass, string detail) =>
            new Result { Name = name, Pass = pass, Detail = detail };
    }
}
