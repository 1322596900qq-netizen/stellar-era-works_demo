using System;

namespace ExcavationV82.Core
{
    public static class ExcavationConstants
    {
        public const int GridN = 40;
        public const int Vn = GridN + 1;
        public const float Cell = 4f;
        public const float CellArea = Cell * Cell;
        public const float HalfWorld = GridN * Cell * 0.5f;
        public const int Sub = 2;
        public const int VisN = GridN * Sub;
        public const int VisVn = VisN + 1;
        public const float VisCell = Cell / Sub;

        public const float ScoopVol = 4f;
        public const float PickupCap = 8f;
        public const float MegaCap = 48f;
        public const float ArmReach = 8.8f;

        public static readonly float Tan30 = (float)Math.Tan(30 * Math.PI / 180);
        public static readonly float Tan45 = 1f;
        public static readonly float Tan60 = (float)Math.Tan(60 * Math.PI / 180);

        // 倾倒区收窄到 8×8 顶点（28×28m）：上一版 36×32m 摊得太开，1300m³ 土铺上去只有 1m 厚，
        // 屏幕上根本看不出「堆土长高」。收窄后同样方量能堆到 10m 上下的锥形土丘。
        // 同时把整块土场往山体方向挪 3 格，让「山体—挖机—卡车—土堆」能压进同一个 16:9 画幅。
        public const int DumpX0 = 22, DumpX1 = 29, DumpZ0 = 17, DumpZ1 = 24;
        public static int DumpMidZ => (DumpZ0 + DumpZ1) / 2;

        public static int VIdx(int ix, int iz) => iz * Vn + ix;
        public static float GridToWorldX(float ix) => ix * Cell - HalfWorld;
        public static float GridToWorldZ(float iz) => iz * Cell - HalfWorld;
        public static float WorldToGridF(float w) => (w + HalfWorld) / Cell;
    }

    public enum DigMode { Cut, Pit }
    public enum FleetMode { Mix, Pickup, Mega }
}
