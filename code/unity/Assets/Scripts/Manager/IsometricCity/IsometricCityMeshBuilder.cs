using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 通用城市几何累加器（P2 独立模块）：
/// ENU 的 (x, y) 直接映射 Unity 的 (x, z)，高度沿 Unity y。
/// 内置：急弯斜切 Bevel 路带、虚线、圆盘、Earcut 带洞多边形三角化、建筑挤出（含天井内壁与凸包坡屋顶保护）。
/// </summary>
public sealed class IsometricCityMeshBuilder
{
    readonly List<Vector3> _v = new List<Vector3>(1 << 14);
    readonly List<Vector3> _n = new List<Vector3>(1 << 14);
    readonly List<Color> _c = new List<Color>(1 << 14);
    readonly List<int> _t = new List<int>(1 << 15);
    readonly string _name;

    public bool IsEmpty => _t.Count == 0;

    public IsometricCityMeshBuilder(string name)
    {
        _name = name;
    }

    public Mesh Build()
    {
        var m = new Mesh { name = _name, indexFormat = IndexFormat.UInt32 };
        m.SetVertices(_v);
        m.SetNormals(_n);
        m.SetColors(_c);
        m.SetTriangles(_t, 0);
        m.RecalculateBounds();
        return m;
    }

    /// <summary>水平四边形（y 相同，法线朝上），自动修正绕序。</summary>
    public void AddFlatQuad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, float y, Color col)
    {
        int i0 = _v.Count;
        _v.Add(new Vector3(a.x, y, a.y));
        _v.Add(new Vector3(b.x, y, b.y));
        _v.Add(new Vector3(c.x, y, c.y));
        _v.Add(new Vector3(d.x, y, d.y));
        for (int k = 0; k < 4; k++) { _n.Add(Vector3.up); _c.Add(col); }
        float crossY = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        if (crossY <= 0f)
        {
            _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
            _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
        }
        else
        {
            _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 1);
            _t.Add(i0); _t.Add(i0 + 3); _t.Add(i0 + 2);
        }
    }

    /// <summary>平面三角形（法线朝上），自动修正绕序。</summary>
    public void AddTriUp(Vector2 a, Vector2 b, Vector2 c, float y, Color col)
    {
        int i0 = _v.Count;
        _v.Add(new Vector3(a.x, y, a.y));
        _v.Add(new Vector3(b.x, y, b.y));
        _v.Add(new Vector3(c.x, y, c.y));
        for (int k = 0; k < 3; k++) { _n.Add(Vector3.up); _c.Add(col); }
        float crossY = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        if (crossY <= 0f) { _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2); }
        else { _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 1); }
    }

    /// <summary>
    /// 一层平带（可带侧向偏移）：步道、墨线、人行道、沥青、铁轨、边线。
    /// 缓弯走平滑斜接（miter），急弯（法线点积 &lt; 0.35）断开并做斜切桥接，消除尖刺毛刺。
    /// </summary>
    public void AddRibbon(List<Vector2> pts, float hw, Color col, float y, bool round, float offset = 0f)
    {
        if (pts == null || pts.Count < 2 || hw <= 0f) return;

        var clean = new List<Vector2>(pts.Count);
        clean.Add(pts[0]);
        for (int i = 1; i < pts.Count; i++)
        {
            if ((pts[i] - clean[clean.Count - 1]).sqrMagnitude > 1e-6f)
                clean.Add(pts[i]);
        }
        int n = clean.Count;
        if (n < 2) return;

        int segCount = n - 1;
        var segN = new Vector2[segCount];
        for (int i = 0; i < segCount; i++)
        {
            Vector2 d = (clean[i + 1] - clean[i]).normalized;
            segN[i] = new Vector2(-d.y, d.x);
        }

        const float miterCosLimit = 0.35f;
        var isSharp = new bool[n];
        var miterVec = new Vector2[n];
        miterVec[0] = segN[0];
        miterVec[n - 1] = segN[segCount - 1];
        for (int i = 1; i < n - 1; i++)
        {
            float dot = Vector2.Dot(segN[i - 1], segN[i]);
            if (dot < miterCosLimit)
            {
                isSharp[i] = true;
            }
            else
            {
                Vector2 m = (segN[i - 1] + segN[i]).normalized;
                float scale = 1f / Mathf.Max(0.5f, Vector2.Dot(m, segN[i - 1]));
                miterVec[i] = m * scale;
            }
        }

        float leftDist = offset + hw;
        float rightDist = offset - hw;
        Vector2 prevEndL = Vector2.zero, prevEndR = Vector2.zero;

        for (int i = 0; i < segCount; i++)
        {
            Vector2 n0 = isSharp[i] ? segN[i] : miterVec[i];
            Vector2 n1 = isSharp[i + 1] ? segN[i] : miterVec[i + 1];

            Vector2 aL = clean[i] + n0 * leftDist;
            Vector2 aR = clean[i] + n0 * rightDist;
            Vector2 bL = clean[i + 1] + n1 * leftDist;
            Vector2 bR = clean[i + 1] + n1 * rightDist;

            if (i > 0 && isSharp[i])
            {
                AddTriUp(prevEndL, prevEndR, aL, y, col);
                AddTriUp(prevEndR, aR, aL, y, col);
            }

            AddFlatQuad(aL, aR, bR, bL, y, col);
            prevEndL = bL;
            prevEndR = bR;
        }

        if (round)
        {
            AddDisc(clean[0] + segN[0] * offset, hw, 8, y, col);
            AddDisc(clean[n - 1] + segN[segCount - 1] * offset, hw, 8, y, col);
        }
    }

    /// <summary>虚线：沿折线按「实/空」米数循环。</summary>
    public void AddDashedLine(List<Vector2> pts, float offset, float width, float on, float offLen, float y)
    {
        if (pts == null || pts.Count < 2) return;
        bool solid = true;
        float left = on;
        for (int i = 1; i < pts.Count; i++)
        {
            Vector2 a = pts[i - 1], b = pts[i];
            Vector2 dir = b - a;
            float len = dir.magnitude;
            if (len < 1e-4f) continue;
            dir /= len;
            Vector2 normal = new Vector2(-dir.y, dir.x);
            float t = 0f;
            while (t < len - 1e-4f)
            {
                float step = Mathf.Min(left, len - t);
                if (solid && step > 0.05f)
                {
                    Vector2 p0 = a + dir * t + normal * (offset - width * 0.5f);
                    Vector2 p1 = a + dir * t + normal * (offset + width * 0.5f);
                    Vector2 p2 = a + dir * (t + step) + normal * (offset + width * 0.5f);
                    Vector2 p3 = a + dir * (t + step) + normal * (offset - width * 0.5f);
                    AddFlatQuad(p0, p1, p2, p3, y, Color.white);
                }
                t += step;
                left -= step;
                if (left <= 1e-4f) { solid = !solid; left = solid ? on : offLen; }
            }
        }
    }

    /// <summary>圆盘（独立顶点，无顶点色串色）。</summary>
    public void AddDisc(Vector2 center, float r, int seg, float y, Color col)
    {
        if (r <= 0f || seg < 3) return;
        for (int i = 0; i < seg; i++)
        {
            float a0 = i / (float)seg * Mathf.PI * 2f;
            float a1 = (i + 1) / (float)seg * Mathf.PI * 2f;
            Vector2 p0 = center + new Vector2(Mathf.Cos(a0), Mathf.Sin(a0)) * r;
            Vector2 p1 = center + new Vector2(Mathf.Cos(a1), Mathf.Sin(a1)) * r;
            AddTriUp(center, p0, p1, y, col);
        }
    }

    /// <summary>
    /// 四边形，法线尽量朝 wanted：用于建筑外墙（朝外）、天井内壁（朝内）与屋顶斜面。
    /// </summary>
    public void AddQuadFacing(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color col, Vector3 wanted)
    {
        Vector3 n = Vector3.Cross(b - a, c - a);
        if (Vector3.Dot(n, wanted) < 0f)
        {
            var tmp = b; b = d; d = tmp; n = -n;
        }
        if (n.sqrMagnitude < 1e-8f) return;
        n.Normalize();
        int i0 = _v.Count;
        _v.Add(a); _v.Add(b); _v.Add(c); _v.Add(d);
        for (int k = 0; k < 4; k++) { _n.Add(n); _c.Add(col); }
        _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
        _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
    }

    /// <summary>使用纯 C# Earcut 对多边形（支持任意内环洞）进行三角化并写入网格。</summary>
    public void AddPolygon(List<Vector2> outer, List<List<Vector2>> holes, Color col, float y)
    {
        if (outer == null || outer.Count < 3) return;
        var tris = IsometricCityEarcut.Triangulate(outer, holes, out var verts);
        if (tris.Count < 3) return;

        int baseIdx = _v.Count;
        for (int i = 0; i < verts.Count; i++)
        {
            _v.Add(new Vector3(verts[i].x, y, verts[i].y));
            _n.Add(Vector3.up);
            _c.Add(col);
        }

        for (int i = 0; i + 2 < tris.Count; i += 3)
        {
            int ia = tris[i], ib = tris[i + 1], ic = tris[i + 2];
            Vector2 a = verts[ia], b = verts[ib], c = verts[ic];
            float crossY = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
            if (crossY <= 0f)
            {
                _t.Add(baseIdx + ia); _t.Add(baseIdx + ib); _t.Add(baseIdx + ic);
            }
            else
            {
                _t.Add(baseIdx + ia); _t.Add(baseIdx + ic); _t.Add(baseIdx + ib);
            }
        }
    }

    /// <summary>一栋建筑：外墙 + 可选天井内壁 + 屋顶（带洞或凹多边形自动走平屋顶，防屋脊自交）。</summary>
    public void AddBuilding(List<Vector2> outer, List<List<Vector2>> holes, float height, Color wall, Color roof, bool pitched)
    {
        if (outer == null || outer.Count < 3) return;
        float h = Mathf.Max(3f, height);

        // 外墙（法线朝外）
        ExtrudeWalls(outer, h, wall, outwardDir: 1f);

        // 天井内壁（法线朝向天井内部）
        bool hasHoles = holes != null && holes.Count > 0;
        if (hasHoles)
        {
            for (int k = 0; k < holes.Count; k++)
                ExtrudeWalls(holes[k], h, wall, outwardDir: -1f);
        }

        if (!pitched || hasHoles || outer.Count > 6 || !IsConvex(outer))
        {
            AddPolygon(outer, holes, roof, h);
            return;
        }
        AddPitchedRoof(outer, h, roof);
    }

    void ExtrudeWalls(List<Vector2> ring, float h, Color wall, float outwardDir)
    {
        if (ring == null || ring.Count < 3) return;
        int n = ring.Count;
        float sign = (SignedArea(ring) > 0f ? 1f : -1f) * outwardDir;
        for (int i = 0; i < n; i++)
        {
            Vector2 a = ring[i], c = ring[(i + 1) % n];
            Vector2 d = c - a;
            if (d.sqrMagnitude < 1e-6f) continue;
            d.Normalize();
            Vector3 wanted = new Vector3(d.y, 0f, -d.x) * sign;
            AddQuadFacing(
                new Vector3(a.x, 0f, a.y),
                new Vector3(c.x, 0f, c.y),
                new Vector3(c.x, h, c.y),
                new Vector3(a.x, h, a.y),
                wall,
                wanted);
        }
    }

    void AddPitchedRoof(List<Vector2> ring, float h, Color roof)
    {
        int n = ring.Count;
        float best = 0f;
        Vector2 u = Vector2.right;
        for (int i = 0; i < n; i++)
        {
            Vector2 d = ring[(i + 1) % n] - ring[i];
            float L = d.sqrMagnitude;
            if (L > best) { best = L; u = d.normalized; }
        }
        Vector2 v = new Vector2(-u.y, u.x);
        Vector2 c = Centroid(ring);

        float half = 0.5f;
        for (int i = 0; i < n; i++) half = Mathf.Max(half, Mathf.Abs(Vector2.Dot(ring[i] - c, v)));
        float roofH = Mathf.Clamp(half * 0.62f, 1.4f, 9f);
        const float keep = 0.22f;

        var inner = new List<Vector2>(n);
        for (int i = 0; i < n; i++)
        {
            Vector2 rel = ring[i] - c;
            float along = Vector2.Dot(rel, u);
            float across = Vector2.Dot(rel, v) * keep;
            inner.Add(c + u * along + v * across);
        }

        int sign = SignedArea(ring) > 0f ? 1 : -1;
        for (int i = 0; i < n; i++)
        {
            int k = (i + 1) % n;
            Vector2 a = ring[i], b = ring[k];
            Vector2 d = b - a;
            if (d.sqrMagnitude < 1e-6f) continue;
            d.Normalize();
            Vector3 outward = new Vector3(d.y, 0f, -d.x) * sign;
            Vector3 wanted = (outward * 0.85f + Vector3.up).normalized;
            AddQuadFacing(
                new Vector3(a.x, h, a.y),
                new Vector3(b.x, h, b.y),
                new Vector3(inner[k].x, h + roofH, inner[k].y),
                new Vector3(inner[i].x, h + roofH, inner[i].y),
                roof,
                wanted);
        }
        AddPolygon(inner, null, roof, h + roofH);
    }

    public static bool IsConvex(List<Vector2> ring)
    {
        int n = ring.Count;
        if (n < 3) return false;
        int expectedSign = 0;
        for (int i = 0; i < n; i++)
        {
            Vector2 a = ring[i];
            Vector2 b = ring[(i + 1) % n];
            Vector2 c = ring[(i + 2) % n];
            float cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            if (Mathf.Abs(cross) < 1e-5f) continue;
            int s = cross > 0f ? 1 : -1;
            if (expectedSign == 0) expectedSign = s;
            else if (s != expectedSign) return false;
        }
        return expectedSign != 0;
    }

    public static float SignedArea(List<Vector2> ring)
    {
        float s = 0f;
        for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
            s += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
        return s * 0.5f;
    }

    public static Vector2 Centroid(List<Vector2> ring)
    {
        float cx = 0f, cy = 0f, a = 0f;
        for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
        {
            float f = ring[j].x * ring[i].y - ring[i].x * ring[j].y;
            a += f; cx += (ring[j].x + ring[i].x) * f; cy += (ring[j].y + ring[i].y) * f;
        }
        if (Mathf.Abs(a) < 1e-6f)
        {
            Vector2 sum = Vector2.zero;
            for (int i = 0; i < ring.Count; i++) sum += ring[i];
            return sum / Mathf.Max(1, ring.Count);
        }
        return new Vector2(cx / (3f * a), cy / (3f * a));
    }

    public static List<Vector2> ToPoints(float[] flat)
    {
        if (flat == null || flat.Length < 2) return null;
        var list = new List<Vector2>(flat.Length / 2);
        for (int i = 0; i + 1 < flat.Length; i += 2) list.Add(new Vector2(flat[i], flat[i + 1]));
        return list;
    }

    public static List<List<Vector2>> ToHoles(Ring2D[] rings)
    {
        if (rings == null || rings.Length == 0) return null;
        var result = new List<List<Vector2>>(rings.Length);
        for (int i = 0; i < rings.Length; i++)
        {
            if (rings[i] == null || rings[i].p == null || rings[i].p.Length < 6) continue;
            result.Add(ToPoints(rings[i].p));
        }
        return result.Count > 0 ? result : null;
    }

    public static float PolyLength(List<Vector2> pts)
    {
        float s = 0f;
        for (int i = 1; i < pts.Count; i++) s += Vector2.Distance(pts[i - 1], pts[i]);
        return s;
    }
}
