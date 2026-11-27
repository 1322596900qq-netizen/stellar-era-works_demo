using System.Diagnostics;
using UnityEngine;

namespace ExcavationV83.Core
{
    /// <summary>
    /// 严格体积守恒的浅水虚拟管道求解器 + Active Chunk 休眠唤醒。
    /// 1:1 移植自 JS 原型第 8 节；休眠时强制清零 4 向通量，保证水量 100% 守恒。
    /// </summary>
    public sealed class V83ShallowWater
    {
        public readonly float[] D = new float[V83Config.VN * V83Config.VN];
        public readonly float[] FL = new float[V83Config.VN * V83Config.VN];
        public readonly float[] FR = new float[V83Config.VN * V83Config.VN];
        public readonly float[] FT = new float[V83Config.VN * V83Config.VN];
        public readonly float[] FB = new float[V83Config.VN * V83Config.VN];
        public readonly float[] VX = new float[V83Config.VN * V83Config.VN];
        public readonly float[] VZ = new float[V83Config.VN * V83Config.VN];

        public readonly byte[] ChunkActive = new byte[V83Config.TotalChunks];
        public readonly byte[] ChunkNextActive = new byte[V83Config.TotalChunks];
        public readonly byte[] ChunkSleepCounter = new byte[V83Config.TotalChunks];

        public float TotalInjectedVol;
        public float DrainedToOceanVol;
        public float OceanSupplyVol;
        public float EvaporatedVol;
        /// <summary>海洋边界吸收系数：1=正常，0=高倍速挖掘期间禁止排海（水留在场内就地铺平）。</summary>
        public float OceanAbsorbScale = 1f;
        public float InitialStoredVol;
        public int ActiveChunkCount;
        public float SleepRatio;
        public double LastStepMs;
        public double TotalStepMs;
        public long StepCount;
        public bool VisualDirty = true;

        public void Reset(V83TerrainCore terrain)
        {
            System.Array.Clear(D, 0, D.Length);
            System.Array.Clear(FL, 0, FL.Length);
            System.Array.Clear(FR, 0, FR.Length);
            System.Array.Clear(FT, 0, FT.Length);
            System.Array.Clear(FB, 0, FB.Length);
            System.Array.Clear(VX, 0, VX.Length);
            System.Array.Clear(VZ, 0, VZ.Length);
            System.Array.Clear(ChunkActive, 0, ChunkActive.Length);
            System.Array.Clear(ChunkNextActive, 0, ChunkNextActive.Length);
            System.Array.Clear(ChunkSleepCounter, 0, ChunkSleepCounter.Length);
            System.Array.Clear(terrain.IsInitialOcean, 0, terrain.IsInitialOcean.Length);
            TotalInjectedVol = 0;
            DrainedToOceanVol = 0;
            OceanSupplyVol = 0;
            EvaporatedVol = 0;
            ActiveChunkCount = 0;
            SleepRatio = 0;
            TotalStepMs = 0;
            StepCount = 0;
            VisualDirty = true;

            // 仅从外围海洋边界洪泛注水（内陆低洼不凭空来水）
            var visited = new bool[V83Config.VN * V83Config.VN];
            var queue = new int[V83Config.VN * V83Config.VN];
            int qh = 0, qt = 0;
            for (int ix = 0; ix < V83Config.VN; ix++)
            {
                int top = V83Config.VIdx(ix, 0), bot = V83Config.VIdx(ix, V83Config.GridN);
                if (terrain.EffFloor[top] < V83Config.SeaLevel) { visited[top] = true; queue[qt++] = top; }
                if (terrain.EffFloor[bot] < V83Config.SeaLevel) { visited[bot] = true; queue[qt++] = bot; }
            }
            for (int iz = 1; iz < V83Config.GridN; iz++)
            {
                int l = V83Config.VIdx(0, iz), r = V83Config.VIdx(V83Config.GridN, iz);
                if (terrain.EffFloor[l] < V83Config.SeaLevel) { visited[l] = true; queue[qt++] = l; }
                if (terrain.EffFloor[r] < V83Config.SeaLevel) { visited[r] = true; queue[qt++] = r; }
            }
            while (qh < qt)
            {
                int cur = queue[qh++];
                D[cur] = V83Config.SeaLevel - terrain.EffFloor[cur];
                terrain.IsInitialOcean[cur] = 1;
                int cx = cur % V83Config.VN, cz = cur / V83Config.VN;
                int nb0 = cx > 0 ? cur - 1 : -1;
                int nb1 = cx < V83Config.GridN ? cur + 1 : -1;
                int nb2 = cz > 0 ? cur - V83Config.VN : -1;
                int nb3 = cz < V83Config.GridN ? cur + V83Config.VN : -1;
                if (nb0 >= 0 && !visited[nb0] && terrain.EffFloor[nb0] < V83Config.SeaLevel) { visited[nb0] = true; queue[qt++] = nb0; }
                if (nb1 >= 0 && !visited[nb1] && terrain.EffFloor[nb1] < V83Config.SeaLevel) { visited[nb1] = true; queue[qt++] = nb1; }
                if (nb2 >= 0 && !visited[nb2] && terrain.EffFloor[nb2] < V83Config.SeaLevel) { visited[nb2] = true; queue[qt++] = nb2; }
                if (nb3 >= 0 && !visited[nb3] && terrain.EffFloor[nb3] < V83Config.SeaLevel) { visited[nb3] = true; queue[qt++] = nb3; }
            }
            for (int c = 0; c < V83Config.TotalChunks; c++)
            {
                ChunkActive[c] = 1;
                ChunkSleepCounter[c] = 0;
            }
            InitialStoredVol = TotalStoredVolume();
        }

        public void WakeChunkAtNode(int ix, int iz)
        {
            int cx = ix / V83Config.ChunkSize;
            int cz = iz / V83Config.ChunkSize;
            for (int dz = -1; dz <= 1; dz++)
            {
                for (int dx = -1; dx <= 1; dx++)
                {
                    int ncx = cx + dx, ncz = cz + dz;
                    if (ncx >= 0 && ncx < V83Config.ChunksSide && ncz >= 0 && ncz < V83Config.ChunksSide)
                    {
                        int cid = ncz * V83Config.ChunksSide + ncx;
                        ChunkActive[cid] = 1;
                        ChunkSleepCounter[cid] = 0;
                    }
                }
            }
            VisualDirty = true;
        }

        public void Step(float dt, V83TerrainCore terrain)
        {
            var sw = Stopwatch.StartNew();
            float[] eff = terrain.EffFloor;
            float invL = 1f / V83Config.Cell;
            float invArea = 1f / V83Config.CellArea;
            float accelFactor = dt * V83Config.PipeArea * V83Config.Gravity * invL;

            System.Array.Copy(ChunkActive, ChunkNextActive, ChunkActive.Length);

            // Pass 1：通量更新
            for (int cid = 0; cid < V83Config.TotalChunks; cid++)
            {
                if (ChunkActive[cid] == 0) continue;
                int cx = cid % V83Config.ChunksSide;
                int cz = cid / V83Config.ChunksSide;
                int x0 = cx * V83Config.ChunkSize, z0 = cz * V83Config.ChunkSize;
                int x1 = Mathf.Min(V83Config.VN, x0 + V83Config.ChunkSize);
                int z1 = Mathf.Min(V83Config.VN, z0 + V83Config.ChunkSize);

                for (int iz = z0; iz < z1; iz++)
                {
                    int row = iz * V83Config.VN;
                    for (int ix = x0; ix < x1; ix++)
                    {
                        int i = row + ix;
                        float d = D[i];
                        if (d <= 0.0001f) { FL[i] = 0; FR[i] = 0; FT[i] = 0; FB[i] = 0; continue; }

                        float W = eff[i] + d;
                        float fL = 0, fR = 0, fT = 0, fB = 0;
                        if (ix > 0) fL = Mathf.Max(0f, V83Config.Damping * FL[i] + accelFactor * (W - (eff[i - 1] + D[i - 1])));
                        if (ix < V83Config.GridN) fR = Mathf.Max(0f, V83Config.Damping * FR[i] + accelFactor * (W - (eff[i + 1] + D[i + 1])));
                        if (iz > 0) fT = Mathf.Max(0f, V83Config.Damping * FT[i] + accelFactor * (W - (eff[i - V83Config.VN] + D[i - V83Config.VN])));
                        if (iz < V83Config.GridN) fB = Mathf.Max(0f, V83Config.Damping * FB[i] + accelFactor * (W - (eff[i + V83Config.VN] + D[i + V83Config.VN])));

                        float sumF = fL + fR + fT + fB;
                        if (sumF > 0)
                        {
                            float maxOut = d * V83Config.CellArea / dt;
                            if (sumF > maxOut)
                            {
                                float K = maxOut / sumF;
                                fL *= K; fR *= K; fT *= K; fB *= K;
                            }
                        }
                        FL[i] = fL; FR[i] = fR; FT[i] = fT; FB[i] = fB;

                        if (ix == x0 && fL > 1e-5f && cx > 0) { ChunkNextActive[cid - 1] = 1; ChunkSleepCounter[cid - 1] = 0; }
                        if (ix == x1 - 1 && fR > 1e-5f && cx < V83Config.ChunksSide - 1) { ChunkNextActive[cid + 1] = 1; ChunkSleepCounter[cid + 1] = 0; }
                        if (iz == z0 && fT > 1e-5f && cz > 0) { ChunkNextActive[cid - V83Config.ChunksSide] = 1; ChunkSleepCounter[cid - V83Config.ChunksSide] = 0; }
                        if (iz == z1 - 1 && fB > 1e-5f && cz < V83Config.ChunksSide - 1) { ChunkNextActive[cid + V83Config.ChunksSide] = 1; ChunkSleepCounter[cid + V83Config.ChunksSide] = 0; }
                    }
                }
            }

            System.Array.Copy(ChunkNextActive, ChunkActive, ChunkActive.Length);

            // Pass 2：连续性更新 + 海洋恒压边界 + 蒸发 + 休眠判定
            for (int cid = 0; cid < V83Config.TotalChunks; cid++)
            {
                if (ChunkActive[cid] == 0) continue;
                int cx = cid % V83Config.ChunksSide;
                int cz = cid / V83Config.ChunksSide;
                int x0 = cx * V83Config.ChunkSize, z0 = cz * V83Config.ChunkSize;
                int x1 = Mathf.Min(V83Config.VN, x0 + V83Config.ChunkSize);
                int z1 = Mathf.Min(V83Config.VN, z0 + V83Config.ChunkSize);

                float maxDeltaD = 0, maxFlux = 0;
                for (int iz = z0; iz < z1; iz++)
                {
                    int row = iz * V83Config.VN;
                    for (int ix = x0; ix < x1; ix++)
                    {
                        int i = row + ix;
                        float fOut = FL[i] + FR[i] + FT[i] + FB[i];
                        float fIn =
                            (ix > 0 ? FR[i - 1] : 0f) +
                            (ix < V83Config.GridN ? FL[i + 1] : 0f) +
                            (iz > 0 ? FB[i - V83Config.VN] : 0f) +
                            (iz < V83Config.GridN ? FT[i + V83Config.VN] : 0f);

                        float newD = D[i] + dt * (fIn - fOut) * invArea;
                        if (terrain.IsOceanBoundary[i] != 0)
                        {
                            float targetSeaD = Mathf.Max(0f, V83Config.SeaLevel - eff[i]);
                            float absorbed = (newD - targetSeaD) * 0.28f * OceanAbsorbScale;
                            // absorbed>0：场内水被海洋吸收；absorbed<0：边界格被外海反补（凭空进水）
                            if (absorbed > 0) DrainedToOceanVol += absorbed * V83Config.CellArea;
                            else if (absorbed < 0) OceanSupplyVol += -absorbed * V83Config.CellArea;
                            newD -= absorbed;
                        }
                        else if (newD < V83Config.EvapThreshold && newD > 0)
                        {
                            float evap = Mathf.Min(newD, V83Config.EvapRate * dt);
                            newD -= evap;
                            EvaporatedVol += evap * V83Config.CellArea;
                            // 薄水膜截断归零的残量也必须计入蒸发口径，否则审计会凭空少水
                            if (newD < 0.001f)
                            {
                                EvaporatedVol += Mathf.Max(0f, newD) * V83Config.CellArea;
                                newD = 0;
                            }
                        }

                        float absD = Mathf.Abs(newD - D[i]);
                        if (absD > maxDeltaD) maxDeltaD = absD;
                        if (fOut > maxFlux) maxFlux = fOut;
                        D[i] = newD;

                        float qx = ((ix > 0 ? FR[i - 1] : 0f) - FL[i] + FR[i] - (ix < V83Config.GridN ? FL[i + 1] : 0f)) * 0.5f * invArea;
                        float qz = ((iz > 0 ? FB[i - V83Config.VN] : 0f) - FT[i] + FB[i] - (iz < V83Config.GridN ? FT[i + V83Config.VN] : 0f)) * 0.5f * invArea;
                        VX[i] = VX[i] * 0.65f + qx * 0.35f;
                        VZ[i] = VZ[i] * 0.65f + qz * 0.35f;
                    }
                }

                VisualDirty = true;

                if (maxDeltaD < V83Config.SleepThresholdD && maxFlux < V83Config.SleepThresholdF)
                {
                    ChunkSleepCounter[cid]++;
                    if (ChunkSleepCounter[cid] >= V83Config.SleepTicksRequired)
                    {
                        ChunkActive[cid] = 0;
                        ChunkSleepCounter[cid] = 0;
                        // 关键：休眠瞬间清零 4 向通量，否则残留通量会凭空生水/漏水
                        for (int iz = z0; iz < z1; iz++)
                        {
                            int row = iz * V83Config.VN;
                            for (int ix = x0; ix < x1; ix++)
                            {
                                FL[row + ix] = FR[row + ix] = FT[row + ix] = FB[row + ix] = 0;
                            }
                        }
                    }
                }
                else
                {
                    ChunkSleepCounter[cid] = 0;
                }
            }

            int active = 0;
            for (int c = 0; c < V83Config.TotalChunks; c++) if (ChunkActive[c] != 0) active++;
            ActiveChunkCount = active;
            SleepRatio = 1f - active / (float)V83Config.TotalChunks;
            sw.Stop();
            LastStepMs = sw.Elapsed.TotalMilliseconds;
            TotalStepMs += LastStepMs;
            StepCount++;
        }

        public float LandPlusOceanVolume(V83TerrainCore terrain)
        {
            float landVol = 0;
            for (int i = 0; i < V83Config.VN * V83Config.VN; i++)
                if (terrain.IsInitialOcean[i] == 0 && D[i] > 0) landVol += D[i] * V83Config.CellArea;
            return landVol + DrainedToOceanVol;
        }

        /// <summary>全场水体总量（含初始海洋基线），用于真实水量守恒审计。</summary>
        public float TotalStoredVolume()
        {
            float total = 0;
            for (int i = 0; i < D.Length; i++) if (D[i] > 0) total += D[i] * V83Config.CellArea;
            return total;
        }

        /// <summary>相对初始化后新增的水量（仍留在网格内的部分）。</summary>
        public float AddedVolume => TotalStoredVolume() - InitialStoredVol;

        /// <summary>已离开网格的水量（入海吸收 + 蒸发），需计回审计口径才算真守恒。</summary>
        public float AccountedOutflowVolume => DrainedToOceanVol + EvaporatedVol;

        /// <summary>
        /// 全口径新增水量：网格内存水 + 入海 + 蒸发 − 外海反补量。
        /// 反补量是边界格从无限海洋获得的水，不属投放水，必须扣除才能与投放量对齐。
        /// </summary>
        public float AuditedVolume => AddedVolume + AccountedOutflowVolume - OceanSupplyVol;

        /// <summary>水量守恒误差：投放量 = 网格新增 + 入海吸收 + 蒸发（此前漏计入海量导致误差虚高）。</summary>
        public float ConservationErrorPct()
        {
            if (TotalInjectedVol < 1f) return 0f;
            return Mathf.Abs(TotalInjectedVol - AuditedVolume) / TotalInjectedVol * 100f;
        }
    }
}
