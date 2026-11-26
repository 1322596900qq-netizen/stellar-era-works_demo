namespace PathfindingV8.Core
{
    /// <summary>
    /// v8.0 轻量局部层：宏观走廊已是 Chunk 序列，做去重拼接 + 起终点夹紧。
    /// 后续可替换为 4m 精细建筑避障实现，无需改动 HpaStarPathfinder。
    /// </summary>
    public sealed class LightweightChunkMicroRefiner : IMicroPathRefiner
    {
        public int Refine(
            INavigationSpace space,
            ITraversalCostProvider cost,
            PathfinderWorkspace ws,
            int[] macroCorridor,
            int macroLen,
            int startNode,
            int goalNode,
            int[] outPath)
        {
            if (macroLen <= 0)
            {
                if (startNode == goalNode)
                {
                    outPath[0] = startNode;
                    return 1;
                }
                return 0;
            }

            int w = 0;
            if (macroCorridor[0] != startNode)
                outPath[w++] = startNode;

            int last = -1;
            for (int i = 0; i < macroLen; i++)
            {
                int n = macroCorridor[i];
                if (n == last) continue;
                if (!space.IsPassable(n)) continue;
                outPath[w++] = n;
                last = n;
            }

            if (w == 0 || outPath[w - 1] != goalNode)
            {
                if (space.IsPassable(goalNode))
                    outPath[w++] = goalNode;
            }

            // 轻量短距平滑：去掉共线冗余点（同轴三点中点）
            if (w >= 3)
            {
                int write = 1;
                for (int i = 1; i < w - 1; i++)
                {
                    space.NodeToXY(outPath[write - 1], out int ax, out int ay);
                    space.NodeToXY(outPath[i], out int bx, out int by);
                    space.NodeToXY(outPath[i + 1], out int cx, out int cy);
                    bool colinear = (ax == bx && bx == cx) || (ay == by && by == cy);
                    if (colinear) continue;
                    outPath[write++] = outPath[i];
                }
                outPath[write++] = outPath[w - 1];
                w = write;
            }

            return w;
        }
    }
}
