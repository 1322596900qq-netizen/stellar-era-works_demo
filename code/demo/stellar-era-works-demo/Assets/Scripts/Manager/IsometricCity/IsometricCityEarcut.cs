using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 纯 C# 单文件 Mapbox Earcut 移植（零外部依赖）：
/// 支持任意多内环洞（桥接去洞）、Z-order 空间索引加速、共线/重复顶点清洗与退化自交恢复。
/// 用于替代原简易无洞耳切法，彻底解决河心岛、公园湖泊与回字形合院建筑的三角化缺口与扭曲。
/// </summary>
public static class IsometricCityEarcut
{
    sealed class Node
    {
        public int i;
        public float x;
        public float y;
        public Node prev;
        public Node next;
        public int z;
        public Node prevZ;
        public Node nextZ;
        public bool steiner;

        public Node(int index, float px, float py)
        {
            i = index;
            x = px;
            y = py;
        }
    }

    /// <summary>
    /// 对带可选内环洞的二维多边形做三角化。
    /// 返回三角形顶点索引列表（每 3 个一组），索引指向输出的 flatVerts。
    /// </summary>
    public static List<int> Triangulate(List<Vector2> outer, List<List<Vector2>> holes, out List<Vector2> flatVerts)
    {
        var triangles = new List<int>();
        flatVerts = new List<Vector2>();
        if (outer == null || outer.Count < 3) return triangles;

        var data = new List<float>(outer.Count * 2);
        var holeIndices = new List<int>();

        for (int i = 0; i < outer.Count; i++)
        {
            data.Add(outer[i].x);
            data.Add(outer[i].y);
            flatVerts.Add(outer[i]);
        }

        if (holes != null)
        {
            for (int h = 0; h < holes.Count; h++)
            {
                var hole = holes[h];
                if (hole == null || hole.Count < 3) continue;
                holeIndices.Add(flatVerts.Count);
                for (int i = 0; i < hole.Count; i++)
                {
                    data.Add(hole[i].x);
                    data.Add(hole[i].y);
                    flatVerts.Add(hole[i]);
                }
            }
        }

        bool hasHoles = holeIndices.Count > 0;
        int outerLen = hasHoles ? holeIndices[0] * 2 : data.Count;
        Node outerNode = LinkedList(data, 0, outerLen, true);
        if (outerNode == null || outerNode.next == outerNode.prev) return triangles;

        float minX = 0f, minY = 0f, invSize = 0f;

        if (hasHoles)
            outerNode = EliminateHoles(data, holeIndices, outerNode);

        // 大多边形启用 Z-order 哈希索引加速点在三角形内检测
        if (data.Count > 160)
        {
            float maxX = data[0], maxY = data[1];
            minX = maxX;
            minY = maxY;
            for (int i = 2; i < outerLen; i += 2)
            {
                float x = data[i], y = data[i + 1];
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
            float size = Mathf.Max(maxX - minX, maxY - minY);
            invSize = size > 1e-6f ? 32767f / size : 0f;
        }

        EarcutLinked(outerNode, triangles, minX, minY, invSize, 0);
        return triangles;
    }

    static Node LinkedList(List<float> data, int start, int end, bool clockwise)
    {
        Node last = null;
        if (clockwise == (SignedArea(data, start, end) > 0f))
        {
            for (int i = start; i < end; i += 2)
                last = InsertNode(i / 2, data[i], data[i + 1], last);
        }
        else
        {
            for (int i = end - 2; i >= start; i -= 2)
                last = InsertNode(i / 2, data[i], data[i + 1], last);
        }

        if (last != null && EqualsPt(last, last.next))
        {
            RemoveNode(last);
            last = last.next;
        }
        return last;
    }

    static Node FilterPoints(Node start, Node end = null)
    {
        if (start == null) return null;
        if (end == null) end = start;
        Node p = start;
        bool again;
        do
        {
            again = false;
            if (!p.steiner && (EqualsPt(p, p.next) || Area(p.prev, p, p.next) == 0f))
            {
                RemoveNode(p);
                p = end = p.prev;
                if (p == p.next) break;
                again = true;
            }
            else
            {
                p = p.next;
            }
        }
        while (again || p != end);
        return end;
    }

    static void EarcutLinked(Node ear, List<int> triangles, float minX, float minY, float invSize, int pass)
    {
        if (ear == null) return;
        if (pass == 0 && invSize > 0f) IndexCurve(ear, minX, minY, invSize);

        Node stop = ear;
        while (ear.prev != ear.next)
        {
            Node prev = ear.prev;
            Node next = ear.next;

            if (invSize > 0f ? IsEarHashed(ear, minX, minY, invSize) : IsEar(ear))
            {
                triangles.Add(prev.i);
                triangles.Add(ear.i);
                triangles.Add(next.i);

                RemoveNode(ear);
                ear = next.next;
                stop = next.next;
                continue;
            }

            ear = next;
            if (ear == stop)
            {
                if (pass == 0)
                {
                    EarcutLinked(FilterPoints(ear), triangles, minX, minY, invSize, 1);
                }
                else if (pass == 1)
                {
                    ear = CureLocalIntersections(FilterPoints(ear), triangles);
                    EarcutLinked(ear, triangles, minX, minY, invSize, 2);
                }
                else if (pass == 2)
                {
                    SplitEarcut(ear, triangles, minX, minY, invSize);
                }
                break;
            }
        }
    }

    static bool IsEar(Node ear)
    {
        Node a = ear.prev, b = ear, c = ear.next;
        if (Area(a, b, c) >= 0f) return false;

        float ax = a.x, bx = b.x, cx = c.x;
        float ay = a.y, by = b.y, cy = c.y;
        float x0 = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
        float y0 = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
        float x1 = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
        float y1 = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);

        Node p = c.next;
        while (p != a)
        {
            if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 &&
                PointInTriangle(ax, ay, bx, by, cx, cy, p.x, p.y) &&
                Area(p.prev, p, p.next) >= 0f)
                return false;
            p = p.next;
        }
        return true;
    }

    static bool IsEarHashed(Node ear, float minX, float minY, float invSize)
    {
        Node a = ear.prev, b = ear, c = ear.next;
        if (Area(a, b, c) >= 0f) return false;

        float ax = a.x, bx = b.x, cx = c.x;
        float ay = a.y, by = b.y, cy = c.y;
        float x0 = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
        float y0 = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
        float x1 = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
        float y1 = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);

        int minZ = ZOrder(x0, y0, minX, minY, invSize);
        int maxZ = ZOrder(x1, y1, minX, minY, invSize);
        Node p = ear.prevZ;
        Node n = ear.nextZ;

        while (p != null && p.z >= minZ && n != null && n.z <= maxZ)
        {
            if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && p != a && p != c &&
                PointInTriangle(ax, ay, bx, by, cx, cy, p.x, p.y) && Area(p.prev, p, p.next) >= 0f) return false;
            p = p.prevZ;

            if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1 && n != a && n != c &&
                PointInTriangle(ax, ay, bx, by, cx, cy, n.x, n.y) && Area(n.prev, n, n.next) >= 0f) return false;
            n = n.nextZ;
        }

        while (p != null && p.z >= minZ)
        {
            if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && p != a && p != c &&
                PointInTriangle(ax, ay, bx, by, cx, cy, p.x, p.y) && Area(p.prev, p, p.next) >= 0f) return false;
            p = p.prevZ;
        }

        while (n != null && n.z <= maxZ)
        {
            if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1 && n != a && n != c &&
                PointInTriangle(ax, ay, bx, by, cx, cy, n.x, n.y) && Area(n.prev, n, n.next) >= 0f) return false;
            n = n.nextZ;
        }
        return true;
    }

    static Node CureLocalIntersections(Node start, List<int> triangles)
    {
        Node p = start;
        do
        {
            Node a = p.prev, b = p.next.next;
            if (!EqualsPt(a, b) && Intersects(a, p, p.next, b) && LocallyInside(a, b) && LocallyInside(b, a))
            {
                triangles.Add(a.i);
                triangles.Add(p.i);
                triangles.Add(b.i);
                RemoveNode(p);
                RemoveNode(p.next);
                p = start = b;
            }
            p = p.next;
        }
        while (p != start);
        return FilterPoints(p);
    }

    static void SplitEarcut(Node start, List<int> triangles, float minX, float minY, float invSize)
    {
        Node a = start;
        do
        {
            Node b = a.next.next;
            while (b != a.prev)
            {
                if (a.i != b.i && IsValidDiagonal(a, b))
                {
                    Node c = SplitPolygon(a, b);
                    a = FilterPoints(a, a.next);
                    c = FilterPoints(c, c.next);
                    EarcutLinked(a, triangles, minX, minY, invSize, 0);
                    EarcutLinked(c, triangles, minX, minY, invSize, 0);
                    return;
                }
                b = b.next;
            }
            a = a.next;
        }
        while (a != start);
    }

    static Node EliminateHoles(List<float> data, List<int> holeIndices, Node outerNode)
    {
        var queue = new List<Node>(holeIndices.Count);
        for (int i = 0; i < holeIndices.Count; i++)
        {
            int start = holeIndices[i] * 2;
            int end = i < holeIndices.Count - 1 ? holeIndices[i + 1] * 2 : data.Count;
            Node list = LinkedList(data, start, end, false);
            if (list == list.next) list.steiner = true;
            queue.Add(GetLeftmost(list));
        }

        queue.Sort((a, b) => a.x.CompareTo(b.x));
        for (int i = 0; i < queue.Count; i++)
            outerNode = EliminateHole(queue[i], outerNode);
        return outerNode;
    }

    static Node EliminateHole(Node hole, Node outerNode)
    {
        Node bridge = FindHoleBridge(hole, outerNode);
        if (bridge == null) return outerNode;
        Node bridgeReverse = SplitPolygon(bridge, hole);
        FilterPoints(bridgeReverse, bridgeReverse.next);
        return FilterPoints(bridge, bridge.next);
    }

    static Node FindHoleBridge(Node hole, Node outerNode)
    {
        Node p = outerNode;
        float hx = hole.x, hy = hole.y;
        float qx = float.NegativeInfinity;
        Node m = null;

        do
        {
            if (hy <= p.y && hy >= p.next.y && p.next.y != p.y)
            {
                float x = p.x + (hy - p.y) * (p.next.x - p.x) / (p.next.y - p.y);
                if (x <= hx && x > qx)
                {
                    qx = x;
                    m = p.x < p.next.x ? p : p.next;
                    if (x == hx) return m;
                }
            }
            p = p.next;
        }
        while (p != outerNode);

        if (m == null) return null;

        Node stop = m;
        float mx = m.x, my = m.y;
        float tanMin = float.PositiveInfinity;
        p = m;
        do
        {
            if (hx >= p.x && p.x >= mx && hx != p.x &&
                PointInTriangle(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y))
            {
                float tan = Mathf.Abs(hy - p.y) / (hx - p.x);
                if (LocallyInside(p, hole) &&
                    (tan < tanMin || (tan == tanMin && (p.x > m.x || (p.x == m.x && SectorContainsSector(m, p))))))
                {
                    m = p;
                    tanMin = tan;
                }
            }
            p = p.next;
        }
        while (p != stop);

        return m;
    }

    static bool SectorContainsSector(Node m, Node p) => Area(m.prev, m, p.prev) < 0f && Area(p.next, m, m.next) < 0f;

    static void IndexCurve(Node start, float minX, float minY, float invSize)
    {
        Node p = start;
        do
        {
            if (p.z == 0) p.z = ZOrder(p.x, p.y, minX, minY, invSize);
            p.prevZ = p.prev;
            p.nextZ = p.next;
            p = p.next;
        }
        while (p != start);

        p.prevZ.nextZ = null;
        p.prevZ = null;
        SortLinked(p);
    }

    static Node SortLinked(Node list)
    {
        int inSize = 1;
        int numMerges;
        do
        {
            Node p = list;
            list = null;
            Node tail = null;
            numMerges = 0;

            while (p != null)
            {
                numMerges++;
                Node q = p;
                int pSize = 0;
                for (int i = 0; i < inSize; i++)
                {
                    pSize++;
                    q = q.nextZ;
                    if (q == null) break;
                }
                int qSize = inSize;

                while (pSize > 0 || (qSize > 0 && q != null))
                {
                    Node e;
                    if (pSize != 0 && (qSize == 0 || q == null || p.z <= q.z))
                    {
                        e = p;
                        p = p.nextZ;
                        pSize--;
                    }
                    else
                    {
                        e = q;
                        q = q.nextZ;
                        qSize--;
                    }

                    if (tail != null) tail.nextZ = e;
                    else list = e;
                    e.prevZ = tail;
                    tail = e;
                }
                p = q;
            }

            if (tail != null) tail.nextZ = null;
            inSize *= 2;
        }
        while (numMerges > 1);
        return list;
    }

    static int ZOrder(float x, float y, float minX, float minY, float invSize)
    {
        int ix = Mathf.Clamp((int)((x - minX) * invSize), 0, 32767);
        int iy = Mathf.Clamp((int)((y - minY) * invSize), 0, 32767);
        ix = (ix | (ix << 8)) & 0x00FF00FF;
        ix = (ix | (ix << 4)) & 0x0F0F0F0F;
        ix = (ix | (ix << 2)) & 0x33333333;
        ix = (ix | (ix << 1)) & 0x55555555;
        iy = (iy | (iy << 8)) & 0x00FF00FF;
        iy = (iy | (iy << 4)) & 0x0F0F0F0F;
        iy = (iy | (iy << 2)) & 0x33333333;
        iy = (iy | (iy << 1)) & 0x55555555;
        return ix | (iy << 1);
    }

    static Node GetLeftmost(Node start)
    {
        Node p = start, leftmost = start;
        do
        {
            if (p.x < leftmost.x || (p.x == leftmost.x && p.y < leftmost.y)) leftmost = p;
            p = p.next;
        }
        while (p != start);
        return leftmost;
    }

    static bool PointInTriangle(float ax, float ay, float bx, float by, float cx, float cy, float px, float py)
    {
        return (cx - px) * (ay - py) >= (ax - px) * (cy - py) &&
               (ax - px) * (by - py) >= (bx - px) * (ay - py) &&
               (bx - px) * (cy - py) >= (cx - px) * (by - py);
    }

    static bool IsValidDiagonal(Node a, Node b)
    {
        return a.next.i != b.i && a.prev.i != b.i && !IntersectsPolygon(a, b) &&
               (LocallyInside(a, b) && LocallyInside(b, a) && MiddleInside(a, b) &&
                (Area(a.prev, a, b.prev) != 0f || Area(a, b.prev, b) != 0f) ||
                EqualsPt(a, b) && Area(a.prev, a, a.next) > 0f && Area(b.prev, b, b.next) > 0f);
    }

    static float Area(Node p, Node q, Node r) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
    static bool EqualsPt(Node p1, Node p2) => p1.x == p2.x && p1.y == p2.y;
    static int Sign(float num) => num > 0f ? 1 : (num < 0f ? -1 : 0);

    static bool OnSegment(Node p, Node q, Node r)
    {
        return q.x <= Mathf.Max(p.x, r.x) && q.x >= Mathf.Min(p.x, r.x) &&
               q.y <= Mathf.Max(p.y, r.y) && q.y >= Mathf.Min(p.y, r.y);
    }

    static bool Intersects(Node p1, Node q1, Node p2, Node q2)
    {
        int o1 = Sign(Area(p1, q1, p2));
        int o2 = Sign(Area(p1, q1, q2));
        int o3 = Sign(Area(p2, q2, p1));
        int o4 = Sign(Area(p2, q2, q1));
        if (o1 != o2 && o3 != o4) return true;
        if (o1 == 0 && OnSegment(p1, p2, q1)) return true;
        if (o2 == 0 && OnSegment(p1, q2, q1)) return true;
        if (o3 == 0 && OnSegment(p2, p1, q2)) return true;
        if (o4 == 0 && OnSegment(p2, q1, q2)) return true;
        return false;
    }

    static bool IntersectsPolygon(Node a, Node b)
    {
        Node p = a;
        do
        {
            if (p.i != a.i && p.next.i != a.i && p.i != b.i && p.next.i != b.i && Intersects(p, p.next, a, b))
                return true;
            p = p.next;
        }
        while (p != a);
        return false;
    }

    static bool LocallyInside(Node a, Node b)
    {
        return Area(a.prev, a, a.next) < 0f
            ? Area(a, b, a.next) >= 0f && Area(a, a.prev, b) >= 0f
            : Area(a, b, a.prev) < 0f || Area(a, a.next, b) < 0f;
    }

    static bool MiddleInside(Node a, Node b)
    {
        Node p = a;
        bool inside = false;
        float px = (a.x + b.x) * 0.5f;
        float py = (a.y + b.y) * 0.5f;
        do
        {
            if (((p.y > py) != (p.next.y > py)) && p.next.y != p.y &&
                (px < (p.next.x - p.x) * (py - p.y) / (p.next.y - p.y) + p.x))
                inside = !inside;
            p = p.next;
        }
        while (p != a);
        return inside;
    }

    static Node SplitPolygon(Node a, Node b)
    {
        Node a2 = new Node(a.i, a.x, a.y);
        Node b2 = new Node(b.i, b.x, b.y);
        Node an = a.next, bp = b.prev;
        a.next = b; b.prev = a;
        a2.next = an; an.prev = a2;
        b2.next = a2; a2.prev = b2;
        bp.next = b2; b2.prev = bp;
        return b2;
    }

    static Node InsertNode(int i, float x, float y, Node last)
    {
        Node p = new Node(i, x, y);
        if (last == null)
        {
            p.prev = p;
            p.next = p;
        }
        else
        {
            p.next = last.next;
            p.prev = last;
            last.next.prev = p;
            last.next = p;
        }
        return p;
    }

    static void RemoveNode(Node p)
    {
        p.next.prev = p.prev;
        p.prev.next = p.next;
        if (p.prevZ != null) p.prevZ.nextZ = p.nextZ;
        if (p.nextZ != null) p.nextZ.prevZ = p.prevZ;
    }

    static float SignedArea(List<float> data, int start, int end)
    {
        float sum = 0f;
        for (int i = start, j = end - 2; i < end; i += 2)
        {
            sum += (data[j] - data[i]) * (data[i + 1] + data[j + 1]);
            j = i;
        }
        return sum;
    }
}
