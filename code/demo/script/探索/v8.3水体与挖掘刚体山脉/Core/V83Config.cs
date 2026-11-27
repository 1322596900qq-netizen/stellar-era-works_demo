namespace ExcavationV83.Core
{
    /// <summary>
    /// 水体 + 3D 实心 SDF 挖掘 v8.3 全局常量。
    /// 全部数值严格对齐 water_sdf_sim_v6.0_signed_off.html，禁止随意调参。
    /// </summary>
    public static class V83Config
    {
        // ---------- 逻辑网格（4m） ----------
        public const int GridN = 56;
        public const int VN = GridN + 1;          // 57 x 57
        public const float Cell = 4.0f;
        public const float CellArea = Cell * Cell;
        public const float HalfWorld = GridN * Cell * 0.5f; // 112m

        // ---------- 渲染细分网格（2m） ----------
        public const int Sub = 2;
        public const int VisN = GridN * Sub;      // 112
        public const int VisVN = VisN + 1;        // 113
        public const float VisCell = Cell / Sub;  // 2m

        // ---------- 山体 / 开挖走廊 ----------
        public const int BasinIX = 22, BasinIZ = 21;
        public const float BasinWX = BasinIX * Cell - HalfWorld; // -24m
        public const float BasinWZ = BasinIZ * Cell - HalfWorld; // -28m
        public const int CutZ0 = 23, CutZ1 = 31;

        // ---------- 3D 连续密度场（SDF） ----------
        public const int SX = 48, SY = 20, SZ = 48;
        public const float SdfStep = 2.0f;
        public const float SdfOY = -2.0f;
        public static readonly float SdfOX = BasinWX - (SX - 1) * SdfStep * 0.5f; // -71m
        public static readonly float SdfOZ = BasinWZ - (SZ - 1) * SdfStep * 0.5f; // -75m

        // ---------- 水体区块休眠 ----------
        public const int ChunkSize = 8;
        public const int ChunksSide = (VN + ChunkSize - 1) / ChunkSize; // 8
        public const int TotalChunks = ChunksSide * ChunksSide;

        // ---------- 土方 / 倾倒 ----------
        public const float ScoopVol = 4.0f;
        public const float Tan30 = 0.57735027f;
        public const float Tan60 = 1.7320508f;
        public const int DumpX0 = 35, DumpX1 = 44;
        public const int DumpZ0 = 24, DumpZ1 = 32;

        // ---------- 浅水方程（Cities: Skylines 同源） ----------
        public const float SeaLevel = 0.0f;
        public const float Gravity = 22.0f;
        public const float Damping = 0.968f;
        public const float PipeArea = 11.2f;
        public const float EvapThreshold = 0.008f;
        public const float EvapRate = 0.005f;
        public const float SleepThresholdD = 0.00025f;
        public const float SleepThresholdF = 0.015f;
        public const int SleepTicksRequired = 18;
        public const float FixedWaterDt = 1f / 32f;

        // ---------- 天空水球 ----------
        public const float BallPourDuration = 0.72f;
        public const float BallHoverY = 52f;
        public const float BallGravity = 76f;
        public const float DefaultDropVolume = 8000f;

        // ---------- 平滑 CSG ----------
        public const float CsgK = 1.6f;

        public static int VIdx(int ix, int iz) { return iz * VN + ix; }
        public static int VisIdx(int vx, int vz) { return vz * VisVN + vx; }
        public static int SIdx(int x, int y, int z) { return (z * SY + y) * SX + x; }

        public static float GridToWorldX(int ix) { return ix * Cell - HalfWorld; }
        public static float GridToWorldZ(int iz) { return iz * Cell - HalfWorld; }
        public static float WorldToGridF(float w) { return (w + HalfWorld) / Cell; }

        public static float SphereRadius(float vol)
        {
            return UnityEngine.Mathf.Pow(3f * vol / (4f * UnityEngine.Mathf.PI), 1f / 3f);
        }
    }
}
