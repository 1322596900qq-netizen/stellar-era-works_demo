using System.Collections.Generic;
using UnityEngine;

namespace ExcavationV83.Core
{
    public sealed class V83NavPath
    {
        public readonly List<int> Nodes = new List<int>();
        public readonly List<uint> Versions = new List<uint>();
    }

    /// <summary>
    /// 8 邻域 A* 寻路 + 通路可通行性刷新。
    /// 严格对齐 JS 原型第 4 节（含走廊槽底防红壁连坐卡死修复）。
    /// </summary>
    public sealed class V83NavGrid
    {
        public readonly byte[] Passable = new byte[V83Config.VN * V83Config.VN];
        public readonly float[] Cost = new float[V83Config.VN * V83Config.VN];
        public readonly uint[] Version = new uint[V83Config.VN * V83Config.VN];

        readonly uint[] _gen = new uint[V83Config.VN * V83Config.VN];
        readonly uint[] _closed = new uint[V83Config.VN * V83Config.VN];
        readonly float[] _g = new float[V83Config.VN * V83Config.VN];
        readonly int[] _parent = new int[V83Config.VN * V83Config.VN];
        uint _curGen = 1;

        static readonly int[] DirX = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] DirZ = { 0, 0, 1, -1, 1, 1, -1, -1 };
        static readonly float[] DirCost = { 1f, 1f, 1f, 1f, 1.414f, 1.414f, 1.414f, 1.414f };

        public void Rebuild(V83TerrainCore terrain, float[] depth)
        {
            float[] eff = terrain.EffFloor;
            float maxAllowStep = V83Config.Cell * 0.99f;
            for (int iz = 0; iz < V83Config.VN; iz++)
            {
                for (int ix = 0; ix < V83Config.VN; ix++)
                {
                    int id = V83Config.VIdx(ix, iz);
                    float hC = eff[id];
                    float hL = ix > 0 ? eff[V83Config.VIdx(ix - 1, iz)] : hC;
                    float hR = ix < V83Config.GridN ? eff[V83Config.VIdx(ix + 1, iz)] : hC;
                    float hD = iz > 0 ? eff[V83Config.VIdx(ix, iz - 1)] : hC;
                    float hU = iz < V83Config.GridN ? eff[V83Config.VIdx(ix, iz + 1)] : hC;
                    float maxDh = Mathf.Max(Mathf.Abs(hR - hC), Mathf.Abs(hL - hC));
                    maxDh = Mathf.Max(maxDh, Mathf.Max(Mathf.Abs(hU - hC), Mathf.Abs(hD - hC)));
                    float slopeDeg = Mathf.Atan2(maxDh, V83Config.Cell) * Mathf.Rad2Deg;
                    bool dryEnough = hC > 0.25f && depth[id] < 0.65f;
                    bool inCutCorridor = Mathf.Abs(ix - V83Config.BasinIX) <= 1 && iz >= V83Config.CutZ0 && iz <= V83Config.CutZ1 + 3;
                    float rearStep = iz < V83Config.GridN ? Mathf.Abs(eff[V83Config.VIdx(ix, iz + 1)] - hC) : 0f;
                    bool floorWalkable = maxDh <= maxAllowStep || (inCutCorridor && rearStep <= maxAllowStep && hC < 10.5f);
                    byte pass = (byte)((dryEnough && floorWalkable && ix >= 2 && ix < V83Config.GridN - 1 && iz >= 2 && iz < V83Config.GridN - 1) ? 1 : 0);
                    if (Passable[id] != pass) Version[id]++;
                    Passable[id] = pass;
                    Cost[id] = pass != 0 ? (slopeDeg < 15f ? 1f : 1.8f) : float.PositiveInfinity;
                }
            }
        }

        public int WorldToNode(float wx, float wz)
        {
            int ix = Mathf.Clamp(Mathf.RoundToInt(V83Config.WorldToGridF(wx)), 1, V83Config.GridN - 1);
            int iz = Mathf.Clamp(Mathf.RoundToInt(V83Config.WorldToGridF(wz)), 1, V83Config.GridN - 1);
            return V83Config.VIdx(ix, iz);
        }

        public int FindNearestPassableNode(int prefIx, int prefIz, int maxR = 12)
        {
            int clampX = Mathf.Clamp(prefIx, 2, V83Config.GridN - 2);
            int clampZ = Mathf.Clamp(prefIz, 2, V83Config.GridN - 2);
            int direct = V83Config.VIdx(clampX, clampZ);
            if (Passable[direct] != 0) return direct;

            int best = -1;
            float bestD2 = float.PositiveInfinity;
            for (int r = 1; r <= maxR; r++)
            {
                for (int dz = -r; dz <= r; dz++)
                {
                    for (int dx = -r; dx <= r; dx++)
                    {
                        int nx = clampX + dx, nz = clampZ + dz;
                        if (nx < 2 || nx >= V83Config.GridN - 1 || nz < 2 || nz >= V83Config.GridN - 1) continue;
                        int nid = V83Config.VIdx(nx, nz);
                        if (Passable[nid] == 0) continue;
                        float d2 = dx * dx + dz * dz;
                        if (d2 < bestD2) { bestD2 = d2; best = nid; }
                    }
                }
                if (best != -1) return best;
            }
            return direct;
        }

        public V83NavPath FindPath(int startId, int goalId, V83TerrainCore terrain)
        {
            if (Passable[startId] == 0)
                startId = FindNearestPassableNode(startId % V83Config.VN, startId / V83Config.VN);
            if (Passable[goalId] == 0)
                goalId = FindNearestPassableNode(goalId % V83Config.VN, goalId / V83Config.VN);

            var path = new V83NavPath();
            if (startId == goalId)
            {
                path.Nodes.Add(startId);
                path.Versions.Add(Version[startId]);
                return path;
            }

            _curGen++;
            uint gen = _curGen;
            int gx = goalId % V83Config.VN, gz = goalId / V83Config.VN;
            var openIds = new List<int>(256);
            var openF = new List<float>(256);
            openIds.Add(startId);
            openF.Add(Mathf.Sqrt((gx - startId % V83Config.VN) * (gx - startId % V83Config.VN)
                               + (gz - startId / V83Config.VN) * (gz - startId / V83Config.VN)));
            _gen[startId] = gen;
            _g[startId] = 0;
            _parent[startId] = -1;

            bool found = false;
            float[] eff = terrain.EffFloor;
            while (openIds.Count > 0)
            {
                int bestIdx = 0;
                for (int i = 1; i < openF.Count; i++) if (openF[i] < openF[bestIdx]) bestIdx = i;
                int cur = openIds[bestIdx];
                openIds[bestIdx] = openIds[openIds.Count - 1]; openIds.RemoveAt(openIds.Count - 1);
                openF[bestIdx] = openF[openF.Count - 1]; openF.RemoveAt(openF.Count - 1);

                if (_closed[cur] == gen) continue;
                _closed[cur] = gen;
                if (cur == goalId) { found = true; break; }

                int cx = cur % V83Config.VN, cz = cur / V83Config.VN;
                float cg = _g[cur];
                for (int d = 0; d < 8; d++)
                {
                    int nx = cx + DirX[d], nz = cz + DirZ[d];
                    if (nx < 2 || nx >= V83Config.GridN - 1 || nz < 2 || nz >= V83Config.GridN - 1) continue;
                    int nid = V83Config.VIdx(nx, nz);
                    if (Passable[nid] == 0 || _closed[nid] == gen) continue;
                    if (d >= 4 && (Passable[V83Config.VIdx(nx, cz)] == 0 || Passable[V83Config.VIdx(cx, nz)] == 0)) continue;
                    float stepDh = Mathf.Abs(eff[nid] - eff[cur]);
                    if (stepDh > V83Config.Cell * DirCost[d] * 1.15f) continue;

                    float ng = cg + DirCost[d] * Cost[nid];
                    if (_gen[nid] != gen || ng < _g[nid])
                    {
                        _gen[nid] = gen;
                        _g[nid] = ng;
                        _parent[nid] = cur;
                        openIds.Add(nid);
                        float hx = gx - nx, hz = gz - nz;
                        openF.Add(ng + Mathf.Sqrt(hx * hx + hz * hz));
                    }
                }
            }
            if (!found) return null;

            var rev = new List<int>(64);
            for (int c = goalId; c != -1; c = _parent[c]) rev.Add(c);
            rev.Reverse();
            for (int i = 0; i < rev.Count; i++)
            {
                path.Nodes.Add(rev[i]);
                path.Versions.Add(Version[rev[i]]);
            }
            return path;
        }
    }
}
