namespace PathfindingV8.Core
{
    public interface IPathfindingStrategy
    {
        /// <summary>返回路径长度；失败返回 0。路径写入 outPath。</summary>
        int FindPath(
            INavigationSpace space,
            ITraversalCostProvider cost,
            PathfinderWorkspace ws,
            int startNode,
            int goalNode,
            int[] outPath);
    }
}
