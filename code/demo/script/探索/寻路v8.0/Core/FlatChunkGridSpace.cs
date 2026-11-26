using System;

namespace PathfindingV8.Core
{
    /// <summary>5000×5000 格 → 250×250 Chunk 平整导航空间（节点=Chunk）。</summary>
    public sealed class FlatChunkGridSpace : INavigationSpace
    {
        public const int WorldCells = 5000;
        public const int ChunkCells = 20;
        public const int DefaultGridW = WorldCells / ChunkCells; // 250

        public readonly int GridW;
        public readonly byte[] Type;
        public readonly uint[] Version;
        public readonly int[] Region;
        public readonly float[] Traffic;
        public readonly byte[] Building;

        static readonly int[] Dx = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] Dy = { 0, 0, 1, -1, 1, 1, -1, -1 };
        static readonly float[] StepMul = { 1f, 1f, 1f, 1f, 1.414f, 1.414f, 1.414f, 1.414f };

        public FlatChunkGridSpace(int gridW = DefaultGridW)
        {
            GridW = gridW;
            int n = gridW * gridW;
            Type = new byte[n];
            Version = new uint[n];
            Region = new int[n];
            Traffic = new float[n];
            Building = new byte[n];
            for (int i = 0; i < n; i++) Version[i] = 1;
        }

        public int NodeCount => Type.Length;
        public int GridWidth => GridW;
        public int GridHeight => GridW;

        public int Idx(int cx, int cy) => cy * GridW + cx;

        public void NodeToXY(int nodeId, out int cx, out int cy)
        {
            cx = nodeId % GridW;
            cy = nodeId / GridW;
        }

        public TerrainType GetTerrain(int nodeId) => (TerrainType)Type[nodeId];
        public int GetVersion(int nodeId) => (int)Version[nodeId];
        public int GetRegion(int nodeId) => Region[nodeId];
        public float GetTraffic(int nodeId) => Traffic[nodeId];
        public bool IsBuilding(int nodeId) => Building[nodeId] != 0;
        public bool IsPassable(int nodeId) => Type[nodeId] != (byte)TerrainType.Red;

        public void SetTerrain(int nodeId, TerrainType type) => Type[nodeId] = (byte)type;
        public void SetTraffic(int nodeId, float traffic) => Traffic[nodeId] = traffic;
        public void SetBuilding(int nodeId, bool building) => Building[nodeId] = (byte)(building ? 1 : 0);
        public void BumpVersion(int nodeId) => Version[nodeId]++;

        public int GetNeighbors(int nodeId, int[] buffer, float[] stepMulBuffer)
        {
            NodeToXY(nodeId, out int cx, out int cy);
            int count = 0;
            for (int d = 0; d < 8; d++)
            {
                int nx = cx + Dx[d], ny = cy + Dy[d];
                if (nx < 0 || nx >= GridW || ny < 0 || ny >= GridW) continue;
                int nid = Idx(nx, ny);
                if (!IsPassable(nid)) continue;
                if (d >= 4)
                {
                    // 对角切角阻断
                    if (!IsPassable(Idx(nx, cy)) || !IsPassable(Idx(cx, ny))) continue;
                }
                buffer[count] = nid;
                stepMulBuffer[count] = StepMul[d];
                count++;
            }
            return count;
        }

        public void RebuildRegions()
        {
            int n = NodeCount;
            for (int i = 0; i < n; i++) Region[i] = -1;
            int reg = 1;
            var q = new int[n];
            for (int i = 0; i < n; i++)
            {
                if (Type[i] == (byte)TerrainType.Red || Region[i] != -1) continue;
                int h = 0, t = 0;
                q[t++] = i;
                Region[i] = reg;
                while (h < t)
                {
                    int cur = q[h++];
                    NodeToXY(cur, out int cx, out int cy);
                    TryEnqueue(cx - 1, cy, reg, q, ref t);
                    TryEnqueue(cx + 1, cy, reg, q, ref t);
                    TryEnqueue(cx, cy - 1, reg, q, ref t);
                    TryEnqueue(cx, cy + 1, reg, q, ref t);
                }
                reg++;
            }
        }

        void TryEnqueue(int cx, int cy, int reg, int[] q, ref int t)
        {
            if (cx < 0 || cx >= GridW || cy < 0 || cy >= GridW) return;
            int n = Idx(cx, cy);
            if (Region[n] != -1 || Type[n] == (byte)TerrainType.Red) return;
            Region[n] = reg;
            q[t++] = n;
        }
    }
}
