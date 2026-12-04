using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 core/poly_clip.js 与通用 2D 几何辅助函数（半平面裁剪、内缩、点在多边形内、线段距离与求交）。
    /// </summary>
    public static class TensorPolyClip
    {
        public struct SegDistResult
        {
            public float dist;
            public float x;
            public float y;
            public float t;
            public float angle;
        }

        public struct SegHitResult
        {
            public bool hit;
            public float x;
            public float y;
            public float t;
            public float u;
        }

        public static float PolyArea(IList<Vec2> pts)
        {
            if (pts == null || pts.Count < 3) return 0f;
            float a = 0f;
            int n = pts.Count;
            for (int i = 0; i < n; i++)
            {
                Vec2 p = pts[i], q = pts[(i + 1) % n];
                a += p.x * q.y - q.x * p.y;
            }
            return Mathf.Abs(a) * 0.5f;
        }

        public static Vec2 PolyCentroid(IList<Vec2> pts)
        {
            if (pts == null || pts.Count == 0) return new Vec2(0f, 0f);
            float sx = 0f, sy = 0f;
            for (int i = 0; i < pts.Count; i++) { sx += pts[i].x; sy += pts[i].y; }
            return new Vec2(sx / pts.Count, sy / pts.Count);
        }

        public static List<Vec2> ClipPolyByHalfPlane(IList<Vec2> poly, float ox, float oy, float nx, float ny)
        {
            var outPts = new List<Vec2>();
            if (poly == null || poly.Count < 3) return outPts;
            int n = poly.Count;
            for (int i = 0; i < n; i++)
            {
                Vec2 a = poly[i];
                Vec2 b = poly[(i + 1) % n];
                float da = (a.x - ox) * nx + (a.y - oy) * ny;
                float db = (b.x - ox) * nx + (b.y - oy) * ny;
                if (da >= 0f)
                {
                    outPts.Add(a);
                    if (db < 0f)
                    {
                        float t = da / (da - db);
                        outPts.Add(new Vec2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t));
                    }
                }
                else if (db >= 0f)
                {
                    float t = da / (da - db);
                    outPts.Add(new Vec2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t));
                }
            }
            return outPts;
        }

        public static List<Vec2> InsetConvexPoly(IList<Vec2> poly, float margin)
        {
            if (poly == null || poly.Count < 3) return new List<Vec2>();
            Vec2 c = PolyCentroid(poly);
            var cur = new List<Vec2>(poly);
            for (int i = 0; i < poly.Count; i++)
            {
                Vec2 a = poly[i], b = poly[(i + 1) % poly.Count];
                float dx = b.x - a.x, dy = b.y - a.y;
                float len = Mathf.Sqrt(dx * dx + dy * dy);
                if (len < 1e-4f) continue;
                float nx = -dy / len, ny = dx / len;
                if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0f) { nx = -nx; ny = -ny; }
                cur = ClipPolyByHalfPlane(cur, a.x + nx * margin, a.y + ny * margin, nx, ny);
                if (cur.Count < 3) return new List<Vec2>();
            }
            return cur;
        }

        public static bool PointInConvexPoly(float px, float py, IList<Vec2> poly)
        {
            if (poly == null || poly.Count < 3) return false;
            int sign = 0;
            int n = poly.Count;
            for (int i = 0; i < n; i++)
            {
                Vec2 a = poly[i], b = poly[(i + 1) % n];
                float cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
                if (Mathf.Abs(cross) < 1e-6f) continue;
                int s = cross > 0f ? 1 : -1;
                if (sign == 0) sign = s;
                else if (sign != s) return false;
            }
            return true;
        }

        public static bool PointInPoly(float px, float py, IList<Vec2> poly)
        {
            if (poly == null || poly.Count < 3) return false;
            bool inside = false;
            for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
            {
                float xi = poly[i].x, yi = poly[i].y;
                float xj = poly[j].x, yj = poly[j].y;
                float denom = yj - yi;
                if (Mathf.Abs(denom) < 1e-9f) denom = 1e-9f;
                if (((yi > py) != (yj > py)) && (px < ((xj - xi) * (py - yi)) / denom + xi))
                    inside = !inside;
            }
            return inside;
        }

        public static SegDistResult DistToSegment(float px, float py, float ax, float ay, float bx, float by)
        {
            float vx = bx - ax, vy = by - ay;
            float l2 = vx * vx + vy * vy;
            if (l2 < 1e-8f)
            {
                return new SegDistResult
                {
                    dist = Vec2.Hypot(px - ax, py - ay),
                    x = ax, y = ay, t = 0f, angle = 0f,
                };
            }
            float t = Mathf.Clamp01(((px - ax) * vx + (py - ay) * vy) / l2);
            float projX = ax + t * vx;
            float projY = ay + t * vy;
            return new SegDistResult
            {
                dist = Vec2.Hypot(px - projX, py - projY),
                x = projX, y = projY, t = t, angle = Mathf.Atan2(vy, vx),
            };
        }

        public static float DistToPolyEdges(float px, float py, IList<Vec2> verts)
        {
            if (verts == null || verts.Count < 2) return 1e9f;
            float best = 1e9f;
            int n = verts.Count;
            for (int i = 0; i < n; i++)
            {
                Vec2 a = verts[i], b = verts[(i + 1) % n];
                float d = DistToSegment(px, py, a.x, a.y, b.x, b.y).dist;
                if (d < best) best = d;
            }
            return best;
        }

        public static SegHitResult SegIntersect(float ax, float ay, float bx, float by,
            float cx, float cy, float dx, float dy, float tMin, float tMax, float uMin, float uMax)
        {
            float d1x = bx - ax, d1y = by - ay;
            float d2x = dx - cx, d2y = dy - cy;
            float denom = d1x * d2y - d1y * d2x;
            if (Mathf.Abs(denom) < 1e-6f) return default;
            float t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
            float u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
            if (t >= tMin && t <= tMax && u >= uMin && u <= uMax)
            {
                return new SegHitResult { hit = true, x = ax + t * d1x, y = ay + t * d1y, t = t, u = u };
            }
            return default;
        }
    }
}
