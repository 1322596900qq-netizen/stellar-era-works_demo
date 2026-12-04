using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 world/bay_terrain_field.js：
    /// 512×512 高清 CSL 自然海湾/内陆山水地形 + 128×128 Chamfer SDF & 14 轮离散拉普拉斯平滑地形张量场 +
    /// 陆地连通分量 BFS 选址与绕湾陆地走廊 + Unity Texture2D 烘培输出。
    /// </summary>
    public sealed class BayTerrainField
    {
        public sealed class SatSpot
        {
            public float x;
            public float y;
            public int gx;
            public int gy;
            public string kind; // "coastal" | "inland"
            public float score;
        }

        public sealed class LandCorridor
        {
            public string kind; // "main_sat" | "sat_sat"
            public List<Vec2> pts = new List<Vec2>();
            public bool aabbReady;
            public int aabbLen;
            public float minX, minY, maxX, maxY;
        }

        public struct TerrainTensorSample
        {
            public bool valid;
            public float angle;
            public float tx;
            public float ty;
            public float coastWeight;
            public float mtnWeight;
            public float totalWeight;
        }

        public struct HighwayTerrainCost
        {
            public bool blocked;
            public float cost;
            public string elevHint; // null | "tunnel" | "elevated"
        }

        sealed class FastNoise
        {
            readonly byte[] _perm = new byte[512];

            public FastNoise(int seed)
            {
                var rng = TensorNoise.Mulberry32(seed);
                byte[] p = new byte[256];
                for (int i = 0; i < 256; i++) p[i] = (byte)i;
                for (int i = 255; i > 0; i--)
                {
                    int j = Mathf.FloorToInt(rng() * (i + 1));
                    if (j > i) j = i;
                    byte tmp = p[i]; p[i] = p[j]; p[j] = tmp;
                }
                for (int i = 0; i < 512; i++) _perm[i] = p[i & 255];
            }

            static float Grad(int h, float x, float y)
            {
                int k = h & 7;
                float u = k < 4 ? x : y;
                float v = k < 4 ? y : x;
                return ((k & 1) != 0 ? -u : u) + ((k & 2) != 0 ? -2f * v : 2f * v);
            }

            public float N2(float x, float y)
            {
                int fx0 = Mathf.FloorToInt(x);
                int fy0 = Mathf.FloorToInt(y);
                int X = fx0 & 255;
                int Y = fy0 & 255;
                float xf = x - fx0;
                float yf = y - fy0;
                float u = xf * xf * xf * (xf * (xf * 6f - 15f) + 10f);
                float v = yf * yf * yf * (yf * (yf * 6f - 15f) + 10f);
                byte[] p = _perm;
                int aa = p[p[X] + Y];
                int ab = p[p[X] + Y + 1];
                int ba = p[p[X + 1] + Y];
                int bb = p[p[X + 1] + Y + 1];
                float x1 = Grad(aa, xf, yf) * (1f - u) + Grad(ba, xf - 1f, yf) * u;
                float x2 = Grad(ab, xf, yf - 1f) * (1f - u) + Grad(bb, xf - 1f, yf - 1f) * u;
                return (x1 * (1f - v) + x2 * v) * 0.45f;
            }

            public float Fbm(float x, float y, int oct = 4)
            {
                float sum = 0f, amp = 0.5f, freq = 1f, norm = 0f;
                for (int i = 0; i < oct; i++)
                {
                    sum += amp * N2(x * freq, y * freq);
                    norm += amp;
                    amp *= 0.5f;
                    freq *= 2.05f;
                }
                return sum / (norm > 0f ? norm : 1f);
            }

            public float Ridged(float x, float y, int oct = 3)
            {
                float sum = 0f, amp = 0.5f, freq = 1f, w = 1f, norm = 0f;
                for (int i = 0; i < oct; i++)
                {
                    float n = 1f - Mathf.Abs(N2(x * freq, y * freq));
                    n = n * n * w;
                    w = Mathf.Clamp(n * 1.8f, 0.15f, 1.0f);
                    sum += n * amp;
                    norm += amp;
                    amp *= 0.52f;
                    freq *= 2.1f;
                }
                return sum / (norm > 0f ? norm : 1f);
            }
        }

        struct CslBand
        {
            public float h;
            public byte r, g, b;
        }

        static readonly CslBand[] CslBands =
        {
            new CslBand { h = 0.00f, r = 164, g = 210, b = 136 },
            new CslBand { h = 0.06f, r = 196, g = 222, b = 156 },
            new CslBand { h = 0.13f, r = 226, g = 230, b = 174 },
            new CslBand { h = 0.21f, r = 236, g = 218, b = 162 },
            new CslBand { h = 0.31f, r = 220, g = 188, b = 130 },
            new CslBand { h = 0.43f, r = 198, g = 158, b = 102 },
            new CslBand { h = 0.56f, r = 176, g = 132, b = 82  },
            new CslBand { h = 0.72f, r = 152, g = 108, b = 66  },
        };

        static float SmoothStep(float e0, float e1, float x)
        {
            float d = e1 - e0;
            if (Mathf.Abs(d) < 1e-6f) d = 1e-6f;
            float t = Mathf.Clamp01((x - e0) / d);
            return t * t * (3f - 2f * t);
        }

        static void SampleCSL(float h, out byte r, out byte g, out byte b)
        {
            const float step = 0.052f;
            float hQ = Mathf.Floor(h / step) * step;
            float hEff = hQ * 0.74f + h * 0.26f;
            for (int i = 0; i < CslBands.Length - 1; i++)
            {
                if (hEff <= CslBands[i + 1].h)
                {
                    float t = Mathf.Clamp01((hEff - CslBands[i].h) / (CslBands[i + 1].h - CslBands[i].h));
                    r = (byte)Mathf.RoundToInt(Mathf.Lerp(CslBands[i].r, CslBands[i + 1].r, t));
                    g = (byte)Mathf.RoundToInt(Mathf.Lerp(CslBands[i].g, CslBands[i + 1].g, t));
                    b = (byte)Mathf.RoundToInt(Mathf.Lerp(CslBands[i].b, CslBands[i + 1].b, t));
                    return;
                }
            }
            var last = CslBands[CslBands.Length - 1];
            r = last.r; g = last.g; b = last.b;
        }

        public readonly int dim;
        public readonly int tDim = 128;
        public readonly float worldSizeM;
        public readonly float halfM;

        public bool active;
        public string archetype = "csl_peninsula";
        public int seed = 2026;
        public float[] heightMap;
        public byte[] waterMask;
        public byte[] mountainMask;

        public float[] tCos2;
        public float[] tSin2;
        public float[] tCoastW;
        public float[] tMtnW;

        public Vec2 mainCitySpot;
        public List<SatSpot> satSpots = new List<SatSpot>();
        public List<LandCorridor> landCorridors = new List<LandCorridor>();
        public float originX;
        public float originY;

        int[] _comp;
        int _bestCompId;

        Texture2D _bakedTex;
        public Texture2D BakedTexture => _bakedTex;
        public int TextureVersion { get; private set; }

        struct LakeDef { public float cx, cy, rx, ry, rot; }

        public BayTerrainField(int dim = 512, float worldSizeM = 14000f)
        {
            this.dim = dim;
            this.worldSizeM = worldSizeM;
            this.halfM = worldSizeM * 0.5f;
            heightMap = new float[dim * dim];
            waterMask = new byte[dim * dim];
            mountainMask = new byte[dim * dim];
            tCos2 = new float[tDim * tDim];
            tSin2 = new float[tDim * tDim];
            tCoastW = new float[tDim * tDim];
            tMtnW = new float[tDim * tDim];
        }

        public void Clear()
        {
            active = false;
            satSpots.Clear();
            landCorridors.Clear();
            originX = 0f;
            originY = 0f;
            TextureVersion++;
        }

        public void Dispose()
        {
            if (_bakedTex != null)
            {
                UnityEngine.Object.Destroy(_bakedTex);
                _bakedTex = null;
            }
        }

        public void Generate(string archetype = "csl_peninsula", int seed = 2026, float mountainRatio = 30f, bool centerOnMain = false)
        {
            originX = 0f;
            originY = 0f;
            active = true;
            this.archetype = archetype;
            this.seed = seed;

            int d = dim;
            var noise = new FastNoise(seed);
            var rng = TensorNoise.Mulberry32(seed * 97 + 13);
            float rot = (rng() - 0.5f) * 0.30f;
            float cosR = Mathf.Cos(rot), sinR = Mathf.Sin(rot);

            Array.Clear(waterMask, 0, waterMask.Length);
            Array.Clear(mountainMask, 0, mountainMask.Length);

            float[] coastArr = new float[d * d];
            float[] mtnPotArr = new float[d * d];
            var landMtnVals = new List<float>(d * d);

            var lakes = new List<LakeDef>();
            if (archetype == "inland_hills")
            {
                int lakeCount = 2 + (rng() < 0.6f ? 1 : 0);
                float baseA = rng() * Mathf.PI * 2f;
                for (int lk = 0; lk < lakeCount; lk++)
                {
                    float a = baseA + ((float)lk / lakeCount) * Mathf.PI * 2f + (rng() - 0.5f) * 0.65f;
                    float distN = 0.34f + rng() * 0.24f;
                    lakes.Add(new LakeDef
                    {
                        cx = Mathf.Cos(a) * distN,
                        cy = Mathf.Sin(a) * distN,
                        rx = 0.13f + rng() * 0.08f,
                        ry = 0.09f + rng() * 0.06f,
                        rot = rng() * Mathf.PI,
                    });
                }
            }

            float invDm1 = 1f / (d - 1);
            for (int gy = 0; gy < d; gy++)
            {
                float ny = gy * invDm1 * 2f - 1f;
                int rowOff = gy * d;
                for (int gx = 0; gx < d; gx++)
                {
                    float nx = gx * invDm1 * 2f - 1f;
                    int idx = rowOff + gx;
                    float rx0 = nx * cosR - ny * sinR;
                    float ry0 = nx * sinR + ny * cosR;
                    float w1x = noise.Fbm(rx0 * 1.65f + 7.1f, ry0 * 1.65f - 3.4f, 4) * 0.27f;
                    float w1y = noise.Fbm(rx0 * 1.65f - 5.3f, ry0 * 1.65f + 9.2f, 4) * 0.27f;
                    float rx = rx0 + w1x, ry = ry0 + w1y;
                    float detail = noise.Fbm(rx * 4.2f + 12.7f, ry * 4.2f - 8.3f, 4) * 0.13f +
                                   noise.Fbm(rx * 9.2f - 2.1f, ry * 9.2f + 6.4f, 3) * 0.04f;

                    float cs;
                    if (archetype == "csl_peninsula")
                    {
                        float diag = (rx * 0.54f - ry * 0.72f) + 0.16f;
                        float dx1 = (rx + 0.16f) / 0.24f, dy1 = (ry + 0.06f) / 0.32f;
                        float cove1 = Mathf.Exp(-(dx1 * dx1 + dy1 * dy1)) * 0.40f;
                        float dx2 = (rx - 0.34f) / 0.25f, dy2 = (ry - 0.18f) / 0.28f;
                        float cove2 = Mathf.Exp(-(dx2 * dx2 + dy2 * dy2)) * 0.36f;
                        float dx3 = (rx - 0.18f) / 0.36f, dy3 = (ry - 0.52f) / 0.34f;
                        float southPen = Mathf.Exp(-(dx3 * dx3 + dy3 * dy3)) * 0.36f;
                        cs = diag - cove1 - cove2 + southPen + detail;
                        if (rx0 < -0.15f && ry0 > 0.05f)
                        {
                            float islN = noise.Fbm(rx0 * 3.8f + 19.4f, ry0 * 3.8f - 11.2f, 3);
                            float islBoost = SmoothStep(0.22f, 0.46f, islN) * 0.56f;
                            if (islBoost > 0.05f) cs = Mathf.Max(cs, -0.18f + islBoost);
                        }
                    }
                    else if (archetype == "inland_hills")
                    {
                        cs = 0.42f + detail * 0.45f;
                        for (int lk = 0; lk < lakes.Count; lk++)
                        {
                            LakeDef L = lakes[lk];
                            float dx = rx - L.cx, dy = ry - L.cy;
                            float cr = Mathf.Cos(L.rot), sr = Mathf.Sin(L.rot);
                            float lx = (dx * cr - dy * sr) / L.rx;
                            float ly = (dx * sr + dy * cr) / L.ry;
                            float blob = Mathf.Exp(-(lx * lx + ly * ly) * 1.15f);
                            cs -= blob * 0.68f;
                        }
                    }
                    else
                    {
                        float southSea = SmoothStep(0.45f, 0.80f, ry) * 0.75f;
                        float bx = (rx - 0.02f) / 0.35f, by = (ry - 0.16f) / 0.36f;
                        float bay = Mathf.Exp(-(bx * bx + by * by)) * 0.60f;
                        float cx = (rx + 0.04f) / 0.12f, cy = (ry - 0.62f) / 0.28f;
                        float channel = Mathf.Exp(-(cx * cx + cy * cy)) * 0.52f;
                        cs = 0.35f - southSea - bay - channel + detail;
                    }

                    coastArr[idx] = cs;
                    float mtnBase = noise.Fbm(nx * 1.45f + 23.1f, ny * 1.45f - 17.6f, 3) * 0.5f + 0.5f;
                    float mtnRidge = noise.Ridged(nx * 2.25f - 8.4f, ny * 2.25f + 11.9f, 3);
                    float guard = SmoothStep(0.02f, 0.22f, cs);
                    float pot = (mtnBase * 0.62f + mtnRidge * 0.38f) * (0.28f + 0.72f * guard);
                    if (archetype == "inland_hills")
                    {
                        float dCentN = Mathf.Sqrt(nx * nx + ny * ny);
                        pot *= SmoothStep(0.14f, 0.34f, dCentN);
                    }
                    mtnPotArr[idx] = pot;
                    if (cs > 0f) landMtnVals.Add(pot);
                }
            }

            float targetFrac = Mathf.Clamp(mountainRatio / 100f, 0.08f, 0.60f);
            landMtnVals.Sort();
            float mtnTh = landMtnVals.Count > 20
                ? landMtnVals[Mathf.Min(landMtnVals.Count - 1, Mathf.FloorToInt(landMtnVals.Count * (1f - targetFrac)))]
                : 0.68f;

            for (int gy = 0; gy < d; gy++)
            {
                float ny = gy * invDm1 * 2f - 1f;
                int rowOff = gy * d;
                for (int gx = 0; gx < d; gx++)
                {
                    float nx = gx * invDm1 * 2f - 1f;
                    int idx = rowOff + gx;
                    float cs = coastArr[idx];
                    if (cs <= 0f)
                    {
                        waterMask[idx] = 1;
                        heightMap[idx] = cs * 0.8f;
                    }
                    else
                    {
                        float plain = Mathf.Min(0.11f, cs * 0.22f) + (noise.Fbm(nx * 3.0f, ny * 3.0f, 3) * 0.5f + 0.5f) * 0.04f;
                        float pot = mtnPotArr[idx];
                        float mtnAdd = 0f;
                        if (pot > mtnTh)
                        {
                            float t = (pot - mtnTh) / Mathf.Max(0.08f, 1f - mtnTh);
                            mtnAdd = Mathf.Pow(t, 1.15f) * 0.64f;
                            mountainMask[idx] = 1;
                        }
                        heightMap[idx] = plain + mtnAdd;
                    }
                }
            }

            BuildTerrainTensorField();
            PickConnectedPlainSites(centerOnMain);
            BakePixels();
        }

        void BuildTerrainTensorField()
        {
            int td = tDim;
            float scale = (float)dim / td;
            float cellM = worldSizeM / td;

            float[] dCoast = new float[td * td];
            float[] dMtn = new float[td * td];
            const float INF = 1e6f;

            for (int ty = 0; ty < td; ty++)
            {
                int sy = Mathf.Min(dim - 1, Mathf.FloorToInt((ty + 0.5f) * scale));
                for (int tx = 0; tx < td; tx++)
                {
                    int sx = Mathf.Min(dim - 1, Mathf.FloorToInt((tx + 0.5f) * scale));
                    int i = ty * td + tx;
                    int si = sy * dim + sx;
                    dCoast[i] = waterMask[si] >= 1 ? 0f : INF;
                    dMtn[i] = mountainMask[si] == 1 ? 0f : INF;
                }
            }

            RunEDT(dCoast, td);
            RunEDT(dMtn, td);

            Array.Clear(tCos2, 0, tCos2.Length);
            Array.Clear(tSin2, 0, tSin2.Length);
            Array.Clear(tCoastW, 0, tCoastW.Length);
            Array.Clear(tMtnW, 0, tMtnW.Length);
            float[] pinned = new float[td * td];

            for (int y = 1; y < td - 1; y++)
            {
                for (int x = 1; x < td - 1; x++)
                {
                    int i = y * td + x;
                    float dcM = dCoast[i] * cellM;
                    float dmM = dMtn[i] * cellM;

                    float accC = 0f, accS = 0f, wSum = 0f;

                    float gcx = dCoast[i + 1] - dCoast[i - 1];
                    float gcy = dCoast[i + td] - dCoast[i - td];
                    float gcl = Vec2.Hypot(gcx, gcy);
                    float wCoast = dcM > 1f ? Mathf.Exp(-Mathf.Pow(dcM / 820f, 2f)) * 4.2f : 0f;
                    tCoastW[i] = wCoast;
                    if (gcl > 0.05f && wCoast > 0.02f)
                    {
                        float ang = Mathf.Atan2(gcx, -gcy);
                        accC += Mathf.Cos(2f * ang) * wCoast;
                        accS += Mathf.Sin(2f * ang) * wCoast;
                        wSum += wCoast;
                    }

                    float gmx = dMtn[i + 1] - dMtn[i - 1];
                    float gmy = dMtn[i + td] - dMtn[i - td];
                    float gml = Vec2.Hypot(gmx, gmy);
                    float wMtn = dmM > 1f ? Mathf.Exp(-Mathf.Pow(dmM / 620f, 2f)) * 3.0f : 0f;
                    tMtnW[i] = wMtn;
                    if (gml > 0.05f && wMtn > 0.02f)
                    {
                        float ang = Mathf.Atan2(gmx, -gmy);
                        accC += Mathf.Cos(2f * ang) * wMtn;
                        accS += Mathf.Sin(2f * ang) * wMtn;
                        wSum += wMtn;
                    }

                    if (wSum > 0.05f)
                    {
                        float mag = Vec2.Hypot(accC, accS);
                        if (mag < 1e-6f) mag = 1f;
                        tCos2[i] = accC / mag;
                        tSin2[i] = accS / mag;
                        pinned[i] = Mathf.Clamp((wCoast + wMtn) / 4.2f, 0.08f, 0.85f);
                    }
                    else
                    {
                        tCos2[i] = 0f;
                        tSin2[i] = 0f;
                        pinned[i] = 0f;
                    }
                }
            }

            float[] tmpC = new float[td * td];
            float[] tmpS = new float[td * td];
            for (int iter = 0; iter < 14; iter++)
            {
                for (int y = 1; y < td - 1; y++)
                {
                    for (int x = 1; x < td - 1; x++)
                    {
                        int i = y * td + x;
                        float avgC = (tCos2[i - 1] + tCos2[i + 1] + tCos2[i - td] + tCos2[i + td]) * 0.25f;
                        float avgS = (tSin2[i - 1] + tSin2[i + 1] + tSin2[i - td] + tSin2[i + td]) * 0.25f;
                        float pin = pinned[i];
                        tmpC[i] = tCos2[i] * pin + avgC * (1f - pin);
                        tmpS[i] = tSin2[i] * pin + avgS * (1f - pin);
                    }
                }
                Array.Copy(tmpC, tCos2, td * td);
                Array.Copy(tmpS, tSin2, td * td);
            }

            for (int i = 0; i < td * td; i++)
            {
                float l = Vec2.Hypot(tCos2[i], tSin2[i]);
                if (l > 1e-4f) { tCos2[i] /= l; tSin2[i] /= l; }
                else { tCos2[i] = 1f; tSin2[i] = 0f; }
            }
        }

        static void RunEDT(float[] distArr, int td)
        {
            for (int y = 0; y < td; y++)
            {
                for (int x = 0; x < td; x++)
                {
                    int i = y * td + x;
                    float v = distArr[i];
                    if (x > 0) v = Mathf.Min(v, distArr[i - 1] + 1f);
                    if (y > 0) v = Mathf.Min(v, distArr[i - td] + 1f);
                    if (x > 0 && y > 0) v = Mathf.Min(v, distArr[i - td - 1] + 1.414f);
                    if (x < td - 1 && y > 0) v = Mathf.Min(v, distArr[i - td + 1] + 1.414f);
                    distArr[i] = v;
                }
            }
            for (int y = td - 1; y >= 0; y--)
            {
                for (int x = td - 1; x >= 0; x--)
                {
                    int i = y * td + x;
                    float v = distArr[i];
                    if (x < td - 1) v = Mathf.Min(v, distArr[i + 1] + 1f);
                    if (y < td - 1) v = Mathf.Min(v, distArr[i + td] + 1f);
                    if (x < td - 1 && y < td - 1) v = Mathf.Min(v, distArr[i + td + 1] + 1.414f);
                    if (x > 0 && y < td - 1) v = Mathf.Min(v, distArr[i + td - 1] + 1.414f);
                    distArr[i] = v;
                }
            }
        }

        public TerrainTensorSample SampleTerrainTensor(float wx, float wy)
        {
            if (!active) return default;
            int td = tDim;
            float fx = Mathf.Clamp(((wx + originX + halfM) / worldSizeM) * (td - 1), 0f, td - 1.001f);
            float fy = Mathf.Clamp(((wy + originY + halfM) / worldSizeM) * (td - 1), 0f, td - 1.001f);
            int x0 = Mathf.FloorToInt(fx), y0 = Mathf.FloorToInt(fy);
            float tx = fx - x0, ty = fy - y0;
            int i00 = y0 * td + x0, i10 = i00 + 1, i01 = i00 + td, i11 = i01 + 1;

            float c2 = Bilerp(tCos2, i00, i10, i01, i11, tx, ty);
            float s2 = Bilerp(tSin2, i00, i10, i01, i11, tx, ty);
            float cw = Bilerp(tCoastW, i00, i10, i01, i11, tx, ty);
            float mw = Bilerp(tMtnW, i00, i10, i01, i11, tx, ty);
            float ang = 0.5f * Mathf.Atan2(s2, c2);
            return new TerrainTensorSample
            {
                valid = true,
                angle = ang,
                tx = Mathf.Cos(ang),
                ty = Mathf.Sin(ang),
                coastWeight = cw,
                mtnWeight = mw,
                totalWeight = Mathf.Max(1.4f, cw + mw),
            };
        }

        static float Bilerp(float[] arr, int i00, int i10, int i01, int i11, float tx, float ty)
        {
            return (arr[i00] * (1f - tx) + arr[i10] * tx) * (1f - ty) +
                   (arr[i01] * (1f - tx) + arr[i11] * tx) * ty;
        }

        void PickConnectedPlainSites(bool centerOnMain)
        {
            int td = tDim;
            float scale = (float)dim / td;
            Func<int, float> toW = g => ((float)g / (td - 1) - 0.5f) * worldSizeM;

            int[] comp = new int[td * td];
            int bestCompId = 0, bestCompSize = 0, curId = 0;

            bool IsPlain(int tx, int ty)
            {
                int sx = Mathf.Min(dim - 1, Mathf.FloorToInt((tx + 0.5f) * scale));
                int sy = Mathf.Min(dim - 1, Mathf.FloorToInt((ty + 0.5f) * scale));
                int si = sy * dim + sx;
                return waterMask[si] == 0 && mountainMask[si] == 0;
            }

            int[] queue = new int[td * td];
            int[] nbs4 = new int[4];
            for (int y = 2; y < td - 2; y++)
            {
                for (int x = 2; x < td - 2; x++)
                {
                    int idx = y * td + x;
                    if (comp[idx] != 0 || !IsPlain(x, y)) continue;
                    curId++;
                    int head = 0, tail = 0;
                    queue[tail++] = idx;
                    comp[idx] = curId;
                    while (head < tail)
                    {
                        int u = queue[head++];
                        nbs4[0] = u - 1; nbs4[1] = u + 1; nbs4[2] = u - td; nbs4[3] = u + td;
                        for (int k = 0; k < 4; k++)
                        {
                            int v = nbs4[k];
                            int vx = v % td, vy = v / td;
                            if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
                            if (comp[v] == 0 && IsPlain(vx, vy))
                            {
                                comp[v] = curId;
                                queue[tail++] = v;
                            }
                        }
                    }
                    if (tail > bestCompSize) { bestCompSize = tail; bestCompId = curId; }
                }
            }

            float bestMainX = 0f, bestMainY = 0f, bestMainScore = -1e9f;
            bool isInland = archetype == "inland_hills";
            for (int y = 14; y < td - 14; y += 3)
            {
                for (int x = 14; x < td - 14; x += 3)
                {
                    int i = y * td + x;
                    if (comp[i] != bestCompId) continue;
                    float cw = tCoastW[i];
                    float mw = tMtnW[i];
                    float dCent = Vec2.Hypot(x - td * 0.5f, y - td * 0.5f) / td;
                    if (centerOnMain && !isInland)
                    {
                        float wx0 = toW(x), wy0 = toW(y);
                        if (IsRoadBlocked(wx0, wy0, 210f)) continue;
                    }
                    float score = isInland
                        ? (-dCent * 9.0f - mw * 2.0f - cw * 1.2f)
                        : (Mathf.Min(3.5f, cw) * 2.6f - mw * 1.4f - dCent * 4.5f);
                    if (score > bestMainScore)
                    {
                        bestMainScore = score;
                        bestMainX = Mathf.Round(toW(x));
                        bestMainY = Mathf.Round(toW(y));
                    }
                }
            }

            _comp = comp;
            _bestCompId = bestCompId;
            mainCitySpot = new Vec2(bestMainX, bestMainY);

            var coastalCands = new List<SatSpot>();
            var inlandCands = new List<SatSpot>();
            for (int y = 10; y < td - 10; y += 3)
            {
                for (int x = 10; x < td - 10; x += 3)
                {
                    int i = y * td + x;
                    if (comp[i] != bestCompId) continue;
                    float wx = toW(x), wy = toW(y);
                    float dM = Vec2.Hypot(wx - bestMainX, wy - bestMainY);
                    if (dM < 2600f || dM > 6100f) continue;
                    float cw = tCoastW[i];
                    float mw = tMtnW[i];
                    if (cw >= 0.75f)
                    {
                        coastalCands.Add(new SatSpot
                        {
                            x = Mathf.Round(wx), y = Mathf.Round(wy), gx = x, gy = y,
                            kind = "coastal", score = Mathf.Min(3.2f, cw) * 1.8f - mw * 0.9f
                        });
                    }
                    else
                    {
                        float distBonus = 1.0f - Mathf.Abs(dM - 4400f) / 2800f;
                        inlandCands.Add(new SatSpot
                        {
                            x = Mathf.Round(wx), y = Mathf.Round(wy), gx = x, gy = y,
                            kind = "inland", score = 2.2f - cw * 1.6f - mw * 1.1f + distBonus * 1.4f
                        });
                    }
                }
            }

            coastalCands.Sort((a, b) => b.score.CompareTo(a.score));
            inlandCands.Sort((a, b) => b.score.CompareTo(a.score));
            satSpots.Clear();

            foreach (var sc in inlandCands)
            {
                if (satSpots.Count >= 2) break;
                bool close = false;
                for (int k = 0; k < satSpots.Count; k++)
                    if (Vec2.Hypot(satSpots[k].x - sc.x, satSpots[k].y - sc.y) < 2600f) { close = true; break; }
                if (!close) satSpots.Add(sc);
            }
            var combined = new List<SatSpot>(coastalCands.Count + inlandCands.Count);
            combined.AddRange(coastalCands);
            combined.AddRange(inlandCands);
            foreach (var sc in combined)
            {
                if (satSpots.Count >= 3) break;
                bool close = false;
                for (int k = 0; k < satSpots.Count; k++)
                    if (Vec2.Hypot(satSpots[k].x - sc.x, satSpots[k].y - sc.y) < 2300f) { close = true; break; }
                if (!close) satSpots.Add(sc);
            }

            landCorridors.Clear();
            List<Vec2> FindLandPath(float ax, float ay, float bx, float by)
            {
                int sgx = Mathf.Clamp(Mathf.RoundToInt(((ax + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int sgy = Mathf.Clamp(Mathf.RoundToInt(((ay + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int egx = Mathf.Clamp(Mathf.RoundToInt(((bx + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int egy = Mathf.Clamp(Mathf.RoundToInt(((by + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int startIdx = sgy * td + sgx;
                int endIdx = egy * td + egx;
                int[] prev = new int[td * td];
                for (int i = 0; i < prev.Length; i++) prev[i] = -1;
                int[] q = new int[td * td];
                int h = 0, t = 0;
                q[t++] = startIdx;
                prev[startIdx] = startIdx;
                bool found = false;
                int[] nbs8 = new int[8];
                while (h < t)
                {
                    int u = q[h++];
                    if (u == endIdx) { found = true; break; }
                    nbs8[0] = u - 1; nbs8[1] = u + 1; nbs8[2] = u - td; nbs8[3] = u + td;
                    nbs8[4] = u - td - 1; nbs8[5] = u - td + 1; nbs8[6] = u + td - 1; nbs8[7] = u + td + 1;
                    for (int k = 0; k < 8; k++)
                    {
                        int v = nbs8[k];
                        int vx = v % td, vy = v / td;
                        if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
                        if (prev[v] == -1 && comp[v] == bestCompId)
                        {
                            prev[v] = u;
                            q[t++] = v;
                        }
                    }
                }
                if (!found) return null;
                var rawPts = new List<Vec2>();
                int cur = endIdx;
                while (cur != startIdx && rawPts.Count < td * 4)
                {
                    rawPts.Add(new Vec2(Mathf.Round(toW(cur % td)), Mathf.Round(toW(cur / td))));
                    cur = prev[cur];
                }
                rawPts.Add(new Vec2(Mathf.Round(ax), Mathf.Round(ay)));
                rawPts.Reverse();
                var sampled = new List<Vec2> { rawPts[0] };
                for (int k = 3; k < rawPts.Count - 1; k += 3) sampled.Add(rawPts[k]);
                sampled.Add(rawPts[rawPts.Count - 1]);
                return sampled;
            }

            foreach (var sc in satSpots)
            {
                var path = FindLandPath(mainCitySpot.x, mainCitySpot.y, sc.x, sc.y);
                if (path != null && path.Count >= 2)
                    landCorridors.Add(new LandCorridor { kind = "main_sat", pts = path });
            }
            for (int i = 0; i < satSpots.Count; i++)
            {
                for (int j = i + 1; j < satSpots.Count; j++)
                {
                    float dist = Vec2.Hypot(satSpots[i].x - satSpots[j].x, satSpots[i].y - satSpots[j].y);
                    if (dist < 6400f)
                    {
                        var path = FindLandPath(satSpots[i].x, satSpots[i].y, satSpots[j].x, satSpots[j].y);
                        if (path != null && path.Count >= 2)
                            landCorridors.Add(new LandCorridor { kind = "sat_sat", pts = path });
                    }
                }
            }

            if (centerOnMain)
            {
                originX = mainCitySpot.x;
                originY = mainCitySpot.y;
                mainCitySpot = new Vec2(0f, 0f);
                foreach (var sc in satSpots)
                {
                    sc.x -= originX;
                    sc.y -= originY;
                }
                foreach (var corr in landCorridors)
                {
                    for (int k = 0; k < corr.pts.Count; k++)
                    {
                        corr.pts[k] = new Vec2(corr.pts[k].x - originX, corr.pts[k].y - originY);
                    }
                }
            }
        }

        public void RebuildLandCorridorsFrom(Vec2 startPt)
        {
            if (!active || _comp == null) return;
            int td = tDim;
            int[] comp = _comp;
            Func<int, float> toW = g => ((float)g / (td - 1) - 0.5f) * worldSizeM;
            int sgx0 = Mathf.Clamp(Mathf.RoundToInt(((startPt.x + originX + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
            int sgy0 = Mathf.Clamp(Mathf.RoundToInt(((startPt.y + originY + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
            int startComp = comp[sgy0 * td + sgx0] != 0 ? comp[sgy0 * td + sgx0] : _bestCompId;

            List<Vec2> FindPath(float ax, float ay, float bx, float by)
            {
                int sgx = Mathf.Clamp(Mathf.RoundToInt(((ax + originX + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int sgy = Mathf.Clamp(Mathf.RoundToInt(((ay + originY + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int egx = Mathf.Clamp(Mathf.RoundToInt(((bx + originX + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int egy = Mathf.Clamp(Mathf.RoundToInt(((by + originY + halfM) / worldSizeM) * (td - 1)), 2, td - 3);
                int sIdx = sgy * td + sgx, eIdx = egy * td + egx;
                int[] prev = new int[td * td];
                for (int i = 0; i < prev.Length; i++) prev[i] = -1;
                int[] q = new int[td * td];
                int h = 0, t = 0;
                q[t++] = sIdx; prev[sIdx] = sIdx;
                bool found = false;
                int[] nbs8 = new int[8];
                while (h < t)
                {
                    int u = q[h++];
                    if (u == eIdx) { found = true; break; }
                    nbs8[0] = u - 1; nbs8[1] = u + 1; nbs8[2] = u - td; nbs8[3] = u + td;
                    nbs8[4] = u - td - 1; nbs8[5] = u - td + 1; nbs8[6] = u + td - 1; nbs8[7] = u + td + 1;
                    for (int k = 0; k < 8; k++)
                    {
                        int v = nbs8[k];
                        int vx = v % td, vy = v / td;
                        if (vx < 2 || vx >= td - 2 || vy < 2 || vy >= td - 2) continue;
                        if (prev[v] == -1 && (comp[v] == startComp || comp[v] == _bestCompId))
                        {
                            prev[v] = u;
                            q[t++] = v;
                        }
                    }
                }
                if (!found) return null;
                var rawPts = new List<Vec2>();
                int cur = eIdx;
                while (cur != sIdx && rawPts.Count < td * 4)
                {
                    rawPts.Add(new Vec2(Mathf.Round(toW(cur % td) - originX), Mathf.Round(toW(cur / td) - originY)));
                    cur = prev[cur];
                }
                rawPts.Add(new Vec2(Mathf.Round(ax), Mathf.Round(ay)));
                rawPts.Reverse();
                var sampled = new List<Vec2> { rawPts[0] };
                for (int k = 3; k < rawPts.Count - 1; k += 3) sampled.Add(rawPts[k]);
                sampled.Add(rawPts[rawPts.Count - 1]);
                return sampled;
            }

            var newCorrs = new List<LandCorridor>();
            for (int i = 0; i < landCorridors.Count; i++)
                if (landCorridors[i].kind == "sat_sat") newCorrs.Add(landCorridors[i]);
            for (int i = 0; i < satSpots.Count; i++)
            {
                var p = FindPath(startPt.x, startPt.y, satSpots[i].x, satSpots[i].y);
                if (p != null && p.Count >= 2)
                    newCorrs.Add(new LandCorridor { kind = "main_sat", pts = p });
            }
            landCorridors = newCorrs;
        }

        void BakePixels()
        {
            int d = dim;
            if (_bakedTex == null || _bakedTex.width != d || _bakedTex.height != d)
            {
                if (_bakedTex != null) UnityEngine.Object.Destroy(_bakedTex);
                _bakedTex = new Texture2D(d, d, TextureFormat.RGBA32, false)
                {
                    wrapMode = TextureWrapMode.Clamp,
                    filterMode = FilterMode.Bilinear,
                    name = "TensorRoadsBayTerrainTex",
                };
            }

            var pixels = new Color32[d * d];
            for (int gy = 0; gy < d; gy++)
            {
                // Unity Texture2D y=0 为底边，对应 Canvas gy = dim - 1（最大 wy）
                int texRow = (d - 1 - gy) * d;
                int srcRow = gy * d;
                for (int gx = 0; gx < d; gx++)
                {
                    int idx = srcRow + gx;
                    byte wm = waterMask[idx];
                    float h = heightMap[idx];
                    bool isCoast = wm >= 1 && (
                        (gx > 0 && waterMask[idx - 1] == 0) ||
                        (gx < d - 1 && waterMask[idx + 1] == 0) ||
                        (gy > 0 && waterMask[idx - d] == 0) ||
                        (gy < d - 1 && waterMask[idx + d] == 0)
                    );
                    byte r, g, b;
                    if (wm >= 1)
                    {
                        if (isCoast) { r = 68; g = 148; b = 204; }
                        else { r = 112; g = 186; b = 232; }
                    }
                    else
                    {
                        float hR = heightMap[srcRow + Mathf.Min(d - 1, gx + 1)];
                        float hD = heightMap[Mathf.Min(d - 1, gy + 1) * d + gx];
                        bool stepHit = (Mathf.FloorToInt(h / 0.075f) != Mathf.FloorToInt(hR / 0.075f)) ||
                                       (Mathf.FloorToInt(h / 0.075f) != Mathf.FloorToInt(hD / 0.075f));
                        SampleCSL(Mathf.Max(0f, h), out r, out g, out b);
                        if (stepHit && h > 0.16f)
                        {
                            r = (byte)Mathf.Max(0, r - 18);
                            g = (byte)Mathf.Max(0, g - 18);
                            b = (byte)Mathf.Max(0, b - 16);
                        }
                    }
                    pixels[texRow + gx] = new Color32(r, g, b, 255);
                }
            }
            _bakedTex.SetPixels32(pixels);
            _bakedTex.Apply(false, false);
            TextureVersion++;
        }

        int ToIdx(float wx, float wy)
        {
            int gx = Mathf.FloorToInt(((wx + originX + halfM) / worldSizeM) * (dim - 1));
            int gy = Mathf.FloorToInt(((wy + originY + halfM) / worldSizeM) * (dim - 1));
            if (gx < 0 || gx >= dim || gy < 0 || gy >= dim) return -1;
            return gy * dim + gx;
        }

        public bool IsRoadBlocked(float wx, float wy, float pad = 0f)
        {
            if (!active) return false;
            bool Check(float x, float y)
            {
                int idx = ToIdx(x, y);
                if (idx < 0) return false;
                return waterMask[idx] >= 1 || mountainMask[idx] == 1;
            }
            if (Check(wx, wy)) return true;
            if (pad > 12f)
            {
                return Check(wx + pad, wy) || Check(wx - pad, wy) || Check(wx, wy + pad) || Check(wx, wy - pad);
            }
            return false;
        }

        public HighwayTerrainCost GetHighwayTerrainCost(float wx, float wy)
        {
            if (!active) return new HighwayTerrainCost { blocked = false, cost = 0f, elevHint = null };
            int idx = ToIdx(wx, wy);
            if (idx < 0) return new HighwayTerrainCost { blocked = false, cost = 0f, elevHint = null };
            if (mountainMask[idx] == 1)
            {
                float depthMul = Mathf.Min(1.4f, 0.95f + Mathf.Max(0f, heightMap[idx] - 0.18f) * 1.1f);
                return new HighwayTerrainCost
                {
                    blocked = false,
                    cost = Mathf.Round(4.8f * depthMul * 100f) / 100f,
                    elevHint = "tunnel",
                };
            }
            if (waterMask[idx] >= 1)
            {
                if (heightMap[idx] < -0.20f)
                    return new HighwayTerrainCost { blocked = true, cost = 9999f, elevHint = null };
                return new HighwayTerrainCost { blocked = false, cost = 6.5f, elevHint = "elevated" };
            }
            return new HighwayTerrainCost { blocked = false, cost = 0f, elevHint = null };
        }

        public TerrainManager.BoundaryTensorSample SampleBoundaryTensor(float wx, float wy)
        {
            if (!active) return default;
            var tt = SampleTerrainTensor(wx, wy);
            if (!tt.valid) return default;
            return new TerrainManager.BoundaryTensorSample
            {
                valid = true,
                weight = tt.totalWeight,
                tx = tt.tx,
                ty = tt.ty,
                kind = "bay",
            };
        }
    }
}
