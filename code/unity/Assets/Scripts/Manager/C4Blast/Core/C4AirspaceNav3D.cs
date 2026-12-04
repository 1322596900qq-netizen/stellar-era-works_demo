using System.Collections.Generic;
using UnityEngine;

namespace C4Blast.Core
{
    /// <summary>
    /// 3D 空间寻路与空域体素网格（平稳直飞版，专供重型运输直升机使用）：
    /// 1. 严格区分实体地形/山体（禁飞）与安全空气体素（可飞）；
    /// 2. 垂直起降 + 平稳直线巡航：先垂直爬升至地面安全巡航高度以上，水平段优先走直线纯空气航线（遇高障时 3D A* 绕飞并拉直），
    ///    到达目标正上空后再垂直下降，零穿地、零上下晃动。
    /// </summary>
    public sealed class C4AirspaceNav3D
    {
        public const float VoxelXZ = 4.0f;
        public const float VoxelY = 4.0f;
        public const float ClearanceY = 5.5f;
        public const float CruiseMinY = C4Config.BaseY + 14.0f;

        readonly Dictionary<long, float> _g = new Dictionary<long, float>(1024);
        readonly Dictionary<long, long> _parent = new Dictionary<long, long>(1024);
        readonly HashSet<long> _closed = new HashSet<long>();
        readonly List<long> _openKeys = new List<long>(512);
        readonly List<float> _openF = new List<float>(512);

        static readonly int[] Dx = { 1, -1, 0, 0, 0, 0 };
        static readonly int[] Dy = { 0, 0, 1, -1, 0, 0 };
        static readonly int[] Dz = { 0, 0, 0, 0, 1, -1 };

        public bool IsAirPassable(C4Terrain terr, float wx, float wy, float wz)
        {
            if (wx < -C4Config.HalfWorld + 4f || wx > C4Config.HalfWorld - 4f) return false;
            if (wz < -C4Config.HalfWorld + 4f || wz > C4Config.HalfWorld - 4f) return false;
            if (wy > C4Config.BaseY + 42f) return false;
            return wy >= GetGroundPeak(terr, wx, wz) + ClearanceY;
        }

        public float GetGroundPeak(C4Terrain terr, float wx, float wz)
        {
            float hC = terr.SampleDriveHeight(wx, wz);
            float h1 = terr.SampleDriveHeight(wx + 3.5f, wz);
            float h2 = terr.SampleDriveHeight(wx - 3.5f, wz);
            float h3 = terr.SampleDriveHeight(wx, wz + 3.5f);
            float h4 = terr.SampleDriveHeight(wx, wz - 3.5f);
            float gMax = Mathf.Max(hC, Mathf.Max(Mathf.Max(h1, h2), Mathf.Max(h3, h4)));
            if (terr.IsMountainScene)
                gMax = Mathf.Max(gMax, C4Config.MountainH(wx, wz));
            return gMax;
        }

        public float GetSafeAltitude(C4Terrain terr, float wx, float wz, float extraClearance = 0f)
        {
            return GetGroundPeak(terr, wx, wz) + ClearanceY + extraClearance;
        }

        bool IsSegmentAirClear(C4Terrain terr, Vector3 a, Vector3 b)
        {
            float dist = Vector3.Distance(a, b);
            int steps = Mathf.Max(2, Mathf.CeilToInt(dist / 2.5f));
            for (int i = 1; i < steps; i++)
            {
                Vector3 p = Vector3.Lerp(a, b, i / (float)steps);
                if (!IsAirPassable(terr, p.x, p.y, p.z)) return false;
            }
            return true;
        }

        static long PackKey(int ix, int iy, int iz)
        {
            return ((long)(iy + 200) << 20) | ((long)(iz + 100) << 10) | (long)(ix + 100);
        }

        static void UnpackKey(long key, out int ix, out int iy, out int iz)
        {
            ix = (int)(key & 0x3FFL) - 100;
            iz = (int)((key >> 10) & 0x3FFL) - 100;
            iy = (int)((key >> 20) & 0x3FFL) - 200;
        }

        /// <summary>规划平稳无晃动的 3D 飞行路径。</summary>
        public List<Vector3> FindFlightPath(C4Terrain terr, Vector3 start, Vector3 goal, bool allowLanding)
        {
            var result = new List<Vector3>(8);
            float minGoalY = allowLanding ? goal.y : Mathf.Max(goal.y, terr.SampleDriveHeight(goal.x, goal.z) + ClearanceY);
            Vector3 finalGoal = new Vector3(goal.x, minGoalY, goal.z);

            float horizDist = Vector2.Distance(new Vector2(start.x, start.z), new Vector2(finalGoal.x, finalGoal.z));

            // 1. 若已在目标正上空（纯垂直升降），直接直上直下，绝不重复爬升晃动
            if (horizDist < 2.2f)
            {
                result.Add(finalGoal);
                return result;
            }

            // 2. 计算安全水平巡航高度（高于起点、终点及沿线最高障碍物 + 安全净空）
            float cruiseY = Mathf.Max(CruiseMinY, Mathf.Max(start.y, finalGoal.y));
            cruiseY = Mathf.Max(cruiseY, GetSafeAltitude(terr, start.x, start.z, 2f));
            cruiseY = Mathf.Max(cruiseY, GetSafeAltitude(terr, finalGoal.x, finalGoal.z, 2f));

            Vector3 cruiseStart = new Vector3(start.x, cruiseY, start.z);
            Vector3 cruiseGoal = new Vector3(finalGoal.x, cruiseY, finalGoal.z);

            if (cruiseY - start.y > 0.8f)
                result.Add(cruiseStart);

            // 3. 水平段：若直线纯空气无障碍，直接走单段平稳直线（杜绝 4m 阶梯锯齿晃动）
            if (IsSegmentAirClear(terr, cruiseStart, cruiseGoal))
            {
                result.Add(cruiseGoal);
            }
            else
            {
                var astar = Run3DAStar(terr, cruiseStart, cruiseGoal);
                if (astar != null && astar.Count > 0)
                {
                    SmoothPath(terr, cruiseStart, astar, result);
                }
                else
                {
                    float highY = C4Config.BaseY + C4Config.MtnPeak + 8f;
                    result.Add(new Vector3(start.x, highY, start.z));
                    result.Add(new Vector3(finalGoal.x, highY, finalGoal.z));
                }
                result.Add(cruiseGoal);
            }

            // 4. 到达目标正上空后垂直下降至目标高度
            if (cruiseY - finalGoal.y > 0.5f)
                result.Add(finalGoal);

            return result;
        }

        void SmoothPath(C4Terrain terr, Vector3 start, List<Vector3> raw, List<Vector3> output)
        {
            Vector3 anchor = start;
            int idx = 0;
            while (idx < raw.Count)
            {
                int farthest = idx;
                for (int j = raw.Count - 1; j > idx; j--)
                {
                    if (IsSegmentAirClear(terr, anchor, raw[j]))
                    {
                        farthest = j;
                        break;
                    }
                }
                output.Add(raw[farthest]);
                anchor = raw[farthest];
                idx = farthest + 1;
            }
        }

        List<Vector3> Run3DAStar(C4Terrain terr, Vector3 start, Vector3 goal)
        {
            int sx = Mathf.RoundToInt(start.x / VoxelXZ);
            int sy = Mathf.RoundToInt(start.y / VoxelY);
            int sz = Mathf.RoundToInt(start.z / VoxelXZ);
            int gx = Mathf.RoundToInt(goal.x / VoxelXZ);
            int gy = Mathf.RoundToInt(goal.y / VoxelY);
            int gz = Mathf.RoundToInt(goal.z / VoxelXZ);

            long startKey = PackKey(sx, sy, sz);
            long goalKey = PackKey(gx, gy, gz);
            if (startKey == goalKey) return new List<Vector3> { goal };

            _g.Clear();
            _parent.Clear();
            _closed.Clear();
            _openKeys.Clear();
            _openF.Clear();

            _g[startKey] = 0f;
            _parent[startKey] = -1;
            _openKeys.Add(startKey);
            _openF.Add(Mathf.Abs(gx - sx) + Mathf.Abs(gy - sy) + Mathf.Abs(gz - sz));

            int expansions = 0;
            bool found = false;

            while (_openKeys.Count > 0 && expansions < 600)
            {
                expansions++;
                int bestIdx = 0;
                float bestF = _openF[0];
                for (int i = 1; i < _openF.Count; i++)
                {
                    if (_openF[i] < bestF) { bestF = _openF[i]; bestIdx = i; }
                }

                long cur = _openKeys[bestIdx];
                int last = _openKeys.Count - 1;
                _openKeys[bestIdx] = _openKeys[last]; _openKeys.RemoveAt(last);
                _openF[bestIdx] = _openF[last]; _openF.RemoveAt(last);

                if (_closed.Contains(cur)) continue;
                _closed.Add(cur);
                if (cur == goalKey) { found = true; break; }

                UnpackKey(cur, out int cx, out int cy, out int cz);
                float cg = _g[cur];

                for (int d = 0; d < 6; d++)
                {
                    int nx = cx + Dx[d], ny = cy + Dy[d], nz = cz + Dz[d];
                    long nkey = PackKey(nx, ny, nz);
                    if (_closed.Contains(nkey)) continue;

                    float wx = nx * VoxelXZ, wy = ny * VoxelY, wz = nz * VoxelXZ;
                    if (nkey != goalKey && !IsAirPassable(terr, wx, wy, wz)) continue;

                    float stepCost = Dy[d] != 0 ? 1.4f : 1.0f;
                    float ng = cg + stepCost;
                    if (!_g.TryGetValue(nkey, out float oldG) || ng < oldG)
                    {
                        _g[nkey] = ng;
                        _parent[nkey] = cur;
                        float h = Mathf.Abs(gx - nx) + Mathf.Abs(gy - ny) + Mathf.Abs(gz - nz);
                        _openKeys.Add(nkey);
                        _openF.Add(ng + h);
                    }
                }
            }

            if (!found) return null;

            var rev = new List<Vector3>();
            for (long c = goalKey; c != -1; c = _parent[c])
            {
                UnpackKey(c, out int ix, out int iy, out int iz);
                rev.Add(new Vector3(ix * VoxelXZ, iy * VoxelY, iz * VoxelXZ));
            }
            rev.Reverse();
            if (rev.Count > 1) rev.RemoveAt(0);
            return rev;
        }
    }
}
