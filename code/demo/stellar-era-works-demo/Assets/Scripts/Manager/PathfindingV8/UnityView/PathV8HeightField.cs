using PathfindingV8.Core;
using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// 表现层连续高度场（2.5D 视觉校准版）：
    /// 1. 收窄极端落差（缓坡 4~9m、山峰 14~21m、天堑 -8~-14m），避免 18m 顶点拉出挡屏锯齿红墙；
    /// 2. 强制压平所有建筑格及其周围 1 圈安全缓冲区，彻底杜绝「房子掉进灰坑」或底座悬空；
    /// 3. SampleWorld 与 PathV8TerrainMesh 顶点严格共用 cx * cs 坐标，零半格偏移。
    /// </summary>
    public sealed class PathV8HeightField
    {
        public enum Morph : byte { None = 0, Peak = 1, Chasm = 2 }

        public readonly float[] Height;
        public readonly Morph[] Morphs;
        readonly FlatChunkGridSpace _space;
        readonly int _gw;

        public PathV8HeightField(FlatChunkGridSpace space)
        {
            _space = space;
            _gw = space.GridW;
            Height = new float[space.NodeCount];
            Morphs = new Morph[space.NodeCount];
        }

        public float Sample(int nodeId) => Height[nodeId];

        public void TagPeak(int nodeId, float t01 = -1f)
        {
            if (IsNearBuilding(nodeId)) { TagFlat(nodeId); return; }
            Morphs[nodeId] = Morph.Peak;
            float u = t01 >= 0f ? t01 : Hash01(nodeId, 11);
            Height[nodeId] = Mathf.Lerp(14f, 21f, u);
        }

        public void TagChasm(int nodeId, float t01 = -1f)
        {
            if (IsNearBuilding(nodeId)) { TagFlat(nodeId); return; }
            Morphs[nodeId] = Morph.Chasm;
            float u = t01 >= 0f ? t01 : Hash01(nodeId, 17);
            Height[nodeId] = Mathf.Lerp(-14f, -8f, u);
        }

        public void TagSlope(int nodeId, float t01 = -1f)
        {
            if (IsNearBuilding(nodeId)) { TagFlat(nodeId); return; }
            Morphs[nodeId] = Morph.None;
            float u = t01 >= 0f ? t01 : Hash01(nodeId, 23);
            Height[nodeId] = Mathf.Lerp(4.2f, 9.0f, u);
        }

        public void TagRoad(int nodeId) { Morphs[nodeId] = Morph.None; Height[nodeId] = 0.05f; }
        public void TagFlat(int nodeId) { Morphs[nodeId] = Morph.None; Height[nodeId] = 0f; }

        public float SampleWorld(float wx, float wz)
        {
            float fx = wx / PathV8VisualScale.ChunkMeters;
            float fz = wz / PathV8VisualScale.ChunkMeters;
            int x0 = Mathf.Clamp(Mathf.FloorToInt(fx), 0, _gw - 1);
            int z0 = Mathf.Clamp(Mathf.FloorToInt(fz), 0, _gw - 1);
            int x1 = Mathf.Min(x0 + 1, _gw - 1);
            int z1 = Mathf.Min(z0 + 1, _gw - 1);
            float tx = Mathf.Clamp01(fx - x0);
            float tz = Mathf.Clamp01(fz - z0);
            float h00 = Height[_space.Idx(x0, z0)];
            float h10 = Height[_space.Idx(x1, z0)];
            float h01 = Height[_space.Idx(x0, z1)];
            float h11 = Height[_space.Idx(x1, z1)];
            return Mathf.Lerp(Mathf.Lerp(h00, h10, tx), Mathf.Lerp(h01, h11, tx), tz);
        }

        public void RebuildAll(int seed)
        {
            var rng = new Simulation.DeterministicRng(seed ^ 0x3C6EF372);
            for (int i = 0; i < _space.NodeCount; i++)
                ClassifyAndWrite(i, rng, forceMorph: Morph.None, mutateMode: false);
            Smooth(2);
            FlattenBuildingsAndRoads();
        }

        public void ApplyMutationVisual(MutationVisualMode mode, int seed, int focusCx, int focusCy, float focusRadiusChunks)
        {
            var rng = new Simulation.DeterministicRng(seed);
            int target = _space.NodeCount / 10;
            int changed = 0;
            int tries = 0;
            while (changed < target && tries < target * 40)
            {
                tries++;
                int id = rng.RangeInt(0, _space.NodeCount);
                if (IsNearBuilding(id) || _space.GetTerrain(id) == TerrainType.Road) continue;
                _space.NodeToXY(id, out int cx, out int cy);
                float dist = Mathf.Sqrt((cx - focusCx) * (cx - focusCx) + (cy - focusCy) * (cy - focusCy));
                bool inBand = dist >= focusRadiusChunks * 0.35f && dist <= focusRadiusChunks * 1.15f;
                if (rng.NextFloat() < 0.6f && !inBand) continue;

                if (mode == MutationVisualMode.Mountain)
                {
                    bool peak = rng.NextFloat() > 0.45f;
                    if (peak)
                    {
                        _space.SetTerrain(id, TerrainType.Red);
                        TagPeak(id, rng.NextFloat());
                    }
                    else
                    {
                        _space.SetTerrain(id, TerrainType.Yellow);
                        TagSlope(id, rng.NextFloat());
                    }
                    _space.BumpVersion(id);
                    changed++;
                }
                else if (mode == MutationVisualMode.Chasm)
                {
                    _space.SetTerrain(id, TerrainType.Red);
                    TagChasm(id, rng.NextFloat());
                    _space.BumpVersion(id);
                    changed++;
                }
            }
            Smooth(1);
            FlattenBuildingsAndRoads();
        }

        public void RefreshFromLogicTypes(int seed)
        {
            var rng = new Simulation.DeterministicRng(seed ^ 0x27D4EB2D);
            for (int i = 0; i < _space.NodeCount; i++)
            {
                var t = _space.GetTerrain(i);
                if (t == TerrainType.Red && Morphs[i] == Morph.None)
                    ClassifyAndWrite(i, rng, Morph.None, false);
                else if (t != TerrainType.Red)
                    WriteNonRed(i, t, rng);
            }
            FlattenBuildingsAndRoads();
        }

        void ClassifyAndWrite(int id, Simulation.DeterministicRng rng, Morph forceMorph, bool mutateMode)
        {
            if (IsNearBuilding(id))
            {
                Morphs[id] = Morph.None;
                Height[id] = _space.GetTerrain(id) == TerrainType.Road ? 0.05f : 0f;
                return;
            }

            var t = _space.GetTerrain(id);
            if (t == TerrainType.Red)
            {
                _space.NodeToXY(id, out int cx, out int cy);
                float n = Fbm(cx * 0.07f + 1.2f, cy * 0.07f + 2.7f, rng.Seed);
                float ridge = Mathf.Abs(Fbm(cx * 0.05f - 2.1f, cy * 0.05f + 0.4f, rng.Seed) - 0.5f);
                Morph m = forceMorph;
                if (m == Morph.None)
                    m = (ridge < 0.04f || n < 0.42f) ? Morph.Chasm : Morph.Peak;
                Morphs[id] = m;
                if (m == Morph.Peak)
                    Height[id] = Mathf.Lerp(14f, 21f, Mathf.Clamp01(n));
                else
                    Height[id] = Mathf.Lerp(-14f, -8f, Mathf.Clamp01(1f - n));
            }
            else
            {
                Morphs[id] = Morph.None;
                WriteNonRed(id, t, rng);
            }
        }

        void WriteNonRed(int id, TerrainType t, Simulation.DeterministicRng rng)
        {
            if (IsNearBuilding(id))
            {
                Height[id] = t == TerrainType.Road ? 0.05f : 0f;
                return;
            }
            switch (t)
            {
                case TerrainType.Yellow:
                    Height[id] = Mathf.Lerp(4.2f, 9.0f, Hash01(id, rng.Seed));
                    break;
                case TerrainType.Road:
                    Height[id] = 0.05f;
                    break;
                default:
                    Height[id] = 0f;
                    break;
            }
        }

        public void SmoothPublic(int passes = 1)
        {
            Smooth(passes);
            FlattenBuildingsAndRoads();
        }

        /// <summary>强制压平所有建筑格及其 1 格邻域，杜绝房子被邻近天堑/山峰拽进坑里。</summary>
        public void FlattenBuildingsAndRoads()
        {
            for (int i = 0; i < _space.NodeCount; i++)
            {
                if (_space.IsBuilding(i))
                {
                    _space.NodeToXY(i, out int bx, out int by);
                    for (int dy = -1; dy <= 1; dy++)
                    for (int dx = -1; dx <= 1; dx++)
                    {
                        int nx = bx + dx, ny = by + dy;
                        if (nx < 0 || nx >= _gw || ny < 0 || ny >= _gw) continue;
                        int nid = _space.Idx(nx, ny);
                        if (_space.GetTerrain(nid) == TerrainType.Road)
                            Height[nid] = 0.05f;
                        else if (_space.GetTerrain(nid) != TerrainType.Red)
                            Height[nid] = 0f;
                        else if (dx == 0 && dy == 0)
                            Height[nid] = 0f;
                    }
                }
                else if (_space.GetTerrain(i) == TerrainType.Road)
                {
                    Height[i] = 0.05f;
                }
            }
        }

        /// <summary>诊断：当前高度场的峰/堑数量与极值（排查「突变了但画面还是平的」）。</summary>
        public string DebugStats()
        {
            int peak = 0, chasm = 0;
            float maxH = 0f, minH = 0f;
            for (int i = 0; i < Height.Length; i++)
            {
                if (Morphs[i] == Morph.Peak) peak++;
                else if (Morphs[i] == Morph.Chasm) chasm++;
                if (Height[i] > maxH) maxH = Height[i];
                if (Height[i] < minH) minH = Height[i];
            }
            return string.Format("peak={0} chasm={1} maxH={2:F1} minH={3:F1}", peak, chasm, maxH, minH);
        }

        bool IsNearBuilding(int id)
        {
            if (_space.IsBuilding(id)) return true;
            _space.NodeToXY(id, out int cx, out int cy);
            for (int dy = -1; dy <= 1; dy++)
            for (int dx = -1; dx <= 1; dx++)
            {
                int nx = cx + dx, ny = cy + dy;
                if (nx < 0 || nx >= _gw || ny < 0 || ny >= _gw) continue;
                if (_space.IsBuilding(_space.Idx(nx, ny))) return true;
            }
            return false;
        }

        void Smooth(int passes)
        {
            var tmp = new float[Height.Length];
            for (int p = 0; p < passes; p++)
            {
                for (int i = 0; i < Height.Length; i++)
                {
                    _space.NodeToXY(i, out int cx, out int cy);
                    float sum = Height[i];
                    int cnt = 1;
                    Acc(cx - 1, cy); Acc(cx + 1, cy); Acc(cx, cy - 1); Acc(cx, cy + 1);
                    if (Morphs[i] != Morph.None)
                        tmp[i] = Mathf.Lerp(Height[i], sum / cnt, 0.25f);
                    else
                        tmp[i] = sum / cnt;
                    void Acc(int x, int y)
                    {
                        if (x < 0 || x >= _gw || y < 0 || y >= _gw) return;
                        sum += Height[_space.Idx(x, y)];
                        cnt++;
                    }
                }
                System.Array.Copy(tmp, Height, Height.Length);
            }
        }

        static float Hash01(int id, int seed)
        {
            uint n = (uint)(id * 747796405 + seed * 2891336453);
            n = (n ^ (n >> 13)) * 1274126177u;
            return (n & 0xFFFFFF) / 16777216f;
        }

        static float Fbm(float x, float y, int seed)
        {
            float Hash(int ix, int iy)
            {
                uint n = (uint)(ix * 374761393 + iy * 668265263 + seed * 1274126177);
                n = (n ^ (n >> 13)) * 1274126177u;
                return (n & 0xFFFFFF) / 16777216f;
            }
            float Noise(float px, float py)
            {
                int ix = Mathf.FloorToInt(px), iy = Mathf.FloorToInt(py);
                float fx = px - ix, fy = py - iy;
                float ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
                float a = Hash(ix, iy), b = Hash(ix + 1, iy), c = Hash(ix, iy + 1), d = Hash(ix + 1, iy + 1);
                return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
            }
            return 0.55f * Noise(x, y) + 0.3f * Noise(x * 2.1f, y * 2.1f) + 0.15f * Noise(x * 4.3f, y * 4.3f);
        }
    }

    public enum MutationVisualMode { Mountain, Chasm }
}
