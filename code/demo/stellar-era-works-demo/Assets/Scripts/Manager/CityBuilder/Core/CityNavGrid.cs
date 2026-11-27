using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 4m 世界寻路网格（200×200）适配层：地形绿/黄/红通行度 + 道路权重覆写，
    /// 8 向 A* + 版本号 LRU 缓存 + 每帧请求限流，供居民搬木/施工复用。
    /// </summary>
    public sealed class CityNavGrid
    {
        public const int N = CityConfig.NavN;
        public const float Cell = CityConfig.NavCell;

        static readonly int[] Dx = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] Dz = { 0, 0, 1, -1, 1, 1, -1, -1 };
        static readonly float[] StepMul = { 1f, 1f, 1f, 1f, 1.41421f, 1.41421f, 1.41421f, 1.41421f };

        readonly float[] _base = new float[N * N];
        readonly byte[] _road = new byte[N * N];
        readonly float[] _g = new float[N * N];
        readonly int[] _parent = new int[N * N];
        readonly int[] _stamp = new int[N * N];
        readonly bool[] _closed = new bool[N * N];
        int _searchStamp;

        readonly Dictionary<long, CacheEntry> _cache = new Dictionary<long, CacheEntry>(600);
        readonly Queue<long> _lru = new Queue<long>(600);
        const int CacheCap = 512;

        int _version = 1;
        int _budget;
        int _terrainCostCells;

        public int Version => _version;
        public int BudgetLeft => _budget;
        public int CachedCount => _cache.Count;
        public float YellowRatio { get; private set; }
        public float RedRatio { get; private set; }

        sealed class CacheEntry
        {
            public int Version;
            public List<Vector2> Path;
        }

        public void BuildTerrain()
        {
            int yellow = 0, red = 0;
            for (int z = 0; z < N; z++)
            {
                for (int x = 0; x < N; x++)
                {
                    Vector2 p = CellCenter(x, z);
                    // 4m 格内高差分级：≤0.95m 绿 / ≤2.6m 黄 / 更高红
                    float h0 = CityHeightField.Sample(p.x - 2f, p.y - 2f);
                    float h1 = CityHeightField.Sample(p.x + 2f, p.y - 2f);
                    float h2 = CityHeightField.Sample(p.x - 2f, p.y + 2f);
                    float h3 = CityHeightField.Sample(p.x + 2f, p.y + 2f);
                    float dh = Mathf.Max(
                        Mathf.Max(Mathf.Abs(h1 - h0), Mathf.Abs(h2 - h0)),
                        Mathf.Max(Mathf.Abs(h3 - h2), Mathf.Abs(h3 - h1)));
                    float cost;
                    if (dh <= 0.95f) cost = 1f;
                    else if (dh <= 2.6f) { cost = 1.85f; yellow++; }
                    else { cost = float.PositiveInfinity; red++; }
                    _base[Idx(x, z)] = cost;
                }
            }
            _terrainCostCells = N * N;
            YellowRatio = yellow / (float)(N * N);
            RedRatio = red / (float)(N * N);
            _version++;
            _cache.Clear();
            _lru.Clear();
        }

        public void RebuildRoads(CityRoadNetwork net)
        {
            System.Array.Clear(_road, 0, _road.Length);
            foreach (var kv in net.Segments)
            {
                var s = kv.Value;
                if (!s.Built) continue;
                byte type = s.Kind == RoadKind.StoneL1 ? (byte)2 : s.Kind == RoadKind.DirtL1 ? (byte)1 : (byte)3;
                Vector2 a = net.NodePos(s.A), b = net.NodePos(s.B);
                float len = Vector2.Distance(a, b);
                int steps = Mathf.Max(1, Mathf.CeilToInt(len / 1.5f));
                float half = s.Width * 0.5f + Cell * 0.5f;
                for (int i = 0; i <= steps; i++)
                {
                    Vector2 p = Vector2.Lerp(a, b, i / (float)steps);
                    int minX = Mathf.FloorToInt((p.x - half + CityConfig.WorldHalf) / Cell);
                    int maxX = Mathf.CeilToInt((p.x + half + CityConfig.WorldHalf) / Cell);
                    int minZ = Mathf.FloorToInt((p.y - half + CityConfig.WorldHalf) / Cell);
                    int maxZ = Mathf.CeilToInt((p.y + half + CityConfig.WorldHalf) / Cell);
                    for (int cz = minZ; cz <= maxZ; cz++)
                    {
                        for (int cx = minX; cx <= maxX; cx++)
                        {
                            if (cx < 0 || cz < 0 || cx >= N || cz >= N) continue;
                            Vector2 c = CellCenter(cx, cz);
                            if (Vector2.Distance(c, p) > half) continue;
                            int id = Idx(cx, cz);
                            if (type > _road[id]) _road[id] = type;
                        }
                    }
                }
            }
            _version++;
        }

        public void BeginFrame()
        {
            _budget = 6;
        }

        public static Vector2 CellCenter(int cx, int cz)
        {
            return new Vector2(cx * Cell + Cell * 0.5f - CityConfig.WorldHalf,
                               cz * Cell + Cell * 0.5f - CityConfig.WorldHalf);
        }

        public static int Idx(int cx, int cz) => cx + cz * N;

        public static int CellX(float x) => Mathf.Clamp(Mathf.FloorToInt((x + CityConfig.WorldHalf) / Cell), 0, N - 1);
        public static int CellZ(float z) => Mathf.Clamp(Mathf.FloorToInt((z + CityConfig.WorldHalf) / Cell), 0, N - 1);

        public static int CellOf(Vector2 p) => Idx(CellX(p.x), CellZ(p.y));

        public bool IsWalkable(int cell)
        {
            return !float.IsPositiveInfinity(_base[cell]);
        }

        public float Cost(int cell)
        {
            float b = _base[cell];
            if (float.IsPositiveInfinity(b)) return b;
            switch (_road[cell])
            {
                case 1: return 0.36f;
                case 2: return 0.22f;
                case 3: return 0.45f;
                default: return b;
            }
        }

        /// <summary>带预算的 A*；预算耗尽或不可达时返回 false（调用方可退化直线行走）。</summary>
        public bool TryFindPath(Vector2 from, Vector2 to, List<Vector2> outPath)
        {
            outPath.Clear();
            int start = CellOf(from);
            int goal = CellOf(to);
            if (!IsWalkable(start) || !IsWalkable(goal)) return false;

            long key = ((long)start << 32) ^ (uint)goal;
            if (_cache.TryGetValue(key, out var cached) && cached.Version == _version)
            {
                outPath.AddRange(cached.Path);
                return true;
            }
            if (_budget <= 0) return false;
            _budget--;

            _searchStamp++;
            int stamp = _searchStamp;
            var heap = new MinHeap(1024);
            _stamp[start] = stamp;
            _g[start] = 0f;
            _parent[start] = -1;
            _closed[start] = false;
            heap.Push(start, Heuristic(start, goal));

            bool found = start == goal;
            while (!found && heap.Count > 0)
            {
                int cur = heap.Pop();
                if (cur < 0) break;
                if (_closed[cur] && _stamp[cur] == stamp) continue;
                _closed[cur] = true;
                if (cur == goal) { found = true; break; }

                int cx = cur % N, cz = cur / N;
                float cg = _g[cur];
                for (int d = 0; d < 8; d++)
                {
                    int nx = cx + Dx[d], nz = cz + Dz[d];
                    if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
                    int nid = Idx(nx, nz);
                    if (!IsWalkable(nid)) continue;
                    if (d >= 4)
                    {
                        if (!IsWalkable(Idx(nx, cz)) || !IsWalkable(Idx(cx, nz))) continue;
                    }
                    float ng = cg + StepMul[d] * Cell * Cost(nid);
                    if (_stamp[nid] == stamp && ng >= _g[nid]) continue;
                    _stamp[nid] = stamp;
                    _g[nid] = ng;
                    _parent[nid] = cur;
                    _closed[nid] = false;
                    heap.Push(nid, ng + Heuristic(nid, goal));
                }
            }

            if (!found) return false;

            var rev = new List<Vector2>(64);
            for (int c = goal; c != -1; c = _parent[c])
            {
                rev.Add(CellCenter(c % N, c / N));
                if (c == start) break;
            }
            rev.Reverse();
            rev.Add(to);
            if (rev.Count > 1) rev[0] = from;

            if (_cache.Count >= CacheCap)
            {
                while (_lru.Count > 0)
                {
                    long old = _lru.Dequeue();
                    if (_cache.Remove(old)) break;
                }
            }
            _cache[key] = new CacheEntry { Version = _version, Path = rev };
            _lru.Enqueue(key);
            outPath.AddRange(rev);
            return true;
        }

        float Heuristic(int cell, int goal)
        {
            int dx = Mathf.Abs(cell % N - goal % N);
            int dz = Mathf.Abs(cell / N - goal / N);
            int diag = Mathf.Min(dx, dz);
            int straight = Mathf.Max(dx, dz) - diag;
            return (diag * 1.41421f + straight) * Cell * 0.22f;
        }

        sealed class MinHeap
        {
            int[] _ids;
            float[] _keys;
            int _count;

            public MinHeap(int cap) { _ids = new int[cap]; _keys = new float[cap]; }
            public int Count => _count;

            public void Push(int id, float key)
            {
                if (_count >= _ids.Length)
                {
                    System.Array.Resize(ref _ids, _ids.Length * 2);
                    System.Array.Resize(ref _keys, _keys.Length * 2);
                }
                int i = _count++;
                _ids[i] = id; _keys[i] = key;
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
                if (_count == 0) return -1;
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
}
