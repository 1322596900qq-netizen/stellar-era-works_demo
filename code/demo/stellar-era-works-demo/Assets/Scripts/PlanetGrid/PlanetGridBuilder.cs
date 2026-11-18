using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Demo3：戴森球计划（DSP）式星球建造网格。
///
/// 依据 docs/可行性方案/星球网格/戴森球计划星球网格研究.md：
///   - 经纬方格，纬度行等高（行高 = 赤道细格宽），低纬整片同一分区；
///   - 环向列数按纬度分带、逐带减半：nLon(φ) = N / 2^k，
///     k = 满足 cos(φ) &lt; 0.5^k 的最小非负整数，分带边界（tropic）在 60°、75.5°、82.8°…
///   - 三级格子：细格 / 中格 5×5 / 大格 20×20，都来自同一套经纬线取子集；
///   - tropic 纬线、赤道、每 45° 主经线常显；中格与细格按相机离地高度开关。
/// 只生成一个球体 + 网格线，不含地形与建造逻辑。
/// </summary>
[DisallowMultipleComponent]
public class PlanetGridBuilder : MonoBehaviour
{
    [Header("Scale")]
    public float radius = 1000f;                 // 2km 直径
    public int equatorLongitudeCount = 512;      // 赤道细格列数（2 的幂，分带减半才严格对齐）
    public int rowsPerHemisphere = 128;          // 每半球纬度行数（行高 = 赤道格宽）
    public int minLongitudeCount = 8;            // 极区最少列数（8 个扇形）

    [Header("Subdivision (fine cells per block)")]
    public int blockSize = 4;                    // 中格 4×4
    public int superBlockSize = 16;              // 大格 16×16

    [Header("Line lift (m)")]
    public float fineLineLift = 1.2f;
    public float midLineLift = 1.5f;
    public float bigLineLift = 1.8f;

    [Header("LOD (camera altitude, m)")]
    public float fineVisibleAltitude = 380f;
    public float midVisibleAltitude = 1600f;

    [Header("Rendering")]
    public Material bodyMaterial;
    public Material fineLineMaterial;
    public Material midLineMaterial;
    public Material bigLineMaterial;
    public bool buildOnAwake = true;

    [Header("Stats (runtime)")]
    public float fineCellSize;        // 赤道细格宽（米）
    public int bandCount;             // 单半球纬带数（tropic 分段）
    public int totalLatitudeRows;     // 全球纬度行数
    public int totalCells;            // 全球细格数
    public string bandSummary;        // 各纬带列数说明

    const int BodyLonSegments = 96;
    const int BodyLatSegments = 64;
    const int MaxVertsPerBlock = 55000;   // 该引擎无 32 位索引，单 mesh 顶点需 < 65535

    readonly List<GameObject> _generated = new List<GameObject>();
    Transform _fineRoot;
    Transform _midRoot;
    Transform _bigRoot;
    bool _built;

    struct RowBand
    {
        public int rowStart;      // 起始行（0 = 赤道）
        public int rowEnd;        // 结束行（不含）
        public int lonCount;      // 该带环向列数
    }

    void Awake()
    {
        if (buildOnAwake) Build();
    }

    [ContextMenu("Rebuild Planet Grid")]
    public void Build()
    {
        ClearGenerated();
        _built = true;

        fineCellSize = Mathf.PI * 2f * radius / equatorLongitudeCount;
        var bands = BuildBands();

        BuildBody();
        BuildGrid(bands);
    }

    void ClearGenerated()
    {
        for (int i = 0; i < _generated.Count; i++)
        {
            if (_generated[i] != null) Destroy(_generated[i]);
        }
        _generated.Clear();
    }

    void Update()
    {
        if (!_built) return;

        Camera cam = Camera.main;
        if (cam == null) return;

        float altitude = Vector3.Distance(cam.transform.position, transform.position) - radius;
        SetActiveSafe(_fineRoot, altitude <= fineVisibleAltitude);
        SetActiveSafe(_midRoot, altitude <= midVisibleAltitude);
    }

    static void SetActiveSafe(Transform t, bool active)
    {
        if (t != null && t.gameObject.activeSelf != active) t.gameObject.SetActive(active);
    }

    // ---------------- 纬带划分 ----------------

    float RowDeg { get { return 90f / Mathf.Max(1, rowsPerHemisphere); } }

    /// <summary>
    /// 单半球分带：行等高，列数按 cos(φ) 减半。
    /// k = 满足 cos(φ) &lt; 0.5^k 的最小非负整数 → 分带边界 60°、75.5°、82.8°…
    /// </summary>
    List<RowBand> BuildBands()
    {
        int rows = Mathf.Max(1, rowsPerHemisphere);
        float rowDeg = 90f / rows;

        var rowLon = new int[rows];
        totalCells = 0;
        for (int r = 0; r < rows; r++)
        {
            float latMid = (r + 0.5f) * rowDeg;
            rowLon[r] = LongitudeCountAt(latMid, equatorLongitudeCount, minLongitudeCount);
            totalCells += rowLon[r] * 2;
        }
        totalLatitudeRows = rows * 2;

        var bands = new List<RowBand>();
        int start = 0;
        for (int r = 1; r <= rows; r++)
        {
            if (r == rows || rowLon[r] != rowLon[start])
            {
                bands.Add(new RowBand { rowStart = start, rowEnd = r, lonCount = rowLon[start] });
                start = r;
            }
        }

        bandCount = bands.Count;
        var sb = new System.Text.StringBuilder();
        for (int i = 0; i < bands.Count; i++)
        {
            if (i > 0) sb.Append(" / ");
            sb.Append(string.Format("{0:0.#}-{1:0.#}°:{2}列",
                bands[i].rowStart * rowDeg, bands[i].rowEnd * rowDeg, bands[i].lonCount));
        }
        bandSummary = sb.ToString();
        return bands;
    }

    /// <summary>该纬度列数：cos 每减半一次，列数减半（DSP tropic 规则）。</summary>
    static int LongitudeCountAt(float latDeg, int equatorCount, int minCount)
    {
        float cos = Mathf.Cos(latDeg * Mathf.Deg2Rad);
        int k = 0;
        while (k < 16 && cos < Mathf.Pow(0.5f, k + 1)) k++;
        return Mathf.Max(minCount, equatorCount >> k);
    }

    /// <summary>大格列步长：取能整除该带列数的 2 的幂（保证大格线首尾对齐、不留窄格）。</summary>
    static int BigStepFor(int lonCount)
    {
        int step = 1;
        int target = Mathf.Max(1, lonCount / 25);
        while (step * 2 <= target && (lonCount % (step * 2)) == 0) step *= 2;
        return step;
    }

    static int MidStepFor(int lonCount)
    {
        int big = BigStepFor(lonCount);
        int mid = Mathf.Max(1, big / 4);
        return mid >= lonCount ? 1 : mid;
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

    void BuildGrid(List<RowBand> bands)
    {
        var gridRoot = new GameObject("Grid");
        gridRoot.transform.SetParent(transform, false);
        _generated.Add(gridRoot);

        _bigRoot = NewChild(gridRoot.transform, "GridBig");
        _midRoot = NewChild(gridRoot.transform, "GridMid");
        _fineRoot = NewChild(gridRoot.transform, "GridFine");

        var bigMat = bigLineMaterial != null ? bigLineMaterial : CreateFallbackLineMaterial(0.56f, 1f, 0.72f, 1f);
        var midMat = midLineMaterial != null ? midLineMaterial : CreateFallbackLineMaterial(0.42f, 1f, 0.6f, 0.8f);
        var fineMat = fineLineMaterial != null ? fineLineMaterial : CreateFallbackLineMaterial(0.36f, 1f, 0.56f, 0.55f);

        var big = new LineWriter(_bigRoot, bigMat, _generated);
        var mid = new LineWriter(_midRoot, midMat, _generated);
        var fine = new LineWriter(_fineRoot, fineMat, _generated);

        int rows = Mathf.Max(1, rowsPerHemisphere);
        float rowDeg = RowDeg;

        for (int hemi = 0; hemi < 2; hemi++)
        {
            float sign = hemi == 0 ? 1f : -1f;

            // —— 纬线（纬度圆）——
            for (int r = 0; r < rows; r++)
            {
                float lat = r * rowDeg;
                if (lat >= 89.999f) continue;
                if (hemi == 1 && r == 0) continue;   // 赤道南北共用，最后统一画一次

                bool isTropic = IsBandBoundary(bands, r);
                bool isSuper = (r % Mathf.Max(1, superBlockSize)) == 0;
                bool isBlock = (r % Mathf.Max(1, blockSize)) == 0;

                if (isTropic || isSuper)
                    AddLatitudeCircle(big, sign * lat, radius + bigLineLift);
                else if (isBlock)
                    AddLatitudeCircle(mid, sign * lat, radius + midLineLift);
                else
                    AddLatitudeCircle(fine, sign * lat, radius + fineLineLift);
            }

            // 赤道单独在 big 层画（半径为 0 的极点圆跳过）
            // —— 经线（按带分段，跨带不合并）——
            for (int b = 0; b < bands.Count; b++)
            {
                var band = bands[b];
                float lat0 = sign * band.rowStart * rowDeg;
                float lat1 = sign * band.rowEnd * rowDeg;
                if (Mathf.Abs(lat1 - lat0) < 1e-4f) continue;

                int lonCount = band.lonCount;
                int bigStep = BigStepFor(lonCount);
                int midStep = MidStepFor(lonCount);

                for (int j = 0; j < lonCount; j++)
                {
                    float lon = j * 360f / lonCount;
                    if (j % bigStep == 0)
                        AddMeridianArc(big, lon, lat0, lat1, radius + bigLineLift);
                    else if (j % midStep == 0)
                        AddMeridianArc(mid, lon, lat0, lat1, radius + midLineLift);
                    else
                        AddMeridianArc(fine, lon, lat0, lat1, radius + fineLineLift);
                }
            }
        }

        // 赤道（南北共用一条）
        AddLatitudeCircle(big, 0f, radius + bigLineLift);

        // 说明：不再额外画 45°/90° 主经线——列数取 2 的幂后，每带的 0°/45°/90° 本来
        // 就落在单元格边界上，各带的大格经线已经自然对齐；额外补线只会在
        // 除不尽时与已有经线错开半格，形成“很窄的格子”。

        big.Flush();
        mid.Flush();
        fine.Flush();
    }

    static Transform NewChild(Transform parent, string name)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        return go.transform;
    }

    static bool IsBandBoundary(List<RowBand> bands, int row)
    {
        for (int i = 1; i < bands.Count; i++)
        {
            if (bands[i].rowStart == row) return true;
        }
        return false;
    }

    /// <summary>整圈纬线：按 2° 弦段细分，避免弦线切进球体。</summary>
    void AddLatitudeCircle(LineWriter w, float latDeg, float r)
    {
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        float y = Mathf.Sin(lat) * r;
        float ring = cosLat * r;
        const int Steps = 180;
        Vector3 prev = new Vector3(ring, y, 0f);
        for (int s = 1; s <= Steps; s++)
        {
            float lon = Mathf.PI * 2f * s / Steps;
            var cur = new Vector3(ring * Mathf.Cos(lon), y, ring * Mathf.Sin(lon));
            w.Segment(prev, cur);
            prev = cur;
        }
    }

    /// <summary>经线弧：每段不超过 2°。</summary>
    void AddMeridianArc(LineWriter w, float lonDeg, float lat0Deg, float lat1Deg, float r)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float cosLon = Mathf.Cos(lon);
        float sinLon = Mathf.Sin(lon);
        int steps = Mathf.Max(1, Mathf.CeilToInt(Mathf.Abs(lat1Deg - lat0Deg) / 2f));

        Vector3 prev = Dir(lat0Deg, cosLon, sinLon) * r;
        for (int s = 1; s <= steps; s++)
        {
            float lat = Mathf.Lerp(lat0Deg, lat1Deg, (float)s / steps);
            var cur = Dir(lat, cosLon, sinLon) * r;
            w.Segment(prev, cur);
            prev = cur;
        }
    }

    static Vector3 Dir(float latDeg, float cosLon, float sinLon)
    {
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * cosLon, Mathf.Sin(lat), cosLat * sinLon);
    }

    static Material CreateFallbackLineMaterial(float cr, float cg, float cb, float alpha)
    {
        var shader = Shader.Find("StellarEra/PlanetGridLine");
        if (shader == null) shader = Shader.Find("Sprites/Default");
        return new Material(shader) { color = new Color(cr, cg, cb, alpha) };
    }

    /// <summary>按顶点上限切块写线网格（引擎无 32 位索引）。</summary>
    class LineWriter
    {
        readonly Transform _parent;
        readonly Material _material;
        readonly List<GameObject> _registry;
        readonly List<Vector3> _verts = new List<Vector3>();
        readonly List<Color> _colors = new List<Color>();
        readonly List<int> _idx = new List<int>();
        int _block;

        public LineWriter(Transform parent, Material material, List<GameObject> registry)
        {
            _parent = parent;
            _material = material;
            _registry = registry;
        }

        public void Segment(Vector3 a, Vector3 b)
        {
            if (_verts.Count + 2 > MaxVertsPerBlock) Flush();
            int s = _verts.Count;
            _verts.Add(a);
            _verts.Add(b);
            _colors.Add(Color.white);
            _colors.Add(Color.white);
            _idx.Add(s);
            _idx.Add(s + 1);
        }

        public void Flush()
        {
            if (_verts.Count == 0) return;

            string name = string.Format("{0}_Block{1:00}", _parent.name, _block++);
            var go = new GameObject(name);
            go.transform.SetParent(_parent, false);

            var mesh = new Mesh();
            mesh.name = name + "Mesh";
            mesh.SetVertices(_verts);
            mesh.SetColors(_colors);
            mesh.SetIndices(_idx.ToArray(), MeshTopology.Lines, 0);
            mesh.RecalculateBounds();

            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = _material;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;

            _registry.Add(go);
            _verts.Clear();
            _colors.Clear();
            _idx.Clear();
        }
    }

    /// <summary>当前配置下的球面积。</summary>
    public float SurfaceArea { get { return 4f * Mathf.PI * radius * radius; } }
}
