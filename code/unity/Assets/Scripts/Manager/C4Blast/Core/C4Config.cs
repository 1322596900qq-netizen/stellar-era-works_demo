using UnityEngine;

namespace C4Blast.Core
{
    public enum C4SceneType
    {
        HardRock,
        SoftSoil,
        Plain,
        HardRockPlain
    }

    /// <summary>
    /// C4 爆破穿山隧道 / 300m 深坑 / 底层坡度 A* 寻路与直升机协同清运 全局常量。
    /// </summary>
    public static class C4Config
    {
        // ---- 2D 地形网格（世界下限深至地表下 300m，约 75 个 4m 格深）----
        public const float BaseY = 6f;
        public const float MaxDigDepth = 300f;
        public const float MinCraterY = BaseY - MaxDigDepth; // -294m
        public const int GridN = 80;                         // 80×80 格
        public const int VN = GridN + 1;                     // 81×81 顶点
        public const float Cell = 2f;
        public const float CellArea = Cell * Cell;
        public const float HalfWorld = GridN * Cell * 0.5f;  // 80m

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

        // ---- 人员 / 机械 / 重型运输直升机 ----
        public static readonly Vector3 SafeZonePos = new Vector3(24f, BaseY, 44f);
        public static readonly Vector3 HeliPadPos = new Vector3(38f, BaseY, 42f);
        public const float SafetyRadius = 27f;
        public const float ArmReach = 9.2f;
        public const float BucketVolMax = 14f;
        public const float WalkSpeed = 11.5f;
        public const float ExcSpeed = 8.5f;
        public const float ThrowRange = 16f;        // 爆破手站在坑边往坑里投掷 C4 的距离

        // 直升机参数：仅在底层 NavGrid A* 判定挖掘机无法进入（被 >45° 红色禁行区围死）时才出动！
        public const float HeliCargoVolMax = 48f;   // 巨卡 797F 运量
        public const float HeliSpeed = 24f;
        public const float HeliVertSpeed = 14f;
        public const float HeliCruiseY = BaseY + 19f;
        public const float HeliHoverHeight = 10.5f;

        // ---- 挖掘节拍（先清完粉末再续炸，清晰看到洞穴一层层变深）----
        public const float DigTime = 0.50f;
        public const float DigVolPerScoop = 14f;
        public const float DumpTime = 0.65f;
        public const float ClearGateVol = 4.5f;
        public const float ClearGateMaxWait = 160f;

        // ---- 物理 / 时间 ----
        public const float RubbleDensityRock = 2.15f;
        public const float RubbleDensitySoil = 1.65f;
        public const int MaxSubSteps = 24;
        public const float MaxSubDt = 0.04f;
        public const float TanRepose = 0.5773503f; // tan(30°)

        public static bool IsPlainScene(C4SceneType s) => s == C4SceneType.Plain || s == C4SceneType.HardRockPlain;
        public static bool IsRockScene(C4SceneType s) => s == C4SceneType.HardRock || s == C4SceneType.HardRockPlain;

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

        public static float TunnelZ(int i)
        {
            int n = Mathf.Max(1, TunnelStages - 1);
            return Mathf.Lerp(TunnelZ0, TunnelZ1, i / (float)n);
        }

        public static bool InMountain(float wx, float wz) => MountainR2(wx, wz) < 0.99f;
        public static bool InMountainDeep(float wx, float wz) => MountainR2(wx, wz) < 0.95f;

        public static float MountainR2(float wx, float wz)
        {
            float dx = (wx - MtnCx) / MtnRx;
            float dz = (wz - MtnCz) / MtnRz;
            return dx * dx + dz * dz;
        }

        public static readonly Vector2 PortalSpoilPos = new Vector2(MtnCx, MtnCz + MtnRz + 3f);

        public static readonly Vector2[] PlainPoints =
        {
            new Vector2(-6f, 8f), new Vector2(6f, 10f), new Vector2(-2f, 20f), new Vector2(10f, 24f),
            new Vector2(-12f, 26f), new Vector2(4f, 34f), new Vector2(-16f, 38f), new Vector2(12f, 40f)
        };
    }
}
