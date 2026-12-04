using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.Core
{
    /// <summary>
    /// Surface Nets 3D 平滑等值面提取器（零方块、零贴图）。
    /// 移植自 v8.3 已审核通过的 V83SurfaceNets；额外做三角形绕序自检以适配 Unity 左手系。
    /// </summary>
    public sealed class C4SurfaceNets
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

        readonly int[] _cellVertIdx = new int[C4Config.SX * C4Config.SY * C4Config.SZ];
        readonly List<Vector3> _positions = new List<Vector3>(65536);
        readonly List<Vector3> _normals = new List<Vector3>(65536);
        readonly List<int> _indices = new List<int>(131072);
        readonly List<Vector2> _uvs = new List<Vector2>(65536);
        readonly float[] _vals = new float[8];

        public int LastVertexCount { get; private set; }
        public int LastTriangleCount { get; private set; }

        float SampleRhoTrilinear(float wx, float wy, float wz, float[] rho)
        {
            float fx = Mathf.Clamp((wx - C4Config.SdfOx) / C4Config.SdfStep, 0f, C4Config.SX - 1.001f);
            float fy = Mathf.Clamp((wy - C4Config.SdfOy) / C4Config.SdfStep, 0f, C4Config.SY - 1.001f);
            float fz = Mathf.Clamp((wz - C4Config.SdfOz) / C4Config.SdfStep, 0f, C4Config.SZ - 1.001f);
            int x0 = (int)fx, y0 = (int)fy, z0 = (int)fz;
            int x1 = Mathf.Min(C4Config.SX - 1, x0 + 1), y1 = Mathf.Min(C4Config.SY - 1, y0 + 1), z1 = Mathf.Min(C4Config.SZ - 1, z0 + 1);
            float tx = fx - x0, ty = fy - y0, tz = fz - z0;
            float c000 = rho[C4Config.SIdx(x0, y0, z0)], c100 = rho[C4Config.SIdx(x1, y0, z0)];
            float c010 = rho[C4Config.SIdx(x0, y1, z0)], c110 = rho[C4Config.SIdx(x1, y1, z0)];
            float c001 = rho[C4Config.SIdx(x0, y0, z1)], c101 = rho[C4Config.SIdx(x1, y0, z1)];
            float c011 = rho[C4Config.SIdx(x0, y1, z1)], c111 = rho[C4Config.SIdx(x1, y1, z1)];
            float c00 = Mathf.Lerp(c000, c100, tx), c10 = Mathf.Lerp(c010, c110, tx);
            float c01 = Mathf.Lerp(c001, c101, tx), c11 = Mathf.Lerp(c011, c111, tx);
            float c0 = Mathf.Lerp(c00, c10, ty), c1 = Mathf.Lerp(c01, c11, ty);
            return Mathf.Lerp(c0, c1, tz);
        }

        Vector3 SampleGradNormal(float wx, float wy, float wz, float[] rho)
        {
            const float e = 1.0f;
            float gx = SampleRhoTrilinear(wx + e, wy, wz, rho) - SampleRhoTrilinear(wx - e, wy, wz, rho);
            float gy = SampleRhoTrilinear(wx, wy + e, wz, rho) - SampleRhoTrilinear(wx, wy - e, wz, rho);
            float gz = SampleRhoTrilinear(wx, wy, wz + e, rho) - SampleRhoTrilinear(wx, wy, wz - e, rho);
            float len = Mathf.Sqrt(gx * gx + gy * gy + gz * gz);
            if (len < 1e-6f) len = 1f;
            return new Vector3(-gx / len, -gy / len, -gz / len);
        }

        public void Build(float[] rho, Mesh mesh)
        {
            for (int i = 0; i < _cellVertIdx.Length; i++) _cellVertIdx[i] = -1;
            _positions.Clear();
            _normals.Clear();
            _indices.Clear();

            int sx = C4Config.SX, sy = C4Config.SY, sz = C4Config.SZ;

            // Pass 1：每个符号混合的 3D 单元内取 1 个平滑顶点
            for (int z = 0; z < sz - 1; z++)
            {
                for (int y = 0; y < sy - 1; y++)
                {
                    for (int x = 0; x < sx - 1; x++)
                    {
                        _vals[0] = rho[C4Config.SIdx(x, y, z)];
                        _vals[1] = rho[C4Config.SIdx(x + 1, y, z)];
                        _vals[2] = rho[C4Config.SIdx(x, y + 1, z)];
                        _vals[3] = rho[C4Config.SIdx(x + 1, y + 1, z)];
                        _vals[4] = rho[C4Config.SIdx(x, y, z + 1)];
                        _vals[5] = rho[C4Config.SIdx(x + 1, y, z + 1)];
                        _vals[6] = rho[C4Config.SIdx(x, y + 1, z + 1)];
                        _vals[7] = rho[C4Config.SIdx(x + 1, y + 1, z + 1)];

                        int mask = 0;
                        for (int c = 0; c < 8; c++) if (_vals[c] > 0f) mask |= 1 << c;
                        if (mask == 0 || mask == 255) continue;

                        float px = 0, py = 0, pz = 0;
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

                        float wx = C4Config.SdfOx + (x + px / hits) * C4Config.SdfStep;
                        float wy = C4Config.SdfOy + (y + py / hits) * C4Config.SdfStep;
                        float wz = C4Config.SdfOz + (z + pz / hits) * C4Config.SdfStep;
                        Vector3 n = SampleGradNormal(wx, wy, wz, rho);

                        _cellVertIdx[C4Config.SIdx(x, y, z)] = _positions.Count;
                        _positions.Add(new Vector3(wx, wy, wz));
                        _normals.Add(n);
                    }
                }
            }

            // Pass 2：每条变号网格棱发射四边形
            for (int z = 1; z < sz - 1; z++)
            {
                for (int y = 1; y < sy - 1; y++)
                {
                    for (int x = 1; x < sx - 1; x++)
                    {
                        float r0 = rho[C4Config.SIdx(x, y, z)];

                        if (x < sx - 2)
                        {
                            float rx = rho[C4Config.SIdx(x + 1, y, z)];
                            if ((r0 > 0f) != (rx > 0f))
                            {
                                int c0 = _cellVertIdx[C4Config.SIdx(x, y - 1, z - 1)];
                                int c1 = _cellVertIdx[C4Config.SIdx(x, y, z - 1)];
                                int c2 = _cellVertIdx[C4Config.SIdx(x, y, z)];
                                int c3 = _cellVertIdx[C4Config.SIdx(x, y - 1, z)];
                                EmitQuad(c0, c1, c2, c3, r0 > 0f);
                            }
                        }
                        if (y < sy - 2)
                        {
                            float ry = rho[C4Config.SIdx(x, y + 1, z)];
                            if ((r0 > 0f) != (ry > 0f))
                            {
                                int c0 = _cellVertIdx[C4Config.SIdx(x - 1, y, z - 1)];
                                int c1 = _cellVertIdx[C4Config.SIdx(x - 1, y, z)];
                                int c2 = _cellVertIdx[C4Config.SIdx(x, y, z)];
                                int c3 = _cellVertIdx[C4Config.SIdx(x, y, z - 1)];
                                EmitQuad(c0, c1, c2, c3, r0 > 0f);
                            }
                        }
                        if (z < sz - 2)
                        {
                            float rz = rho[C4Config.SIdx(x, y, z + 1)];
                            if ((r0 > 0f) != (rz > 0f))
                            {
                                int c0 = _cellVertIdx[C4Config.SIdx(x - 1, y - 1, z)];
                                int c1 = _cellVertIdx[C4Config.SIdx(x, y - 1, z)];
                                int c2 = _cellVertIdx[C4Config.SIdx(x, y, z)];
                                int c3 = _cellVertIdx[C4Config.SIdx(x - 1, y, z)];
                                EmitQuad(c0, c1, c2, c3, r0 > 0f);
                            }
                        }
                    }
                }
            }

            // Unity 左手系绕序自检：以整体外向性判定是否需要整体翻面
            if (_indices.Count >= 3 && NeedFlip())
            {
                for (int i = 0; i < _indices.Count; i += 3)
                {
                    int tmp = _indices[i + 1];
                    _indices[i + 1] = _indices[i + 2];
                    _indices[i + 2] = tmp;
                }
            }

            mesh.Clear();
            mesh.indexFormat = _positions.Count > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.SetVertices(_positions);
            mesh.SetNormals(_normals);
            // uv.x=1 表示「岩石裸露」：V83Terrain 着色器用 uv.x 决定草/岩混合，
            // 缺省 uv 全 0 会让山顶平面被刷成草地色（绿帽子）
            if (_uvs.Count != _positions.Count)
            {
                _uvs.Clear();
                for (int i = 0; i < _positions.Count; i++) _uvs.Add(new Vector2(1f, 0f));
            }
            mesh.SetUVs(0, _uvs);
            mesh.SetTriangles(_indices, 0, true);
            mesh.RecalculateBounds();

            LastVertexCount = _positions.Count;
            LastTriangleCount = _indices.Count / 3;
        }

        void EmitQuad(int c0, int c1, int c2, int c3, bool solidFirst)
        {
            if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return;
            if (solidFirst)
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

        bool NeedFlip()
        {
            // 以顶点平均位置为内点，统计三角形面法线与「外向」方向的一致性
            Vector3 center = Vector3.zero;
            for (int i = 0; i < _positions.Count; i++) center += _positions[i];
            center /= Mathf.Max(1, _positions.Count);

            double score = 0;
            for (int i = 0; i + 2 < _indices.Count; i += 3)
            {
                Vector3 v0 = _positions[_indices[i]];
                Vector3 v1 = _positions[_indices[i + 1]];
                Vector3 v2 = _positions[_indices[i + 2]];
                Vector3 cross = Vector3.Cross(v1 - v0, v2 - v0);
                Vector3 outward = (v0 + v1 + v2) / 3f - center;
                score += Vector3.Dot(cross, outward);
            }
            return score < 0;
        }
    }
}
