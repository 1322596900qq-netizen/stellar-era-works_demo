using System.Collections.Generic;
using UnityEngine;

/// <summary>寻路展示的播放阶段。</summary>
public enum SearchPhase
{
    Searching,
    Walking,
    Idle,
}

/// <summary>
/// 寻路算法展示导演：
///   • 程序化 44×44 网格棋盘（河/路/林/泥/岩），四种搜索同图跑；
///   • 搜索过程按「节点关闭顺序」逐帧点亮，随后小球沿路径走完；
///   • 支持设起点/终点、刷障碍/擦除，改图后立刻重算；
///   • 支持四算法同图对比（路径颜色区分 + 访问数/代价/耗时表）。
/// 只做展示，不依赖 PathfindingV8 的压测契约，算法逻辑在 GridSearch.cs。
/// </summary>
public sealed class PathfindingShowcaseDirector : MonoBehaviour
{
    [Header("地图")]
    public int seed = 20261126;
    [Header("播放")]
    public float agentSpeed = 18f;
    public bool autoOrbit = false;

    public SearchGrid Map { get; private set; }
    public SearchAlgorithm Algorithm { get; private set; } = SearchAlgorithm.AStar;
    public SearchResult Result { get; private set; }
    public bool CompareMode { get; private set; }
    public readonly List<SearchResult> Comparison = new List<SearchResult>();
    public Camera Cam { get; private set; }
    public SearchPhase Phase { get; private set; } = SearchPhase.Idle;
    public bool Paused { get; set; }
    public int Reveal { get; private set; }
    public string Notice { get; private set; }

    public int VisitCount => Result != null ? Result.VisitOrder.Count : 0;
    public float PathCost => Result != null ? Result.Cost : 0f;
    public double SearchMs => Result != null ? Result.Ms : 0d;
    public int PathSteps => Result != null ? Result.Path.Count : 0;
    public bool HasPath => Result != null && Result.Found;

    public string AlgorithmName
    {
        get
        {
            switch (Algorithm)
            {
                case SearchAlgorithm.Dijkstra: return "Dijkstra";
                case SearchAlgorithm.Bfs: return "BFS";
                case SearchAlgorithm.Greedy: return "贪心 Best-First";
                default: return "A*";
            }
        }
    }

    public string PhaseName
    {
        get
        {
            if (CompareMode) return "四算法对比";
            if (Phase == SearchPhase.Searching) return "搜索中…";
            if (Phase == SearchPhase.Walking) return "演示行走";
            return HasPath ? "已完成" : "无通路";
        }
    }

    static readonly Color[] AlgoColors =
    {
        new Color(1.00f, 0.72f, 0.26f), // A*
        new Color(0.30f, 0.86f, 1.00f), // Dijkstra
        new Color(0.92f, 0.48f, 0.86f), // BFS
        new Color(0.55f, 0.92f, 0.48f), // Greedy
    };

    static readonly Color[] KindColors =
    {
        new Color(0.24f, 0.42f, 0.20f), // 草地
        new Color(0.58f, 0.49f, 0.34f), // 道路
        new Color(0.12f, 0.27f, 0.15f), // 森林
        new Color(0.36f, 0.27f, 0.17f), // 泥地
        new Color(0.10f, 0.30f, 0.46f), // 水
        new Color(0.30f, 0.33f, 0.37f), // 岩石
    };

    Transform _boardRoot;
    readonly Mesh[] _topMeshes = new Mesh[6];
    Mesh _skirtMesh;
    Mesh _gridMesh;

    Mesh _overlayMesh;
    readonly List<Vector3> _oVerts = new List<Vector3>();
    readonly List<Color> _oColors = new List<Color>();
    readonly List<int> _oTris = new List<int>();

    readonly List<LineRenderer> _lines = new List<LineRenderer>();
    GameObject _startMarker, _goalMarker, _agent, _hover;
    ShowcaseOrbitCamera _orbit;

    Vector3[] _pathPoints = new Vector3[0];
    float[] _pathCum = new float[0];
    float _pathLength;
    float _revealF;
    float _walkT;
    float _noticeT;

    void Awake()
    {
        Build();
    }

    void Build()
    {
        Map = new SearchGrid(seed);
        BuildEnvironment();
        BuildBoard();
        BuildOverlay();
        BuildMarkers();
        BuildAgent();
        BuildCamera();
        RunSearchInternal();
    }

    void Update()
    {
        float dt = Time.deltaTime;

        if (!Paused)
        {
            if (Phase == SearchPhase.Searching && Result != null)
            {
                float rate = Mathf.Max(90f, Result.VisitOrder.Count / 1.45f);
                _revealF += dt * rate;
                int r = Mathf.Min(Result.VisitOrder.Count, Mathf.FloorToInt(_revealF));
                if (r != Reveal)
                {
                    Reveal = r;
                    RebuildOverlay();
                }
                if (_revealF >= Result.VisitOrder.Count)
                {
                    Reveal = Result.VisitOrder.Count;
                    Phase = SearchPhase.Walking;
                    _walkT = 0f;
                    RebuildOverlay();
                }
            }
            else if (Phase == SearchPhase.Walking)
            {
                _walkT += dt * agentSpeed;
                if (_walkT >= _pathLength)
                {
                    _walkT = _pathLength;
                    Phase = SearchPhase.Idle;
                }
            }

            if (autoOrbit && _orbit != null) _orbit.yaw += dt * 3.0f;
        }

        UpdateAgent();

        if (_noticeT > 0f)
        {
            _noticeT -= dt;
            if (_noticeT <= 0f) Notice = null;
        }
    }

    // ---------------------------------------------------------------- 环境与棋盘

    void BuildEnvironment()
    {
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.30f, 0.36f, 0.44f);
        RenderSettings.ambientEquatorColor = new Color(0.18f, 0.22f, 0.26f);
        RenderSettings.ambientGroundColor = new Color(0.07f, 0.08f, 0.10f);

        var sun = new GameObject("SearchSun");
        var light = sun.AddComponent<Light>();
        light.type = LightType.Directional;
        light.color = new Color(1f, 0.96f, 0.88f);
        light.intensity = 0.92f;
        light.shadows = LightShadows.Soft;
        light.shadowStrength = 0.68f;
        sun.transform.rotation = Quaternion.Euler(52f, -38f, 0f);

        var slab = GameObject.CreatePrimitive(PrimitiveType.Cube);
        slab.name = "BoardBase";
        Destroy(slab.GetComponent<Collider>());
        slab.transform.SetParent(transform, false);
        slab.transform.localScale = new Vector3(SearchGrid.N * SearchGrid.CellSize + 3.2f, 1.2f,
            SearchGrid.N * SearchGrid.CellSize + 3.2f);
        slab.transform.localPosition = new Vector3(0f, -0.6f, 0f);
        var mat = new Material(Shader.Find("Standard"));
        mat.color = new Color(0.085f, 0.105f, 0.135f);
        mat.SetFloat("_Glossiness", 0.18f);
        slab.GetComponent<Renderer>().sharedMaterial = mat;
    }

    /// <summary>
    /// 棋盘不再使用顶点色/自定义着色器（打包后 COLOR 流在部分团结版本里会丢，整块变黑），
    /// 改成「每种地表一个合并网格 + 一个 Standard 纯色材质」。6 个地表网格 + 1 个侧壁 + 1 个格线，
    /// 既没有几千个 DrawCall，也不依赖任何会被剥离的着色器。
    /// </summary>
    void BuildBoard()
    {
        if (_boardRoot != null) Destroy(_boardRoot.gameObject);
        _boardRoot = new GameObject("SearchBoard").transform;
        _boardRoot.SetParent(transform, false);

        for (int i = 0; i < 6; i++)
        {
            var go = new GameObject("Top_" + (SearchCellKind)i);
            go.transform.SetParent(_boardRoot, false);
            var mf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            var mat = new Material(Shader.Find("Standard"));
            mat.color = KindColors[i];
            mat.SetFloat("_Glossiness", 0.05f);
            mat.SetFloat("_Metallic", 0f);
            mr.sharedMaterial = mat;

            _topMeshes[i] = new Mesh { name = "Top_" + i, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mf.sharedMesh = _topMeshes[i];
        }

        _skirtMesh = CreateAuxMesh("Skirt", new Color(0.16f, 0.14f, 0.11f));
        _gridMesh = CreateAuxMesh("GridLines", new Color(0.10f, 0.12f, 0.10f));
        RebuildBoardMesh();
    }

    Mesh CreateAuxMesh(string name, Color color)
    {
        var go = new GameObject(name);
        go.transform.SetParent(_boardRoot, false);
        var mf = go.AddComponent<MeshFilter>();
        var mr = go.AddComponent<MeshRenderer>();
        var mat = new Material(Shader.Find("Standard"));
        mat.color = color;
        mat.SetFloat("_Glossiness", 0.08f);
        mr.sharedMaterial = mat;
        var mesh = new Mesh { name = name, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
        mf.sharedMesh = mesh;
        return mesh;
    }

    void RebuildBoardMesh()
    {
        float cell = SearchGrid.CellSize;
        float half = SearchGrid.Half;

        var topV = new List<Vector3>[6];
        var topN = new List<Vector3>[6];
        var topT = new List<int>[6];
        for (int i = 0; i < 6; i++)
        {
            topV[i] = new List<Vector3>();
            topN[i] = new List<Vector3>();
            topT[i] = new List<int>();
        }

        var skirtV = new List<Vector3>();
        var skirtN = new List<Vector3>();
        var skirtT = new List<int>();
        var gridV = new List<Vector3>();
        var gridN = new List<Vector3>();
        var gridT = new List<int>();

        const float gridHalf = 0.032f;

        for (int z = 0; z < SearchGrid.N; z++)
        for (int x = 0; x < SearchGrid.N; x++)
        {
            int id = SearchGrid.Idx(x, z);
            SearchCellKind kind = Map.Kind[id];
            int k = (int)kind;
            float top = SearchGrid.TopY(kind);

            float x0 = x * cell - half, x1 = x0 + cell;
            float z0 = z * cell - half, z1 = z0 + cell;

            // 顶面
            AddQuad(topV[k], topN[k], topT[k],
                new Vector3(x0, top, z0), new Vector3(x0, top, z1),
                new Vector3(x1, top, z1), new Vector3(x1, top, z0), Vector3.up);

            // 四周侧壁（相邻同高时被遮住，不同高时形成台阶）
            AddQuad(skirtV, skirtN, skirtT,
                new Vector3(x0, 0f, z0), new Vector3(x1, 0f, z0),
                new Vector3(x1, top, z0), new Vector3(x0, top, z0), Vector3.back);
            AddQuad(skirtV, skirtN, skirtT,
                new Vector3(x1, 0f, z1), new Vector3(x0, 0f, z1),
                new Vector3(x0, top, z1), new Vector3(x1, top, z1), Vector3.forward);
            AddQuad(skirtV, skirtN, skirtT,
                new Vector3(x0, 0f, z0), new Vector3(x0, 0f, z1),
                new Vector3(x0, top, z1), new Vector3(x0, top, z0), Vector3.left);
            AddQuad(skirtV, skirtN, skirtT,
                new Vector3(x1, 0f, z1), new Vector3(x1, 0f, z0),
                new Vector3(x1, top, z0), new Vector3(x1, top, z1), Vector3.right);

            // 格线：每格西边 + 南边各一条，跨格共用
            float gy = top + 0.006f;
            AddQuad(gridV, gridN, gridT,
                new Vector3(x0 - gridHalf, gy, z0), new Vector3(x0 - gridHalf, gy, z1),
                new Vector3(x0 + gridHalf, gy, z1), new Vector3(x0 + gridHalf, gy, z0), Vector3.up);
            AddQuad(gridV, gridN, gridT,
                new Vector3(x0, gy, z0 - gridHalf), new Vector3(x0, gy, z0 + gridHalf),
                new Vector3(x1, gy, z0 + gridHalf), new Vector3(x1, gy, z0 - gridHalf), Vector3.up);
        }

        for (int i = 0; i < 6; i++)
            ApplyMesh(_topMeshes[i], topV[i], topN[i], topT[i]);
        ApplyMesh(_skirtMesh, skirtV, skirtN, skirtT);
        ApplyMesh(_gridMesh, gridV, gridN, gridT);
    }

    static void AddQuad(List<Vector3> verts, List<Vector3> norms, List<int> tris,
        Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 normal)
    {
        int i = verts.Count;
        verts.Add(a); verts.Add(b); verts.Add(c); verts.Add(d);
        norms.Add(normal); norms.Add(normal); norms.Add(normal); norms.Add(normal);
        tris.Add(i); tris.Add(i + 1); tris.Add(i + 2);
        tris.Add(i); tris.Add(i + 2); tris.Add(i + 3);
    }

    static void ApplyMesh(Mesh mesh, List<Vector3> verts, List<Vector3> norms, List<int> tris)
    {
        mesh.Clear();
        if (verts.Count == 0) return;
        mesh.SetVertices(verts);
        mesh.SetNormals(norms);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateBounds();
    }

    // ---------------------------------------------------------------- 覆盖层

    void BuildOverlay()
    {
        var go = new GameObject("SearchOverlay");
        go.transform.SetParent(transform, false);
        go.AddComponent<MeshFilter>();
        var mr = go.AddComponent<MeshRenderer>();
        var baseMat = Resources.Load<Material>("Foundation/SearchOverlay");
        Material mat;
        if (baseMat != null)
        {
            mat = new Material(baseMat) { color = Color.white };
        }
        else
        {
            var sh = Shader.Find("StellarEra/SearchOverlay");
            if (sh == null) sh = Shader.Find("Sprites/Default");
            mat = new Material(sh) { color = Color.white };
        }
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;

        _overlayMesh = new Mesh { name = "SearchOverlayMesh" };
        _overlayMesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
        go.GetComponent<MeshFilter>().sharedMesh = _overlayMesh;
    }

    void RebuildOverlay()
    {
        if (_overlayMesh == null) return;
        _oVerts.Clear(); _oColors.Clear(); _oTris.Clear();

        if (CompareMode)
        {
            // 对比模式只保留四条路径线，避免四套访问点叠成色块
        }
        else if (Result != null)
        {
            int total = Mathf.Max(1, Result.VisitOrder.Count);
            int show = Mathf.Clamp(Reveal, 0, Result.VisitOrder.Count);
            for (int i = 0; i < show; i++)
            {
                int id = Result.VisitOrder[i];
                float t = i / (float)total;
                Color c = Color.Lerp(new Color(0.06f, 0.22f, 0.66f), new Color(0.08f, 0.58f, 0.92f), t);
                c.a = Mathf.Lerp(0.26f, 0.48f, t);
                if (i >= show - 12)
                {
                    c = new Color(1f, 0.80f, 0.30f, 0.55f);
                }
                AddOverlayCell(id, c, 0.80f);
            }

            if (Phase != SearchPhase.Searching && Result.Found)
            {
                for (int i = 0; i < Result.Path.Count; i++)
                    AddOverlayCell(Result.Path[i], new Color(1f, 0.78f, 0.24f, 0.10f), 0.94f);
            }
        }

        _overlayMesh.Clear();
        _overlayMesh.SetVertices(_oVerts);
        _overlayMesh.SetColors(_oColors);
        _overlayMesh.SetTriangles(_oTris, 0);
        _overlayMesh.RecalculateBounds();
    }

    void AddOverlayCell(int id, Color c, float inset)
    {
        SearchGrid.CellXZ(id, out int x, out int z);
        float cell = SearchGrid.CellSize;
        float half = SearchGrid.Half;
        float pad = cell * (1f - inset) * 0.5f;
        float y = Map.TopY(id) + 0.022f;
        float x0 = x * cell - half + pad, x1 = x0 + cell * inset;
        float z0 = z * cell - half + pad, z1 = z0 + cell * inset;
        int i = _oVerts.Count;
        _oVerts.Add(new Vector3(x0, y, z0)); _oVerts.Add(new Vector3(x0, y, z1));
        _oVerts.Add(new Vector3(x1, y, z1)); _oVerts.Add(new Vector3(x1, y, z0));
        _oColors.Add(c); _oColors.Add(c); _oColors.Add(c); _oColors.Add(c);
        _oTris.Add(i); _oTris.Add(i + 1); _oTris.Add(i + 2);
        _oTris.Add(i); _oTris.Add(i + 2); _oTris.Add(i + 3);
    }

    // ---------------------------------------------------------------- 标记 / 小球 / 相机

    void BuildMarkers()
    {
        _startMarker = CreateMarker("StartMarker", new Color(0.32f, 0.95f, 0.52f));
        _goalMarker = CreateMarker("GoalMarker", new Color(1.00f, 0.68f, 0.22f));
        MoveMarkers();

        var quad = new GameObject("HoverCell");
        quad.transform.SetParent(transform, false);
        var mf = quad.AddComponent<MeshFilter>();
        var mr = quad.AddComponent<MeshRenderer>();
        var mesh = new Mesh { name = "HoverQuad" };
        mesh.vertices = new[]
        {
            new Vector3(-0.5f, 0f, -0.5f), new Vector3(-0.5f, 0f, 0.5f),
            new Vector3(0.5f, 0f, 0.5f), new Vector3(0.5f, 0f, -0.5f)
        };
        mesh.triangles = new[] { 0, 1, 2, 0, 2, 3 };
        mesh.colors = new[] { Color.white, Color.white, Color.white, Color.white };
        mesh.RecalculateNormals();
        mf.sharedMesh = mesh;
        var mat = MakeUnlitMaterial(new Color(1f, 1f, 1f, 0.22f));
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        quad.SetActive(false);
        _hover = quad;
    }

    GameObject CreateMarker(string name, Color color)
    {
        var root = new GameObject(name);
        root.transform.SetParent(transform, false);

        var disc = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        disc.name = "Disc";
        Destroy(disc.GetComponent<Collider>());
        disc.transform.SetParent(root.transform, false);
        disc.transform.localScale = new Vector3(1.25f, 0.035f, 1.25f);
        var mat = MakeUnlitMaterial(color);
        disc.GetComponent<Renderer>().sharedMaterial = mat;

        var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        pole.name = "Pole";
        Destroy(pole.GetComponent<Collider>());
        pole.transform.SetParent(root.transform, false);
        pole.transform.localScale = new Vector3(0.07f, 1.25f, 0.07f);
        pole.transform.localPosition = new Vector3(0f, 1.25f, 0f);
        var poleMat = MakeUnlitMaterial(color * 0.8f);
        pole.GetComponent<Renderer>().sharedMaterial = poleMat;

        var gem = GameObject.CreatePrimitive(PrimitiveType.Cube);
        gem.name = "Gem";
        Destroy(gem.GetComponent<Collider>());
        gem.transform.SetParent(root.transform, false);
        gem.transform.localScale = new Vector3(0.42f, 0.42f, 0.42f);
        gem.transform.localRotation = Quaternion.Euler(45f, 45f, 0f);
        gem.transform.localPosition = new Vector3(0f, 2.75f, 0f);
        gem.GetComponent<Renderer>().sharedMaterial = mat;

        return root;
    }

    void MoveMarkers()
    {
        if (_startMarker == null) return;
        _startMarker.transform.position = Map.CellCenter(Map.StartCell);
        _goalMarker.transform.position = Map.CellCenter(Map.GoalCell);
    }

    /// <summary>
    /// 生成不依赖光照的纯色材质。打包后内置 Unlit/Color 可能被剥离，
    /// 因此优先用本工程自带、已加入 Always Included 的覆盖层着色器，最后才退回 Standard。
    /// </summary>
    static Material MakeUnlitMaterial(Color color)
    {
        var baseMat = Resources.Load<Material>("Foundation/SearchOverlay");
        if (baseMat != null)
        {
            var m = new Material(baseMat);
            m.color = color;
            return m;
        }

        Shader sh = Shader.Find("StellarEra/SearchOverlay");
        if (sh == null) sh = Shader.Find("Sprites/Default");
        if (sh != null)
        {
            var m = new Material(sh);
            m.color = color;
            return m;
        }

        var std = new Material(Shader.Find("Standard"));
        std.color = color;
        std.EnableKeyword("_EMISSION");
        std.SetColor("_EmissionColor", new Color(color.r, color.g, color.b) * 0.55f);
        return std;
    }

    void BuildAgent()
    {
        _agent = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        _agent.name = "SearchAgent";
        Destroy(_agent.GetComponent<Collider>());
        _agent.transform.SetParent(transform, false);
        _agent.transform.localScale = Vector3.one * 0.62f;
        var mat = new Material(Shader.Find("Standard"));
        mat.color = new Color(1f, 0.80f, 0.30f);
        mat.EnableKeyword("_EMISSION");
        mat.SetColor("_EmissionColor", new Color(1f, 0.55f, 0.12f) * 1.6f);
        mat.SetFloat("_Glossiness", 0.55f);
        _agent.GetComponent<Renderer>().sharedMaterial = mat;
        _agent.SetActive(false);
    }

    void BuildCamera()
    {
        var go = new GameObject("PathShowcaseCamera");
        Cam = go.AddComponent<Camera>();
        Cam.tag = "MainCamera";
        Cam.clearFlags = CameraClearFlags.SolidColor;
        Cam.backgroundColor = new Color(0.055f, 0.075f, 0.105f);
        Cam.nearClipPlane = 0.4f;
        Cam.farClipPlane = 600f;
        Cam.fieldOfView = 42f;
        go.AddComponent<AudioListener>();

        _orbit = go.AddComponent<ShowcaseOrbitCamera>();
        _orbit.minDistance = 26f;
        _orbit.maxDistance = 210f;
        _orbit.minPitch = 16f;
        _orbit.maxPitch = 84f;
        // 目标点沿相机右/上轴偏移，把 96.8m 见方的棋盘摆到面板右侧：
        // 左边角 x≈599 刚好越过面板右沿，上下留白各约 96px（按 1920×1017 截图推算）
        _orbit.Frame(new Vector3(-26.3f, -3.25f, 1.1f), 158f, 38f, 49f);
    }

    // ---------------------------------------------------------------- 搜索与播放

    public void SetAlgorithm(SearchAlgorithm algo)
    {
        Algorithm = algo;
        CompareMode = false;
        RunSearchInternal();
    }

    public void ReplaySearch()
    {
        if (CompareMode) BuildComparison();
        else RunSearchInternal();
    }

    public void Regenerate()
    {
        seed = Random.Range(1, 99999999);
        Map = new SearchGrid(seed);
        CompareMode = false;
        ClearLines();
        RebuildBoardMesh();
        MoveMarkers();
        RunSearchInternal();
    }

    public void ToggleCompare()
    {
        CompareMode = !CompareMode;
        ClearLines();
        if (CompareMode)
        {
            BuildComparison();
        }
        else
        {
            RunSearchInternal();
        }
    }

    void RunSearchInternal()
    {
        ClearLines();
        Result = GridSearch.Run(Map, Algorithm, Map.StartCell, Map.GoalCell);
        Reveal = 0;
        _revealF = 0f;
        _walkT = 0f;
        Phase = SearchPhase.Searching;
        Paused = false;

        if (Result.Found)
        {
            BuildPathLine(Result, AlgoColors[(int)Algorithm], 0.26f, 0.95f);
            CachePathPoints(Result);
        }
        else
        {
            ShowNotice("当前起点与终点不连通，请刷掉部分障碍");
            Phase = SearchPhase.Idle;
        }
        RebuildOverlay();
        UpdateAgent();
    }

    void BuildComparison()
    {
        ClearLines();
        Comparison.Clear();
        for (int i = 0; i < 4; i++)
        {
            var r = GridSearch.Run(Map, (SearchAlgorithm)i, Map.StartCell, Map.GoalCell);
            Comparison.Add(r);
            if (r.Found)
                BuildPathLine(r, AlgoColors[i], i == 0 ? 0.30f : 0.24f, 0.95f);
        }

        Result = Comparison[0];
        Reveal = 0;
        _revealF = 0f;
        _walkT = 0f;
        Phase = SearchPhase.Walking;
        CachePathPoints(Result);
        RebuildOverlay();
        UpdateAgent();
    }

    void CachePathPoints(SearchResult r)
    {
        if (r == null || !r.Found || r.Path.Count == 0)
        {
            _pathPoints = new Vector3[0];
            _pathCum = new float[0];
            _pathLength = 0f;
            return;
        }

        _pathPoints = new Vector3[r.Path.Count];
        _pathCum = new float[r.Path.Count];
        for (int i = 0; i < r.Path.Count; i++)
        {
            _pathPoints[i] = Map.CellCenter(r.Path[i]);
            if (i > 0) _pathCum[i] = _pathCum[i - 1] + Vector3.Distance(_pathPoints[i - 1], _pathPoints[i]);
        }
        _pathLength = _pathCum[_pathCum.Length - 1];
    }

    void UpdateAgent()
    {
        if (_agent == null) return;
        if (CompareMode || Result == null || !Result.Found || _pathPoints.Length == 0 ||
            Phase == SearchPhase.Searching)
        {
            _agent.SetActive(false);
            return;
        }

        _agent.SetActive(true);
        float d = Mathf.Clamp(_walkT, 0f, _pathLength);
        if (_pathPoints.Length < 2)
        {
            Vector3 p0 = _pathPoints[0];
            p0.y += 0.36f;
            _agent.transform.position = p0;
            return;
        }
        int seg = 0;
        while (seg < _pathCum.Length - 2 && _pathCum[seg + 1] < d) seg++;
        float segLen = Mathf.Max(0.0001f, _pathCum[seg + 1] - _pathCum[seg]);
        float t = Mathf.Clamp01((d - _pathCum[seg]) / segLen);
        Vector3 p = Vector3.Lerp(_pathPoints[seg], _pathPoints[seg + 1], t);
        p.y += 0.36f;
        _agent.transform.position = p;
    }

    void BuildPathLine(SearchResult r, Color color, float width, float alpha)
    {
        if (r == null || !r.Found || r.Path.Count < 2) return;

        var go = new GameObject("PathLine_" + r.Algo);
        go.transform.SetParent(transform, false);
        var lr = go.AddComponent<LineRenderer>();
        lr.useWorldSpace = true;
        lr.positionCount = r.Path.Count;
        for (int i = 0; i < r.Path.Count; i++)
            lr.SetPosition(i, Map.CellCenter(r.Path[i], 0.09f));
        lr.startWidth = width;
        lr.endWidth = width;
        lr.numCornerVertices = 2;
        lr.numCapVertices = 2;
        lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        lr.receiveShadows = false;
        Color c = color;
        c.a = alpha;
        var baseMat = Resources.Load<Material>("Foundation/SearchOverlay");
        Material mat;
        if (baseMat != null)
        {
            mat = new Material(baseMat) { color = Color.white };
        }
        else
        {
            Shader lineShader = Shader.Find("StellarEra/SearchOverlay");
            if (lineShader == null) lineShader = Shader.Find("Sprites/Default");
            if (lineShader == null) lineShader = Shader.Find("Standard");
            mat = new Material(lineShader);
            mat.color = lineShader.name == "Standard" ? c : Color.white;
        }
        lr.material = mat;
        lr.startColor = c;
        lr.endColor = c;
        _lines.Add(lr);
    }

    void ClearLines()
    {
        for (int i = 0; i < _lines.Count; i++)
            if (_lines[i] != null) Destroy(_lines[i].gameObject);
        _lines.Clear();
    }

    // ---------------------------------------------------------------- 交互

    public int PickCell(Vector2 screenPos)
    {
        if (Cam == null) return -1;
        var ray = Cam.ScreenPointToRay(screenPos);
        var plane = new Plane(Vector3.up, new Vector3(0f, 0.3f, 0f));
        if (!plane.Raycast(ray, out float enter)) return -1;
        return Map.WorldToCell(ray.GetPoint(enter));
    }

    public void SetHover(int cell)
    {
        if (_hover == null) return;
        if (cell < 0 || Map == null)
        {
            _hover.SetActive(false);
            return;
        }
        _hover.SetActive(true);
        _hover.transform.position = Map.CellCenter(cell, 0.05f);
        _hover.transform.localScale = new Vector3(SearchGrid.CellSize * 0.92f, 1f, SearchGrid.CellSize * 0.92f);
    }

    public void SetStartCell(int cell)
    {
        if (cell < 0) return;
        if (!Map.SetStart(cell))
        {
            ShowNotice("起点必须落在可通行格上");
            return;
        }
        MoveMarkers();
        RefreshAfterEdit();
    }

    public void SetGoalCell(int cell)
    {
        if (cell < 0) return;
        if (!Map.SetGoal(cell))
        {
            ShowNotice("终点必须落在可通行格上");
            return;
        }
        MoveMarkers();
        RefreshAfterEdit();
    }

    /// <summary>block=true 刷成岩石；false 擦回草地。起点/终点格不会被覆盖。</summary>
    public void PaintCell(int cell, bool block)
    {
        if (cell < 0) return;
        if (cell == Map.StartCell || cell == Map.GoalCell)
        {
            ShowNotice("起点/终点格不能刷障碍");
            return;
        }
        if (block && !Map.IsWalkable(cell)) return;
        if (!block && Map.Kind[cell] == SearchCellKind.Grass) return;

        Map.SetKind(cell, block ? SearchCellKind.Rock : SearchCellKind.Grass);
        RebuildBoardMesh();
        RefreshAfterEdit();
    }

    void RefreshAfterEdit()
    {
        if (CompareMode) BuildComparison();
        else RunSearchInternal();
    }

    void ShowNotice(string msg)
    {
        Notice = msg;
        _noticeT = 2.2f;
    }

    /// <summary>无人值守验收：直接跳到「搜索完成 + 路径可见」。</summary>
    public void SkipToResult()
    {
        if (Result == null) return;
        Reveal = Result.VisitOrder.Count;
        _revealF = Reveal;
        Phase = SearchPhase.Idle;
        _walkT = 0f;
        RebuildOverlay();
        UpdateAgent();
    }

    public SearchResult GetComparison(int algoIndex)
    {
        if (algoIndex < 0 || algoIndex >= Comparison.Count) return null;
        return Comparison[algoIndex];
    }
}
