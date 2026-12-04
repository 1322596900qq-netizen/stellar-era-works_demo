using System;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 core/noise.js：确定性 2D 数值噪声、FBM 分形布朗运动与 Mulberry32 伪随机数生成器。
    /// </summary>
    public static class TensorNoise
    {
        public static float Hash2(int ix, int iy, int seed)
        {
            unchecked
            {
                uint h = (uint)(ix * 374761393 + iy * 668265263 + seed * 1442695041);
                h ^= h >> 13;
                h *= 1274126177u;
                h ^= h >> 16;
                return (float)(h / 4294967296.0);
            }
        }

        public static float ValueNoise2D(float x, float y, int seed = 1337)
        {
            int ix = Mathf.FloorToInt(x);
            int iy = Mathf.FloorToInt(y);
            float fx = x - ix;
            float fy = y - iy;
            float ux = fx * fx * (3f - 2f * fx);
            float uy = fy * fy * (3f - 2f * fy);
            float a = Hash2(ix, iy, seed);
            float b = Hash2(ix + 1, iy, seed);
            float c = Hash2(ix, iy + 1, seed);
            float d = Hash2(ix + 1, iy + 1, seed);
            return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
        }

        public static float Fbm2D(float x, float y, int seed = 1337, int octaves = 3)
        {
            float val = 0f;
            float amp = 0.5f;
            float freq = 1f;
            float norm = 0f;
            for (int i = 0; i < octaves; i++)
            {
                val += ValueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
                norm += amp;
                amp *= 0.5f;
                freq *= 2.02f;
            }
            return val / (norm > 0f ? norm : 1f);
        }

        public static Func<float> Mulberry32(uint seed)
        {
            uint a = seed == 0u ? 1u : seed;
            return () =>
            {
                unchecked
                {
                    a += 0x6d2b79f5u;
                    uint t = a;
                    t = (t ^ (t >> 15)) * (t | 1u);
                    t ^= t + ((t ^ (t >> 7)) * (t | 61u));
                    return (float)((t ^ (t >> 14)) / 4294967296.0);
                }
            };
        }

        public static Func<float> Mulberry32(int seed)
        {
            return Mulberry32(unchecked((uint)seed));
        }

        public static float HashSeed(float x, float y, int id)
        {
            unchecked
            {
                int rx = Mathf.RoundToInt(x);
                int ry = Mathf.RoundToInt(y);
                uint h = (uint)(rx * 374761393 + ry * 668265263 + id * 1442695041);
                h ^= h >> 13;
                h *= 1274126177u;
                h ^= h >> 16;
                return (float)(h / 4294967296.0);
            }
        }
    }
}
