using System;
using System.Collections.Generic;
using ExcavationV82.Core;

namespace ExcavationV82.Nav
{
    public sealed class NavPathResult
    {
        public List<int> Nodes = new List<int>();
        public List<uint> Versions = new List<uint>();
    }

    /// <summary>对照 JS findGridPath：8 邻 + 对角切角禁红 + 版本快照。</summary>
    public sealed class ExcavationGridPathfinder
    {
        readonly LogicalTerrain _t;
        readonly uint[] _gen;
        readonly uint[] _closed;
        readonly float[] _g;
        readonly int[] _parent;
        uint _curGen = 1;

        static readonly int[] Dx = { 1, -1, 0, 0, 1, -1, 1, -1 };
        static readonly int[] Dz = { 0, 0, 1, -1, 1, 1, -1, -1 };
        static readonly float[] Step = { 1f, 1f, 1f, 1f, 1.414f, 1.414f, 1.414f, 1.414f };

        public ExcavationGridPathfinder(LogicalTerrain t)
        {
            _t = t;
            int n = ExcavationConstants.Vn * ExcavationConstants.Vn;
            _gen = new uint[n];
            _closed = new uint[n];
            _g = new float[n];
            _parent = new int[n];
        }

        public int FindNearestPassable(int prefIx, int prefIz, int maxR = 10)
        {
            int gn = ExcavationConstants.GridN;
            int cx = Math.Max(1, Math.Min(gn - 1, prefIx));
            int cz = Math.Max(1, Math.Min(gn - 1, prefIz));
            int direct = ExcavationConstants.VIdx(cx, cz);
            if (_t.NavPassable[direct] != 0) return direct;
            int best = -1;
            float bestD2 = float.PositiveInfinity;
            for (int r = 1; r <= maxR; r++)
            {
                for (int dz = -r; dz <= r; dz++)
                for (int dx = -r; dx <= r; dx++)
                {
                    int nx = cx + dx, nz = cz + dz;
                    if (nx < 1 || nx >= gn || nz < 1 || nz >= gn) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (_t.NavPassable[nid] == 0) continue;
                    float d2 = dx * dx + dz * dz;
                    if (d2 < bestD2) { bestD2 = d2; best = nid; }
                }
                if (best >= 0) return best;
            }
            return direct;
        }

        public NavPathResult FindPath(int startId, int goalId)
        {
            int vn = ExcavationConstants.Vn;
            int gn = ExcavationConstants.GridN;
            if (_t.NavPassable[startId] == 0)
                startId = FindNearestPassable(startId % vn, startId / vn);
            if (_t.NavPassable[goalId] == 0)
                goalId = FindNearestPassable(goalId % vn, goalId / vn);
            if (startId == goalId)
                return new NavPathResult { Nodes = { startId }, Versions = { _t.NavVersion[startId] } };

            _curGen++;
            uint gen = _curGen;
            int gx = goalId % vn, gz = goalId / vn;
            var openIds = new List<int> { startId };
            var openF = new List<float> { Hypot(gx - (startId % vn), gz - (startId / vn)) };
            _gen[startId] = gen; _g[startId] = 0; _parent[startId] = -1;
            bool found = false;

            while (openIds.Count > 0)
            {
                int bestIdx = 0;
                for (int i = 1; i < openF.Count; i++)
                    if (openF[i] < openF[bestIdx]) bestIdx = i;
                int cur = openIds[bestIdx];
                openIds[bestIdx] = openIds[openIds.Count - 1]; openIds.RemoveAt(openIds.Count - 1);
                openF[bestIdx] = openF[openF.Count - 1]; openF.RemoveAt(openF.Count - 1);
                if (_closed[cur] == gen) continue;
                _closed[cur] = gen;
                if (cur == goalId) { found = true; break; }

                int cx = cur % vn, cz = cur / vn;
                float cg = _g[cur];
                for (int d = 0; d < 8; d++)
                {
                    int nx = cx + Dx[d], nz = cz + Dz[d];
                    if (nx < 1 || nx >= gn || nz < 1 || nz >= gn) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (_t.NavPassable[nid] == 0 || _closed[nid] == gen) continue;
                    if (d >= 4 && (_t.NavPassable[ExcavationConstants.VIdx(nx, cz)] == 0
                                   || _t.NavPassable[ExcavationConstants.VIdx(cx, nz)] == 0))
                        continue;
                    float stepDh = Math.Abs(_t.Heights[nid] - _t.Heights[cur]);
                    if (stepDh > ExcavationConstants.Cell * Step[d] * 0.99f) continue;
                    float ng = cg + Step[d] * _t.NavCost[nid];
                    if (_gen[nid] != gen || ng < _g[nid])
                    {
                        _gen[nid] = gen; _g[nid] = ng; _parent[nid] = cur;
                        openIds.Add(nid);
                        openF.Add(ng + Hypot(gx - nx, gz - nz));
                    }
                }
            }
            if (!found) return null;
            var rev = new List<int>();
            for (int c = goalId; c != -1; c = _parent[c]) rev.Add(c);
            rev.Reverse();
            var versions = new List<uint>();
            foreach (var c in rev) versions.Add(_t.NavVersion[c]);
            return new NavPathResult { Nodes = rev, Versions = versions };
        }

        static float Hypot(float x, float z) => (float)Math.Sqrt(x * x + z * z);
    }
}
