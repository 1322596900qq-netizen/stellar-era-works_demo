using System;
using PathfindingV8.Core;

namespace ExcavationV82.Core
{
    /// <summary>逻辑 4m 高度场（VN×VN 顶点）+ 通路度；同步 FlatChunkGridSpace 供寻路 v8 契约。</summary>
    public sealed class LogicalTerrain
    {
        public readonly float[] Heights;
        public readonly float[] ExposedSoil;
        public readonly float[] DumpTargetHeights;
        public readonly byte[] IsDumpZone;
        public readonly byte[] NavPassable;
        public readonly float[] NavCost;
        public readonly uint[] NavVersion;
        public readonly FlatChunkGridSpace NavSpace;
        public int ReplanCount;

        public LogicalTerrain()
        {
            int n = ExcavationConstants.Vn * ExcavationConstants.Vn;
            Heights = new float[n];
            ExposedSoil = new float[n];
            DumpTargetHeights = new float[n];
            IsDumpZone = new byte[n];
            NavPassable = new byte[n];
            NavCost = new float[n];
            NavVersion = new uint[n];
            for (int i = 0; i < n; i++) NavVersion[i] = 1;
            NavSpace = new FlatChunkGridSpace(ExcavationConstants.Vn);
        }

        public void RebuildNavGrid()
        {
            float maxAllow = ExcavationConstants.Cell * 0.99f;
            int vn = ExcavationConstants.Vn;
            int gn = ExcavationConstants.GridN;
            for (int iz = 0; iz < vn; iz++)
            for (int ix = 0; ix < vn; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                float hC = Heights[id];
                float hL = ix > 0 ? Heights[ExcavationConstants.VIdx(ix - 1, iz)] : hC;
                float hR = ix < gn ? Heights[ExcavationConstants.VIdx(ix + 1, iz)] : hC;
                float hD = iz > 0 ? Heights[ExcavationConstants.VIdx(ix, iz - 1)] : hC;
                float hU = iz < gn ? Heights[ExcavationConstants.VIdx(ix, iz + 1)] : hC;
                float maxDh = Math.Max(Math.Max(Math.Abs(hR - hC), Math.Abs(hL - hC)),
                    Math.Max(Math.Abs(hU - hC), Math.Abs(hD - hC)));
                float slopeDeg = (float)(Math.Atan2(maxDh, ExcavationConstants.Cell) * 180 / Math.PI);
                byte pass = (byte)(maxDh <= maxAllow && ix >= 1 && ix < gn && iz >= 1 && iz < gn ? 1 : 0);
                if (NavPassable[id] != pass)
                {
                    NavVersion[id]++;
                    NavSpace.BumpVersion(id);
                }
                NavPassable[id] = pass;
                NavCost[id] = pass != 0 ? (slopeDeg < 15f ? 1f : 1.8f) : float.PositiveInfinity;
                NavSpace.SetTerrain(id, pass != 0
                    ? (slopeDeg < 15f ? TerrainType.Green : TerrainType.Yellow)
                    : TerrainType.Red);
            }
        }

        public float SampleHeight(float wx, float wz)
        {
            float fx = ExcavationConstants.WorldToGridF(wx);
            float fz = ExcavationConstants.WorldToGridF(wz);
            int ix = (int)Math.Floor(fx);
            int iz = (int)Math.Floor(fz);
            float tx = fx - ix, tz = fz - iz;
            ix = Clamp(ix, 0, ExcavationConstants.GridN - 1);
            iz = Clamp(iz, 0, ExcavationConstants.GridN - 1);
            int ix1 = Math.Min(ix + 1, ExcavationConstants.GridN);
            int iz1 = Math.Min(iz + 1, ExcavationConstants.GridN);
            float h00 = Heights[ExcavationConstants.VIdx(ix, iz)];
            float h10 = Heights[ExcavationConstants.VIdx(ix1, iz)];
            float h01 = Heights[ExcavationConstants.VIdx(ix, iz1)];
            float h11 = Heights[ExcavationConstants.VIdx(ix1, iz1)];
            return Lerp(Lerp(h00, h10, tx), Lerp(h01, h11, tx), tz);
        }

        public float LogicalSlopeDeg(int id)
        {
            int vn = ExcavationConstants.Vn;
            int ix = id % vn, iz = id / vn;
            float hC = Heights[id];
            float hL = ix > 0 ? Heights[ExcavationConstants.VIdx(ix - 1, iz)] : hC;
            float hR = ix < ExcavationConstants.GridN ? Heights[ExcavationConstants.VIdx(ix + 1, iz)] : hC;
            float hD = iz > 0 ? Heights[ExcavationConstants.VIdx(ix, iz - 1)] : hC;
            float hU = iz < ExcavationConstants.GridN ? Heights[ExcavationConstants.VIdx(ix, iz + 1)] : hC;
            float maxDh = Math.Max(Math.Max(Math.Abs(hR - hC), Math.Abs(hL - hC)),
                Math.Max(Math.Abs(hU - hC), Math.Abs(hD - hC)));
            return (float)(Math.Atan2(maxDh, ExcavationConstants.Cell) * 180 / Math.PI);
        }

        static int Clamp(int v, int a, int b) => v < a ? a : (v > b ? b : v);
        static float Lerp(float a, float b, float t) => a + (b - a) * t;
    }
}
