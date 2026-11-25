using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Demo6 星球网格表现层：把 Demo3 审核定稿的 PlanetGridConfig / DysonGridLayout 接到实体星球上。
/// 地表网格直接由 VertexColorLit.shader 按像素绘制（跟随真实高程，不额外生成贴地壳）；
/// 上空间与下空间各生成 2~3 层半透明壳与稀疏径向标尺，可独立开关、可同时显示。
/// 不做：不修改地形数据、不生成逐格 GameObject、不处理寻路；UI 由 PlanetBlueprintOverlay 负责。
/// </summary>
[DisallowMultipleComponent]
public class PlanetGridOverlay : MonoBehaviour
{
    [Header("星球")]
    public PlanetManager planet;

    [Header("网格配置（半径在构建时取 PlanetManager.radius）")]
    public PlanetGridConfig config = new PlanetGridConfig();

    [Header("配色")]
    public Color upperTint = new Color(0.10f, 0.52f, 0.95f, 1f);
    public Color upperLine = new Color(0.55f, 0.92f, 1f, 1f);
    public Color lowerTint = new Color(0.95f, 0.40f, 0.16f, 1f);
    public Color lowerLine = new Color(1f, 0.65f, 0.30f, 1f);
    public Color bedrockTint = new Color(0.52f, 0.13f, 0.08f, 1f);
    public Color surfaceTint = new Color(0.48f, 0.50f, 0.52f, 1f);
    public Color surfaceLine = new Color(0.78f, 0.80f, 0.82f, 1f);
    public Color rulerColor = new Color(0.35f, 0.85f, 1f, 0.22f);

    public DysonGridLayout Layout { get; private set; }
    public bool IsBuilt { get; private set; }
    public bool SurfaceGridOn { get; private set; }
    public bool UpperGridOn { get; private set; }
    public bool LowerGridOn { get; private set; }
    public bool PlanetHidden { get; private set; }
    public float UpperThickness { get { return config.UpperThickness; } }
    public float LowerThickness { get { return config.LowerThickness; } }

    readonly List<GameObject> _generated = new List<GameObject>();
    readonly List<Mesh> _meshes = new List<Mesh>();
    readonly List<Material> _materials = new List<Material>();
    Transform _upperRoot;
    Transform _lowerRoot;
    Transform _surfaceRoot;
    Material _upperMat;
    Material _lowerMat;
    Material _bedrockMat;
    Material _surfaceMat;
    Material _rulerMat;
    float _builtRadius = -1f;

    void Awake()
    {
        if (planet == null) planet = GetComponent<PlanetManager>();
        if (planet == null) planet = FindObjectOfType<PlanetManager>();
    }

    void Update()
    {
        if (planet == null) return;
        if (!planet.IsBuilt) return;
        if (!IsBuilt || Mathf.Abs(_builtRadius - planet.radius) > 0.01f)
            Build();
    }

    public void Build()
    {
        if (planet == null || !planet.IsBuilt) return;
        ClearGenerated();

        config.planetRadius = planet.radius;
        if (config.targetCellSize <= 0.01f) config.targetCellSize = 4f;
        if (config.chunkSize < 4) config.chunkSize = 16;
        if (config.hemisphereBandCount < 2) config.hemisphereBandCount = 7;
        config.useAdaptiveLatitudeBands = true;
        config.polarCapStartLat = Mathf.Clamp(config.polarCapStartLat <= 0f ? 84f : config.polarCapStartLat, 75f, 88f);
        config.polarSectorCount = Mathf.Clamp(config.polarSectorCount < 4 ? 8 : config.polarSectorCount, 4, 12);

        Layout = new DysonGridLayout();
        Layout.Build(config);

        _upperMat = MakeMaterial("StellarEra/PlanetGridShell", "Demo6UpperGrid", upperTint, upperLine);
        _lowerMat = MakeMaterial("StellarEra/PlanetGridShell", "Demo6LowerGrid", lowerTint, lowerLine);
        _bedrockMat = MakeMaterial("StellarEra/PlanetGridShell", "Demo6BedrockGrid", bedrockTint, lowerLine);
        _surfaceMat = MakeMaterial("StellarEra/PlanetGridShell", "Demo6SurfaceGrid", surfaceTint, surfaceLine);
        _rulerMat = MakeMaterial("StellarEra/PlanetGridLine", "Demo6GridRuler", rulerColor, rulerColor);

        // 壳层在整星视角下线距只有几像素；用 8×Chunk（128m）作为主网格，避免远景叠成白团。
        ApplyGridUniforms(_upperMat, false, 8f);
        ApplyGridUniforms(_lowerMat, false, 8f);
        ApplyGridUniforms(_bedrockMat, false, 8f);
        ApplyGridUniforms(_surfaceMat, false, 8f);
        // 灰色球体基准：偏冷灰、弱菲涅尔，避免中心发白糊团。
        if (_surfaceMat.HasProperty("_RimIntensity")) _surfaceMat.SetFloat("_RimIntensity", 0.18f);
        if (_surfaceMat.HasProperty("_RimColor")) _surfaceMat.SetColor("_RimColor", new Color(0.55f, 0.58f, 0.62f, 1f));
        if (_surfaceMat.HasProperty("_BandColor")) _surfaceMat.SetColor("_BandColor", new Color(0.70f, 0.74f, 0.78f, 1f));
        if (_surfaceMat.HasProperty("_Alpha")) _surfaceMat.SetFloat("_Alpha", 0.014f);
        if (_surfaceMat.HasProperty("_LineIntensity")) _surfaceMat.SetFloat("_LineIntensity", 0.34f);

        BuildShells();
        PushGlobalUniforms();
        ApplyVisibility();
        IsBuilt = true;
        _builtRadius = planet.radius;
        Debug.Log("[Demo6Grid] built " + StatsLine());
    }

    Material MakeMaterial(string shaderName, string name, Color tint, Color line)
    {
        var sh = Shader.Find(shaderName);
        if (sh == null) sh = Shader.Find("Sprites/Default");
        var m = new Material(sh) { name = name };
        m.SetColor("_Color", tint);
        if (m.HasProperty("_TintColor")) m.SetColor("_TintColor", tint);
        if (m.HasProperty("_LineColor")) m.SetColor("_LineColor", line);
        if (m.HasProperty("_BandColor")) m.SetColor("_BandColor", new Color(1f, 0.70f, 0.26f, 1f));
        m.SetFloat("_Alpha", shaderName.Contains("Line") ? 1f : 0.010f);
        m.SetFloat("_LineIntensity", shaderName.Contains("Line") ? 1f : 0.26f);
        m.SetFloat("_BackfaceAtten", 0.10f);
        // 压低壳层边缘菲涅尔，避免远景极点/轮廓过曝成白团。
        if (m.HasProperty("_RimIntensity")) m.SetFloat("_RimIntensity", 0.22f);
        if (m.HasProperty("_RimPower")) m.SetFloat("_RimPower", 2.8f);
        _materials.Add(m);
        return m;
    }

    void ApplyGridUniforms(Material m, bool fine, float chunkMultiplier)
    {
        if (m == null || Layout == null) return;
        int H = Mathf.Clamp(Layout.HemisphereBands, 1, 8);
        Vector4 latA = Vector4.zero, latB = Vector4.zero;
        Vector4 lonA = Vector4.zero, lonB = Vector4.zero;
        Vector4 rowA = Vector4.zero, rowB = Vector4.zero;
        for (int i = 0; i < 8; i++)
        {
            int k = Mathf.Min(i, H - 1);
            var b = Layout.Bands[H + k];
            float lat = Layout.HemisphereLatMaxDeg[k];
            if (i < 4) { latA[i] = lat; lonA[i] = b.lonCount; rowA[i] = b.rows; }
            else { latB[i - 4] = lat; lonB[i - 4] = b.lonCount; rowB[i - 4] = b.rows; }
        }
        m.SetFloat("_PlanetRadius", config.planetRadius);
        m.SetFloat("_CellSize", config.targetCellSize);
        m.SetFloat("_BandCount", H);
        m.SetVector("_BandLatMaxA", latA);
        m.SetVector("_BandLatMaxB", latB);
        m.SetVector("_BandLonA", lonA);
        m.SetVector("_BandLonB", lonB);
        m.SetVector("_BandRowsA", rowA);
        m.SetVector("_BandRowsB", rowB);
        m.SetFloat("_UsePolarCap", 1f);
        m.SetFloat("_PolarSectors", config.polarSectorCount);
        m.SetFloat("_ChunkSize", config.chunkSize * chunkMultiplier);
        m.SetFloat("_FineWidth", 1.2f);
        m.SetFloat("_ChunkWidth", 1.6f);
        m.SetFloat("_BandWidth", 2.1f);
        m.SetFloat("_ShowFine", fine ? 1f : 0f);
        m.SetFloat("_ShowChunk", 1f);
        m.SetFloat("_ShowBand", 1f);
        m.SetFloat("_ShowSpoke", 0.35f);
        m.SetFloat("_SpokeCount", 8f);
        m.SetFloat("_ZoneStrength", 0f);
    }

    void PushGlobalUniforms()
    {
        if (Layout == null) return;
        int H = Mathf.Clamp(Layout.HemisphereBands, 1, 8);
        Vector4 latA = Vector4.zero, latB = Vector4.zero;
        Vector4 lonA = Vector4.zero, lonB = Vector4.zero;
        Vector4 rowA = Vector4.zero, rowB = Vector4.zero;
        for (int i = 0; i < 8; i++)
        {
            int k = Mathf.Min(i, H - 1);
            var b = Layout.Bands[H + k];
            float lat = Layout.HemisphereLatMaxDeg[k];
            if (i < 4) { latA[i] = lat; lonA[i] = b.lonCount; rowA[i] = b.rows; }
            else { latB[i - 4] = lat; lonB[i - 4] = b.lonCount; rowB[i - 4] = b.rows; }
        }
        Shader.SetGlobalFloat("_PlanetRadius", config.planetRadius);
        Shader.SetGlobalFloat("_CellSize", config.targetCellSize);
        Shader.SetGlobalFloat("_BandCount", H);
        Shader.SetGlobalVector("_BandLatMaxA", latA);
        Shader.SetGlobalVector("_BandLatMaxB", latB);
        Shader.SetGlobalVector("_BandLonA", lonA);
        Shader.SetGlobalVector("_BandLonB", lonB);
        Shader.SetGlobalVector("_BandRowsA", rowA);
        Shader.SetGlobalVector("_BandRowsB", rowB);
        Shader.SetGlobalFloat("_UsePolarCap", 1f);
        Shader.SetGlobalFloat("_PolarSectors", config.polarSectorCount);
        Shader.SetGlobalFloat("_ChunkSize", config.chunkSize);
        Shader.SetGlobalFloat("_FineWidth", 2.4f);
        Shader.SetGlobalFloat("_ChunkWidth", 2.0f);
        Shader.SetGlobalFloat("_BandWidth", 2.3f);
        Shader.SetGlobalFloat("_ShowFine", 1f);
        Shader.SetGlobalFloat("_ShowChunk", 1f);
        Shader.SetGlobalFloat("_ShowBand", 1f);
        Shader.SetGlobalFloat("_ShowSpoke", 1f);
        Shader.SetGlobalFloat("_SpokeCount", 8f);
        Shader.SetGlobalFloat("_GridSurfaceOn", SurfaceGridOn ? 1f : 0f);
        Shader.SetGlobalFloat("_BlueprintStyle", _blueprintStyle ? 1f : 0f);
    }

    bool _blueprintStyle;

    public void SetBlueprintStyle(bool on)
    {
        _blueprintStyle = on;
        Shader.SetGlobalFloat("_BlueprintStyle", on ? 1f : 0f);
    }

    public void SetSurfaceGrid(bool on)
    {
        SurfaceGridOn = on;
        Shader.SetGlobalFloat("_GridSurfaceOn", on ? 1f : 0f);
        // 4m 细格画在地表上；草地几何会盖住线段。开地表网格时关草，避免被挡。
        ApplyVisibility();
    }

    public void SetUpperGrid(bool on)
    {
        UpperGridOn = on;
        ApplyVisibility();
    }

    public void SetLowerGrid(bool on)
    {
        LowerGridOn = on;
        ApplyVisibility();
    }

    public void SetPlanetHidden(bool hidden)
    {
        PlanetHidden = hidden;
        if (planet != null) planet.SetTerrainVisible(!hidden);
        // 彻底关掉大气穹顶：否则中心会留下黑色行星圆盘，看起来像“中间发空”。
        var atmo = planet != null ? planet.GetComponent<AtmosphereManager>() : null;
        if (atmo == null) atmo = FindObjectOfType<AtmosphereManager>();
        if (atmo != null) atmo.SetVisible(!hidden);
        // 隐藏星球时建筑样块与村民可保留（审核要对照网格），不强制关掉 props。
        ApplyVisibility();
    }

    public void SetZonePreview(bool on)
    {
        if (_upperMat != null) _upperMat.SetFloat("_ZoneStrength", on ? 0.35f : 0f);
        if (_lowerMat != null) _lowerMat.SetFloat("_ZoneStrength", on ? 0.35f : 0f);
        if (_bedrockMat != null) _bedrockMat.SetFloat("_ZoneStrength", on ? 0.35f : 0f);
        if (_surfaceMat != null) _surfaceMat.SetFloat("_ZoneStrength", on ? 0.35f : 0f);
    }

    void ApplyVisibility()
    {
        if (_upperRoot != null) _upperRoot.gameObject.SetActive(UpperGridOn);
        if (_lowerRoot != null) _lowerRoot.gameObject.SetActive(LowerGridOn);
        // 灰色基准：隐藏星球时显示。
        // 地表 4m 细格：星球显示且开地表网格时，也叠一层带细格的壳，盖在草地之上不被挡。
        bool showSurfaceShell = PlanetHidden || SurfaceGridOn;
        if (_surfaceRoot != null) _surfaceRoot.gameObject.SetActive(showSurfaceShell);
        ApplySurfaceShellStyle();
        ApplyGrassOcclusion();
    }

    void ApplySurfaceShellStyle()
    {
        if (_surfaceMat == null) return;
        if (PlanetHidden)
        {
            // 隐藏星球：灰色稀疏基准，不画 4m 细格（远景防糊）。
            ApplyGridUniforms(_surfaceMat, false, 8f);
            _surfaceMat.SetColor("_TintColor", surfaceTint);
            _surfaceMat.SetColor("_LineColor", surfaceLine);
            if (_surfaceMat.HasProperty("_RimIntensity")) _surfaceMat.SetFloat("_RimIntensity", 0.18f);
            if (_surfaceMat.HasProperty("_Alpha")) _surfaceMat.SetFloat("_Alpha", 0.014f);
            if (_surfaceMat.HasProperty("_LineIntensity")) _surfaceMat.SetFloat("_LineIntensity", 0.34f);
        }
        else if (SurfaceGridOn)
        {
            // 星球显示 + 地表网格：亮白 4m 细格叠在地表之上，不被草地挡住。
            ApplyGridUniforms(_surfaceMat, true, 1f);
            _surfaceMat.SetColor("_TintColor", new Color(0.85f, 0.90f, 0.95f, 1f));
            _surfaceMat.SetColor("_LineColor", new Color(0.98f, 0.99f, 1f, 1f));
            if (_surfaceMat.HasProperty("_RimIntensity")) _surfaceMat.SetFloat("_RimIntensity", 0.08f);
            if (_surfaceMat.HasProperty("_Alpha")) _surfaceMat.SetFloat("_Alpha", 0.004f);
            if (_surfaceMat.HasProperty("_LineIntensity")) _surfaceMat.SetFloat("_LineIntensity", 0.55f);
            if (_surfaceMat.HasProperty("_FineWidth")) _surfaceMat.SetFloat("_FineWidth", 2.2f);
        }
    }

    void ApplyGrassOcclusion()
    {
        // 只有上下空间壳层允许“挡住”视线；地表 4m 格开启时关掉草地，避免草叶盖住细线。
        bool grassOk = !PlanetHidden && !SurfaceGridOn;
        if (planet != null)
        {
            var grass = planet.transform.Find("GrassField");
            if (grass != null && grass.gameObject.activeSelf != grassOk)
                grass.gameObject.SetActive(grassOk);
        }
        var gm = FindObjectOfType<GrassManager>();
        if (gm != null && gm.enabled != grassOk) gm.enabled = grassOk;
    }

    void BuildShells()
    {
        float R = config.planetRadius;
        float u = config.UpperThickness;
        float d = config.LowerThickness;

        // 球体基准 / 地表细格壳：略抬到 R+0.8m，盖过草叶高度，避免被草地挡住或与地表 Z 打架。
        // 隐藏星球时仍贴近 R 作为灰色边界；显示星球+地表网格时同一壳画 4m 细线。
        _surfaceRoot = NewRoot("Demo6SurfaceBaseline");
        AddShell(_surfaceRoot, "SurfaceBaseline", R + 0.8f, _surfaceMat, 160, 80);

        _upperRoot = NewRoot("Demo6UpperGrid");
        AddShell(_upperRoot, "UpperMid", R + u * 0.5f, _upperMat, 128, 64);
        AddShell(_upperRoot, "UpperTop", R + u, _upperMat, 160, 80);
        BuildRulers(_upperRoot, "UpperRulers", R, R + u);

        _lowerRoot = NewRoot("Demo6LowerGrid");
        // 下层不再贴 R-1.5 叠一层（易与灰色基准打架成黑盘），从中层起画。
        AddShell(_lowerRoot, "LowerMid", R - d * 0.5f, _lowerMat, 128, 64);
        AddShell(_lowerRoot, "Bedrock", Mathf.Max(1f, R - d), _bedrockMat, 128, 64);
        BuildRulers(_lowerRoot, "LowerRulers", R, Mathf.Max(1f, R - d));
    }

    Transform NewRoot(string name)
    {
        var go = new GameObject(name);
        go.transform.SetParent(planet.transform, false);
        _generated.Add(go);
        return go.transform;
    }

    void AddShell(Transform parent, string name, float radius, Material mat, int lonSeg, int latSeg)
    {
        var mesh = PlanetGridMeshBuilder.BuildSphere(radius, lonSeg, latSeg);
        _meshes.Add(mesh);
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = ShadowCastingMode.Off;
        mr.receiveShadows = false;
        _generated.Add(go);
    }

    void BuildRulers(Transform parent, string name, float r0, float r1)
    {
        var pts = new List<Vector3>();
        int meridianCount = 8;
        for (int m = 0; m < meridianCount; m++)
        {
            float lon = 360f * m / meridianCount;
            for (int k = 0; k < Layout.HemisphereBands; k++)
            {
                float lat = (k == 0) ? 0f : Layout.HemisphereLatMaxDeg[k - 1];
                AddRulerLat(pts, lat, lon, r0, r1);
                if (lat > 0.01f) AddRulerLat(pts, -lat, lon, r0, r1);
            }
        }
        var mesh = PlanetGridMeshBuilder.BuildLineMesh(pts);
        if (mesh == null) return;
        _meshes.Add(mesh);
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = _rulerMat;
        mr.shadowCastingMode = ShadowCastingMode.Off;
        mr.receiveShadows = false;
        _generated.Add(go);
    }

    static void AddRulerLat(List<Vector3> pts, float lat, float lon, float r0, float r1)
    {
        Vector3 dir = DysonGridLayout.LatLonToDir(lat, lon);
        pts.Add(dir * r0);
        pts.Add(dir * r1);
    }

    void ClearGenerated()
    {
        for (int i = 0; i < _generated.Count; i++) DestroyAsset(_generated[i]);
        for (int i = 0; i < _meshes.Count; i++) DestroyAsset(_meshes[i]);
        for (int i = 0; i < _materials.Count; i++) DestroyAsset(_materials[i]);
        _generated.Clear();
        _meshes.Clear();
        _materials.Clear();
        IsBuilt = false;
    }

    static void DestroyAsset(Object obj)
    {
        if (obj == null) return;
        if (Application.isPlaying) Destroy(obj);
        else DestroyImmediate(obj);
    }

    void OnDestroy()
    {
        ClearGenerated();
        Shader.SetGlobalFloat("_GridSurfaceOn", 0f);
        Shader.SetGlobalFloat("_BlueprintStyle", 0f);
        Shader.SetGlobalFloat("_BlueprintOn", 0f);
        Shader.SetGlobalFloat("_BlueprintDesat", 0f);
    }

    public string StatsLine()
    {
        if (Layout == null) return "网格未构建";
        return string.Format("R={0}m  赤道 {1}×{2:0.00}m  极心 {3}三角(r0={4:0.0}m)  Chunk {5}  格 {6}",
            config.planetRadius, config.equatorLongitudeCount, config.equatorCellWidth,
            config.polarSectorCount, config.PolarCoreRadiusMeters,
            Layout.TotalChunks, Layout.TotalCells);
    }
}
