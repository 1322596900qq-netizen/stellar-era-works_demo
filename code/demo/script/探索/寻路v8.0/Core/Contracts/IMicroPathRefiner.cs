namespace PathfindingV8.Core
{
    /// <summary>HPA* 底层局部细化：将宏观走廊细化为可行走节点序列。</summary>
    public interface IMicroPathRefiner
    {
        int Refine(
            INavigationSpace space,
            ITraversalCostProvider cost,
            PathfinderWorkspace ws,
            int[] macroCorridor,
            int macroLen,
            int startNode,
            int goalNode,
            int[] outPath);
    }
}
