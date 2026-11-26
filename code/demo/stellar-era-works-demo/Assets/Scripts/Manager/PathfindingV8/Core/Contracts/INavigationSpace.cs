namespace PathfindingV8.Core
{
    public interface INavigationSpace
    {
        int NodeCount { get; }
        int GridWidth { get; }
        int GridHeight { get; }

        TerrainType GetTerrain(int nodeId);
        int GetVersion(int nodeId);
        int GetRegion(int nodeId);
        float GetTraffic(int nodeId);
        bool IsBuilding(int nodeId);
        bool IsPassable(int nodeId);

        int Idx(int cx, int cy);
        void NodeToXY(int nodeId, out int cx, out int cy);

        /// <summary>写入邻居节点到 buffer，返回数量（含对角）。</summary>
        int GetNeighbors(int nodeId, int[] buffer, float[] stepMulBuffer);

        void RebuildRegions();
        void BumpVersion(int nodeId);
        void SetTerrain(int nodeId, TerrainType type);
        void SetTraffic(int nodeId, float traffic);
        void SetBuilding(int nodeId, bool building);
    }
}
