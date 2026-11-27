using System;
using System.Collections.Generic;

/// <summary>展示用四种搜索策略。A* 与 Dijkstra 用真实地形代价，BFS 只看步数，贪心只看离终点远近。</summary>
public enum SearchAlgorithm
{
    AStar = 0,
    Dijkstra = 1,
    Bfs = 2,
    Greedy = 3,
}

/// <summary>一次搜索的完整结果：路径、访问顺序、真实路径代价与耗时。</summary>
public sealed class SearchResult
{
    public SearchAlgorithm Algo;
    public bool Found;
    public float Cost;
    public double Ms;
    public readonly List<int> Path = new List<int>();
    /// <summary>节点被弹出/关闭的顺序，用于逐帧回放搜索过程。</summary>
    public readonly List<int> VisitOrder = new List<int>();

    public int PathLength => Path.Count;
}

/// <summary>
/// 44×44 网格上的 A* / Dijkstra / BFS / Greedy。
/// 8 邻域、禁止贴角穿越；每条边的代价 = 格距 × 目标格地形倍率。
/// 所有数据结构都在每次调用内新建（约 2k 格，开销可忽略），避免跨次搜索串状态。
/// </summary>
public static class GridSearch
{
    static readonly int[] Dx = { 1, -1, 0, 0, 1, -1, 1, -1 };
    static readonly int[] Dz = { 0, 0, 1, -1, 1, 1, -1, -1 };
    static readonly float[] StepMul = { 1f, 1f, 1f, 1f, 1.41421356f, 1.41421356f, 1.41421356f, 1.41421356f };

    const int N = SearchGrid.N;
    const float Cell = SearchGrid.CellSize;

    public static SearchResult Run(SearchGrid grid, SearchAlgorithm algo, int start, int goal)
    {
        var result = new SearchResult { Algo = algo };
        var sw = System.Diagnostics.Stopwatch.StartNew();

        int n = N * N;
        if (start < 0 || goal < 0 || start >= n || goal >= n)
        {
            sw.Stop();
            result.Ms = sw.Elapsed.TotalMilliseconds;
            return result;
        }
        if (!grid.IsWalkable(start) || !grid.IsWalkable(goal))
        {
            sw.Stop();
            result.Ms = sw.Elapsed.TotalMilliseconds;
            return result;
        }

        float[] g = new float[n];
        int[] parent = new int[n];
        bool[] seen = new bool[n];
        bool[] closed = new bool[n];
        for (int i = 0; i < n; i++) { g[i] = float.PositiveInfinity; parent[i] = -1; }

        g[start] = 0f;
        seen[start] = true;
        bool found = start == goal;

        if (!found)
        {
            if (algo == SearchAlgorithm.Bfs)
                found = RunBfs(grid, start, goal, g, parent, seen, closed, result.VisitOrder);
            else
                found = RunBestFirst(grid, algo, start, goal, g, parent, seen, closed, result.VisitOrder);
        }
        else
        {
            result.VisitOrder.Add(start);
        }

        result.Found = found;
        if (found)
        {
            var rev = new List<int>();
            for (int c = goal; c != -1; c = parent[c]) rev.Add(c);
            rev.Reverse();
            result.Path.AddRange(rev);
            result.Cost = PathCost(grid, result.Path);
        }

        sw.Stop();
        result.Ms = sw.Elapsed.TotalMilliseconds;
        return result;
    }

    /// <summary>A* / Dijkstra / Greedy 共用堆框架，只有排序键不同。</summary>
    static bool RunBestFirst(SearchGrid grid, SearchAlgorithm algo, int start, int goal,
        float[] g, int[] parent, bool[] seen, bool[] closed, List<int> visitOrder)
    {
        int n = N * N;
        var heap = new MinHeap(n * 4 + 16);
        SearchGrid.CellXZ(goal, out int gx, out int gz);
        heap.Push(start, Key(algo, 0f, Heuristic(start, gx, gz)));

        while (heap.Count > 0)
        {
            int cur = heap.Pop();
            if (cur < 0 || cur >= n || closed[cur]) continue;
            closed[cur] = true;
            visitOrder.Add(cur);
            if (cur == goal) return true;

            SearchGrid.CellXZ(cur, out int cx, out int cz);
            float cg = g[cur];
            for (int d = 0; d < 8; d++)
            {
                int nx = cx + Dx[d], nz = cz + Dz[d];
                if (!grid.InBounds(nx, nz)) continue;
                int nid = SearchGrid.Idx(nx, nz);
                if (closed[nid] || !grid.IsWalkable(nid)) continue;
                if (d >= 4)
                {
                    // 禁止贴着两堵墙的角穿过去
                    if (!grid.IsWalkable(SearchGrid.Idx(nx, cz)) || !grid.IsWalkable(SearchGrid.Idx(cx, nz))) continue;
                }

                float ng = cg + StepMul[d] * Cell * grid.Cost(nid);
                if (seen[nid] && ng >= g[nid]) continue;

                seen[nid] = true;
                g[nid] = ng;
                parent[nid] = cur;
                float h = Heuristic(nid, gx, gz);
                heap.Push(nid, Key(algo, ng, h));
            }
        }
        return false;
    }

    static bool RunBfs(SearchGrid grid, int start, int goal,
        float[] g, int[] parent, bool[] seen, bool[] closed, List<int> visitOrder)
    {
        var q = new Queue<int>();
        q.Enqueue(start);
        seen[start] = true;
        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            if (closed[cur]) continue;
            closed[cur] = true;
            visitOrder.Add(cur);
            if (cur == goal) return true;

            SearchGrid.CellXZ(cur, out int cx, out int cz);
            for (int d = 0; d < 8; d++)
            {
                int nx = cx + Dx[d], nz = cz + Dz[d];
                if (!grid.InBounds(nx, nz)) continue;
                int nid = SearchGrid.Idx(nx, nz);
                if (seen[nid] || !grid.IsWalkable(nid)) continue;
                if (d >= 4)
                {
                    if (!grid.IsWalkable(SearchGrid.Idx(nx, cz)) || !grid.IsWalkable(SearchGrid.Idx(cx, nz))) continue;
                }
                seen[nid] = true;
                g[nid] = g[cur] + 1f;
                parent[nid] = cur;
                q.Enqueue(nid);
            }
        }
        return false;
    }

    static float Key(SearchAlgorithm algo, float g, float h)
    {
        switch (algo)
        {
            case SearchAlgorithm.Dijkstra: return g;
            case SearchAlgorithm.Greedy: return h + g * 0.0001f;
            default: return g + h + h * 0.001f;
        }
    }

    static float Heuristic(int id, int gx, int gz)
    {
        SearchGrid.CellXZ(id, out int x, out int z);
        int dx = Math.Abs(gx - x), dz = Math.Abs(gz - z);
        int diag = Math.Min(dx, dz);
        int straight = Math.Max(dx, dz) - diag;
        // 最小地形倍率 0.65（道路），保证启发式可采纳
        return (diag * 1.41421356f + straight) * Cell * 0.65f;
    }

    static float PathCost(SearchGrid grid, List<int> path)
    {
        float c = 0f;
        for (int i = 1; i < path.Count; i++)
        {
            SearchGrid.CellXZ(path[i - 1], out int ax, out int az);
            SearchGrid.CellXZ(path[i], out int bx, out int bz);
            bool diagonal = ax != bx && az != bz;
            c += (diagonal ? 1.41421356f : 1f) * Cell * grid.Cost(path[i]);
        }
        return c;
    }

    /// <summary>极简二叉最小堆（允许重复节点，弹出时用 closed 去重）。</summary>
    sealed class MinHeap
    {
        readonly int[] _ids;
        readonly float[] _keys;
        int _count;

        public MinHeap(int capacity)
        {
            _ids = new int[capacity];
            _keys = new float[capacity];
        }

        public int Count => _count;

        public void Push(int id, float key)
        {
            if (_count >= _ids.Length) return;
            int i = _count++;
            _ids[i] = id;
            _keys[i] = key;
            while (i > 0)
            {
                int p = (i - 1) >> 1;
                if (_keys[p] <= _keys[i]) break;
                Swap(i, p);
                i = p;
            }
        }

        public int Pop()
        {
            int top = _ids[0];
            _count--;
            if (_count > 0)
            {
                _ids[0] = _ids[_count];
                _keys[0] = _keys[_count];
                int i = 0;
                while (true)
                {
                    int l = (i << 1) + 1, r = l + 1, small = i;
                    if (l < _count && _keys[l] < _keys[small]) small = l;
                    if (r < _count && _keys[r] < _keys[small]) small = r;
                    if (small == i) break;
                    Swap(i, small);
                    i = small;
                }
            }
            return top;
        }

        void Swap(int a, int b)
        {
            int ti = _ids[a]; _ids[a] = _ids[b]; _ids[b] = ti;
            float tk = _keys[a]; _keys[a] = _keys[b]; _keys[b] = tk;
        }
    }
}
