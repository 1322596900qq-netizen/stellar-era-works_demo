using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 纯 2D (x,z) 几何工具：线段相交、点在多边形内、自交/同类重叠校验、耳切三角化。
    /// 容差统一 1e-4f，1024 顶点实时拖拽先做 AABB 粗筛。
    /// </summary>
    public static class CityGeometry
    {
        public const float Eps = 1e-4f;

        public struct BBox
        {
            public float MinX, MinZ, MaxX, MaxZ;

            public static BBox Of(IList<Vector2> pts)
            {
                var b = new BBox
                {
                    MinX = float.MaxValue, MinZ = float.MaxValue,
                    MaxX = float.MinValue, MaxZ = float.MinValue
                };
                for (int i = 0; i < pts.Count; i++)
                {
                    Vector2 p = pts[i];
                    if (p.x < b.MinX) b.MinX = p.x;
                    if (p.y < b.MinZ) b.MinZ = p.y;
                    if (p.x > b.MaxX) b.MaxX = p.x;
                    if (p.y > b.MaxZ) b.MaxZ = p.y;
                }
                return b;
            }

            public bool Overlaps(BBox o, float pad)
            {
                return MinX - pad <= o.MaxX && MaxX + pad >= o.MinX &&
                       MinZ - pad <= o.MaxZ && MaxZ + pad >= o.MinZ;
            }
        }

        public static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;

        /// <summary>两条线段是否在内部真正相交（t/u 限制在 (tMin,tMax) 内，端点吸附不算横穿）。</summary>
        public static bool ProperIntersect(Vector2 a, Vector2 b, Vector2 c, Vector2 d,
            float tMin, float tMax, out float t, out float u, out Vector2 point)
        {
            t = 0f; u = 0f; point = Vector2.zero;
            Vector2 r = b - a, s = d - c;
            float denom = Cross(r, s);
            if (Mathf.Abs(denom) < 1e-7f) return false;
            Vector2 ca = c - a;
            t = Cross(ca, s) / denom;
            u = Cross(ca, r) / denom;
            if (t <= tMin || t >= tMax) return false;
            if (u <= 0.01f || u >= 0.99f) return false;
            point = a + r * t;
            return true;
        }

        /// <summary>含端点的线段相交（多边形校验用）。</summary>
        public static bool IntersectInclusive(Vector2 a, Vector2 b, Vector2 c, Vector2 d)
        {
            Vector2 r = b - a, s = d - c;
            float denom = Cross(r, s);
            if (Mathf.Abs(denom) < 1e-7f) return false;
            Vector2 ca = c - a;
            float t = Cross(ca, s) / denom;
            float u = Cross(ca, r) / denom;
            return t >= -Eps && t <= 1f + Eps && u >= -Eps && u <= 1f + Eps;
        }

        /// <summary>射线法判断点是否在多边形内。</summary>
        public static bool PointInPolygon(Vector2 p, IList<Vector2> pts)
        {
            bool inside = false;
            int n = pts.Count;
            for (int i = 0, j = n - 1; i < n; j = i++)
            {
                Vector2 pi = pts[i], pj = pts[j];
                if (((pi.y > p.y) != (pj.y > p.y)) &&
                    (p.x < (pj.x - pi.x) * (p.y - pi.y) / (pj.y - pi.y + 1e-12f) + pi.x))
                {
                    inside = !inside;
                }
            }
            return inside;
        }

        public static float SignedArea(IList<Vector2> pts)
        {
            float s = 0f;
            int n = pts.Count;
            for (int i = 0; i < n; i++)
            {
                Vector2 a = pts[i], b = pts[(i + 1) % n];
                s += a.x * b.y - b.x * a.y;
            }
            return s * 0.5f;
        }

        public static float Area(IList<Vector2> pts) => Mathf.Abs(SignedArea(pts));

        public static Vector2 Centroid(IList<Vector2> pts)
        {
            Vector2 c = Vector2.zero;
            if (pts.Count == 0) return c;
            for (int i = 0; i < pts.Count; i++) c += pts[i];
            return c / pts.Count;
        }

        public static float DistPointSegment(Vector2 p, Vector2 a, Vector2 b, out Vector2 closest)
        {
            Vector2 ab = b - a;
            float len2 = ab.sqrMagnitude;
            if (len2 < 1e-8f) { closest = a; return Vector2.Distance(p, a); }
            float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / len2);
            closest = a + ab * t;
            return Vector2.Distance(p, closest);
        }

        public static float DistPointPolygonEdges(Vector2 p, IList<Vector2> pts)
        {
            float best = float.MaxValue;
            int n = pts.Count;
            for (int i = 0; i < n; i++)
            {
                float d = DistPointSegment(p, pts[i], pts[(i + 1) % n], out _);
                if (d < best) best = d;
            }
            return best;
        }

        /// <summary>自相交检测：返回冲突边索引（两两成对），AABB 粗筛后再做精确相交。</summary>
        public static bool HasSelfIntersection(IList<Vector2> pts, List<int> badEdges)
        {
            int n = pts.Count;
            if (n < 4) return false;
            for (int i = 0; i < n; i++)
            {
                Vector2 a = pts[i], b = pts[(i + 1) % n];
                float minIx = Mathf.Min(a.x, b.x), maxIx = Mathf.Max(a.x, b.x);
                float minIz = Mathf.Min(a.y, b.y), maxIz = Mathf.Max(a.y, b.y);
                for (int j = i + 1; j < n; j++)
                {
                    if (j == i + 1 || (i == 0 && j == n - 1)) continue;
                    Vector2 c = pts[j], d = pts[(j + 1) % n];
                    if (Mathf.Max(c.x, d.x) < minIx - Eps || Mathf.Min(c.x, d.x) > maxIx + Eps) continue;
                    if (Mathf.Max(c.y, d.y) < minIz - Eps || Mathf.Min(c.y, d.y) > maxIz + Eps) continue;
                    if (IntersectInclusive(a, b, c, d))
                    {
                        if (!badEdges.Contains(i)) badEdges.Add(i);
                        if (!badEdges.Contains(j)) badEdges.Add(j);
                        return true;
                    }
                }
            }
            return false;
        }

        /// <summary>两个多边形是否允许同种区域共存（相交 / 包含都判为非法）。</summary>
        public static bool PolygonsOverlap(IList<Vector2> a, IList<Vector2> b)
        {
            if (a.Count < 3 || b.Count < 3) return false;
            BBox ba = BBox.Of(a), bb = BBox.Of(b);
            if (!ba.Overlaps(bb, 0f)) return false;

            int na = a.Count, nb = b.Count;
            for (int i = 0; i < na; i++)
            {
                Vector2 a0 = a[i], a1 = a[(i + 1) % na];
                for (int j = 0; j < nb; j++)
                {
                    Vector2 b0 = b[j], b1 = b[(j + 1) % nb];
                    if (IntersectInclusive(a0, a1, b0, b1)) return true;
                }
            }
            if (PointInPolygon(a[0], b)) return true;
            if (PointInPolygon(b[0], a)) return true;
            return false;
        }

        /// <summary>整条线段是否都落在多边形内（按采样判定，容差 margin）。</summary>
        public static bool SegmentInsidePolygon(Vector2 a, Vector2 b, IList<Vector2> pts, float margin)
        {
            if (pts.Count < 3) return false;
            if (!PointInsideWithMargin(a, pts, margin)) return false;
            if (!PointInsideWithMargin(b, pts, margin)) return false;
            float len = Vector2.Distance(a, b);
            int steps = Mathf.Clamp(Mathf.CeilToInt(len / 4f), 1, 64);
            for (int i = 1; i < steps; i++)
            {
                Vector2 p = Vector2.Lerp(a, b, i / (float)steps);
                if (!PointInsideWithMargin(p, pts, margin)) return false;
            }
            return true;
        }

        public static bool PointInsideWithMargin(Vector2 p, IList<Vector2> pts, float margin)
        {
            if (!PointInPolygon(p, pts)) return false;
            if (margin <= 0f) return true;
            return DistPointPolygonEdges(p, pts) >= margin;
        }

        static bool PointInTriangle(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
        {
            float d1 = Cross(b - a, p - a);
            float d2 = Cross(c - b, p - b);
            float d3 = Cross(a - c, p - c);
            bool neg = d1 < -Eps || d2 < -Eps || d3 < -Eps;
            bool pos = d1 > Eps || d2 > Eps || d3 > Eps;
            return !(neg && pos);
        }

        /// <summary>耳切三角化（返回顶点索引三元组，绕序朝 +Y）。</summary>
        public static List<int> Triangulate(IList<Vector2> pts)
        {
            var result = new List<int>(Mathf.Max(0, pts.Count - 2) * 3);
            int n = pts.Count;
            if (n < 3) return result;

            bool ccw = SignedArea(pts) > 0f;
            var idx = new List<int>(n);
            for (int i = 0; i < n; i++) idx.Add(ccw ? i : n - 1 - i);

            int guard = 0;
            while (idx.Count > 3 && guard++ < n * n + 16)
            {
                bool cut = false;
                int count = idx.Count;
                for (int i = 0; i < count; i++)
                {
                    int i0 = idx[(i + count - 1) % count];
                    int i1 = idx[i];
                    int i2 = idx[(i + 1) % count];
                    Vector2 a = pts[i0], b = pts[i1], c = pts[i2];
                    if (Cross(b - a, c - b) <= 1e-6f) continue;

                    bool contains = false;
                    for (int j = 0; j < count; j++)
                    {
                        int ij = idx[j];
                        if (ij == i0 || ij == i1 || ij == i2) continue;
                        if (PointInTriangle(pts[ij], a, b, c)) { contains = true; break; }
                    }
                    if (contains) continue;

                    result.Add(i0); result.Add(i1); result.Add(i2);
                    idx.RemoveAt(i);
                    cut = true;
                    break;
                }
                if (!cut) break;
            }
            if (idx.Count == 3)
            {
                result.Add(idx[0]); result.Add(idx[1]); result.Add(idx[2]);
            }
            return result;
        }

        public static float AngleDeg(Vector2 from, Vector2 to)
        {
            if (from.sqrMagnitude < 1e-8f || to.sqrMagnitude < 1e-8f) return 0f;
            return Vector2.Angle(from, to);
        }
    }
}
