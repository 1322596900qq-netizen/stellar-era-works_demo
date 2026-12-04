using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>展示用网格的地表类型。水/岩不可通行，其余按代价加权。</summary>
public enum SearchCellKind : byte
{
    Grass = 0,
    Road = 1,
    Forest = 2,
    Mud = 3,
    Water = 4,
    Rock = 5,
}

/// <summary>
/// 寻路展示用的 44×44 网格地图（每格 2.2m）。
/// 程序化生成：蜿蜒河流 + 十字道路（天然形成桥）+ 森林/泥地/岩群，
/// 起点与终点固定在对角，生成后用 A* 自检连通，不连通就换种子重来。
/// </summary>
public sealed class SearchGrid
{
    public const int N = 44;
    public const float CellSize = 2.2f;
    public const float Half = N * CellSize * 0.5f;

    /// <summary>各类型通行代价倍率（步长之外再乘这个值）。</summary>
    public static readonly float[] KindCost = { 1.00f, 0.65f, 2.10f, 3.20f, float.PositiveInfinity, float.PositiveInfinity };

    public readonly SearchCellKind[] Kind = new SearchCellKind[N * N];
    public int Seed { get; private set; }
    public int StartCell { get; private set; }
    public int GoalCell { get; private set; }

    public SearchGrid(int seed)
    {
        Generate(seed);
    }

    public static int Idx(int x, int z) => z * N + x;

    public static void CellXZ(int id, out int x, out int z)
    {
        x = id % N;
        z = id / N;
    }

    public bool InBounds(int x, int z) => x >= 0 && x < N && z >= 0 && z < N;

    public bool IsWalkable(int id) => KindCost[(int)Kind[id]] < float.PositiveInfinity;

    public float Cost(int id) => KindCost[(int)Kind[id]];

    /// <summary>格顶高度（米）：不同地表有轻微落差，读图更立体。</summary>
    public static float TopY(SearchCellKind kind)
    {
        switch (kind)
        {
            case SearchCellKind.Road: return 0.30f;
            case SearchCellKind.Forest: return 0.38f;
            case SearchCellKind.Mud: return 0.26f;
            case SearchCellKind.Water: return 0.16f;
            case SearchCellKind.Rock: return 0.62f;
            default: return 0.30f;
        }
    }

    public float TopY(int id) => TopY(Kind[id]);

    /// <summary>格中心世界坐标（y = 该格顶面）。</summary>
    public Vector3 CellCenter(int id, float extraY = 0f)
    {
        CellXZ(id, out int x, out int z);
        return new Vector3((x + 0.5f) * CellSize - Half, TopY(id) + extraY, (z + 0.5f) * CellSize - Half);
    }

    /// <summary>世界坐标 → 格 id；落在棋盘外返回 -1。</summary>
    public int WorldToCell(Vector3 world)
    {
        int x = Mathf.FloorToInt((world.x + Half) / CellSize);
        int z = Mathf.FloorToInt((world.z + Half) / CellSize);
        if (!InBounds(x, z)) return -1;
        return Idx(x, z);
    }

    public void SetKind(int id, SearchCellKind kind)
    {
        if (id < 0 || id >= Kind.Length) return;
        if (id == StartCell || id == GoalCell) return;
        Kind[id] = kind;
    }

    public bool SetStart(int id)
    {
        if (id < 0 || !IsWalkable(id) || id == GoalCell) return false;
        StartCell = id;
        return true;
    }

    public bool SetGoal(int id)
    {
        if (id < 0 || !IsWalkable(id) || id == StartCell) return false;
        GoalCell = id;
        return true;
    }

    /// <summary>找离目标格最近的可通行格（半径内），用于点击到水面/岩面时兜底。</summary>
    public int NearestWalkable(int id, int maxR = 4)
    {
        if (id >= 0 && IsWalkable(id)) return id;
        CellXZ(id, out int cx, out int cz);
        int best = -1;
        float bestD = float.PositiveInfinity;
        for (int r = 1; r <= maxR; r++)
        {
            for (int dz = -r; dz <= r; dz++)
            for (int dx = -r; dx <= r; dx++)
            {
                int x = cx + dx, z = cz + dz;
                if (!InBounds(x, z)) continue;
                int nid = Idx(x, z);
                if (!IsWalkable(nid)) continue;
                float d = dx * dx + dz * dz;
                if (d < bestD) { bestD = d; best = nid; }
            }
            if (best >= 0) return best;
        }
        return best;
    }

    void Generate(int seed)
    {
        for (int attempt = 0; attempt < 16; attempt++)
        {
            Seed = seed + attempt * 7919;
            var rng = new System.Random(Seed);
            for (int i = 0; i < Kind.Length; i++) Kind[i] = SearchCellKind.Grass;

            PaintRiver(rng);
            PaintForest(rng);
            PaintMud(rng);
            PaintRoads(rng);
            PaintRocks(rng);
            ChooseEndpoints(rng);

            if (GridSearch.Run(this, SearchAlgorithm.AStar, StartCell, GoalCell).Found) return;
        }

        // 兜底：把整张图恢复为草地 + 直路，保证永远有解
        for (int i = 0; i < Kind.Length; i++) Kind[i] = SearchCellKind.Grass;
        int mid = N / 2;
        for (int x = 0; x < N; x++)
        {
            Kind[Idx(x, mid)] = SearchCellKind.Road;
            Kind[Idx(x, mid - 1)] = SearchCellKind.Road;
        }
        StartCell = Idx(2, mid);
        GoalCell = Idx(N - 3, mid - 1);
    }

    void PaintRiver(System.Random rng)
    {
        float phase = (float)rng.NextDouble() * 6.283f;
        for (int z = 0; z < N; z++)
        {
            float cx = N * 0.58f
                       + Mathf.Sin(z * 0.145f + phase) * 2.4f
                       + Mathf.Sin(z * 0.36f + phase * 1.7f) * 0.75f;
            float halfWidth = 1.25f + 0.35f * Mathf.Sin(z * 0.21f + phase);
            for (int x = 0; x < N; x++)
            {
                if (Mathf.Abs(x - cx) <= halfWidth) Kind[Idx(x, z)] = SearchCellKind.Water;
            }
        }
    }

    void PaintForest(System.Random rng)
    {
        for (int b = 0; b < 7; b++)
        {
            float cx = 4 + (float)rng.NextDouble() * (N - 8);
            float cz = 4 + (float)rng.NextDouble() * (N - 8);
            float radius = 3.2f + (float)rng.NextDouble() * 3.0f;
            int minX = Mathf.Max(0, Mathf.FloorToInt(cx - radius - 2));
            int maxX = Mathf.Min(N - 1, Mathf.CeilToInt(cx + radius + 2));
            int minZ = Mathf.Max(0, Mathf.FloorToInt(cz - radius - 2));
            int maxZ = Mathf.Min(N - 1, Mathf.CeilToInt(cz + radius + 2));
            for (int z = minZ; z <= maxZ; z++)
            for (int x = minX; x <= maxX; x++)
            {
                int id = Idx(x, z);
                if (Kind[id] != SearchCellKind.Grass) continue;
                float d = Mathf.Sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz));
                float edge = radius * (0.78f + 0.34f * Mathf.PerlinNoise(x * 0.31f + Seed * 0.01f, z * 0.31f));
                if (d <= edge) Kind[id] = SearchCellKind.Forest;
            }
        }
    }

    void PaintMud(System.Random rng)
    {
        for (int b = 0; b < 3; b++)
        {
            int x = 3 + rng.Next(N - 6);
            int z = 3 + rng.Next(N - 6);
            float radius = 1.8f + (float)rng.NextDouble() * 1.6f;
            for (int dz = -3; dz <= 3; dz++)
            for (int dx = -3; dx <= 3; dx++)
            {
                int nx = x + dx, nz = z + dz;
                if (!InBounds(nx, nz)) continue;
                int id = Idx(nx, nz);
                if (Kind[id] != SearchCellKind.Grass) continue;
                if (dx * dx + dz * dz <= radius * radius) Kind[id] = SearchCellKind.Mud;
            }
        }
    }

    void PaintRoads(System.Random rng)
    {
        int roadZ = 10 + rng.Next(6);
        int roadX = 7 + rng.Next(5);

        for (int x = 0; x < N; x++)
        {
            for (int dz = -1; dz <= 1; dz++)
            {
                int z = Mathf.Clamp(roadZ + dz, 0, N - 1);
                Kind[Idx(x, z)] = SearchCellKind.Road;
            }
        }
        for (int z = 0; z < N; z++)
        {
            for (int dx = -1; dx <= 1; dx++)
            {
                int x = Mathf.Clamp(roadX + dx, 0, N - 1);
                Kind[Idx(x, z)] = SearchCellKind.Road;
            }
        }

        // 第二条横路：让桥不止一座，路径选择更多
        int secondZ = N - 8 - rng.Next(5);
        for (int x = 0; x < N; x++)
        {
            for (int dz = -1; dz <= 1; dz++)
            {
                int z = Mathf.Clamp(secondZ + dz, 0, N - 1);
                int id = Idx(x, z);
                Kind[id] = SearchCellKind.Road;
            }
        }
    }

    void PaintRocks(System.Random rng)
    {
        for (int b = 0; b < 8; b++)
        {
            int cx = 2 + rng.Next(N - 4);
            int cz = 2 + rng.Next(N - 4);
            float radius = 1.0f + (float)rng.NextDouble() * 1.5f;
            for (int dz = -3; dz <= 3; dz++)
            for (int dx = -3; dx <= 3; dx++)
            {
                int x = cx + dx, z = cz + dz;
                if (!InBounds(x, z)) continue;
                int id = Idx(x, z);
                if (Kind[id] == SearchCellKind.Road || Kind[id] == SearchCellKind.Water) continue;
                if (dx * dx + dz * dz <= radius * radius) Kind[id] = SearchCellKind.Rock;
            }
        }
    }

    void ChooseEndpoints(System.Random rng)
    {
        // 起点左下、终点右上，跨河跨林，路径有看头
        int sx = 2 + rng.Next(3);
        int sz = N - 5 - rng.Next(3);
        int gx = N - 3 - rng.Next(3);
        int gz = 3 + rng.Next(3);

        StartCell = NearestWalkable(Idx(sx, sz), 8);
        if (StartCell < 0) StartCell = Idx(2, N / 2);
        GoalCell = NearestWalkable(Idx(gx, gz), 8);
        if (GoalCell < 0) GoalCell = Idx(N - 3, N / 2);
        if (GoalCell == StartCell) GoalCell = Idx(N - 4, N / 2);
    }
}
