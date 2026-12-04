using System.Collections.Generic;
using UnityEngine;
using TensorRoads.Core;

namespace TensorRoads.UnityView
{
    /// <summary>
    /// 高性能 2D 矢量图元合批网格构建器（映射到 Unity XZ 平面：wx -> X, wy -> -Z, layer -> Y）。
    /// 使用单 UInt32 动态网格按画家顺序提交全部填充多边形、圆/椭圆、实线/虚线折线与道路描边，单 DrawCall 渲染。
    /// </summary>
    public sealed class TensorCanvasMesh
    {
        readonly List<Vector3> _verts;
        readonly List<Color32> _colors;
        readonly List<int> _tris;

        // v9.12 持久化零 GC 临时缓冲（彻底消灭 AddStrokeRect / AddStrokeCircle / AddFilledPoly / AddStrokePoly 的每帧堆分配！）
        readonly Vec2[] _rectScratch = new Vec2[5];
        readonly List<Vec2> _polyScratch = new List<Vec2>(64);
        readonly List<int> _earScratch = new List<int>(64);

        float _y = 0.2f;

        public TensorCanvasMesh(int initialVertCap = 16384)
        {
            _verts = new List<Vector3>(initialVertCap);
            _colors = new List<Color32>(initialVertCap);
            _tris = new List<int>(initialVertCap * 3 / 2);
        }

        public int VertexCount => _verts.Count;
        public int TriangleCount => _tris.Count / 3;

        public void Clear()
        {
            _verts.Clear();
            _colors.Clear();
            _tris.Clear();
        }

        public void SetLayerY(float y) => _y = y;

        public void ApplyTo(Mesh mesh)
        {
            mesh.Clear();
            if (_verts.Count == 0) return;
            mesh.SetVertices(_verts);
            mesh.SetColors(_colors);
            mesh.SetTriangles(_tris, 0);
            mesh.RecalculateBounds();
        }

        public static Color32 Hex(string hex, byte alpha = 255)
        {
            if (string.IsNullOrEmpty(hex)) return new Color32(255, 255, 255, alpha);
            if (hex[0] == '#') hex = hex.Substring(1);
            if (hex.Length == 6)
            {
                byte r = byte.Parse(hex.Substring(0, 2), System.Globalization.NumberStyles.HexNumber);
                byte g = byte.Parse(hex.Substring(2, 2), System.Globalization.NumberStyles.HexNumber);
                byte b = byte.Parse(hex.Substring(4, 2), System.Globalization.NumberStyles.HexNumber);
                return new Color32(r, g, b, alpha);
            }
            return new Color32(255, 255, 255, alpha);
        }

        public static Color32 WithAlpha(Color32 c, float alphaMul)
        {
            return new Color32(c.r, c.g, c.b, (byte)Mathf.Clamp(Mathf.RoundToInt(c.a * alphaMul), 0, 255));
        }

        public static Color32 Rgba(byte r, byte g, byte b, float a01)
        {
            return new Color32(r, g, b, (byte)Mathf.Clamp(Mathf.RoundToInt(a01 * 255f), 0, 255));
        }

        void AddTri(float ax, float ay, float bx, float by, float cx, float cy, Color32 col)
        {
            int idx = _verts.Count;
            _verts.Add(new Vector3(ax, _y, -ay));
            _verts.Add(new Vector3(bx, _y, -by));
            _verts.Add(new Vector3(cx, _y, -cy));
            _colors.Add(col);
            _colors.Add(col);
            _colors.Add(col);
            _tris.Add(idx);
            _tris.Add(idx + 1);
            _tris.Add(idx + 2);
        }

        public void AddFillRect(float minX, float minY, float maxX, float maxY, Color32 col)
        {
            int idx = _verts.Count;
            _verts.Add(new Vector3(minX, _y, -minY));
            _verts.Add(new Vector3(maxX, _y, -minY));
            _verts.Add(new Vector3(maxX, _y, -maxY));
            _verts.Add(new Vector3(minX, _y, -maxY));
            _colors.Add(col); _colors.Add(col); _colors.Add(col); _colors.Add(col);
            _tris.Add(idx); _tris.Add(idx + 1); _tris.Add(idx + 2);
            _tris.Add(idx); _tris.Add(idx + 2); _tris.Add(idx + 3);
        }

        public void AddStrokeRect(float minX, float minY, float maxX, float maxY, float width, Color32 col, float dash = 0f, float gap = 0f)
        {
            _rectScratch[0] = new Vec2(minX, minY);
            _rectScratch[1] = new Vec2(maxX, minY);
            _rectScratch[2] = new Vec2(maxX, maxY);
            _rectScratch[3] = new Vec2(minX, maxY);
            _rectScratch[4] = new Vec2(minX, minY);
            if (dash > 0f && gap > 0f) AddDashedPolyline(_rectScratch, width, dash, gap, col);
            else AddPolyline(_rectScratch, width, col, false);
        }

        public void AddSegment(float ax, float ay, float bx, float by, float width, Color32 col, bool roundCaps = false)
        {
            float dx = bx - ax, dy = by - ay;
            float len = Mathf.Sqrt(dx * dx + dy * dy);
            if (len < 1e-4f) return;
            float hw = width * 0.5f;
            float nx = (-dy / len) * hw;
            float ny = (dx / len) * hw;

            int idx = _verts.Count;
            _verts.Add(new Vector3(ax + nx, _y, -(ay + ny)));
            _verts.Add(new Vector3(ax - nx, _y, -(ay - ny)));
            _verts.Add(new Vector3(bx - nx, _y, -(by - ny)));
            _verts.Add(new Vector3(bx + nx, _y, -(by + ny)));
            _colors.Add(col); _colors.Add(col); _colors.Add(col); _colors.Add(col);
            _tris.Add(idx); _tris.Add(idx + 1); _tris.Add(idx + 2);
            _tris.Add(idx); _tris.Add(idx + 2); _tris.Add(idx + 3);

            if (roundCaps)
            {
                AddFilledCircle(ax, ay, hw, col, 6);
                AddFilledCircle(bx, by, hw, col, 6);
            }
        }

        public void AddPolyline(IList<Vec2> pts, float width, Color32 col, bool roundJoins = true)
        {
            if (pts == null || pts.Count < 2) return;
            float hw = width * 0.5f;
            int n = pts.Count;
            for (int i = 0; i < n - 1; i++)
            {
                AddSegment(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, width, col, false);
            }
            if (roundJoins)
            {
                for (int i = 0; i < n; i++)
                    AddFilledCircle(pts[i].x, pts[i].y, hw, col, 6);
            }
        }

        public void AddPolyline(IList<RoadPoint> pts, int startIdx, int endIdxInclusive, float width, Color32 col, bool roundJoins = true, float offsetX = 0f, float offsetY = 0f)
        {
            if (pts == null || endIdxInclusive - startIdx < 1) return;
            float hw = width * 0.5f;
            for (int i = startIdx; i < endIdxInclusive; i++)
            {
                AddSegment(pts[i].x + offsetX, pts[i].y + offsetY, pts[i + 1].x + offsetX, pts[i + 1].y + offsetY, width, col, false);
            }
            if (roundJoins)
            {
                for (int i = startIdx; i <= endIdxInclusive; i++)
                    AddFilledCircle(pts[i].x + offsetX, pts[i].y + offsetY, hw, col, 6);
            }
        }

        public void AddDashedSegment(float ax, float ay, float bx, float by, float width, float dashLen, float gapLen, Color32 col)
        {
            float dx = bx - ax, dy = by - ay;
            float len = Mathf.Sqrt(dx * dx + dy * dy);
            if (len < 1e-4f) return;
            float ux = dx / len, uy = dy / len;
            float pos = 0f;
            float period = Mathf.Max(0.1f, dashLen + gapLen);
            while (pos < len)
            {
                float dEnd = Mathf.Min(len, pos + dashLen);
                if (dEnd - pos > 0.05f)
                    AddSegment(ax + ux * pos, ay + uy * pos, ax + ux * dEnd, ay + uy * dEnd, width, col, false);
                pos += period;
            }
        }

        public void AddDashedPolyline(IList<Vec2> pts, float width, float dashLen, float gapLen, Color32 col)
        {
            if (pts == null || pts.Count < 2) return;
            float phase = 0f;
            float period = Mathf.Max(0.1f, dashLen + gapLen);
            for (int i = 0; i < pts.Count - 1; i++)
            {
                float ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
                float dx = bx - ax, dy = by - ay;
                float len = Mathf.Sqrt(dx * dx + dy * dy);
                if (len < 1e-4f) continue;
                float ux = dx / len, uy = dy / len;
                float cursor = 0f;
                while (cursor < len)
                {
                    if (phase < dashLen)
                    {
                        float remainDash = dashLen - phase;
                        float step = Mathf.Min(remainDash, len - cursor);
                        AddSegment(ax + ux * cursor, ay + uy * cursor, ax + ux * (cursor + step), ay + uy * (cursor + step), width, col, false);
                        cursor += step;
                        phase += step;
                    }
                    else
                    {
                        float remainGap = period - phase;
                        float step = Mathf.Min(remainGap, len - cursor);
                        cursor += step;
                        phase += step;
                    }
                    if (phase >= period - 1e-4f) phase = 0f;
                }
            }
        }

        public void AddDashedPolyline(IList<RoadPoint> pts, int startIdx, int endIdxInclusive, float width, float dashLen, float gapLen, Color32 col)
        {
            if (pts == null || endIdxInclusive - startIdx < 1) return;
            float phase = 0f;
            float period = Mathf.Max(0.1f, dashLen + gapLen);
            for (int i = startIdx; i < endIdxInclusive; i++)
            {
                float ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
                float dx = bx - ax, dy = by - ay;
                float len = Mathf.Sqrt(dx * dx + dy * dy);
                if (len < 1e-4f) continue;
                float ux = dx / len, uy = dy / len;
                float cursor = 0f;
                while (cursor < len)
                {
                    if (phase < dashLen)
                    {
                        float remainDash = dashLen - phase;
                        float step = Mathf.Min(remainDash, len - cursor);
                        AddSegment(ax + ux * cursor, ay + uy * cursor, ax + ux * (cursor + step), ay + uy * (cursor + step), width, col, false);
                        cursor += step;
                        phase += step;
                    }
                    else
                    {
                        float remainGap = period - phase;
                        float step = Mathf.Min(remainGap, len - cursor);
                        cursor += step;
                        phase += step;
                    }
                    if (phase >= period - 1e-4f) phase = 0f;
                }
            }
        }

        public void AddFilledCircle(float cx, float cy, float radius, Color32 col, int segments = 16)
        {
            if (radius <= 0f) return;
            int centerIdx = _verts.Count;
            _verts.Add(new Vector3(cx, _y, -cy));
            _colors.Add(col);
            for (int i = 0; i < segments; i++)
            {
                float a = ((float)i / segments) * Mathf.PI * 2f;
                _verts.Add(new Vector3(cx + Mathf.Cos(a) * radius, _y, -(cy + Mathf.Sin(a) * radius)));
                _colors.Add(col);
            }
            for (int i = 0; i < segments; i++)
            {
                _tris.Add(centerIdx);
                _tris.Add(centerIdx + 1 + i);
                _tris.Add(centerIdx + 1 + ((i + 1) % segments));
            }
        }

        public void AddFilledEllipse(float cx, float cy, float rx, float ry, float rot, Color32 col, int segments = 16)
        {
            if (rx <= 0f || ry <= 0f) return;
            float cr = Mathf.Cos(rot), sr = Mathf.Sin(rot);
            int centerIdx = _verts.Count;
            _verts.Add(new Vector3(cx, _y, -cy));
            _colors.Add(col);
            for (int i = 0; i < segments; i++)
            {
                float a = ((float)i / segments) * Mathf.PI * 2f;
                float lx = Mathf.Cos(a) * rx, ly = Mathf.Sin(a) * ry;
                float wx = cx + lx * cr - ly * sr;
                float wy = cy + lx * sr + ly * cr;
                _verts.Add(new Vector3(wx, _y, -wy));
                _colors.Add(col);
            }
            for (int i = 0; i < segments; i++)
            {
                _tris.Add(centerIdx);
                _tris.Add(centerIdx + 1 + i);
                _tris.Add(centerIdx + 1 + ((i + 1) % segments));
            }
        }

        public void AddStrokeCircle(float cx, float cy, float radius, float width, Color32 col, int segments = 32, float dash = 0f, float gap = 0f)
        {
            _polyScratch.Clear();
            for (int i = 0; i <= segments; i++)
            {
                float a = ((float)i / segments) * Mathf.PI * 2f;
                _polyScratch.Add(new Vec2(cx + Mathf.Cos(a) * radius, cy + Mathf.Sin(a) * radius));
            }
            if (dash > 0f && gap > 0f) AddDashedPolyline(_polyScratch, width, dash, gap, col);
            else AddPolyline(_polyScratch, width, col, false);
        }

        /// <summary>支持凸多边形与简单凹多边形（耳切法 Ear-Clipping，退化时回退质心扇形）。</summary>
        public void AddFilledPoly(IList<Vec2> poly, Color32 col)
        {
            if (poly == null || poly.Count < 3) return;
            int n = poly.Count;
            if (n == 3)
            {
                AddTri(poly[0].x, poly[0].y, poly[1].x, poly[1].y, poly[2].x, poly[2].y, col);
                return;
            }

            // 计算有符号面积确保逆时针方向
            float signedArea = 0f;
            for (int i = 0; i < n; i++)
            {
                Vec2 p = poly[i], q = poly[(i + 1) % n];
                signedArea += p.x * q.y - q.x * p.y;
            }
            var indices = _earScratch;
            indices.Clear();
            if (signedArea >= 0f)
                for (int i = 0; i < n; i++) indices.Add(i);
            else
                for (int i = n - 1; i >= 0; i--) indices.Add(i);

            int baseVert = _verts.Count;
            for (int i = 0; i < n; i++)
            {
                _verts.Add(new Vector3(poly[i].x, _y, -poly[i].y));
                _colors.Add(col);
            }

            int guard = n * n + 16;
            while (indices.Count > 3 && guard-- > 0)
            {
                bool clipped = false;
                int m = indices.Count;
                for (int i = 0; i < m; i++)
                {
                    int iPrev = indices[(i + m - 1) % m];
                    int iCurr = indices[i];
                    int iNext = indices[(i + 1) % m];
                    Vec2 a = poly[iPrev], b = poly[iCurr], c = poly[iNext];
                    float cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
                    if (cross <= 1e-6f) continue;

                    bool anyInside = false;
                    for (int j = 0; j < m; j++)
                    {
                        int idx = indices[j];
                        if (idx == iPrev || idx == iCurr || idx == iNext) continue;
                        if (PointInTri(poly[idx], a, b, c)) { anyInside = true; break; }
                    }
                    if (!anyInside)
                    {
                        _tris.Add(baseVert + iPrev);
                        _tris.Add(baseVert + iCurr);
                        _tris.Add(baseVert + iNext);
                        indices.RemoveAt(i);
                        clipped = true;
                        break;
                    }
                }
                if (!clipped) break;
            }

            if (indices.Count == 3)
            {
                _tris.Add(baseVert + indices[0]);
                _tris.Add(baseVert + indices[1]);
                _tris.Add(baseVert + indices[2]);
            }
            else if (indices.Count > 3)
            {
                // 退化兜底：剩余顶点质心扇形
                float cx = 0f, cy = 0f;
                for (int i = 0; i < indices.Count; i++) { cx += poly[indices[i]].x; cy += poly[indices[i]].y; }
                cx /= indices.Count; cy /= indices.Count;
                int cIdx = _verts.Count;
                _verts.Add(new Vector3(cx, _y, -cy));
                _colors.Add(col);
                for (int i = 0; i < indices.Count; i++)
                {
                    _tris.Add(cIdx);
                    _tris.Add(baseVert + indices[i]);
                    _tris.Add(baseVert + indices[(i + 1) % indices.Count]);
                }
            }
        }

        static bool PointInTri(Vec2 p, Vec2 a, Vec2 b, Vec2 c)
        {
            float c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
            float c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
            float c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
            return c1 >= 0f && c2 >= 0f && c3 >= 0f;
        }

        public void AddStrokePoly(IList<Vec2> poly, bool closed, float width, Color32 col, float dash = 0f, float gap = 0f)
        {
            if (poly == null || poly.Count < 2) return;
            _polyScratch.Clear();
            for (int i = 0; i < poly.Count; i++) _polyScratch.Add(poly[i]);
            if (closed && poly.Count >= 3) _polyScratch.Add(poly[0]);
            if (dash > 0f && gap > 0f) AddDashedPolyline(_polyScratch, width, dash, gap, col);
            else AddPolyline(_polyScratch, width, col, false);
        }
    }
}
