using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;

namespace PathfindingV8.Core
{
    public sealed class PathRequest
    {
        public object Agent;
        public int StartNode;
        public int GoalNode;
        public bool Cacheable;
        public Action<object, CachedPath> OnComplete;
        public Action<object> OnFail;
    }

    public sealed class PathRequestPipeline
    {
        public readonly INavigationSpace Space;
        public readonly ITraversalCostProvider Cost;
        public readonly IPathfindingStrategy Strategy;
        public readonly IPathCache Cache;
        public readonly PathfinderWorkspacePool WorkspacePool;
        public readonly FramePathJobBarrier Barrier;

        public int FrameQuota = 6;
        public int WorkerThreads = 1;
        public string ConcurrentMode = "FrameQuota+WorkspacePool";

        public long TotalRequests;
        public long LruHits;
        public long CoalescedHits;
        public long MacroSolves;
        public float LastFramePfMs;
        public int QueueLength => _queue.Count;

        readonly Queue<Job> _queue = new Queue<Job>();
        readonly Dictionary<PathCacheKey, Job> _coalesce = new Dictionary<PathCacheKey, Job>();
        readonly object _lock = new object();
        readonly byte[] _recent = new byte[200];
        int _recentIdx, _recentCount;

        sealed class Job
        {
            public PathCacheKey Key;
            public int Start, Goal;
            public bool IsCanonical;
            public readonly List<PathRequest> Waiters = new List<PathRequest>();
        }

        public PathRequestPipeline(
            INavigationSpace space,
            ITraversalCostProvider cost,
            IPathfindingStrategy strategy,
            IPathCache cache,
            PathfinderWorkspacePool pool,
            FramePathJobBarrier barrier)
        {
            Space = space;
            Cost = cost;
            Strategy = strategy;
            Cache = cache;
            WorkspacePool = pool;
            Barrier = barrier;
        }

        public int RecentHitRatePercent()
        {
            if (_recentCount == 0) return 0;
            int hits = 0;
            for (int i = 0; i < _recentCount; i++) hits += _recent[i];
            return (hits * 100) / _recentCount;
        }

        public int CumHitRatePercent()
        {
            if (TotalRequests == 0) return 0;
            return (int)((LruHits + CoalescedHits) * 100 / TotalRequests);
        }

        void RecordOutcome(bool hit)
        {
            _recent[_recentIdx] = (byte)(hit ? 1 : 0);
            _recentIdx = (_recentIdx + 1) % _recent.Length;
            if (_recentCount < _recent.Length) _recentCount++;
        }

        /// <summary>O(1) 连通域预检：失败返回 false 且不入队。</summary>
        public bool IsReachable(int start, int goal)
        {
            if (!Space.IsPassable(start) || !Space.IsPassable(goal)) return false;
            return Space.GetRegion(start) == Space.GetRegion(goal);
        }

        public bool TryRequest(PathRequest req)
        {
            if (!IsReachable(req.StartNode, req.GoalNode))
                return false;

            Interlocked.Increment(ref TotalRequests);
            bool isCanonical = req.Cacheable && Space.IsBuilding(req.StartNode) && Space.IsBuilding(req.GoalNode);
            var key = new PathCacheKey(Cost.ProfileId, req.StartNode, req.GoalNode);

            if (isCanonical)
            {
                var cached = Cache.TryGet(key, Space);
                if (cached != null)
                {
                    Interlocked.Increment(ref LruHits);
                    RecordOutcome(true);
                    req.OnComplete?.Invoke(req.Agent, cached);
                    return true;
                }
            }

            lock (_lock)
            {
                if (_coalesce.TryGetValue(key, out var existing))
                {
                    existing.Waiters.Add(req);
                    Interlocked.Increment(ref CoalescedHits);
                    RecordOutcome(true);
                    return true;
                }

                RecordOutcome(false);
                var job = new Job
                {
                    Key = key,
                    Start = req.StartNode,
                    Goal = req.GoalNode,
                    IsCanonical = isCanonical
                };
                job.Waiters.Add(req);
                _queue.Enqueue(job);
                _coalesce[key] = job;
            }
            return true;
        }

        public void ProcessFrame()
        {
            var sw = Stopwatch.StartNew();
            int processed = 0;
            while (processed < FrameQuota)
            {
                Job job;
                lock (_lock)
                {
                    if (_queue.Count == 0) break;
                    job = _queue.Dequeue();
                    _coalesce.Remove(job.Key);
                }

                Barrier.BeginJob();
                try
                {
                    CachedPath entry = null;
                    if (job.IsCanonical)
                        entry = Cache.TryGet(job.Key, Space);

                    if (entry == null)
                    {
                        var ws = WorkspacePool.Rent();
                        try
                        {
                            int len = Strategy.FindPath(Space, Cost, ws, job.Start, job.Goal, ws.OutPathBuf);
                            Interlocked.Increment(ref MacroSolves);
                            if (len > 0)
                            {
                                var path = new int[len];
                                Array.Copy(ws.OutPathBuf, path, len);
                                if (job.IsCanonical)
                                {
                                    Cache.Put(job.Key, path, Space);
                                    entry = Cache.TryGet(job.Key, Space) ?? new CachedPath
                                    {
                                        Path = path,
                                        Versions = Snapshot(path)
                                    };
                                }
                                else
                                {
                                    entry = new CachedPath { Path = path, Versions = Snapshot(path) };
                                }
                            }
                        }
                        finally
                        {
                            WorkspacePool.Return(ws);
                        }
                        processed++;
                    }
                    else
                    {
                        Interlocked.Increment(ref LruHits);
                    }

                    foreach (var w in job.Waiters)
                    {
                        if (entry != null) w.OnComplete?.Invoke(w.Agent, entry);
                        else w.OnFail?.Invoke(w.Agent);
                    }
                }
                finally
                {
                    Barrier.EndJob();
                }
            }
            LastFramePfMs = (float)sw.Elapsed.TotalMilliseconds;
        }

        uint[] Snapshot(int[] path)
        {
            var v = new uint[path.Length];
            for (int i = 0; i < path.Length; i++) v[i] = (uint)Space.GetVersion(path[i]);
            return v;
        }

        public void DrainBarrier() => Barrier.WaitAll();
    }
}
