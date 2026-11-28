using System.Collections.Generic;
using UnityEngine;

namespace C4Blast.Core
{
    /// <summary>
    /// C4 demo 地形真源：2D 高度场（平原 / 砂石 / 弹坑） + 3D SDF 山体。
    /// 所有爆破、塌方、砂石流散、体积统计都在这里完成，UI 只读。
    /// </summary>
    public sealed class C4Terrain
    {
        public C4SceneType Scene { get; private set; }

        public readonly float[] BaseH = new float[C4Config.VN * C4Config.VN];
        public readonly float[] CraterAmt = new float[C4Config.VN * C4Config.VN];
        public readonly float[] RubbleH = new float[C4Config.VN * C4Config.VN];
        public readonly float[] EffFloor = new float[C4Config.VN * C4Config.VN];

        public readonly float[] Rho = new float[C4Config.SX * C4Config.SY * C4Config.SZ];
        public readonly float[] Rho0 = new float[C4Config.SX * C4Config.SY * C4Config.SZ];

        public bool SdfDirty { get; private set; }
        public bool PlainDirty { get; private set; }
        public bool RubbleDirty { get; private set; }

        public sealed class Collapse
        {
            public float Cx, Cz, Elapsed, Duration, Depth;
            public bool FromTunnel;
        }

        public readonly List<Collapse> Collapses = new List<Collapse>();

        public void ClearDirty()
        {
            SdfDirty = PlainDirty = RubbleDirty = false;
        }

        public void Init(C4SceneType scene)
        {
            Scene = scene;
            Collapses.Clear();
            CollapseVolAccum = 0f;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int i = C4Config.VIdx(x, z);
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    BaseH[i] = scene == C4SceneType.Plain ? C4Config.BaseY : C4Config.MountainH(wx, wz);
                    CraterAmt[i] = 0f;
                    RubbleH[i] = 0f;
                    EffFloor[i] = BaseH[i];
                }
            }
            BuildSdf();
            SdfDirty = PlainDirty = RubbleDirty = true;
        }

        void BuildSdf()
        {
            for (int z = 0; z < C4Config.SZ; z++)
            {
                for (int y = 0; y < C4Config.SY; y++)
                {
                    for (int x = 0; x < C4Config.SX; x++)
                    {
                        float wx = C4Config.SdfOx + x * C4Config.SdfStep;
                        float wy = C4Config.SdfOy + y * C4Config.SdfStep;
                        float wz = C4Config.SdfOz + z * C4Config.SdfStep;
                        float dx = (wx - C4Config.MtnCx) / C4Config.MtnRx;
                        float dz = (wz - C4Config.MtnCz) / C4Config.MtnRz;
                        float r = Mathf.Sqrt(dx * dx + dz * dz);
                        float rho;
                        if (r > 1.02f)
                        {
                            rho = -0.5f;
                        }
                        else
                        {
                            float surf = C4Config.MountainH(wx, wz);
                            rho = surf - wy;
                            // 山体边缘收口：低于基准面后逐渐转空，避免出现悬空薄片
                            if (r > 0.94f && wy < C4Config.BaseY)
                                rho = Mathf.Min(rho, (C4Config.BaseY - wy) * 0.5f + 0.02f);
                        }
                        int i = C4Config.SIdx(x, y, z);
                        Rho[i] = rho;
                        Rho0[i] = rho;
                    }
                }
            }
        }

        public bool IsMountainScene => Scene != C4SceneType.Plain;

        // =========================================================
        // 采样
        // =========================================================
        public float SampleDriveHeight(float wx, float wz)
        {
            if (IsMountainScene)
            {
                float f = SampleSdfFloor(wx, wz);
                if (f > 0.1f) return f;
            }
            return C4Config.SampleBilinear(EffFloor, wx, wz);
        }

        public Vector3 SampleDriveNormal(float wx, float wz)
        {
            const float e = 1.2f;
            float hL = SampleDriveHeight(wx - e, wz), hR = SampleDriveHeight(wx + e, wz);
            float hD = SampleDriveHeight(wx, wz - e), hU = SampleDriveHeight(wx, wz + e);
            var n = new Vector3(hL - hR, 2f * e, hD - hU).normalized;
            return n.y < 0.2f ? Vector3.up : n;
        }

        /// <summary>从体素柱里找“上方已空、再往下遇到的第一个实心面”，即洞底/坑底。</summary>
        public float SampleSdfFloor(float wx, float wz)
        {
            float fx = Mathf.Clamp((wx - C4Config.SdfOx) / C4Config.SdfStep, 0f, C4Config.SX - 1.001f);
            float fz = Mathf.Clamp((wz - C4Config.SdfOz) / C4Config.SdfStep, 0f, C4Config.SZ - 1.001f);
            int x0 = (int)fx, z0 = (int)fz;
            int x1 = Mathf.Min(x0 + 1, C4Config.SX - 1), z1 = Mathf.Min(z0 + 1, C4Config.SZ - 1);
            float tx = fx - x0, tz = fz - z0;
            float f00 = ColumnFloor(x0, z0), f10 = ColumnFloor(x1, z0);
            float f01 = ColumnFloor(x0, z1), f11 = ColumnFloor(x1, z1);
            float a = f00 + (f10 - f00) * tx;
            float b = f01 + (f11 - f01) * tx;
            return a + (b - a) * tz;
        }

        float ColumnFloor(int ix, int iz)
        {
            bool passedEmpty = false;
            for (int y = C4Config.SY - 1; y >= 0; y--)
            {
                bool solid = Rho[C4Config.SIdx(ix, y, iz)] > 0f;
                if (!solid)
                {
                    passedEmpty = true;
                    continue;
                }
                if (passedEmpty)
                    return C4Config.SdfOy + y * C4Config.SdfStep + C4Config.SdfStep * 0.5f;
            }
            return 0f;
        }

        public void SyncEffFloorFromSdf()
        {
            if (!IsMountainScene) return;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    float f = SampleSdfFloor(wx, wz);
                    EffFloor[C4Config.VIdx(x, z)] = f > 0.1f ? f : BaseH[C4Config.VIdx(x, z)];
                }
            }
        }

        // =========================================================
        // 体积统计
        // =========================================================
        public float GroundRubbleVol
        {
            get
            {
                float sum = 0f;
                for (int i = 0; i < RubbleH.Length; i++) sum += RubbleH[i];
                return sum * C4Config.CellArea;
            }
        }

        public float SumRubbleInRadius(float wx, float wz, float radius)
        {
            float r2 = radius * radius;
            float sum = 0f;
            int x0 = Mathf.Max(0, (int)C4Config.W2GFX(wx - radius));
            int x1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFX(wx + radius) + 1);
            int z0 = Mathf.Max(0, (int)C4Config.W2GFZ(wz - radius));
            int z1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFZ(wz + radius) + 1);
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - wx, dz = C4Config.G2WZ(z) - wz;
                    if (dx * dx + dz * dz > r2) continue;
                    sum += RubbleH[C4Config.VIdx(x, z)];
                }
            }
            return sum * C4Config.CellArea;
        }

        /// <summary>从指定位置铲走最多 want 方砂石，返回实际铲走量。</summary>
        public float RemoveRubbleAt(float wx, float wz, float radius, float want)
        {
            if (want <= 0f) return 0f;
            float r2 = radius * radius;
            int x0 = Mathf.Max(0, (int)C4Config.W2GFX(wx - radius));
            int x1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFX(wx + radius) + 1);
            int z0 = Mathf.Max(0, (int)C4Config.W2GFZ(wz - radius));
            int z1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFZ(wz + radius) + 1);
            float avail = SumRubbleInRadius(wx, wz, radius);
            if (avail <= 0.01f) return 0f;
            float take = Mathf.Min(want, avail);
            float ratio = take / avail;
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - wx, dz = C4Config.G2WZ(z) - wz;
                    if (dx * dx + dz * dz > r2) continue;
                    int i = C4Config.VIdx(x, z);
                    RubbleH[i] *= (1f - ratio);
                }
            }
            PlainDirty = true;
            RubbleDirty = true;
            return take;
        }

        // =========================================================
        // 爆破
        // =========================================================
        /// <summary>平原弹坑：重复爆破会继续往下加深，直到 MinCraterY。</summary>
        public float BlastCrater(float cx, float cz)
        {
            const float R = 9.5f;
            const float MaxCut = 4.2f;
            float removed = 0f;
            float r2 = R * R;
            int x0 = Mathf.Max(0, (int)C4Config.W2GFX(cx - R));
            int x1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFX(cx + R) + 1);
            int z0 = Mathf.Max(0, (int)C4Config.W2GFZ(cz - R));
            int z1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFZ(cz + R) + 1);
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - cx, dz = C4Config.G2WZ(z) - cz;
                    float d2 = dx * dx + dz * dz;
                    if (d2 > r2) continue;
                    float w = 1f - Mathf.Sqrt(d2) / R;
                    w = w * w;
                    int i = C4Config.VIdx(x, z);
                    float newH = Mathf.Max(C4Config.MinCraterY, BaseH[i] - MaxCut * w);
                    float cut = BaseH[i] - newH;
                    if (cut <= 0.001f) continue;
                    removed += cut * C4Config.CellArea;
                    BaseH[i] = newH;
                    EffFloor[i] = Mathf.Min(EffFloor[i], newH);
                    CraterAmt[i] = Mathf.Clamp01(CraterAmt[i] + cut * 0.3f);
                }
            }
            if (removed <= 0.01f) return 0f;

            // 40% 落回坑底，60% 抛到坑缘（沉积半径取大值，避免形成离散小块砂石）
            DepositRubbleAt(cx, cz, removed * 0.40f, 5.5f);
            for (int k = 0; k < 12; k++)
            {
                float ang = k * Mathf.PI * 2f / 12f;
                float rr = R * 0.92f;
                DepositRubbleAt(cx + Mathf.Cos(ang) * rr, cz + Mathf.Sin(ang) * rr, removed * 0.05f, 5.5f);
            }
            PlainDirty = true;
            RubbleDirty = true;
            return removed;
        }

        public bool CanDeepen(float cx, float cz)
        {
            const float R = 4.5f;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    float dx = C4Config.G2WX(x) - cx, dz = C4Config.G2WZ(z) - cz;
                    if (dx * dx + dz * dz > R * R) continue;
                    if (BaseH[C4Config.VIdx(x, z)] > C4Config.MinCraterY + 0.05f) return true;
                }
            }
            return false;
        }

        /// <summary>隧道爆破：椭球 CSG 挖掉山体，碎石落到洞外，软土追加渐进塌方。</summary>
        public float BlastTunnel(float cx, float cz, bool soft)
        {
            float cy = C4Config.TunnelCy;
            float rx = C4Config.TunnelRx, ry = C4Config.TunnelRy, rz = C4Config.TunnelRz;
            float removed = 0f;
            for (int z = 0; z < C4Config.SZ; z++)
            {
                float wz = C4Config.SdfOz + z * C4Config.SdfStep;
                float dz = (wz - cz) / rz;
                if (Mathf.Abs(dz) > 1.05f) continue;
                for (int y = 0; y < C4Config.SY; y++)
                {
                    float wy = C4Config.SdfOy + y * C4Config.SdfStep;
                    float dy = (wy - cy) / ry;
                    if (Mathf.Abs(dy) > 1.05f) continue;
                    for (int x = 0; x < C4Config.SX; x++)
                    {
                        float wx = C4Config.SdfOx + x * C4Config.SdfStep;
                        float dx = (wx - cx) / rx;
                        float q = dx * dx + dy * dy + dz * dz;
                        if (q >= 1f) continue;
                        int i = C4Config.SIdx(x, y, z);
                        if (Rho[i] <= 0f) continue;
                        float frac = 1f - q;          // 中心完全挖掉，边缘按比例
                        removed += C4Config.VoxelVol * frac;
                        Rho[i] = -0.06f;
                    }
                }
            }
            if (removed <= 0.01f) return 0f;

            SyncEffFloorFromSdf();
            SdfDirty = true;
            PlainDirty = true;

            // 70% 抛到洞口弃渣场，30% 沿弃渣场外圈摊开（统一堆在山体足迹外，避免砂石糊在山坡上）
            float outZ = C4Config.PortalSpoilPos.y;
            float ox = C4Config.MtnCx + ((Mathf.RoundToInt(cz) & 1) == 0 ? 2.5f : -2.5f);
            DepositRubbleAt(ox, outZ, removed * 0.70f, 4.5f);
            for (int k = 0; k < 10; k++)
            {
                float ang = k * Mathf.PI * 2f / 10f;
                DepositRubbleAt(ox + Mathf.Cos(ang) * 5.5f, outZ + Mathf.Sin(ang) * 5.5f, removed * 0.03f, 4f);
            }

            if (soft)
            {
                Collapses.Add(new Collapse
                {
                    Cx = cx, Cz = cz, Elapsed = 0f,
                    Duration = 1.5f, FromTunnel = true
                });
            }
            return removed;
        }

        /// <summary>软土塌方累计剥离体积（由仿真层读取后计入 BlastedTotal，保证守恒 100%）。</summary>
        public float CollapseVolAccum { get; private set; }

        /// <summary>取走并清零累计塌方体积。</summary>
        public void DrainCollapseVol() { CollapseVolAccum = 0f; }

        /// <summary>软土塌方：1.5s 内坑口按 36° 休止角逐级塌陷，挖掉的体积 1:1 补成碎石。</summary>
        public void StepCollapses(float dt)
        {
            if (Collapses.Count == 0) return;
            bool any = false;
            for (int ci = Collapses.Count - 1; ci >= 0; ci--)
            {
                var c = Collapses[ci];
                c.Elapsed += dt;
                float p = Mathf.Clamp01(c.Elapsed / c.Duration);
                float rx = 7f + 7f * p;
                float ry = 5f + 6f * p;
                float rz = 7f + 7f * p;
                float cy = C4Config.BaseY + 6f + 6f * p;

                float removed = 0f;
                for (int z = 0; z < C4Config.SZ; z++)
                {
                    float wz = C4Config.SdfOz + z * C4Config.SdfStep;
                    float dz = (wz - c.Cz) / rz;
                    if (Mathf.Abs(dz) > 1.05f) continue;
                    for (int y = 0; y < C4Config.SY; y++)
                    {
                        float wy = C4Config.SdfOy + y * C4Config.SdfStep;
                        float dy = (wy - cy) / ry;
                        if (Mathf.Abs(dy) > 1.05f) continue;
                        for (int x = 0; x < C4Config.SX; x++)
                        {
                            float wx = C4Config.SdfOx + x * C4Config.SdfStep;
                            float dx = (wx - c.Cx) / rx;
                            float q = dx * dx + dy * dy + dz * dz;
                            if (q >= 1f) continue;
                            int i = C4Config.SIdx(x, y, z);
                            if (Rho[i] <= 0f) continue;
                            float frac = 1f - q;
                            removed += C4Config.VoxelVol * frac;
                            Rho[i] = -0.06f;
                        }
                    }
                }
                if (removed > 0.01f)
                {
                    any = true;
                    CollapseVolAccum += removed;
                    // 塌方土体 1:1 流散到洞口弃渣场外圈（山体足迹内不铺砂石，避免糊在山坡上）
                    DepositRubbleAt(C4Config.PortalSpoilPos.x, C4Config.PortalSpoilPos.y + 5f, removed, 7f);
                }
                if (p >= 1f) Collapses.RemoveAt(ci);
            }
            if (any || Collapses.Count > 0)
            {
                SyncEffFloorFromSdf();
                SdfDirty = true;
                PlainDirty = true;
            }
        }

        // =========================================================
        // 砂石沉积与流散
        // =========================================================
        public void DepositRubbleAt(float wx, float wz, float vol, float radius)
        {
            if (vol <= 0.0001f) return;
            int x0 = Mathf.Max(0, (int)C4Config.W2GFX(wx - radius));
            int x1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFX(wx + radius) + 1);
            int z0 = Mathf.Max(0, (int)C4Config.W2GFZ(wz - radius));
            int z1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFZ(wz + radius) + 1);
            float wsum = 0f;
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - wx, dz = C4Config.G2WZ(z) - wz;
                    float d = Mathf.Sqrt(dx * dx + dz * dz);
                    if (d > radius) continue;
                    float w = 1f - d / radius;
                    wsum += w * w;
                }
            }
            if (wsum <= 1e-5f) return;
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - wx, dz = C4Config.G2WZ(z) - wz;
                    float d = Mathf.Sqrt(dx * dx + dz * dz);
                    if (d > radius) continue;
                    float w = 1f - d / radius;
                    int i = C4Config.VIdx(x, z);
                    RubbleH[i] += vol * (w * w / wsum) / C4Config.CellArea;
                }
            }
            RubbleDirty = true;
            PlainDirty = true;
        }

        /// <summary>休止角松弛：高于邻居 tan30°·cell 的部分向低处转移，严格守恒，天平周围屏蔽。</summary>
        public void StepRubbleFlow(int iterations)
        {
            float tanStep = C4Config.TanRepose * C4Config.Cell;
            float scaleR2 = C4Config.ScaleSafeRadius * C4Config.ScaleSafeRadius;
            bool moved = false;
            for (int it = 0; it < iterations; it++)
            {
                for (int z = 1; z < C4Config.GridN; z++)
                {
                    for (int x = 1; x < C4Config.GridN; x++)
                    {
                        int i = C4Config.VIdx(x, z);
                        float h = RubbleH[i];
                        if (h <= 0.16f) continue;
                        float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                        float sdx = wx - C4Config.ScalePos.x, sdz = wz - C4Config.ScalePos.z;
                        if (sdx * sdx + sdz * sdz < scaleR2) continue;

                        for (int k = 0; k < 4; k++)
                        {
                            int nx = x + (k == 0 ? 1 : k == 1 ? -1 : 0);
                            int nz = z + (k == 2 ? 1 : k == 3 ? -1 : 0);
                            int n = C4Config.VIdx(nx, nz);
                            float nwx = C4Config.G2WX(nx), nwz = C4Config.G2WZ(nz);
                            float ndx = nwx - C4Config.ScalePos.x, ndz = nwz - C4Config.ScalePos.z;
                            if (ndx * ndx + ndz * ndz < scaleR2) continue;

                            float dh = RubbleH[i] - RubbleH[n];
                            if (dh <= tanStep) continue;
                            float move = Mathf.Min((dh - tanStep) * 0.25f, RubbleH[i] * 0.5f);
                            if (move <= 1e-4f) continue;
                            RubbleH[i] -= move;
                            RubbleH[n] += move;
                            moved = true;
                            h = RubbleH[i];
                        }
                    }
                }
            }
            if (moved)
            {
                RubbleDirty = true;
                PlainDirty = true;
            }
        }

        public float MaxRubbleHeight()
        {
            float m = 0f;
            for (int i = 0; i < RubbleH.Length; i++) if (RubbleH[i] > m) m = RubbleH[i];
            return m;
        }
    }
}
