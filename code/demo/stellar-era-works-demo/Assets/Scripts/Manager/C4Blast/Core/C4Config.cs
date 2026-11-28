using UnityEngine;

namespace C4Blast.Core
{
    public enum C4SceneType { HardRock, SoftSoil, Plain }

    /// <summary>
    /// C4 爆破穿山隧道 demo 的全局常量与坐标换算。
    /// 坐标系沿用 v8.x 里程碑约定：X/Z 水平、+Y 向上，单位米。
    /// </summary>
    public static class C4Config
    {
        // ---- 2D 地形网格（高度场 / 砂石场 / 陷坑）----
        public const float BaseY = 6f;
        public const float MinCraterY = 0.4f;
        public const int GridN = 80;          // 80×80 格
        public const int VN = GridN + 1;      // 81×81 顶点
        public const float Cell = 2f;
        public const float CellArea = Cell * Cell;
        public const float HalfWorld = GridN * Cell * 0.5f; // 80m

        // ---- 山体 SDF 体素 ----
        public const float MtnCx = -8f;
        public const float MtnCz = 0f;
        public const float MtnRx = 31f;
        public const float MtnRz = 29f;
        public const float MtnPeak = 21.5f;
        public const int TunnelStages = 8;

        public const int SX = 45;
        public const int SY = 16;
        public const int SZ = 45;
        public const float SdfStep = 2f;
        public const float SdfOx = MtnCx - (SX - 1) * SdfStep * 0.5f; // -52
        public const float SdfOy = BaseY - 2f;                        // 4
        public const float SdfOz = MtnCz - (SZ - 1) * SdfStep * 0.5f; // -44
        public const float VoxelVol = SdfStep * SdfStep * SdfStep;

        // ---- 隧道 ----
        public const float TunnelCy = BaseY + 4.4f;
        public const float TunnelRx = 5.4f;
        public const float TunnelRy = 4.6f;
        public const float TunnelRz = 6.2f;
        public const float TunnelZ0 = 26f;
        public const float TunnelZ1 = -26f;

        // ---- 天平 ----
        public static readonly Vector3 ScalePos = new Vector3(38f, BaseY, 18f);
        public static readonly Vector3 ScaleDumpPos = new Vector3(30.5f, BaseY, 18f);
        public const float ScaleSafeRadius = 7.5f;
        public const float RopeLen = 5.4f;

        // ---- 人员 / 机械 ----
        public static readonly Vector3 SafeZonePos = new Vector3(24f, BaseY, 44f);
        public const float SafetyRadius = 27f;
        public const float ArmReach = 9.2f;
        public const float BucketVolMax = 14f;
        public const float WalkSpeed = 11.5f;
        public const float ExcSpeed = 8f;

        // ---- 挖掘节拍（demo 节奏参数，非 JS 原型强制值）----
        public const float DigTime = 0.6f;        // 单次铲挖耗时
        public const float DigVolPerScoop = 14f;  // 单次铲挖方量（等于铲斗容积上限）
        public const float DumpTime = 0.8f;       // 倾倒称重耗时
        public const float ClearGateVol = 90f;    // 地面残留超过该方量时爆破手等待清运
        public const float ClearGateMaxWait = 150f; // 等待上限（秒），防止不可达残渣导致死等

        // ---- 物理 / 时间 ----
        public const float RubbleDensityRock = 2.15f;
        public const float RubbleDensitySoil = 1.65f;
        public const int MaxSubSteps = 24;
        public const float MaxSubDt = 0.04f;
        public const float TanRepose = 0.5773503f; // tan(30°)

        public static int VIdx(int x, int z) => z * VN + x;
        public static int SIdx(int x, int y, int z) => (z * SY + y) * SX + x;

        public static float G2WX(int ix) => -HalfWorld + ix * Cell;
        public static float G2WZ(int iz) => -HalfWorld + iz * Cell;
        public static float W2GFX(float wx) => (wx + HalfWorld) / Cell;
        public static float W2GFZ(float wz) => (wz + HalfWorld) / Cell;

        public static int ClampI(int i) => i < 0 ? 0 : (i > GridN ? GridN : i);

        public static float SampleBilinear(float[] a, float wx, float wz)
        {
            float fx = Mathf.Clamp(W2GFX(wx), 0f, GridN - 0.0001f);
            float fz = Mathf.Clamp(W2GFZ(wz), 0f, GridN - 0.0001f);
            int x0 = (int)fx, z0 = (int)fz;
            int x1 = Mathf.Min(x0 + 1, GridN), z1 = Mathf.Min(z0 + 1, GridN);
            float tx = fx - x0, tz = fz - z0;
            float h00 = a[VIdx(x0, z0)], h10 = a[VIdx(x1, z0)];
            float h01 = a[VIdx(x0, z1)], h11 = a[VIdx(x1, z1)];
            float a0 = h00 + (h10 - h00) * tx;
            float a1 = h01 + (h11 - h01) * tx;
            return a0 + (a1 - a0) * tz;
        }

        /// <summary>山体轮廓高度：中心 27.5m，边缘平滑落到 BaseY。</summary>
        public static float MountainH(float wx, float wz)
        {
            float dx = (wx - MtnCx) / MtnRx;
            float dz = (wz - MtnCz) / MtnRz;
            float r = Mathf.Sqrt(dx * dx + dz * dz);
            if (r >= 1f) return BaseY;
            float t = Mathf.Clamp01((1f - r) / 0.72f);
            float dome = Mathf.SmoothStep(0f, 1f, t);
            float wobble = 1f + 0.06f * Mathf.Sin(Mathf.Atan2(dz, dx) * 3f + 0.7f) * t;
            return BaseY + MtnPeak * dome * wobble;
        }

        /// <summary>隧道第 i 段的轴线 Z 坐标（从 +26 走到 -26）。</summary>
        public static float TunnelZ(int i)
        {
            int n = Mathf.Max(1, TunnelStages - 1);
            return Mathf.Lerp(TunnelZ0, TunnelZ1, i / (float)n);
        }

        /// <summary>是否落在山体足迹内（该区域地表由 3D SDF 网格呈现，2D 地形网格与砂石层需要挖空）。</summary>
        public static bool InMountain(float wx, float wz) => MountainR2(wx, wz) < 0.99f;

        /// <summary>山体足迹深区：完全交给 3D SDF 网格，2D 地形不铺（避免绿顶盖住洞口）。</summary>
        public static bool InMountainDeep(float wx, float wz) => MountainR2(wx, wz) < 0.95f;

        /// <summary>山体足迹归一化半径平方（1 = 山脚边缘）。</summary>
        public static float MountainR2(float wx, float wz)
        {
            float dx = (wx - MtnCx) / MtnRx;
            float dz = (wz - MtnCz) / MtnRz;
            return dx * dx + dz * dz;
        }

        /// <summary>洞口弃渣场（山体南侧足迹外的固定堆土点）。</summary>
        public static readonly Vector2 PortalSpoilPos = new Vector2(MtnCx, MtnCz + MtnRz + 3f);

        /// <summary>平原弹坑的 8 个预设点位（循环使用）。</summary>
        public static readonly Vector2[] PlainPoints =
        {
            new Vector2(-6f, 8f), new Vector2(6f, 10f), new Vector2(-2f, 20f), new Vector2(10f, 24f),
            new Vector2(-12f, 26f), new Vector2(4f, 34f), new Vector2(-16f, 38f), new Vector2(12f, 40f)
        };
    }
}
