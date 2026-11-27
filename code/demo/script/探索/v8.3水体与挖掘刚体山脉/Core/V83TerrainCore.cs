using System.Collections.Generic;
using UnityEngine;

namespace ExcavationV83.Core
{
    public struct DumpCell
    {
        public int ix, iz, id;
    }

    /// <summary>
    /// 地形核心：平原高度场 + 3D 连续密度场（SDF）+ 有效水底高程 effFloor。
    /// 严格 1:1 移植自 water_sdf_sim_v6.0_signed_off.html 第 1/2 节。
    /// </summary>
    public sealed class V83TerrainCore
    {
        public readonly float[] PlainHeights = new float[V83Config.VN * V83Config.VN];
        public readonly float[] EffFloor = new float[V83Config.VN * V83Config.VN];
        public readonly float[] ExposedSoil = new float[V83Config.VN * V83Config.VN];
        public readonly float[] DumpTargetHeights = new float[V83Config.VN * V83Config.VN];
        public readonly byte[] IsDumpZone = new byte[V83Config.VN * V83Config.VN];
        public readonly byte[] IsOceanBoundary = new byte[V83Config.VN * V83Config.VN];
        public readonly byte[] IsInitialOcean = new byte[V83Config.VN * V83Config.VN];

        public readonly float[] Rho = new float[V83Config.SX * V83Config.SY * V83Config.SZ];
        public readonly float[] Rho0 = new float[V83Config.SX * V83Config.SY * V83Config.SZ];

        public readonly List<DumpCell> DumpCells = new List<DumpCell>();

        public const int DumpMidZ = (V83Config.DumpZ0 + V83Config.DumpZ1) / 2;

        // =========================================================
        // 解析高度：平原 / 山体表面
        // =========================================================
        public static float EvalPlainBaseHeight(float wx, float wz)
        {
            float ix = V83Config.WorldToGridF(wx);
            float iz = V83Config.WorldToGridF(wz);
            float dxI = (ix - 28f) / 23.0f;
            float dzI = (iz - 25f) / 22.0f;
            float rCoast = Mathf.Sqrt(dxI * dxI + dzI * dzI);
            float h = 1.6f;
            if (rCoast < 0.82f)
            {
                h = 1.6f + Mathf.Max(0f, (44f - iz) * 0.05f);
            }
            else if (rCoast < 1.08f)
            {
                float t = (rCoast - 0.82f) / 0.26f;
                float s = t * t * (3f - 2f * t);
                h = 1.6f * (1f - s) + (-5.2f) * s;
            }
            else
            {
                h = -5.2f;
            }
            if (iz > 32f && iz < 50f)
            {
                float d = ix - V83Config.BasinIX;
                float ch = Mathf.Exp(-(d * d) / 10.0f);
                h -= ch * 0.7f;
            }
            return h;
        }

        public static float EvalMountainSurfaceHeight(float wx, float wz)
        {
            float h = EvalPlainBaseHeight(wx, wz);
            float dxM = wx - V83Config.BasinWX;
            float dzM = wz - V83Config.BasinWZ;
            float angle = Mathf.Atan2(dzM, dxM);
            float orgR = 1.0f + 0.07f * Mathf.Sin(angle * 3.0f + 0.4f);
            float rM = Mathf.Sqrt(dxM * dxM + dzM * dzM) / (44.0f * orgR);
            if (rM < 1.15f)
            {
                float u = Mathf.Clamp01((rM - 0.48f) / 0.62f);
                float drop = 1f - u * u * (3f - 2f * u);
                h += 18.2f * drop;
            }

            // 高位火山口盆地：坑底 +8.5m，环形山口 +20.2m
            float rBasin = Mathf.Sqrt((dxM / 21f) * (dxM / 21f) + (dzM / 18f) * (dzM / 18f));
            if (rBasin < 1.32f)
            {
                float d = rBasin - 1.0f;
                float rimG = Mathf.Exp(-(d * d) / 0.05f);
                h = Mathf.Max(h, 21.6f * rimG + h * (1f - rimG));
                if (rBasin < 0.92f)
                {
                    float ub = rBasin / 0.92f;
                    float sb = 1f - ub * ub;
                    float blend = sb * sb * (3f - 2f * sb);
                    h = h * (1f - blend) + (8.5f + ub * ub * 3.5f) * blend;
                }
            }

            // 左前山肩天然溢流瀑布槽（加深引导槽，使过量蓄水集中沿山坡形成清晰可见瀑布）
            float wfDx = (wx - (V83Config.BasinWX - 15.5f)) / 9.5f;
            float wfDz = (wz - (V83Config.BasinWZ + 21.0f)) / 18.0f;
            float wfDist = Mathf.Sqrt(wfDx * wfDx + wfDz * wfDz);
            if (wfDist < 1.25f)
            {
                float wfS = Mathf.Max(0f, 1f - wfDist / 1.25f);
                h -= wfS * wfS * 5.4f;
            }
            return h;
        }

        // =========================================================
        // 初始化
        // =========================================================
        public void BuildBaseFields()
        {
            System.Array.Clear(ExposedSoil, 0, ExposedSoil.Length);
            for (int iz = 0; iz < V83Config.VN; iz++)
            {
                for (int ix = 0; ix < V83Config.VN; ix++)
                {
                    int id = V83Config.VIdx(ix, iz);
                    float wx = V83Config.GridToWorldX(ix);
                    float wz = V83Config.GridToWorldZ(iz);
                    PlainHeights[id] = EvalPlainBaseHeight(wx, wz);
                    float dxI = (ix - 28f) / 23.0f;
                    float dzI = (iz - 25f) / 22.0f;
                    float rCoast = Mathf.Sqrt(dxI * dxI + dzI * dzI);
                    bool isEdge = ix <= 2 || ix >= V83Config.GridN - 2 || iz <= 2 || iz >= V83Config.GridN - 2;
                    IsOceanBoundary[id] = (byte)((isEdge || (rCoast >= 1.06f && PlainHeights[id] < -3.0f)) ? 1 : 0);
                }
            }
            BuildDumpWedgeProfile();
        }

        public void BuildDumpWedgeProfile()
        {
            System.Array.Clear(IsDumpZone, 0, IsDumpZone.Length);
            System.Array.Clear(DumpTargetHeights, 0, DumpTargetHeights.Length);
            DumpCells.Clear();
            for (int iz = V83Config.DumpZ0; iz <= V83Config.DumpZ1; iz++)
            {
                for (int ix = V83Config.DumpX0; ix <= V83Config.DumpX1; ix++)
                {
                    int id = V83Config.VIdx(ix, iz);
                    IsDumpZone[id] = 1;
                    float hFront30 = (ix - V83Config.DumpX0) * (V83Config.Cell * V83Config.Tan30);
                    float hBack60 = (V83Config.DumpX1 - ix) * (V83Config.Cell * V83Config.Tan60);
                    float hSide = Mathf.Min(iz - V83Config.DumpZ0, V83Config.DumpZ1 - iz) * (V83Config.Cell * 0.92f);
                    float envH = Mathf.Max(0f, Mathf.Min(13.5f, Mathf.Min(hFront30, Mathf.Min(hBack60, hSide))));
                    DumpTargetHeights[id] = PlainHeights[id] + envH;
                    if (envH > 0.1f) DumpCells.Add(new DumpCell { ix = ix, iz = iz, id = id });
                }
            }
            DumpCells.Sort((a, b) =>
            {
                int c = a.ix.CompareTo(b.ix);
                if (c != 0) return c;
                return Mathf.Abs(a.iz - DumpMidZ).CompareTo(Mathf.Abs(b.iz - DumpMidZ));
            });
        }

        public void InitDensityField()
        {
            for (int z = 0; z < V83Config.SZ; z++)
            {
                float wz = V83Config.SdfOZ + z * V83Config.SdfStep;
                for (int x = 0; x < V83Config.SX; x++)
                {
                    float wx = V83Config.SdfOX + x * V83Config.SdfStep;
                    float surfH = EvalMountainSurfaceHeight(wx, wz);
                    float plainH = EvalPlainBaseHeight(wx, wz);
                    int edgeDist = Mathf.Min(Mathf.Min(x, V83Config.SX - 1 - x), Mathf.Min(z, V83Config.SZ - 1 - z));
                    float borderFade = Mathf.Min(1f, edgeDist / 4.0f);
                    float effectiveH = plainH + (surfH - plainH) * borderFade;
                    for (int y = 0; y < V83Config.SY; y++)
                    {
                        float wy = V83Config.SdfOY + y * V83Config.SdfStep;
                        Rho0[V83Config.SIdx(x, y, z)] = effectiveH - wy;
                    }
                }
            }
            System.Array.Copy(Rho0, Rho, Rho.Length);
        }

        /// <summary>
        /// 从 3D SDF 反推每个逻辑柱的有效水底高程：自下而上找第一个 实心→空气 零交点。
        /// 挖穿山体后 effFloor 自动落到真实洞底，浅水方程直接沿洞底流出。
        /// </summary>
        float SampleSdfColumnFloor(int sx, int sz, float fallbackH)
        {
            if (sx < 2 || sx >= V83Config.SX - 2 || sz < 2 || sz >= V83Config.SZ - 2)
                return fallbackH;
            for (int y = 1; y < V83Config.SY - 1; y++)
            {
                float r0 = Rho[V83Config.SIdx(sx, y - 1, sz)];
                float r1 = Rho[V83Config.SIdx(sx, y, sz)];
                if (r0 >= 0f && r1 < 0f)
                {
                    float t = r0 / (r0 - r1);
                    return Mathf.Max(fallbackH - 0.1f, V83Config.SdfOY + (y - 1 + t) * V83Config.SdfStep);
                }
            }
            return fallbackH;
        }

        /// <summary>
        /// 在 2.0m 原始 SDF 密度场 Rho 上执行四角双线性插值反查精确水底高程（v8.3.2 修复）。
        /// 彻底避免 C# Mathf.RoundToInt 银行家舍入在 .5 半整数坐标上跳过奇数列、造成 4m 台阶方块碎片的 Bug，
        /// 同时消除 1.0m 半格偏移，使水面严丝合缝贴合平滑的 Surface Nets 山坡。
        /// </summary>
        public float SampleExactSdfFloorAtWorld(float wx, float wz, float fallbackH)
        {
            float fx = (wx - V83Config.SdfOX) / V83Config.SdfStep;
            float fz = (wz - V83Config.SdfOZ) / V83Config.SdfStep;
            int x0 = Mathf.FloorToInt(fx);
            int z0 = Mathf.FloorToInt(fz);
            if (x0 < 2 || x0 >= V83Config.SX - 3 || z0 < 2 || z0 >= V83Config.SZ - 3)
                return fallbackH;
            float tx = fx - x0;
            float tz = fz - z0;
            float h00 = SampleSdfColumnFloor(x0,     z0,     fallbackH);
            float h10 = SampleSdfColumnFloor(x0 + 1, z0,     fallbackH);
            float h01 = SampleSdfColumnFloor(x0,     z0 + 1, fallbackH);
            float h11 = SampleSdfColumnFloor(x0 + 1, z0 + 1, fallbackH);
            float hx0 = h00 + (h10 - h00) * tx;
            float hx1 = h01 + (h11 - h01) * tx;
            return hx0 + (hx1 - hx0) * tz;
        }

        public void SyncEffFloorFromSDF()
        {
            for (int iz = 0; iz < V83Config.VN; iz++)
            {
                for (int ix = 0; ix < V83Config.VN; ix++)
                {
                    int id = V83Config.VIdx(ix, iz);
                    if (IsDumpZone[id] != 0)
                    {
                        EffFloor[id] = PlainHeights[id];
                        continue;
                    }
                    float wx = V83Config.GridToWorldX(ix), wz = V83Config.GridToWorldZ(iz);
                    EffFloor[id] = SampleExactSdfFloorAtWorld(wx, wz, PlainHeights[id]);
                }
            }
        }

        /// <summary>
        /// 平滑 3D SDF 挖掘笔刷。硬岩：椭球横向掏洞（洞顶不塌）；软土：V 形上扩豁口（上覆自然塌陷）。
        /// </summary>
        public void CarveBrush(float cx, float cy, float cz, float rx, float ry, float rz, bool isSoftSoil)
        {
            int minX = Mathf.Max(2, Mathf.FloorToInt((cx - rx * 1.8f - V83Config.SdfOX) / V83Config.SdfStep));
            int maxX = Mathf.Min(V83Config.SX - 3, Mathf.CeilToInt((cx + rx * 1.8f - V83Config.SdfOX) / V83Config.SdfStep));
            int minZ = Mathf.Max(2, Mathf.FloorToInt((cz - rz * 1.8f - V83Config.SdfOZ) / V83Config.SdfStep));
            int maxZ = Mathf.Min(V83Config.SZ - 3, Mathf.CeilToInt((cz + rz * 1.8f - V83Config.SdfOZ) / V83Config.SdfStep));
            int minY = Mathf.Max(2, Mathf.FloorToInt((cy - ry * 1.5f - V83Config.SdfOY) / V83Config.SdfStep));
            int maxY = isSoftSoil ? V83Config.SY - 2
                : Mathf.Min(V83Config.SY - 3, Mathf.CeilToInt((cy + ry * 1.6f - V83Config.SdfOY) / V83Config.SdfStep));

            float k = V83Config.CsgK;
            for (int z = minZ; z <= maxZ; z++)
            {
                float wz = V83Config.SdfOZ + z * V83Config.SdfStep;
                for (int x = minX; x <= maxX; x++)
                {
                    float wx = V83Config.SdfOX + x * V83Config.SdfStep;
                    for (int y = minY; y <= maxY; y++)
                    {
                        float wy = V83Config.SdfOY + y * V83Config.SdfStep;
                        if (wy < 2.0f) continue; // 永不挖穿平原底板

                        float dx = (wx - cx) / rx;
                        float dz = (wz - cz) / rz;
                        float dist;
                        if (!isSoftSoil)
                        {
                            float dy = (wy - cy) / ry;
                            dist = Mathf.Sqrt(dx * dx + dy * dy + dz * dz) - 1.0f;
                        }
                        else
                        {
                            float upY = Mathf.Max(0f, wy - cy);
                            float flareW = rx + upY * 0.72f;
                            float flareZ = rz + upY * 0.55f;
                            float fdx = (wx - cx) / flareW;
                            float fdz = (wz - cz) / flareZ;
                            float fdy = wy < cy ? (wy - cy) / ry : 0.0f;
                            dist = Mathf.Sqrt(fdx * fdx + fdy * fdy + fdz * fdz) - 1.0f;
                        }

                        float brushSdf = dist * Mathf.Min(rx, ry);
                        int i3 = V83Config.SIdx(x, y, z);
                        float cur = Rho[i3];
                        float h = Mathf.Max(k - Mathf.Abs(cur - brushSdf), 0f) / k;
                        Rho[i3] = Mathf.Min(cur, brushSdf) - h * h * k * 0.25f;
                    }
                }
            }
        }

        // =========================================================
        // 采样
        // =========================================================
        public static float SampleArrayBilinear(float[] arr, float fx, float fz)
        {
            int x0 = Mathf.Max(0, Mathf.Min(V83Config.GridN, Mathf.FloorToInt(fx)));
            int z0 = Mathf.Max(0, Mathf.Min(V83Config.GridN, Mathf.FloorToInt(fz)));
            int x1 = Mathf.Min(V83Config.GridN, x0 + 1), z1 = Mathf.Min(V83Config.GridN, z0 + 1);
            float tx = fx - x0, tz = fz - z0;
            return (arr[V83Config.VIdx(x0, z0)] * (1f - tx) + arr[V83Config.VIdx(x1, z0)] * tx) * (1f - tz)
                 + (arr[V83Config.VIdx(x0, z1)] * (1f - tx) + arr[V83Config.VIdx(x1, z1)] * tx) * tz;
        }

        public float SampleEffFloor(float wx, float wz)
        {
            float fx = Mathf.Clamp(V83Config.WorldToGridF(wx), 0f, V83Config.GridN - 0.001f);
            float fz = Mathf.Clamp(V83Config.WorldToGridF(wz), 0f, V83Config.GridN - 0.001f);
            return SampleArrayBilinear(EffFloor, fx, fz);
        }

        public float SamplePlain(float wx, float wz)
        {
            float fx = Mathf.Clamp(V83Config.WorldToGridF(wx), 0f, V83Config.GridN - 0.001f);
            float fz = Mathf.Clamp(V83Config.WorldToGridF(wz), 0f, V83Config.GridN - 0.001f);
            return SampleArrayBilinear(PlainHeights, fx, fz);
        }

        public void DepositSoilVolume(float vol, int cellId)
        {
            if (cellId < 0) return;
            PlainHeights[cellId] += vol / V83Config.CellArea;
            EffFloor[cellId] = PlainHeights[cellId];
            ExposedSoil[cellId] = 1f;

            int[] dx = { -1, 1, 0, 0 };
            int[] dz = { 0, 0, -1, 1 };
            float[] maxDiff = { V83Config.Cell * V83Config.Tan30, V83Config.Cell * V83Config.Tan60, V83Config.Cell * 0.90f, V83Config.Cell * 0.90f };

            for (int iter = 0; iter < 5; iter++)
            {
                for (int iz = V83Config.DumpZ0; iz <= V83Config.DumpZ1; iz++)
                {
                    for (int ix = V83Config.DumpX0; ix <= V83Config.DumpX1; ix++)
                    {
                        int id = V83Config.VIdx(ix, iz);
                        if (PlainHeights[id] <= 1.8f) continue;
                        for (int d = 0; d < 4; d++)
                        {
                            int nx = ix + dx[d], nz = iz + dz[d];
                            if (nx < V83Config.DumpX0 || nx > V83Config.DumpX1 || nz < V83Config.DumpZ0 || nz > V83Config.DumpZ1) continue;
                            int nid = V83Config.VIdx(nx, nz);
                            float excess = (PlainHeights[id] - PlainHeights[nid]) - maxDiff[d];
                            if (excess > 0.04f)
                            {
                                float transfer = excess * 0.45f;
                                PlainHeights[id] -= transfer; EffFloor[id] = PlainHeights[id];
                                PlainHeights[nid] += transfer; EffFloor[nid] = PlainHeights[nid];
                                ExposedSoil[nid] = 1f;
                            }
                        }
                    }
                }
            }
        }
    }
}
