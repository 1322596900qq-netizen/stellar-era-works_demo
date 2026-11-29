using System.Collections.Generic;
using UnityEngine;

namespace C4Blast.Core
{
    /// <summary>
    /// C4 demo 地形真源：2D 高度场（平原 / 砂石 / 弹坑） + 3D SDF 山体。
    /// 复用已签收的 ExcavationV83 平滑 CSG（Smooth Min k=1.6）与自下而上洞底反查算法，
    /// 所有爆破、软土 V 形渐进塌方、砂石流散与 100% 体积守恒统计均在此完成。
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

        const float CsgK = 1.6f;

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
            SyncEffFloorFromSdf();
            SdfDirty = PlainDirty = RubbleDirty = true;
        }

        void BuildSdf()
        {
            for (int z = 0; z < C4Config.SZ; z++)
            {
                float wz = C4Config.SdfOz + z * C4Config.SdfStep;
                for (int x = 0; x < C4Config.SX; x++)
                {
                    float wx = C4Config.SdfOx + x * C4Config.SdfStep;
                    float surf = Scene == C4SceneType.Plain ? (C4Config.BaseY - 2f) : C4Config.MountainH(wx, wz);
                    // 边界平滑过渡到 BaseY，避免体素盒外缘出现硬切台阶（对齐 V83TerrainCore）
                    int edgeDist = Mathf.Min(Mathf.Min(x, C4Config.SX - 1 - x), Mathf.Min(z, C4Config.SZ - 1 - z));
                    float borderFade = Mathf.Min(1f, edgeDist / 4.0f);
                    float effectiveH = C4Config.BaseY + (surf - C4Config.BaseY) * borderFade;

                    for (int y = 0; y < C4Config.SY; y++)
                    {
                        float wy = C4Config.SdfOy + y * C4Config.SdfStep;
                        float rho = effectiveH - wy;
                        int i = C4Config.SIdx(x, y, z);
                        Rho[i] = rho;
                        Rho0[i] = rho;
                    }
                }
            }
        }

        public bool IsMountainScene => Scene != C4SceneType.Plain;

        // =========================================================
        // 采样（对齐 V83TerrainCore：自下而上找真实洞底 + 双线性插值）
        // =========================================================
        public float SampleDriveHeight(float wx, float wz)
        {
            float floorH = IsMountainScene
                ? SampleSdfFloor(wx, wz)
                : C4Config.SampleBilinear(EffFloor, wx, wz);
            if (floorH <= 0.1f) floorH = C4Config.SampleBilinear(EffFloor, wx, wz);
            float rub = C4Config.SampleBilinear(RubbleH, wx, wz);
            return floorH + rub * 0.35f;
        }

        public Vector3 SampleDriveNormal(float wx, float wz)
        {
            const float e = 1.4f;
            float hL = SampleDriveHeight(wx - e, wz), hR = SampleDriveHeight(wx + e, wz);
            float hD = SampleDriveHeight(wx, wz - e), hU = SampleDriveHeight(wx, wz + e);
            var n = new Vector3(hL - hR, 2f * e, hD - hU).normalized;
            return n.y < 0.2f ? Vector3.up : n;
        }

        /// <summary>在 2.0m 原始 SDF 密度场上执行四角双线性插值反查精确洞底/地表高程。</summary>
        public float SampleSdfFloor(float wx, float wz)
        {
            float fx = (wx - C4Config.SdfOx) / C4Config.SdfStep;
            float fz = (wz - C4Config.SdfOz) / C4Config.SdfStep;
            int x0 = Mathf.FloorToInt(fx);
            int z0 = Mathf.FloorToInt(fz);
            if (x0 < 1 || x0 >= C4Config.SX - 2 || z0 < 1 || z0 >= C4Config.SZ - 2)
                return C4Config.BaseY;

            float tx = fx - x0, tz = fz - z0;
            float f00 = ColumnFloor(x0, z0);
            float f10 = ColumnFloor(x0 + 1, z0);
            float f01 = ColumnFloor(x0, z0 + 1);
            float f11 = ColumnFloor(x0 + 1, z0 + 1);
            float a = f00 + (f10 - f00) * tx;
            float b = f01 + (f11 - f01) * tx;
            return a + (b - a) * tz;
        }

        /// <summary>自下而上扫描寻找第一个 实心→空气 零交点：掏洞后自动返回真实隧道洞底。</summary>
        float ColumnFloor(int ix, int iz)
        {
            for (int y = 1; y < C4Config.SY - 1; y++)
            {
                float r0 = Rho[C4Config.SIdx(ix, y - 1, iz)];
                float r1 = Rho[C4Config.SIdx(ix, y, iz)];
                if (r0 >= 0f && r1 < 0f)
                {
                    float t = r0 / (r0 - r1);
                    float h = C4Config.SdfOy + (y - 1 + t) * C4Config.SdfStep;
                    return Mathf.Max(C4Config.BaseY - 0.1f, h);
                }
            }
            return C4Config.BaseY;
        }

        public void SyncEffFloorFromSdf()
        {
            if (!IsMountainScene) return;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int id = C4Config.VIdx(x, z);
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    EffFloor[id] = SampleSdfFloor(wx, wz);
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

        /// <summary>从指定位置铲走最多 want 方砂石，返回实际铲走量（自动清扫 &lt;0.12m³ 微小残渣）。</summary>
        public float RemoveRubbleAt(float wx, float wz, float radius, float want)
        {
            if (want <= 0f) return 0f;
            float r2 = radius * radius;
            int x0 = Mathf.Max(0, (int)C4Config.W2GFX(wx - radius));
            int x1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFX(wx + radius) + 1);
            int z0 = Mathf.Max(0, (int)C4Config.W2GFZ(wz - radius));
            int z1 = Mathf.Min(C4Config.GridN, (int)C4Config.W2GFZ(wz + radius) + 1);
            float avail = SumRubbleInRadius(wx, wz, radius);
            if (avail <= 0.005f) return 0f;

            float take = (avail <= want + 0.12f) ? avail : want;
            float ratio = Mathf.Clamp01(take / avail);
            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float dx = C4Config.G2WX(x) - wx, dz = C4Config.G2WZ(z) - wz;
                    if (dx * dx + dz * dz > r2) continue;
                    int i = C4Config.VIdx(x, z);
                    RubbleH[i] = ratio >= 0.999f ? 0f : RubbleH[i] * (1f - ratio);
                }
            }
            PlainDirty = true;
            RubbleDirty = true;
            return take;
        }

        // =========================================================
        // 爆破：平原碗状深坑 / 山体平滑 CSG 穿山与软土 V 形塌方
        // =========================================================
        /// <summary>平原弹坑：下切清晰干土碗状坑，未炸边缘保持坑状，散土落回坑底与内坡。</summary>
        public float BlastCrater(float cx, float cz)
        {
            const float R = 9.5f;
            const float MaxCut = 4.2f;
            float removed = 0f;
            float r2 = R * R;
            int x0 = Mathf.Max(1, (int)C4Config.W2GFX(cx - R));
            int x1 = Mathf.Min(C4Config.GridN - 1, (int)C4Config.W2GFX(cx + R) + 1);
            int z0 = Mathf.Max(1, (int)C4Config.W2GFZ(cz - R));
            int z1 = Mathf.Min(C4Config.GridN - 1, (int)C4Config.W2GFZ(cz + R) + 1);

            for (int z = z0; z <= z1; z++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    if (Vector2.Distance(new Vector2(wx, wz), new Vector2(C4Config.ScalePos.x, C4Config.ScalePos.z)) < 12f)
                        continue;
                    float dx = wx - cx, dz = wz - cz;
                    float d2 = dx * dx + dz * dz;
                    if (d2 > r2) continue;
                    float u = 1f - d2 / r2;
                    float cutWant = MaxCut * u * u;
                    int i = C4Config.VIdx(x, z);
                    float newH = Mathf.Max(C4Config.MinCraterY, BaseH[i] - cutWant);
                    float cut = BaseH[i] - newH;
                    if (cut <= 0.001f) continue;
                    removed += cut * C4Config.CellArea;
                    BaseH[i] = newH;
                    EffFloor[i] = newH;
                    CraterAmt[i] = Mathf.Clamp01(CraterAmt[i] + u * 1.4f);
                }
            }
            if (removed <= 0.01f) return 0f;

            // 65% 落回弹坑底部与内壁，35% 轻撒在坑口内缘（保持碗状轮廓清晰，不在草地上摊成大片锯齿）
            DepositRubbleAt(cx, cz, removed * 0.65f, 4.8f);
            for (int k = 0; k < 8; k++)
            {
                float ang = k * Mathf.PI * 2f / 8f;
                float rr = R * 0.62f;
                DepositRubbleAt(cx + Mathf.Cos(ang) * rr, cz + Mathf.Sin(ang) * rr, removed * (0.35f / 8f), 3.6f);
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

        /// <summary>
        /// 复用 V83TerrainCore 的平滑 3D SDF CSG 笔刷（Smooth Min k=1.6），
        /// 返回本次精确剥离的体素体积（m³），保证 100% 体积守恒且 Surface Nets 洞壁圆润无锯齿。
        /// </summary>
        float CarveSdfSmooth(float cx, float cy, float cz, float rx, float ry, float rz, bool isSoftSoil, float maxYLimit)
        {
            int minX = Mathf.Max(2, Mathf.FloorToInt((cx - rx * 1.8f - C4Config.SdfOx) / C4Config.SdfStep));
            int maxX = Mathf.Min(C4Config.SX - 3, Mathf.CeilToInt((cx + rx * 1.8f - C4Config.SdfOx) / C4Config.SdfStep));
            int minZ = Mathf.Max(2, Mathf.FloorToInt((cz - rz * 1.8f - C4Config.SdfOz) / C4Config.SdfStep));
            int maxZ = Mathf.Min(C4Config.SZ - 3, Mathf.CeilToInt((cz + rz * 1.8f - C4Config.SdfOz) / C4Config.SdfStep));
            int minY = Mathf.Max(1, Mathf.FloorToInt((C4Config.BaseY + 0.05f - C4Config.SdfOy) / C4Config.SdfStep));
            int maxY = isSoftSoil
                ? Mathf.Min(C4Config.SY - 2, Mathf.CeilToInt((maxYLimit - C4Config.SdfOy) / C4Config.SdfStep))
                : Mathf.Min(C4Config.SY - 3, Mathf.CeilToInt((cy + ry * 1.6f - C4Config.SdfOy) / C4Config.SdfStep));

            float removed = 0f;
            float scale = Mathf.Min(rx, ry);

            for (int z = minZ; z <= maxZ; z++)
            {
                float wz = C4Config.SdfOz + z * C4Config.SdfStep;
                for (int x = minX; x <= maxX; x++)
                {
                    float wx = C4Config.SdfOx + x * C4Config.SdfStep;
                    for (int y = minY; y <= maxY; y++)
                    {
                        float wy = C4Config.SdfOy + y * C4Config.SdfStep;
                        if (wy < C4Config.BaseY + 0.05f) continue;

                        float dist;
                        if (!isSoftSoil)
                        {
                            float dx = (wx - cx) / rx;
                            float dy = (wy - cy) / ry;
                            float dz = (wz - cz) / rz;
                            dist = Mathf.Sqrt(dx * dx + dy * dy + dz * dz) - 1.0f;
                        }
                        else
                        {
                            // 软土：向上 36° 休止角 V 形外扩（对齐 V83TerrainCore）
                            float upY = Mathf.Max(0f, wy - cy);
                            float flareW = rx + upY * 0.72f;
                            float flareZ = rz + upY * 0.55f;
                            float fdx = (wx - cx) / flareW;
                            float fdz = (wz - cz) / flareZ;
                            float fdy = wy < cy ? (wy - cy) / ry : 0f;
                            dist = Mathf.Sqrt(fdx * fdx + fdy * fdy + fdz * fdz) - 1.0f;
                        }

                        float brushSdf = dist * scale;
                        int i3 = C4Config.SIdx(x, y, z);
                        float cur = Rho[i3];

                        // Smooth Min CSG 减法：保留连续梯度，彻底消除硬切方块锯齿
                        float h = Mathf.Max(CsgK - Mathf.Abs(cur - brushSdf), 0f) / CsgK;
                        float next = Mathf.Min(cur, brushSdf) - h * h * CsgK * 0.25f;

                        if (next < cur)
                        {
                            float prevSolid = Mathf.Clamp01(cur / C4Config.SdfStep);
                            float nextSolid = Mathf.Clamp01(next / C4Config.SdfStep);
                            float deltaSolid = prevSolid - nextSolid;
                            if (deltaSolid > 0f)
                                removed += C4Config.VoxelVol * deltaSolid;
                            Rho[i3] = next;
                        }
                    }
                }
            }
            return removed;
        }

        /// <summary>隧道爆破：平滑 CSG 挖掉山体，碎石从洞口自然流散，软土追加 1.5s 渐进 V 形塌方。</summary>
        public float BlastTunnel(float cx, float cz, bool soft)
        {
            float removed = CarveSdfSmooth(
                cx, C4Config.TunnelCy, cz,
                C4Config.TunnelRx, C4Config.TunnelRy, C4Config.TunnelRz,
                false, C4Config.TunnelCy + C4Config.TunnelRy * 1.6f);

            if (removed <= 0.01f) return 0f;

            SyncEffFloorFromSdf();
            SdfDirty = true;
            PlainDirty = true;

            // 碎石从实际爆破掌子面朝洞口外侧自然倾泻，再由休止角松弛向外流散
            float outZ = Mathf.Min(C4Config.PortalSpoilPos.y, cz + 8.5f);
            float ox = cx + ((Mathf.RoundToInt(cz) & 1) == 0 ? 1.5f : -1.5f);
            DepositRubbleAt(ox, outZ, removed * 0.65f, 4.5f);
            DepositRubbleAt(ox - 2.6f, outZ + 2.4f, removed * 0.175f, 3.8f);
            DepositRubbleAt(ox + 2.6f, outZ + 2.4f, removed * 0.175f, 3.8f);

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

        /// <summary>软土塌方：1.5s 内按 V83 V 形休止角自洞顶向上逐级塌陷，剥离体积 1:1 补成流散砂土。</summary>
        public void StepCollapses(float dt)
        {
            if (Collapses.Count == 0) return;
            bool any = false;
            for (int ci = Collapses.Count - 1; ci >= 0; ci--)
            {
                var c = Collapses[ci];
                c.Elapsed += dt;
                float p = Mathf.Clamp01(c.Elapsed / c.Duration);
                float maxYLimit = C4Config.TunnelCy + 2f + p * 24f;

                float removed = CarveSdfSmooth(
                    c.Cx, C4Config.TunnelCy, c.Cz,
                    C4Config.TunnelRx + 0.8f, C4Config.TunnelRy, C4Config.TunnelRz + 0.6f,
                    true, maxYLimit);

                if (removed > 0.01f)
                {
                    any = true;
                    CollapseVolAccum += removed;
                    float outZ = Mathf.Min(C4Config.PortalSpoilPos.y + 3f, c.Cz + 9.5f);
                    DepositRubbleAt(c.Cx, outZ, removed, 6.0f);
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
        // 砂石沉积与流散（按总高程 EffFloor + RubbleH 松弛，严格守恒）
        // =========================================================
        public void DepositRubbleAt(float wx, float wz, float vol, float radius)
        {
            if (vol <= 0.0001f) return;
            int x0 = Mathf.Max(1, (int)C4Config.W2GFX(wx - radius));
            int x1 = Mathf.Min(C4Config.GridN - 1, (int)C4Config.W2GFX(wx + radius) + 1);
            int z0 = Mathf.Max(1, (int)C4Config.W2GFZ(wz - radius));
            int z1 = Mathf.Min(C4Config.GridN - 1, (int)C4Config.W2GFZ(wz + radius) + 1);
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

        /// <summary>休止角松弛：按总高程 (EffFloor + RubbleH) 向低处自然滑落，严格守恒，天平周围屏蔽。</summary>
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
                        if (h <= 0.06f) continue;
                        float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                        float sdx = wx - C4Config.ScalePos.x, sdz = wz - C4Config.ScalePos.z;
                        if (sdx * sdx + sdz * sdz < scaleR2) continue;

                        float totI = EffFloor[i] + h;
                        for (int k = 0; k < 4; k++)
                        {
                            int nx = x + (k == 0 ? 1 : k == 1 ? -1 : 0);
                            int nz = z + (k == 2 ? 1 : k == 3 ? -1 : 0);
                            int n = C4Config.VIdx(nx, nz);
                            float nwx = C4Config.G2WX(nx), nwz = C4Config.G2WZ(nz);
                            float ndx = nwx - C4Config.ScalePos.x, ndz = nwz - C4Config.ScalePos.z;
                            if (ndx * ndx + ndz * ndz < scaleR2) continue;

                            float dh = totI - (EffFloor[n] + RubbleH[n]);
                            if (dh <= tanStep) continue;
                            float move = Mathf.Min((dh - tanStep) * 0.25f, RubbleH[i] * 0.35f);
                            if (move <= 1e-4f) continue;
                            RubbleH[i] -= move;
                            RubbleH[n] += move;
                            moved = true;
                            h = RubbleH[i];
                            totI = EffFloor[i] + h;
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
