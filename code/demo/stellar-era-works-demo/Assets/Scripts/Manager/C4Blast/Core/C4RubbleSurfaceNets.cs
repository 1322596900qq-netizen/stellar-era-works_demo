using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.Core
{
    /// <summary>
    /// 局部 3D 闭合实心散料堆 Surface Nets 提取器（无裂痕/无破洞版）。
    /// 关键修复：
    /// 1. 底部实心嵌入深度 BottomEmbed = 1.35m（大于 2 倍 StepY），彻底消除薄层被离散网格漏采导致的破洞与裂痕；
    /// 2. 去掉硬截断阈值，使用连续有符号距离场（无土区平滑下沉至地表下 -0.22m），外缘自然埋入地形收口。
    /// </summary>
    public sealed class C4RubbleSurfaceNets
    {
        static readonly int[,] CubeEdges =
        {
            {0,1},{2,3},{4,5},{6,7},
            {0,2},{1,3},{4,6},{5,7},
            {0,4},{1,5},{2,6},{3,7}
        };
        static readonly int[,] CornerOff =
        {
            {0,0,0},{1,0,0},{0,1,0},{1,1,0},
            {0,0,1},{1,0,1},{0,1,1},{1,1,1}
        };

        readonly List<Vector3> _positions = new List<Vector3>(16384);
        readonly List<Vector3> _normals = new List<Vector3>(16384);
        readonly List<int> _indices = new List<int>(32768);
        readonly float[] _vals = new float[8];
        readonly float[] _smoothH = new float[C4Config.VN * C4Config.VN];

        float[] _rho = new float[0];
        int[] _cellVert = new int[0];

        public readonly List<Vector3> SurfaceSamplePoints = new List<Vector3>(64);

        const float StepY = 0.55f;
        const float BottomEmbed = 1.35f; // > 2 * StepY，彻底杜绝薄层漏采产生裂痕
        const float MinVisibleH = 0.03f;

        public void Build(C4Terrain terr, Mesh mesh)
        {
            SurfaceSamplePoints.Clear();
            if (mesh == null || terr == null) return;

            int minX = C4Config.VN, maxX = -1;
            int minZ = C4Config.VN, maxZ = -1;
            float minY = float.MaxValue, maxY = float.MinValue;

            bool hasAny = false;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int i = C4Config.VIdx(x, z);
                    float hs = terr.RubbleH[i] * 4f;
                    hs += (terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), z)] + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), z)]
                         + terr.RubbleH[C4Config.VIdx(x, Mathf.Max(0, z - 1))] + terr.RubbleH[C4Config.VIdx(x, Mathf.Min(C4Config.GridN, z + 1))]) * 2f;
                    hs += terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), Mathf.Max(0, z - 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), Mathf.Max(0, z - 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), Mathf.Min(C4Config.GridN, z + 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), Mathf.Min(C4Config.GridN, z + 1))];
                    float h = hs / 16f;
                    _smoothH[i] = h;

                    if (h >= MinVisibleH)
                    {
                        hasAny = true;
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (z < minZ) minZ = z;
                        if (z > maxZ) maxZ = z;
                        float fl = terr.EffFloor[i];
                        if (fl - BottomEmbed < minY) minY = fl - BottomEmbed;
                        if (fl + h > maxY) maxY = fl + h;
                    }
                }
            }

            if (!hasAny)
            {
                mesh.Clear();
                return;
            }

            int bx0 = Mathf.Max(0, minX - 2);
            int bx1 = Mathf.Min(C4Config.GridN, maxX + 2);
            int bz0 = Mathf.Max(0, minZ - 2);
            int bz1 = Mathf.Min(C4Config.GridN, maxZ + 2);

            int sx = bx1 - bx0 + 1;
            int sz = bz1 - bz0 + 1;
            float oy = minY - StepY * 1.5f;
            int sy = Mathf.Clamp(Mathf.CeilToInt((maxY - oy) / StepY) + 3, 6, 56);

            int total = sx * sy * sz;
            if (_rho.Length < total) _rho = new float[total];
            if (_cellVert.Length < total) _cellVert = new int[total];

            // 连续闭合 3D 密度场：无硬截断，薄处平滑压入地表下，彻底消除裂痕
            for (int lz = 0; lz < sz; lz++)
            {
                int gz = bz0 + lz;
                for (int lx = 0; lx < sx; lx++)
                {
                    int gx = bx0 + lx;
                    int gid = C4Config.VIdx(gx, gz);
                    float h = _smoothH[gid];
                    float fl = terr.EffFloor[gid];

                    if (terr.IsMountainScene && fl > C4Config.BaseY + 3.8f)
                        h = 0f;

                    if (h > 0.25f && ((gx * 7 + gz * 13) % 5 == 0) && SurfaceSamplePoints.Count < 48)
                        SurfaceSamplePoints.Add(new Vector3(C4Config.G2WX(gx), fl + h * 0.90f, C4Config.G2WZ(gz)));

                    bool isBorder = (lx == 0 || lx == sx - 1 || lz == 0 || lz == sz - 1);
                    // 连续过渡：有土时顶面在 fl + h，无土时平滑下沉到 fl - 0.22f
                    float yTop = h >= MinVisibleH ? (fl + h) : (fl - 0.22f);
                    float yBot = fl - BottomEmbed;

                    for (int ly = 0; ly < sy; ly++)
                    {
                        int idx = (lz * sy + ly) * sx + lx;
                        if (isBorder || ly == 0 || ly == sy - 1 || h < 0.005f)
                        {
                            _rho[idx] = -0.45f;
                        }
                        else
                        {
                            float wy = oy + ly * StepY;
                            _rho[idx] = Mathf.Min(yTop - wy, wy - yBot);
                        }
                    }
                }
            }

            for (int i = 0; i < total; i++) _cellVert[i] = -1;
            _positions.Clear();
            _normals.Clear();
            _indices.Clear();

            for (int z = 0; z < sz - 1; z++)
            {
                for (int y = 0; y < sy - 1; y++)
                {
                    for (int x = 0; x < sx - 1; x++)
                    {
                        _vals[0] = _rho[(z * sy + y) * sx + x];
                        _vals[1] = _rho[(z * sy + y) * sx + (x + 1)];
                        _vals[2] = _rho[(z * sy + (y + 1)) * sx + x];
                        _vals[3] = _rho[(z * sy + (y + 1)) * sx + (x + 1)];
                        _vals[4] = _rho[((z + 1) * sy + y) * sx + x];
                        _vals[5] = _rho[((z + 1) * sy + y) * sx + (x + 1)];
                        _vals[6] = _rho[((z + 1) * sy + (y + 1)) * sx + x];
                        _vals[7] = _rho[((z + 1) * sy + (y + 1)) * sx + (x + 1)];

                        int mask = 0;
                        for (int c = 0; c < 8; c++) if (_vals[c] > 0f) mask |= 1 << c;
                        if (mask == 0 || mask == 255) continue;

                        float px = 0f, py = 0f, pz = 0f;
                        int hits = 0;
                        for (int e = 0; e < 12; e++)
                        {
                            int a = CubeEdges[e, 0], b = CubeEdges[e, 1];
                            float va = _vals[a], vb = _vals[b];
                            if ((va > 0f) != (vb > 0f))
                            {
                                float t = va / (va - vb);
                                px += CornerOff[a, 0] + (CornerOff[b, 0] - CornerOff[a, 0]) * t;
                                py += CornerOff[a, 1] + (CornerOff[b, 1] - CornerOff[a, 1]) * t;
                                pz += CornerOff[a, 2] + (CornerOff[b, 2] - CornerOff[a, 2]) * t;
                                hits++;
                            }
                        }
                        if (hits == 0) continue;

                        float fx = x + px / hits;
                        float fy = y + py / hits;
                        float fz = z + pz / hits;
                        float wx = C4Config.G2WX(bx0) + fx * C4Config.Cell;
                        float wy = oy + fy * StepY;
                        float wz = C4Config.G2WZ(bz0) + fz * C4Config.Cell;

                        int cx = Mathf.Clamp(Mathf.RoundToInt(fx), 1, sx - 2);
                        int cy = Mathf.Clamp(Mathf.RoundToInt(fy), 1, sy - 2);
                        int cz = Mathf.Clamp(Mathf.RoundToInt(fz), 1, sz - 2);
                        float gx = (_rho[(cz * sy + cy) * sx + (cx + 1)] - _rho[(cz * sy + cy) * sx + (cx - 1)]) / (2f * C4Config.Cell);
                        float gy = (_rho[(cz * sy + (cy + 1)) * sx + cx] - _rho[(cz * sy + (cy - 1)) * sx + cx]) / (2f * StepY);
                        float gz = (_rho[((cz + 1) * sy + cy) * sx + cx] - _rho[((cz - 1) * sy + cy) * sx + cx]) / (2f * C4Config.Cell);
                        Vector3 n = new Vector3(-gx, -gy, -gz);
                        if (n.sqrMagnitude < 1e-6f) n = Vector3.up; else n.Normalize();

                        _cellVert[(z * sy + y) * sx + x] = _positions.Count;
                        _positions.Add(new Vector3(wx, wy, wz));
                        _normals.Add(n);
                    }
                }
            }

            for (int z = 1; z < sz - 1; z++)
            {
                for (int y = 1; y < sy - 1; y++)
                {
                    for (int x = 1; x < sx - 1; x++)
                    {
                        float r0 = _rho[(z * sy + y) * sx + x];
                        if (x < sx - 2)
                        {
                            float rx = _rho[(z * sy + y) * sx + (x + 1)];
                            if ((r0 > 0f) != (rx > 0f))
                                EmitQuad(_cellVert[((z - 1) * sy + (y - 1)) * sx + x],
                                         _cellVert[((z - 1) * sy + y) * sx + x],
                                         _cellVert[(z * sy + y) * sx + x],
                                         _cellVert[(z * sy + (y - 1)) * sx + x]);
                        }
                        if (y < sy - 2)
                        {
                            float ry = _rho[(z * sy + (y + 1)) * sx + x];
                            if ((r0 > 0f) != (ry > 0f))
                                EmitQuad(_cellVert[((z - 1) * sy + y) * sx + (x - 1)],
                                         _cellVert[(z * sy + y) * sx + (x - 1)],
                                         _cellVert[(z * sy + y) * sx + x],
                                         _cellVert[((z - 1) * sy + y) * sx + x]);
                        }
                        if (z < sz - 2)
                        {
                            float rz = _rho[((z + 1) * sy + y) * sx + x];
                            if ((r0 > 0f) != (rz > 0f))
                                EmitQuad(_cellVert[(z * sy + (y - 1)) * sx + (x - 1)],
                                         _cellVert[(z * sy + (y - 1)) * sx + x],
                                         _cellVert[(z * sy + y) * sx + x],
                                         _cellVert[(z * sy + y) * sx + (x - 1)]);
                        }
                    }
                }
            }

            mesh.Clear();
            mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(_positions);
            mesh.SetNormals(_normals);
            mesh.SetTriangles(_indices, 0, true);
            mesh.RecalculateBounds();
        }

        void EmitQuad(int c0, int c1, int c2, int c3)
        {
            if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return;
            Vector3 avgN = _normals[c0] + _normals[c1] + _normals[c2] + _normals[c3];
            Vector3 triN = Vector3.Cross(_positions[c1] - _positions[c0], _positions[c2] - _positions[c0]);
            if (triN.sqrMagnitude < 1e-8f)
                triN = Vector3.Cross(_positions[c2] - _positions[c0], _positions[c3] - _positions[c0]);
            if (Vector3.Dot(triN, avgN) >= 0f)
            {
                _indices.Add(c0); _indices.Add(c1); _indices.Add(c2);
                _indices.Add(c0); _indices.Add(c2); _indices.Add(c3);
            }
            else
            {
                _indices.Add(c0); _indices.Add(c2); _indices.Add(c1);
                _indices.Add(c0); _indices.Add(c3); _indices.Add(c2);
            }
        }
    }
}
