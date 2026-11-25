using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Demo3 星球网格建造 Demo 主控（审核定稿版）：
///   1. 传递 _PlanetRadius / _CellSize / _UsePolarCap / _PolarSectors / _BandLatMaxA/B；
///   2. 开启【上空间】或【下空间】时自动隐藏实体地表，纯净展示立体壳层与标尺；
///   3. 新增局部【立体细节】样块（8×8 格的 4m×4m×4m 上下立体网格 + 1m 挖层刻度）；
///   4. 统一管理并销毁所有动态 Mesh / Material / Texture2D，零显存泄漏。
/// </summary>
[DisallowMultipleComponent]
public class PlanetGridDemoController : MonoBehaviour
{
    public enum SpaceMode
    {
        None = 0,
        Upper = 1,
        Lower = 2,
    }

    [Header("网格配置（换星球只改这里）")]
    public PlanetGridConfig config = new PlanetGridConfig();

    [Header("配色")]
    public Color fineLineColor = new Color(0.32f, 0.78f, 1.0f, 1f);
    public Color chunkLineColor = new Color(0.58f, 0.96f, 1f, 1f);
    public Color bandLineColor = new Color(1f, 0.70f, 0.26f, 1f);
    public Color upperTint = new Color(0.18f, 0.62f, 1f, 1f);
    public Color lowerTint = new Color(1f, 0.42f, 0.22f, 1f);
    public Color rulerColor = new Color(0.35f, 0.85f, 1f, 0.22f);

    [Header("渲染密度")]
    [Range(4, 32)] public int sectorsPerBand = 12;
    [Range(8, 48)] public int lonSegmentsPerSector = 24;
    [Range(8, 48)] public int maxLatSegmentsPerBand = 24;

    public SpaceMode Mode { get; private set; }
    public bool LocalDetailOn { get; private set; }
    public DysonGridLayout Layout { get; private set; }
    public int SurfaceRendererCount { get; private set; }
    public int SurfaceVertexCount { get; private set; }

    readonly List<GameObject> _generated = new List<GameObject>();
    readonly List<Mesh> _generatedMeshes = new List<Mesh>();
    readonly List<Material> _generatedMaterials = new List<Material>();
    readonly List<MeshRenderer> _surfaceRenderers = new List<MeshRenderer>();
    readonly List<Vector3> _rulerPoints = new List<Vector3>();

    Transform _surfaceRoot;
    Transform _upperRoot;
    Transform _lowerRoot;
    Transform _localDetailRoot;
    GameObject _detailUpObj, _detailDnObj, _detailTicksObj;

    Material _surfaceMat;
    Material _upperBaseRefMat;
    Material _upperMat;
    Material _lowerMat;
    Material _bedrockMat;
    Material _rulerMat;
    Material _detailBaseMat, _detailUpMat, _detailDnMat, _detailTickMat;

    bool _built;
    GUIStyle _btnIdle, _btnUpOn, _btnDnOn, _btnDetOn, _tipStyle;
    Texture2D _btnNormalTex, _btnUpperTex, _btnLowerTex, _btnDetailTex;

    void Awake()
    {
        Build();
    }

    void OnDestroy()
    {
        ClearGenerated();
        DestroyAsset(_btnNormalTex);
        DestroyAsset(_btnUpperTex);
        DestroyAsset(_btnLowerTex);
        DestroyAsset(_btnDetailTex);
        _btnNormalTex = _btnUpperTex = _btnLowerTex = _btnDetailTex = null;
    }

    [ContextMenu("Rebuild Planet Grid")]
    public void Build()
    {
        ClearGenerated();
        config.Rebuild();

        Layout = new DysonGridLayout();
        Layout.Build(config);

        CreateMaterials();
        BuildSurface();
        BuildUpperSpace();
        BuildLowerSpace();
        BuildLocalDetailCage();

        _built = true;
        ApplyMode();
    }

    void ClearGenerated()
    {
        for (int i = 0; i < _generated.Count; i++) DestroyAsset(_generated[i]);
        for (int i = 0; i < _generatedMeshes.Count; i++) DestroyAsset(_generatedMeshes[i]);
        for (int i = 0; i < _generatedMaterials.Count; i++) DestroyAsset(_generatedMaterials[i]);

        _generated.Clear();
        _generatedMeshes.Clear();
        _generatedMaterials.Clear();
        _surfaceRenderers.Clear();
        SurfaceRendererCount = 0;
        SurfaceVertexCount = 0;
    }

    static void DestroyAsset(Object obj)
    {
        if (obj == null) return;
        if (Application.isPlaying) Destroy(obj);
        else DestroyImmediate(obj);
    }

    void CreateMaterials()
    {
        _surfaceMat = MakeMaterial("StellarEra/PlanetGridSurface", "GridSurface", new Color(0.016f, 0.038f, 0.068f, 1f));
        _upperBaseRefMat = MakeMaterial("StellarEra/PlanetGridShell", "GridUpperBaseRef", upperTint * 0.7f);
        _upperMat = MakeMaterial("StellarEra/PlanetGridShell", "GridUpperShell", upperTint);
        _lowerMat = MakeMaterial("StellarEra/PlanetGridShell", "GridLowerShell", lowerTint * 0.7f);
        _bedrockMat = MakeMaterial("StellarEra/PlanetGridShell", "GridBedrock", new Color(0.55f, 0.18f, 0.12f, 1f));
        _rulerMat = MakeMaterial("StellarEra/PlanetGridLine", "GridRuler", rulerColor);

        _detailBaseMat = MakeMaterial("StellarEra/PlanetGridLine", "DetailBase", new Color(1f, 0.94f, 0.54f, 0.95f));
        _detailUpMat = MakeMaterial("StellarEra/PlanetGridLine", "DetailUp", new Color(0.22f, 0.74f, 0.97f, 0.75f));
        _detailDnMat = MakeMaterial("StellarEra/PlanetGridLine", "DetailDn", new Color(0.98f, 0.45f, 0.09f, 0.75f));
        _detailTickMat = MakeMaterial("StellarEra/PlanetGridLine", "DetailTick1m", new Color(0.96f, 0.25f, 0.37f, 0.95f));

        ApplyGridUniforms(_surfaceMat, true);
        ApplyGridUniforms(_upperBaseRefMat, false);
        ApplyGridUniforms(_upperMat, false);
        ApplyGridUniforms(_lowerMat, false);
        ApplyGridUniforms(_bedrockMat, false);

        SetColor(_surfaceMat, "_FineColor", fineLineColor);
        SetColor(_surfaceMat, "_ChunkColor", chunkLineColor);
        SetColor(_surfaceMat, "_BandColor", bandLineColor);
        SetFloat(_surfaceMat, "_FineIntensity", 0.74f);

        SetColor(_upperBaseRefMat, "_LineColor", new Color(0.22f, 0.74f, 0.97f, 1f));
        SetColor(_upperBaseRefMat, "_TintColor", upperTint);
        SetColor(_upperBaseRefMat, "_RimColor", upperTint);

        SetColor(_upperMat, "_LineColor", new Color(0.55f, 0.92f, 1f, 1f));
        SetColor(_upperMat, "_TintColor", upperTint);
        SetColor(_upperMat, "_RimColor", upperTint);

        SetColor(_lowerMat, "_LineColor", new Color(1f, 0.65f, 0.35f, 1f));
        SetColor(_lowerMat, "_TintColor", lowerTint);
        SetColor(_lowerMat, "_RimColor", lowerTint);

        SetColor(_bedrockMat, "_LineColor", new Color(1f, 0.35f, 0.22f, 1f));
        SetColor(_bedrockMat, "_BandColor", new Color(1f, 0.55f, 0.3f, 1f));
        SetColor(_bedrockMat, "_TintColor", new Color(0.5f, 0.12f, 0.08f, 1f));
        SetColor(_bedrockMat, "_RimColor", new Color(0.9f, 0.25f, 0.15f, 1f));

        SetFloat(_upperBaseRefMat, "_ChunkSize", config.chunkSize * 4f);
        SetFloat(_upperMat, "_ChunkSize", config.chunkSize * 8f);
        SetFloat(_lowerMat, "_ChunkSize", config.chunkSize * 4f);
        SetFloat(_bedrockMat, "_ChunkSize", config.chunkSize * 4f);

        // 半透明壳层是加法混合；三层叠加时单个材质必须压暗，否则边缘会直接烧成白色。
        SetFloat(_upperBaseRefMat, "_Alpha", 0.006f);
        SetFloat(_upperBaseRefMat, "_LineIntensity", 0.10f);
        SetFloat(_upperBaseRefMat, "_BackfaceAtten", 0.06f);
        SetFloat(_upperBaseRefMat, "_ShowChunk", 0.35f);

        SetFloat(_upperMat, "_Alpha", 0.014f);
        SetFloat(_upperMat, "_LineIntensity", 0.20f);
        SetFloat(_upperMat, "_RimIntensity", 0.18f);
        SetFloat(_upperMat, "_BackfaceAtten", 0.10f);
        SetFloat(_upperMat, "_ShowChunk", 0.70f);

        SetFloat(_lowerMat, "_Alpha", 0.012f);
        SetFloat(_lowerMat, "_LineIntensity", 0.14f);
        SetFloat(_lowerMat, "_BandIntensity", 0.22f);
        SetFloat(_lowerMat, "_RimIntensity", 0.14f);
        SetFloat(_lowerMat, "_BackfaceAtten", 0.08f);
        SetFloat(_lowerMat, "_ShowChunk", 0f);

        SetFloat(_bedrockMat, "_Alpha", 0.035f);
        SetFloat(_bedrockMat, "_LineIntensity", 0.24f);
        SetFloat(_bedrockMat, "_BandIntensity", 0.32f);
        SetFloat(_bedrockMat, "_RimIntensity", 0.26f);
        SetFloat(_bedrockMat, "_BackfaceAtten", 0.12f);
        SetFloat(_bedrockMat, "_ShowChunk", 0f);
    }

    Material MakeMaterial(string shaderName, string matName, Color tint)
    {
        var sh = Shader.Find(shaderName);
        if (sh == null) sh = Shader.Find("Sprites/Default");
        var m = new Material(sh);
        m.name = matName;
        m.color = tint;
        _generatedMaterials.Add(m);
        return m;
    }

    static void SetColor(Material m, string prop, Color c)
    {
        if (m != null && m.HasProperty(prop)) m.SetColor(prop, c);
    }

    static void SetFloat(Material m, string prop, float v)
    {
        if (m != null && m.HasProperty(prop)) m.SetFloat(prop, v);
    }

    void ApplyGridUniforms(Material m, bool full)
    {
        if (m == null) return;
        int H = Mathf.Clamp(Layout.HemisphereBands, 1, 8);

        Vector4 latMaxA = Vector4.zero, latMaxB = Vector4.zero;
        Vector4 lonA = Vector4.zero, lonB = Vector4.zero;
        Vector4 rowA = Vector4.zero, rowB = Vector4.zero;
        for (int i = 0; i < 8; i++)
        {
            int k = Mathf.Min(i, H - 1);
            int bi = H + k;
            var b = Layout.Bands[bi];
            float latMax = Layout.HemisphereLatMaxDeg[k];
            if (i < 4) { latMaxA[i] = latMax; lonA[i] = b.lonCount; rowA[i] = b.rows; }
            else { latMaxB[i - 4] = latMax; lonB[i - 4] = b.lonCount; rowB[i - 4] = b.rows; }
        }

        m.SetFloat("_PlanetRadius", config.planetRadius);
        m.SetFloat("_CellSize", config.targetCellSize);
        m.SetFloat("_BandCount", H);
        m.SetVector("_BandLatMaxA", latMaxA);
        m.SetVector("_BandLatMaxB", latMaxB);
        m.SetVector("_BandLonA", lonA);
        m.SetVector("_BandLonB", lonB);
        m.SetVector("_BandRowsA", rowA);
        m.SetVector("_BandRowsB", rowB);
        m.SetFloat("_UsePolarCap", config.useAdaptiveLatitudeBands ? 1f : 0f);
        m.SetFloat("_PolarSectors", config.polarSectorCount);
        m.SetFloat("_ChunkSize", config.chunkSize);
        m.SetFloat("_FineWidth", 1.2f);
        m.SetFloat("_ChunkWidth", full ? 1.8f : 1.2f);
        m.SetFloat("_BandWidth", full ? 2.3f : 1.8f);
        m.SetFloat("_ShowFine", full ? 1f : 0f);
        m.SetFloat("_ShowChunk", 1f);
        m.SetFloat("_ShowBand", 1f);
        m.SetFloat("_ShowSpoke", full ? 1f : 0.35f);
        m.SetFloat("_SpokeCount", 8f);
    }

    void BuildSurface()
    {
        _surfaceRoot = NewRoot("GridSurface");
        float R = config.planetRadius;
        int sectors = Mathf.Clamp(sectorsPerBand, 4, 32);

        for (int bi = 0; bi < Layout.Bands.Length; bi++)
        {
            var band = Layout.Bands[bi];
            int lonSeg = Mathf.Clamp(Mathf.RoundToInt(band.lonCount / (float)sectors / 16f), 8, lonSegmentsPerSector);
            int latSeg = Mathf.Clamp(Mathf.RoundToInt(band.rows / 10f), 8, maxLatSegmentsPerBand);

            for (int s = 0; s < sectors; s++)
            {
                float lon0 = Mathf.PI * 2f * s / sectors;
                float lon1 = Mathf.PI * 2f * (s + 1) / sectors;
                var mesh = PlanetGridMeshBuilder.BuildBandSector(R, band.latMin, band.latMax, lon0, lon1, lonSeg, latSeg);
                mesh.name = string.Format("Band{0:00}_S{1:00}", bi, s);
                _generatedMeshes.Add(mesh);

                var go = new GameObject(mesh.name);
                go.transform.SetParent(_surfaceRoot, false);
                var mf = go.AddComponent<MeshFilter>();
                mf.sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = _surfaceMat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = false;

                _generated.Add(go);
                _surfaceRenderers.Add(mr);
                SurfaceVertexCount += mesh.vertexCount;
            }
        }
        SurfaceRendererCount = _surfaceRenderers.Count;
    }

    void BuildUpperSpace()
    {
        _upperRoot = NewRoot("UpperSpace");
        float R = config.planetRadius;
        float u = config.UpperThickness;

        AddShell(_upperRoot, "UpperBaseRef", R, _upperBaseRefMat, 128, 64);
        AddShell(_upperRoot, "UpperMid", R + u * 0.5f, _upperMat, 128, 64);
        AddShell(_upperRoot, "UpperTop", config.UpperRadius, _upperMat, 160, 80);

        BuildBandRulers(_upperRoot, "UpperRulers", R, config.UpperRadius);
        _upperRoot.gameObject.SetActive(false);
    }

    void BuildLowerSpace()
    {
        _lowerRoot = NewRoot("LowerSpace");
        float R = config.planetRadius;
        float d = config.LowerThickness;

        AddShell(_lowerRoot, "LowerBaseRef", R, _lowerMat, 128, 64);
        AddShell(_lowerRoot, "LowerMid", R - d * 0.5f, _lowerMat, 128, 64);
        AddShell(_lowerRoot, "Bedrock", config.LowerRadius, _bedrockMat, 128, 64);

        BuildBandRulers(_lowerRoot, "LowerRulers", R, config.LowerRadius);
        _lowerRoot.gameObject.SetActive(false);
    }

    void BuildBandRulers(Transform parent, string name, float r0, float r1)
    {
        _rulerPoints.Clear();

        // 只保留 8 条固定经向标尺，并在自适应带边界处断开成高度刻度。
        // 旧版按 Chunk 角点生成，靠近两极时成百条线汇聚成一个亮斑，反而看不清壳层。
        int meridianCount = 8;
        for (int m = 0; m < meridianCount; m++)
        {
            float lon = 360f * m / meridianCount;
            for (int k = 0; k < Layout.HemisphereBands; k++)
            {
                float absLat = (k == 0) ? 0f : Layout.HemisphereLatMaxDeg[k - 1];
                AddRulerAtLat(lon, absLat, r0, r1);
                if (absLat > 0.01f) AddRulerAtLat(lon, -absLat, r0, r1);
            }
        }
        AddLines(parent, name, _rulerPoints, _rulerMat);
    }

    void AddRulerAtLat(float lon, float lat, float r0, float r1)
    {
        Vector3 dir = DysonGridLayout.LatLonToDir(lat, lon);
        _rulerPoints.Add(dir * r0);
        _rulerPoints.Add(dir * r1);
    }

    /// <summary>构建局部 8×8 格（32m×32m）上下立体网格样块（4m 立方体 + 1m 挖掘细分层）。</summary>
    void BuildLocalDetailCage()
    {
        _localDetailRoot = NewRoot("LocalDetailCage");
        float R = config.planetRadius;
        float cellDeg = (config.targetCellSize / R) * Mathf.Rad2Deg;
        int gridN = 8;
        int layers = 6;
        float cubeH = config.voxelCubeHeight;
        float digH = config.digLayerHeight;

        Vector3 DirAt(int ix, int iz)
        {
            float lat = (iz - gridN * 0.5f) * cellDeg;
            float lon = (ix - gridN * 0.5f) * cellDeg;
            return DysonGridLayout.LatLonToDir(lat, lon);
        }

        var basePts = new List<Vector3>();
        var upPts = new List<Vector3>();
        var dnPts = new List<Vector3>();
        var tickPts = new List<Vector3>();

        for (int i = 0; i <= gridN; i++)
        {
            for (int j = 0; j < gridN; j++)
            {
                basePts.Add(DirAt(i, j) * R); basePts.Add(DirAt(i, j + 1) * R);
                basePts.Add(DirAt(j, i) * R); basePts.Add(DirAt(j + 1, i) * R);
            }
        }

        for (int k = 1; k <= layers; k++)
        {
            float ru = R + k * cubeH;
            float rd = R - k * cubeH;
            for (int i = 0; i <= gridN; i++)
            {
                for (int j = 0; j < gridN; j++)
                {
                    upPts.Add(DirAt(i, j) * ru); upPts.Add(DirAt(i, j + 1) * ru);
                    upPts.Add(DirAt(j, i) * ru); upPts.Add(DirAt(j + 1, i) * ru);
                    dnPts.Add(DirAt(i, j) * rd); dnPts.Add(DirAt(i, j + 1) * rd);
                    dnPts.Add(DirAt(j, i) * rd); dnPts.Add(DirAt(j + 1, i) * rd);
                }
            }
        }

        float ruTop = R + layers * cubeH;
        float rdBot = R - layers * cubeH;
        for (int i = 0; i <= gridN; i += 2)
        {
            for (int j = 0; j <= gridN; j += 2)
            {
                Vector3 d = DirAt(i, j);
                upPts.Add(d * R); upPts.Add(d * ruTop);
                dnPts.Add(d * R); dnPts.Add(d * rdBot);
            }
        }

        for (int m = 1; m <= 8; m++)
        {
            float rad = R - m * digH;
            Vector3 a = DirAt(0, 0) * rad, b = DirAt(1, 0) * rad, c = DirAt(1, 1) * rad, d = DirAt(0, 1) * rad;
            tickPts.Add(a); tickPts.Add(b); tickPts.Add(b); tickPts.Add(c);
            tickPts.Add(c); tickPts.Add(d); tickPts.Add(d); tickPts.Add(a);
        }

        AddLines(_localDetailRoot, "DetailBase", basePts, _detailBaseMat);
        _detailUpObj = AddLines(_localDetailRoot, "DetailUp4m", upPts, _detailUpMat);
        _detailDnObj = AddLines(_localDetailRoot, "DetailDn4m", dnPts, _detailDnMat);
        _detailTicksObj = AddLines(_localDetailRoot, "DetailDig1m", tickPts, _detailTickMat);

        _localDetailRoot.gameObject.SetActive(false);
    }

    Transform NewRoot(string name)
    {
        var go = new GameObject(name);
        go.transform.SetParent(transform, false);
        _generated.Add(go);
        return go.transform;
    }

    void AddShell(Transform parent, string name, float radius, Material mat, int lonSeg, int latSeg)
    {
        var mesh = PlanetGridMeshBuilder.BuildSphere(radius, lonSeg, latSeg);
        _generatedMeshes.Add(mesh);
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
        _generated.Add(go);
    }

    GameObject AddLines(Transform parent, string name, List<Vector3> points, Material mat)
    {
        var mesh = PlanetGridMeshBuilder.BuildLineMesh(points);
        if (mesh == null) return null;
        _generatedMeshes.Add(mesh);
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
        _generated.Add(go);
        return go;
    }

    public void SetMode(SpaceMode mode) { Mode = mode; if (_built) ApplyMode(); }
    public void ToggleMode(SpaceMode mode) { SetMode(Mode == mode ? SpaceMode.None : mode); }
    public void ToggleLocalDetail() { LocalDetailOn = !LocalDetailOn; if (_built) ApplyMode(); }

    void ApplyMode()
    {
        bool upper = Mode == SpaceMode.Upper;
        bool lower = Mode == SpaceMode.Lower;

        // 上下空间或立体细节开启时隐藏实体星球地表
        if (_surfaceRoot != null) _surfaceRoot.gameObject.SetActive(!upper && !lower && !LocalDetailOn);
        if (_upperRoot != null) _upperRoot.gameObject.SetActive(upper && !LocalDetailOn);
        if (_lowerRoot != null) _lowerRoot.gameObject.SetActive(lower && !LocalDetailOn);
        if (_localDetailRoot != null) _localDetailRoot.gameObject.SetActive(LocalDetailOn);

        if (LocalDetailOn)
        {
            if (_detailUpObj != null) _detailUpObj.SetActive(!lower);
            if (_detailDnObj != null) _detailDnObj.SetActive(!upper);
            if (_detailTicksObj != null) _detailTicksObj.SetActive(!upper);
        }
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.U)) ToggleMode(SpaceMode.Upper);
        if (Input.GetKeyDown(KeyCode.L)) ToggleMode(SpaceMode.Lower);
        if (Input.GetKeyDown(KeyCode.V)) ToggleLocalDetail();
    }

    void OnGUI()
    {
        if (!_built) return;
        EnsureStyles();

        float w = 188f, h = 54f, gap = 12f;
        float total = w * 3f + gap * 2f;
        float x = (Screen.width - total) * 0.5f;
        float y = Screen.height - h - 42f;

        var old = GUI.color;
        GUI.color = new Color(0.02f, 0.05f, 0.08f, 0.72f);
        GUI.DrawTexture(new Rect(x - 14f, y - 10f, total + 28f, h + 20f), Texture2D.whiteTexture);
        GUI.color = old;

        string upLabel = Mode == SpaceMode.Upper ? "上空间 · 开" : string.Format("上空间 +{0:0.#}%R", config.upperSpaceRatio * 100f);
        string dnLabel = Mode == SpaceMode.Lower ? "下空间 · 开" : string.Format("下空间 -{0:0.#}%R", config.lowerSpaceRatio * 100f);
        string detLabel = LocalDetailOn ? "退出立体细节" : "立体细节 4m/1m";

        if (GUI.Button(new Rect(x, y, w, h), upLabel, Mode == SpaceMode.Upper ? _btnUpOn : _btnIdle)) ToggleMode(SpaceMode.Upper);
        if (GUI.Button(new Rect(x + w + gap, y, w, h), dnLabel, Mode == SpaceMode.Lower ? _btnDnOn : _btnIdle)) ToggleMode(SpaceMode.Lower);
        if (GUI.Button(new Rect(x + (w + gap) * 2f, y, w, h), detLabel, LocalDetailOn ? _btnDetOn : _btnIdle)) ToggleLocalDetail();

        GUI.Label(new Rect(x - 40f, y + h + 6f, total + 80f, 22f),
            "U 上空间 · L 下空间(自动隐藏地表) · V 立体细节 · Esc 返回主菜单", _tipStyle);
    }

    void EnsureStyles()
    {
        if (_btnIdle != null) return;
        _btnNormalTex = SolidTex(new Color(0.10f, 0.18f, 0.26f, 0.95f));
        _btnUpperTex = SolidTex(new Color(0.10f, 0.42f, 0.62f, 0.98f));
        _btnLowerTex = SolidTex(new Color(0.55f, 0.28f, 0.12f, 0.98f));
        _btnDetailTex = SolidTex(new Color(0.30f, 0.24f, 0.64f, 0.98f));

        _btnIdle = MakeBtnStyle(_btnNormalTex, 18);
        _btnUpOn = MakeBtnStyle(_btnUpperTex, 18);
        _btnDnOn = MakeBtnStyle(_btnLowerTex, 18);
        _btnDetOn = MakeBtnStyle(_btnDetailTex, 18);
        _tipStyle = MakeBtnStyle(null, 13);
        _tipStyle.normal.textColor = new Color(0.62f, 0.80f, 0.88f, 0.95f);
    }

    static GUIStyle MakeBtnStyle(Texture2D bg, int fontSize)
    {
        var st = new GUIStyle(GUI.skin.button)
        {
            fontSize = fontSize,
            fontStyle = fontSize >= 16 ? FontStyle.Bold : FontStyle.Normal,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.85f, 0.96f, 1f, 1f) },
            hover = { textColor = Color.white },
            active = { textColor = Color.white },
        };
        if (bg != null) { st.normal.background = bg; st.hover.background = bg; st.active.background = bg; }
        return st;
    }

    static Texture2D SolidTex(Color c)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, c);
        t.Apply();
        return t;
    }

    public string StatsLine1()
    {
        if (Layout == null) return "（未构建）";
        return string.Format(
            "直径 {0:0.#} km   赤道 {1} 格 × {2:0.00} m   极心 {3} 三角(r0={4:0.00}m, 16m²)",
            config.planetRadius * 2f / 1000f, config.equatorLongitudeCount, config.equatorCellWidth,
            config.polarSectorCount, config.PolarCoreRadiusMeters);
    }

    public string StatsLine2()
    {
        if (Layout == null) return "";
        return string.Format(
            "单半球 {0} 带（自适应+极心等面积）   Chunk {1:0.#} 万   格子 {2:0.#} 万   Renderer {3}",
            Layout.HemisphereBands, Layout.TotalChunks / 10000f, Layout.TotalCells / 10000f, SurfaceRendererCount);
    }

    public string StatsLine3()
    {
        return string.Format(
            "上空间 +{0:0.#} m（{1:0.#}%R）  下空间 -{2:0.#} m（{3:0.#}%R）  挖层 {4:0.#}m / 立体块 {5:0.#}m",
            config.UpperThickness, config.upperSpaceRatio * 100f,
            config.LowerThickness, config.lowerSpaceRatio * 100f,
            config.digLayerHeight, config.voxelCubeHeight);
    }
}
