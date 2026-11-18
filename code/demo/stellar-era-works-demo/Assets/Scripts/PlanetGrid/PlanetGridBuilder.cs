using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Demo3：戴森球计划式「纬向条带 + 带内方格」建造网格。
///
/// 球面无法铺满全等方格，这里按《星球网格建造-可行性方案》的方案 A 实现：
///   - 全球切成 bandCount 条等角高度的纬带（奇数条保证有一条跨赤道的赤道带）；
///   - 每条带内：nLat = R * Δφ / cellSize，nLon = 2πR·cos(φ_mid) / cellSize（量化为 longitudeQuantum 的整数倍）；
///   - 带与带交界处环向格数突变，形成 DSP 式「断层」；
///   - 细格线在远景按相机距离淡出，避免整球视图出现摩尔纹；带边界与 20 条子午线始终可见。
/// 只生成一个球体 + 网格线，不含地形与建造逻辑。
/// </summary>
[DisallowMultipleComponent]
public class PlanetGridBuilder : MonoBehaviour
{
    [Header("Scale")]
    public float radius = 1000f;          // 2km 直径
    public float cellSize = 10f;          // 标准带目标格边长（米）
    public int bandCount = 21;            // 纬带数（奇数 → 赤道带居中）
    public int longitudeQuantum = 20;     // 环向格数取整步长，保证 20 条子午线跨带对齐
    public float minorLineLift = 1.2f;    // 细格线离球面高度（米，抬高避免远景深度冲突）
    public float majorLineLift = 1.8f;    // 主网格线离球面高度（米）

    [Header("Rendering")]
    public Material bodyMaterial;
    public Material minorLineMaterial;
    public Material majorLineMaterial;
    public bool buildOnAwake = true;

    [Header("Stats (runtime)")]
    public int totalCells;
    public int totalLongitudeLines;
    public int totalLatitudeRows;

    const int BodyLonSegments = 96;
    const int BodyLatSegments = 64;

    readonly List<GameObject> _generated = new List<GameObject>();
    bool _built;

    void Awake()
    {
        if (buildOnAwake) Build();
    }

    [ContextMenu("Rebuild Planet Grid")]
    public void Build()
    {
        ClearGenerated();
        _built = true;
        totalCells = 0;
        totalLongitudeLines = 0;
        totalLatitudeRows = 0;

        BuildBody();
        BuildGrid();
    }

    void ClearGenerated()
    {
        for (int i = 0; i < _generated.Count; i++)
        {
            if (_generated[i] != null) Destroy(_generated[i]);
        }
        _generated.Clear();
    }

    // ---------------- 球体 ----------------

    void BuildBody()
    {
        var go = new GameObject("PlanetBody");
        go.transform.SetParent(transform, false);
        _generated.Add(go);

        var mesh = BuildSphereMesh(radius);
        mesh.name = "PlanetBodyMesh";

        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = bodyMaterial != null ? bodyMaterial : CreateFallbackBodyMaterial();
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        mr.receiveShadows = true;
    }

    static Mesh BuildSphereMesh(float r)
    {
        var verts = new List<Vector3>((BodyLonSegments + 1) * (BodyLatSegments + 1));
        var normals = new List<Vector3>(verts.Capacity);
        var uvs = new List<Vector2>(verts.Capacity);
        var tris = new List<int>(BodyLonSegments * BodyLatSegments * 6);

        for (int i = 0; i <= BodyLatSegments; i++)
        {
            float v = (float)i / BodyLatSegments;
            float theta = Mathf.PI * v;
            float y = Mathf.Cos(theta);
            float ring = Mathf.Sin(theta);
            for (int j = 0; j <= BodyLonSegments; j++)
            {
                float u = (float)j / BodyLonSegments;
                float phi = Mathf.PI * 2f * u;
                var dir = new Vector3(ring * Mathf.Cos(phi), y, ring * Mathf.Sin(phi));
                verts.Add(dir * r);
                normals.Add(dir);
                uvs.Add(new Vector2(u, 1f - v));
            }
        }

        int row = BodyLonSegments + 1;
        for (int i = 0; i < BodyLatSegments; i++)
        {
            for (int j = 0; j < BodyLonSegments; j++)
            {
                int a = i * row + j;
                int b = a + 1;
                int c = a + row;
                int d = c + 1;
                tris.Add(a); tris.Add(b); tris.Add(c);
                tris.Add(b); tris.Add(d); tris.Add(c);
            }
        }

        var mesh = new Mesh();
        mesh.SetVertices(verts);
        mesh.SetNormals(normals);
        mesh.SetUVs(0, uvs);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateBounds();
        return mesh;
    }

    static Material CreateFallbackBodyMaterial()
    {
        var shader = Shader.Find("Standard");
        var mat = new Material(shader != null ? shader : Shader.Find("Diffuse"));
        mat.name = "PlanetGridBody_Runtime";
        mat.color = new Color(0.055f, 0.085f, 0.11f, 1f);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.18f);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.05f);
        return mat;
    }

    // ---------------- 网格 ----------------

    void BuildGrid()
    {
        var gridRoot = new GameObject("Grid");
        gridRoot.transform.SetParent(transform, false);
        _generated.Add(gridRoot);

        int bands = Mathf.Max(3, bandCount);
        if (bands % 2 == 0) bands++; // 保证赤道带居中
        float bandHeightDeg = 180f / bands;
        float bandHeightRad = bandHeightDeg * Mathf.Deg2Rad;
        int quantum = Mathf.Max(4, longitudeQuantum);

        var majorVerts = new List<Vector3>();
        var majorColors = new List<Color>();
        var majorIdx = new List<int>();

        for (int i = 0; i < bands; i++)
        {
            float lat0 = -90f + i * bandHeightDeg;
            float lat1 = lat0 + bandHeightDeg;
            float midRad = (lat0 + lat1) * 0.5f * Mathf.Deg2Rad;

            int nLat = Mathf.Max(1, Mathf.RoundToInt(radius * bandHeightRad / Mathf.Max(0.1f, cellSize)));
            int nLonTarget = Mathf.RoundToInt(Mathf.PI * 2f * radius * Mathf.Cos(midRad) / Mathf.Max(0.1f, cellSize));
            int nLon = Mathf.Max(quantum, Mathf.RoundToInt(nLonTarget / (float)quantum) * quantum);

            totalCells += nLat * nLon;
            totalLongitudeLines += nLon;
            totalLatitudeRows += nLat;

            BuildBandMesh(gridRoot.transform, i, lat0, lat1, nLat, nLon);
        }

        // 带边界（断层线）：整圈纬线，始终可见
        for (int i = 0; i <= bands; i++)
        {
            float lat = -90f + i * bandHeightDeg;
            if (Mathf.Abs(lat) >= 89.99f) continue;
            AddLatitudeCircle(majorVerts, majorColors, majorIdx, lat, 360, radius + majorLineLift);
        }

        // 20 条跨带子午线（每 18°），与带内格线对齐
        for (int k = 0; k < 20; k++)
        {
            float lon = k * 18f;
            AddMeridianArc(majorVerts, majorColors, majorIdx, lon, -90f, 90f, 180, radius + majorLineLift);
        }

        CreateLineObject("GridMajor", gridRoot.transform, majorVerts, majorColors, majorIdx,
            majorLineMaterial != null ? majorLineMaterial : CreateFallbackLineMaterial());
        Debug.Log(string.Format("[GridDebug] r={0} cell={1} bands={2} lon={3} cells={4}",
            radius, cellSize, bandCount, totalLongitudeLines, totalCells));
    }

    void BuildBandMesh(Transform parent, int bandIndex, float lat0, float lat1, int nLat, int nLon)
    {
        var verts = new List<Vector3>();
        var colors = new List<Color>();
        var idx = new List<int>();
        float r = radius + minorLineLift;
        float dLat = (lat1 - lat0) / nLat;
        var white = Color.white;

        // 经线（南北向），每条按行分成 nLat 段
        for (int j = 0; j < nLon; j++)
        {
            float lon = 360f * j / nLon;
            for (int k = 0; k < nLat; k++)
            {
                float a = lat0 + k * dLat;
                float b = a + dLat;
                AddSegment(verts, colors, idx, Dir(lon, a) * r, Dir(lon, b) * r, white);
            }
        }

        // 纬线（东西向），每个格行一条，按 nLon 段
        for (int k = 0; k <= nLat; k++)
        {
            float lat = lat0 + k * dLat;
            for (int j = 0; j < nLon; j++)
            {
                float lonA = 360f * j / nLon;
                float lonB = 360f * (j + 1) / nLon;
                AddSegment(verts, colors, idx, Dir(lonA, lat) * r, Dir(lonB, lat) * r, white);
            }
        }

        string name = string.Format("GridBand_{0:00}", bandIndex);
        var go = CreateLineObject(name, parent, verts, colors, idx,
            minorLineMaterial != null ? minorLineMaterial : CreateFallbackLineMaterial());
        go.name = name;
    }

    static void AddLatitudeCircle(List<Vector3> verts, List<Color> colors, List<int> idx,
        float lat, int steps, float r)
    {
        for (int j = 0; j < steps; j++)
        {
            float lonA = 360f * j / steps;
            float lonB = 360f * (j + 1) / steps;
            AddSegment(verts, colors, idx, Dir(lonA, lat) * r, Dir(lonB, lat) * r, Color.white);
        }
    }

    static void AddMeridianArc(List<Vector3> verts, List<Color> colors, List<int> idx,
        float lon, float lat0, float lat1, int steps, float r)
    {
        for (int k = 0; k < steps; k++)
        {
            float a = Mathf.Lerp(lat0, lat1, (float)k / steps);
            float b = Mathf.Lerp(lat0, lat1, (float)(k + 1) / steps);
            AddSegment(verts, colors, idx, Dir(lon, a) * r, Dir(lon, b) * r, Color.white);
        }
    }

    GameObject CreateLineObject(string name, Transform parent, List<Vector3> verts, List<Color> colors,
        List<int> idx, Material material)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        _generated.Add(go);

        var mesh = new Mesh();
        mesh.name = name + "Mesh";
        mesh.SetVertices(verts);
        mesh.SetColors(colors);
        mesh.SetIndices(idx.ToArray(), MeshTopology.Lines, 0);
        mesh.RecalculateBounds();

        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = material;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
        return go;
    }

    static Material CreateFallbackLineMaterial()
    {
        var shader = Shader.Find("StellarEra/PlanetGridLine");
        if (shader == null) shader = Shader.Find("Sprites/Default");
        return new Material(shader) { color = new Color(0.4f, 1f, 0.62f, 0.6f) };
    }

    static void AddSegment(List<Vector3> verts, List<Color> colors, List<int> idx,
        Vector3 a, Vector3 b, Color color)
    {
        int start = verts.Count;
        verts.Add(a);
        verts.Add(b);
        colors.Add(color);
        colors.Add(color);
        idx.Add(start);
        idx.Add(start + 1);
    }

    static Vector3 Dir(float lonDeg, float latDeg)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * Mathf.Cos(lon), Mathf.Sin(lat), cosLat * Mathf.Sin(lon));
    }

    /// <summary>当前配置下的球面积（估算，不含海洋剔除）。</summary>
    public float SurfaceArea { get { return 4f * Mathf.PI * radius * radius; } }
}
