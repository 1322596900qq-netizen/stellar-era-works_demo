using System;

namespace PathfindingV8.Core
{
    /// <summary>
    /// 正宗 HPA*：宏观 Portal/Chunk 层 A* + IMicroPathRefiner 局部细化。
    /// 仅依赖 INavigationSpace / ITraversalCostProvider / IMicroPathRefiner，禁止耦合具体实现类。
    /// </summary>
    public sealed class HpaStarPathfinder : IPathfindingStrategy
    {
        readonly IMicroPathRefiner _refiner;

        public HpaStarPathfinder(IMicroPathRefiner refiner)
        {
            _refiner = refiner ?? throw new ArgumentNullException(nameof(refiner));
        }

        public int FindPath(
            INavigationSpace space,
            ITraversalCostProvider cost,
            PathfinderWorkspace ws,
            int startNode,
            int goalNode,
            int[] outPath)
        {
            if (space == null) throw new ArgumentNullException(nameof(space));
            if (cost == null) throw new ArgumentNullException(nameof(cost));
            if (ws == null) throw new ArgumentNullException(nameof(ws));
            if (!space.IsPassable(startNode) || !space.IsPassable(goalNode)) return 0;
            if (space.GetRegion(startNode) != space.GetRegion(goalNode)) return 0;
            if (startNode == goalNode)
            {
                outPath[0] = startNode;
                return 1;
            }

            int macroLen = RunMacroPortalAStar(space, cost, ws, startNode, goalNode, ws.MacroCorridor);
            if (macroLen <= 0) return 0;

            return _refiner.Refine(space, cost, ws, ws.MacroCorridor, macroLen, startNode, goalNode, outPath);
        }

        /// <summary>宏观层：在 Chunk 图上以 Portal 邻接（四邻+对角）求路，写入 macroCorridor。</summary>
        int RunMacroPortalAStar(
            INavigationSpace space,
            ITraversalCostProvider cost,
            PathfinderWorkspace ws,
            int startId,
            int goalId,
            int[] corridorOut)
        {
            ws.NextGen();
            uint gen = ws.SearchGen;
            space.NodeToXY(goalId, out int gx, out int gy);

            int heapN = 0;
            Push(ws, ref heapN, startId, Heuristic(space, startId, gx, gy, cost.HeuristicScale));
            ws.Gen[startId] = gen;
            ws.G[startId] = 0f;
            ws.Parent[startId] = -1;

            bool found = false;
            while (heapN > 0)
            {
                int cur = Pop(ws, ref heapN);
                if (ws.Closed[cur] == gen) continue;
                ws.Closed[cur] = gen;
                if (cur == goalId) { found = true; break; }

                float cg = ws.G[cur];
                int nCount = space.GetNeighbors(cur, ws.NeighborIds, ws.NeighborMul);
                for (int i = 0; i < nCount; i++)
                {
                    int nid = ws.NeighborIds[i];
                    if (ws.Closed[nid] == gen) continue;
                    float step = cost.StepCost(space, nid);
                    if (float.IsInfinity(step)) continue;
                    float ng = cg + ws.NeighborMul[i] * step;
                    if (ws.Gen[nid] != gen || ng < ws.G[nid])
                    {
                        ws.Gen[nid] = gen;
                        ws.G[nid] = ng;
                        ws.Parent[nid] = cur;
                        Push(ws, ref heapN, nid, ng + Heuristic(space, nid, gx, gy, cost.HeuristicScale));
                    }
                }
            }

            if (!found) return 0;

            int revLen = 0;
            for (int c = goalId; c != -1; c = ws.Parent[c])
                ws.ScratchPath[revLen++] = c;

            for (int i = 0; i < revLen; i++)
                corridorOut[i] = ws.ScratchPath[revLen - 1 - i];
            return revLen;
        }

        static float Heuristic(INavigationSpace space, int node, int gx, int gy, float scale)
        {
            space.NodeToXY(node, out int x, out int y);
            float dx = gx - x, dy = gy - y;
            return (float)Math.Sqrt(dx * dx + dy * dy) * scale;
        }

        static void Push(PathfinderWorkspace ws, ref int n, int id, float f)
        {
            ws.HeapIds[n] = id;
            ws.HeapF[n] = f;
            int i = n++;
            while (i > 0)
            {
                int p = (i - 1) >> 1;
                if (ws.HeapF[p] <= ws.HeapF[i]) break;
                Swap(ws, i, p);
                i = p;
            }
        }

        static int Pop(PathfinderWorkspace ws, ref int n)
        {
            int top = ws.HeapIds[0];
            n--;
            if (n > 0)
            {
                ws.HeapIds[0] = ws.HeapIds[n];
                ws.HeapF[0] = ws.HeapF[n];
                int i = 0;
                while (true)
                {
                    int l = (i << 1) + 1, r = l + 1, sm = i;
                    if (l < n && ws.HeapF[l] < ws.HeapF[sm]) sm = l;
                    if (r < n && ws.HeapF[r] < ws.HeapF[sm]) sm = r;
                    if (sm == i) break;
                    Swap(ws, i, sm);
                    i = sm;
                }
            }
            return top;
        }

        static void Swap(PathfinderWorkspace ws, int a, int b)
        {
            int ti = ws.HeapIds[a]; ws.HeapIds[a] = ws.HeapIds[b]; ws.HeapIds[b] = ti;
            float tf = ws.HeapF[a]; ws.HeapF[a] = ws.HeapF[b]; ws.HeapF[b] = tf;
        }
    }
}
