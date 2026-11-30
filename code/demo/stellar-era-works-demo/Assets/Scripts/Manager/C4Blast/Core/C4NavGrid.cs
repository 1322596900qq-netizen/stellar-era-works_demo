using System.Collections.Generic;
using UnityEngine;

namespace C4Blast.Core
{
    /// <summary>
    /// 复用项目底层 V83NavGrid 标准的 8 邻域 A* 寻路与坡度通行网格：
    /// - 严格遵循：坡度 <= 45° 可通行，> 45° 红色陡壁绝对禁行（挖掘机严禁越过红区）
    /// - 当 A* 返回 null（目标被红区完全围死）时，才触发重型运输直升机空投挖掘机。
    /// </summary>
    public sealed class C4NavGrid
    {
        public readonly byte[] Passable = new byte[C4Config.VN * C4Config.VN];
        public readonly float[] Cost = new float[C4Config.VN * C4Config.VN];
        public readonly uint[] Version = new uint[C4Config.VN * C4Config.VN];

        readonly uint[] _gen = new uint[C4Config.VN * C4Config.VN];
        readonly uint[] _closed = new uint[C4Config.VN * C4Config.VN];
        readonly float[] _g = new float[C4Config.VN * C4Config.VN];
        readonly int[] _parent = new int[C4Config.VN * C4Config.VN];
        readonly List<int> _openIds = new List<int>(512);
        readonly List<float> _openF = new List<float>(512);
        uint _curGen = 1;

        static readonly int[] DirX = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] DirZ = { 0, 0, 1, -1, 1, 1, -1, -1 };
        static readonly float[] DirCost = { 1f, 1f, 1f, 1f, 1.414f, 1.414f, 1.414f, 1.414f };

        public void Rebuild(C4Terrain terrain)
        {
            float[] eff = terrain.EffFloor;
            float maxAllowStep = C4Config.Cell * 0.99f; // tan(44.7°) -> 严格拦截 >45° 红色禁行区

            for (int iz = 0; iz < C4Config.VN; iz++)
            {
                for (int ix = 0; ix < C4Config.VN; ix++)
                {
                    int id = C4Config.VIdx(ix, iz);
                    float hC = eff[id];
                    float hL = ix > 0 ? eff[C4Config.VIdx(ix - 1, iz)] : hC;
                    float hR = ix < C4Config.GridN ? eff[C4Config.VIdx(ix + 1, iz)] : hC;
                    float hD = iz > 0 ? eff[C4Config.VIdx(ix, iz - 1)] : hC;
                    float hU = iz < C4Config.GridN ? eff[C4Config.VIdx(ix, iz + 1)] : hC;

                    float maxDh = Mathf.Max(Mathf.Abs(hR - hC), Mathf.Abs(hL - hC));
                    maxDh = Mathf.Max(maxDh, Mathf.Max(Mathf.Abs(hU - hC), Mathf.Abs(hD - hC)));
                    float slopeDeg = Mathf.Atan2(maxDh, C4Config.Cell) * Mathf.Rad2Deg;

                    bool inBounds = ix >= 2 && ix < C4Config.GridN - 1 && iz >= 2 && iz < C4Config.GridN - 1;
                    bool walkable = maxDh <= maxAllowStep;
                    byte pass = (byte)((inBounds && walkable) ? 1 : 0);

                    if (Passable[id] != pass) Version[id]++;
                    Passable[id] = pass;
                    Cost[id] = pass != 0 ? (slopeDeg < 15f ? 1f : 1.8f) : float.PositiveInfinity;
                }
            }
        }

        public int WorldToNode(float wx, float wz)
        {
            int ix = Mathf.Clamp(Mathf.RoundToInt(C4Config.W2GFX(wx)), 2, C4Config.GridN - 2);
            int iz = Mathf.Clamp(Mathf.RoundToInt(C4Config.W2GFZ(wz)), 2, C4Config.GridN - 2);
            return C4Config.VIdx(ix, iz);
        }

        /// <summary>在目标点 radius 范围内找一个离起点最近、且 A* 可达的可通行停靠节点。</summary>
        public List<Vector2> FindPathToReach(C4Terrain terrain, Vector3 startPos, float targetWx, float targetWz, float reachRadius)
        {
            int startId = WorldToNode(startPos.x, startPos.z);
            if (Passable[startId] == 0)
            {
                // 如果起点刚好踩在红区边缘，尝试 1~2 格内最近可通行点
                startId = FindNearestPassable(startId % C4Config.VN, startId / C4Config.VN, 2);
                if (startId < 0) return null;
            }

            int tIx = Mathf.Clamp(Mathf.RoundToInt(C4Config.W2GFX(targetWx)), 2, C4Config.GridN - 2);
            int tIz = Mathf.Clamp(Mathf.RoundToInt(C4Config.W2GFZ(targetWz)), 2, C4Config.GridN - 2);
            int rCells = Mathf.Max(1, Mathf.FloorToInt(reachRadius / C4Config.Cell));

            // 收集所有在机械臂作业半径内的可通行候选停靠点，优先选离起点近的
            int bestGoal = -1;
            float bestDist2 = float.PositiveInfinity;
            float sx = startPos.x, sz = startPos.z;
            for (int dz = -rCells; dz <= rCells; dz++)
            {
                for (int dx = -rCells; dx <= rCells; dx++)
                {
                    int nx = tIx + dx, nz = tIz + dz;
                    if (nx < 2 || nx >= C4Config.GridN - 1 || nz < 2 || nz >= C4Config.GridN - 1) continue;
                    int nid = C4Config.VIdx(nx, nz);
                    if (Passable[nid] == 0) continue;
                    float wx = C4Config.G2WX(nx), wz = C4Config.G2WZ(nz);
                    float dToTarget = Mathf.Sqrt((wx - targetWx) * (wx - targetWx) + (wz - targetWz) * (wz - targetWz));
                    if (dToTarget > reachRadius) continue;

                    float d2 = (wx - sx) * (wx - sx) + (wz - sz) * (wz - sz);
                    if (d2 < bestDist2)
                    {
                        bestDist2 = d2;
                        bestGoal = nid;
                    }
                }
            }

            if (bestGoal < 0) return null;
            return FindPath(terrain, startId, bestGoal);
        }

        public int FindNearestPassable(int prefIx, int prefIz, int maxR)
        {
            int cx = Mathf.Clamp(prefIx, 2, C4Config.GridN - 2);
            int cz = Mathf.Clamp(prefIz, 2, C4Config.GridN - 2);
            int direct = C4Config.VIdx(cx, cz);
            if (Passable[direct] != 0) return direct;

            int best = -1;
            float bestD2 = float.PositiveInfinity;
            for (int r = 1; r <= maxR; r++)
            {
                for (int dz = -r; dz <= r; dz++)
                {
                    for (int dx = -r; dx <= r; dx++)
                    {
                        int nx = cx + dx, nz = cz + dz;
                        if (nx < 2 || nx >= C4Config.GridN - 1 || nz < 2 || nz >= C4Config.GridN - 1) continue;
                        int nid = C4Config.VIdx(nx, nz);
                        if (Passable[nid] == 0) continue;
                        float d2 = dx * dx + dz * dz;
                        if (d2 < bestD2) { bestD2 = d2; best = nid; }
                    }
                }
                if (best >= 0) return best;
            }
            return -1;
        }

        public List<Vector2> FindPath(C4Terrain terrain, int startId, int goalId)
        {
            if (startId < 0 || goalId < 0 || Passable[startId] == 0 || Passable[goalId] == 0) return null;
            if (startId == goalId)
                return new List<Vector2> { new Vector2(C4Config.G2WX(goalId % C4Config.VN), C4Config.G2WZ(goalId / C4Config.VN)) };

            _curGen++;
            uint gen = _curGen;
            int gx = goalId % C4Config.VN, gz = goalId / C4Config.VN;

            _openIds.Clear();
            _openF.Clear();
            _openIds.Add(startId);
            _openF.Add(Mathf.Sqrt((gx - startId % C4Config.VN) * (gx - startId % C4Config.VN)
                                + (gz - startId / C4Config.VN) * (gz - startId / C4Config.VN)));
            _gen[startId] = gen;
            _g[startId] = 0f;
            _parent[startId] = -1;

            float[] eff = terrain.EffFloor;
            bool found = false;

            while (_openIds.Count > 0)
            {
                int bestIdx = 0;
                float bestF = _openF[0];
                for (int i = 1; i < _openF.Count; i++)
                {
                    if (_openF[i] < bestF) { bestF = _openF[i]; bestIdx = i; }
                }

                int cur = _openIds[bestIdx];
                int last = _openIds.Count - 1;
                _openIds[bestIdx] = _openIds[last]; _openIds.RemoveAt(last);
                _openF[bestIdx] = _openF[last]; _openF.RemoveAt(last);

                if (_closed[cur] == gen) continue;
                _closed[cur] = gen;
                if (cur == goalId) { found = true; break; }

                int cx = cur % C4Config.VN, cz = cur / C4Config.VN;
                float cg = _g[cur];

                for (int d = 0; d < 8; d++)
                {
                    int nx = cx + DirX[d], nz = cz + DirZ[d];
                    if (nx < 2 || nx >= C4Config.GridN - 1 || nz < 2 || nz >= C4Config.GridN - 1) continue;
                    int nid = C4Config.VIdx(nx, nz);
                    if (Passable[nid] == 0 || _closed[nid] == gen) continue;
                    if (d >= 4 && (Passable[C4Config.VIdx(nx, cz)] == 0 || Passable[C4Config.VIdx(cx, nz)] == 0)) continue;

                    // 严格坡度步差校验：严禁跨过 >45° 红色陡壁
                    float stepDh = Mathf.Abs(eff[nid] - eff[cur]);
                    if (stepDh > C4Config.Cell * DirCost[d] * 0.99f) continue;

                    float ng = cg + DirCost[d] * Cost[nid];
                    if (_gen[nid] != gen || ng < _g[nid])
                    {
                        _gen[nid] = gen;
                        _g[nid] = ng;
                        _parent[nid] = cur;
                        float h = Mathf.Sqrt((gx - nx) * (gx - nx) + (gz - nz) * (gz - nz));
                        _openIds.Add(nid);
                        _openF.Add(ng + h);
                    }
                }
            }

            if (!found) return null;

            var rev = new List<Vector2>();
            for (int c = goalId; c != -1; c = _parent[c])
                rev.Add(new Vector2(C4Config.G2WX(c % C4Config.VN), C4Config.G2WZ(c / C4Config.VN)));
            rev.Reverse();
            if (rev.Count > 1) rev.RemoveAt(0);
            return rev;
        }
    }
}
