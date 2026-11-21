using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 天体通用基类：只放「所有天体都有」的配置与数据。
/// 具体星球（ProceduralPlanet 地球、未来的真空月球等）继承后实现 Rebuild()。
/// 大气层、水体、生物群系等属于「特性」，一律不进本类——没有大气层的月球直接不挂
/// PlanetAtmosphere 即可。
/// </summary>
public abstract class CelestialBody : MonoBehaviour
{
    [Header("天体通用")]
    public float radius = 1000f;
    // v2.4：4km 直径版本用 8 级细分，才能维持约 8.2m 的顶点间距（与 2km/7 级一致）
    [Range(4, 8)] public int subdivisions = 7;
    public int seed = 20261119;
    [Tooltip("水面相对基准半径的高度（米）")]
    public float waterLevel = -2.6f;
    [Range(0.05f, 0.6f)] public float waterFraction = 0.34f;

    /// <summary>每个顶点的单位球面方向。</summary>
    public Vector3[] Directions { get; protected set; }
    /// <summary>每个顶点相对基准半径的高程（米），负值为海/湖底。</summary>
    public float[] Elevation { get; protected set; }
    /// <summary>每个顶点是否在水面以下。</summary>
    public bool[] Wet { get; protected set; }
    public bool IsBuilt { get; protected set; }

    /// <summary>重建整个天体（子类实现）。</summary>
    public abstract void Rebuild();

    /// <summary>
    /// 给定球面方向（本地坐标系）的地表高程（米，相对基准半径）。
    /// 相机用它做防穿地判定；没有高度场的天体（如真空月球）默认返回 0。
    /// </summary>
    public virtual float SampleElevation(Vector3 dir) => 0f;

    // ------------------------------------------------------------------ 球面网格

    protected static void BuildIcosphere(int subdiv, out Vector3[] dirs, out int[] tris)
    {
        float t = (1f + Mathf.Sqrt(5f)) * 0.5f;
        var verts = new List<Vector3>
        {
            new Vector3(-1, t, 0), new Vector3(1, t, 0), new Vector3(-1, -t, 0), new Vector3(1, -t, 0),
            new Vector3(0, -1, t), new Vector3(0, 1, t), new Vector3(0, -1, -t), new Vector3(0, 1, -t),
            new Vector3(t, 0, -1), new Vector3(t, 0, 1), new Vector3(-t, 0, -1), new Vector3(-t, 0, 1)
        };
        var faces = new List<int>
        {
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
            1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
            4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1
        };
        var cache = new Dictionary<long, int>();
        for (int s = 0; s < subdiv; s++)
        {
            var next = new List<int>(faces.Count * 4);
            for (int f = 0; f < faces.Count; f += 3)
            {
                int a = faces[f], b = faces[f + 1], c = faces[f + 2];
                int ab = Midpoint(a, b, verts, cache);
                int bc = Midpoint(b, c, verts, cache);
                int ca = Midpoint(c, a, verts, cache);
                next.Add(a); next.Add(ab); next.Add(ca);
                next.Add(ab); next.Add(b); next.Add(bc);
                next.Add(ca); next.Add(bc); next.Add(c);
                next.Add(ab); next.Add(bc); next.Add(ca);
            }
            faces = next;
        }

        dirs = new Vector3[verts.Count];
        for (int i = 0; i < verts.Count; i++) dirs[i] = verts[i].normalized;
        tris = faces.ToArray();

        // 统一朝外绕序
        for (int f = 0; f < tris.Length; f += 3)
        {
            int a = tris[f], b = tris[f + 1], c = tris[f + 2];
            Vector3 nrm = Vector3.Cross(dirs[b] - dirs[a], dirs[c] - dirs[a]);
            if (Vector3.Dot(nrm, dirs[a] + dirs[b] + dirs[c]) < 0f)
            {
                tris[f + 1] = c;
                tris[f + 2] = b;
            }
        }
    }

    static int Midpoint(int a, int b, List<Vector3> verts, Dictionary<long, int> cache)
    {
        int lo = Mathf.Min(a, b), hi = Mathf.Max(a, b);
        long key = ((long)lo << 32) | (uint)hi;
        if (cache.TryGetValue(key, out int idx)) return idx;
        Vector3 mid = ((verts[a] + verts[b]) * 0.5f).normalized;
        idx = verts.Count;
        verts.Add(mid);
        cache[key] = idx;
        return idx;
    }
}
