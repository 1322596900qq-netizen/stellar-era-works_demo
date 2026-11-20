using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// v2.5 草地：纯 GPU 程序化草叶，不加载任何贴图或网格资源。
/// CPU 只负责“在哪种”：按相机位置把若干同心环的中心传给着色器；
/// GPU 顶点着色器用 SV_VertexID 直接生成每根草的三角形。
///
/// 四层 LOD（按相机离地高度切换），总量守 maxTriangles：
///   星球级  ≥900m   不画草，只留地表青色
///   大陆级  70~900m 每根 1 个三角形（极简剪影）
///   城市级  7~70m   每根 2 个三角形（稀疏）
///   建筑级  &lt;7m    每根 3 个三角形（密集完整）
/// 每档上界向下 fadeIn 米内密度 0→满，避免推进镜头时突然冒草。
/// </summary>
[ExecuteAlways]
[DisallowMultipleComponent]
public class GrassField : MonoBehaviour
{
    [System.Serializable]
    public class Ring
    {
        public float inner = 0f;      // 内半径（米，以 85m 基准环为参照）
        public float outer = 10f;     // 外半径（米）
        public float density = 12f;   // 草密度（根 / m²）
    }

    [System.Serializable]
    public class LodConfig
    {
        public string name = "建筑级";
        public float maxHeight = 7f;    // 相机离地高度低于该值使用本档
        public float fadeIn = 1.5f;     // 从本档上界往下 fadeIn 米内，密度由 0 渐入到满
        public int trisPerBlade = 3;    // 每根草的三角形数（1/2/3）
        public float radius = 85f;      // 覆盖半径
        public float density = 4f;      // 相对基准环密度的倍数
        public float widthBoost = 1f;   // 远处加宽，抵消亚像素宽度导致的“看不见”
        public float shade = 1f;        // 远处压暗，让草叶能从同色地面上读出来
    }

    [Header("跟随与密度")]
    public Transform followTarget;                // 通常指向主相机
    [Range(0f, 5f)] public float densityScale = 1f;
    public Ring[] rings = new Ring[]
    {
        // 平滑衰减的密度剖面（160/(1+(r/8)^2)，建筑级），环间密度差 ≤1.5 倍。
        // 不要用少量大环——环密度突变 + 每环边缘淡出会让草地出现同心“缺失带”。
        new Ring { inner = 0f,    outer = 1.5f,  density = 39.7f },
        new Ring { inner = 1.5f,  outer = 3f,    density = 37.1f },
        new Ring { inner = 3f,    outer = 4.5f,  density = 32.8f },
        new Ring { inner = 4.5f,  outer = 6.5f,  density = 27.2f },
        new Ring { inner = 6.5f,  outer = 9f,    density = 20.6f },
        new Ring { inner = 9f,    outer = 12.5f, density = 14.3f },
        new Ring { inner = 12.5f, outer = 17f,   density = 9.1f  },
        new Ring { inner = 17f,   outer = 23f,   density = 5.5f  },
        new Ring { inner = 23f,   outer = 31f,   density = 3.2f  },
        new Ring { inner = 31f,   outer = 42f,   density = 1.84f },
        new Ring { inner = 42f,   outer = 58f,   density = 1.0f  },
        new Ring { inner = 58f,   outer = 85f,   density = 0.495f },
    };

    [Header("四层 LOD（由细到粗）")]
    public float planetHeight = 900f;             // 高于此高度完全不长草
    public LodConfig[] lods = new LodConfig[]
    {
        new LodConfig { name = "建筑级", maxHeight = 7f,   fadeIn = 1.5f,  trisPerBlade = 3, radius = 85f,  density = 4.0f,  widthBoost = 1.0f, shade = 1.00f },
        new LodConfig { name = "城市级", maxHeight = 70f,  fadeIn = 12f,   trisPerBlade = 2, radius = 120f, density = 1.2f,  widthBoost = 1.6f, shade = 0.88f },
        new LodConfig { name = "大陆级", maxHeight = 900f, fadeIn = 150f,  trisPerBlade = 1, radius = 600f, density = 0.40f, widthBoost = 2.2f, shade = 0.80f },
    };

    [Tooltip("四档合计三角形上限（GTX 1650 实测约 0.85ms/百万，留余量取 80 万）")]
    public int maxTriangles = 800000;

    [Header("不长草区域（挖掘坑 / 土堆）：xy = 中心 xz，zw = 半尺寸")]
    public Vector4[] noGrassRects = new Vector4[4];

    [Header("草叶形态")]
    public float heightMin = 0.18f;
    public float heightMax = 0.34f;
    [Range(0.02f, 0.30f)] public float widthRatio = 0.060f;
    [Range(0f, 1f)] public float windStrength = 0.14f;
    public float windSpeed = 1.35f;

    [Header("配色（与星球地表青色一致）")]
    public Color rootColor = new Color(0.26f, 0.56f, 0.19f, 1f);
    public Color tipColor = new Color(0.62f, 0.93f, 0.40f, 1f);
    public Color dryColor = new Color(0.72f, 0.82f, 0.36f, 1f);
    [Range(0f, 1f)] public float dryMix = 0.10f;

    [Header("光照（与 Demo4 场景一致）")]
    public Vector3 sunDirection = new Vector3(0.35f, 0.82f, 0.45f);
    public Color sunColor = new Color(1.0f, 0.98f, 0.90f, 1f);
    public Color ambientColor = new Color(0.36f, 0.40f, 0.36f, 1f);

    [Header("诊断（正式出图时保持 -1 / false）")]
    public int debugOnlyRing = -1;
    public bool debugRed = false;

    [Tooltip("草地材质资源：必须由场景引用，否则 Shader.Find 的着色器会被打包剔除")]
    public Material grassMaterial;

    Material _mat;
    Bounds _bounds;
    bool _logged;

    // 用 CommandBuffer 画而不是 Graphics.DrawProcedural + MaterialPropertyBlock：
    // 独立播放器里 MPB 对 procedural draw 不可靠（参数没下发 → _Outer=0 → 叶片全退化 → 画了等于没画）。
    // CommandBuffer 里的 SetGlobal* 与 DrawProcedural 严格按顺序执行，编辑器和播放器行为一致。
    CommandBuffer _cb;
    Camera _cbCam;

    /// <summary>当前档位实际绘制的草叶总数与三角形总数（性能表用）。</summary>
    public int TotalBlades { get; private set; }
    public int TotalTriangles => TotalBlades * TrisPerBlade;
    public int TrisPerBlade { get; private set; }
    public string CurrentLodName { get; private set; } = "星球级";
    public float CameraHeight { get; private set; }

    static readonly int CenterId = Shader.PropertyToID("_Center");
    static readonly int InnerId = Shader.PropertyToID("_Inner");
    static readonly int OuterId = Shader.PropertyToID("_Outer");
    static readonly int SeedId = Shader.PropertyToID("_Seed");
    static readonly int TrisId = Shader.PropertyToID("_TrisPerBlade");
    static readonly int NoGrassId = Shader.PropertyToID("_NoGrassRects");
    static readonly int LodWidthId = Shader.PropertyToID("_LodWidth");
    static readonly int LodShadeId = Shader.PropertyToID("_LodShade");

    void OnEnable()
    {
        EnsureMaterial();
        Camera.onPreRender += OnPreRenderCallback;
    }

    void OnDisable()
    {
        Camera.onPreRender -= OnPreRenderCallback;
        DetachCommandBuffer();
        TotalBlades = 0;
    }

    void OnPreRenderCallback(Camera cam)
    {
        if (cam == null) return;
        if (targetCamera != null && cam != targetCamera) return;
        AttachCommandBuffer(cam);
        Draw(cam);
    }

    void AttachCommandBuffer(Camera cam)
    {
        if (_cbCam == cam && _cb != null) return;
        DetachCommandBuffer();
        _cb = new CommandBuffer { name = "GrassField" };
        cam.AddCommandBuffer(CameraEvent.AfterForwardOpaque, _cb);
        _cbCam = cam;
    }

    void DetachCommandBuffer()
    {
        if (_cbCam != null && _cb != null) _cbCam.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque, _cb);
        _cb = null;
        _cbCam = null;
    }

    Camera _targetCamera;
    Camera targetCamera
    {
        get
        {
            if (_targetCamera == null && followTarget != null)
                _targetCamera = followTarget.GetComponent<Camera>();
            return _targetCamera;
        }
    }

    void OnValidate()
    {
        if (!isActiveAndEnabled) return;
        EnsureMaterial();
        ApplyMaterialProperties();
    }

    void EnsureMaterial()
    {
        if (_mat != null) return;
        if (grassMaterial != null)
        {
            // 复制一份实例，避免运行时改参数污染工程里的材质资源
            _mat = new Material(grassMaterial);
        }
        else
        {
            var shader = Shader.Find("LittlePlanet/GrassBlade");
            if (shader == null) return;
            _mat = new Material(shader);
        }
        _mat.hideFlags = HideFlags.HideAndDontSave;
        ApplyMaterialProperties();
    }

    void ApplyMaterialProperties()
    {
        if (_mat == null) return;
        _mat.SetColor("_RootColor", debugRed ? Color.red : rootColor);
        _mat.SetColor("_TipColor", debugRed ? Color.red : tipColor);
        _mat.SetColor("_DryColor", dryColor);
        _mat.SetFloat("_DryMix", dryMix);
        _mat.SetFloat("_HeightMin", heightMin);
        _mat.SetFloat("_HeightMax", heightMax);
        _mat.SetFloat("_WidthRatio", widthRatio);
        _mat.SetFloat("_WindStrength", windStrength);
        _mat.SetFloat("_WindSpeed", windSpeed);
        _mat.SetVector("_SunDir", sunDirection.normalized);
        _mat.SetColor("_SunColor", sunColor);
        _mat.SetColor("_Ambient", ambientColor);
    }

    // ---------------- LOD ----------------

    /// <summary>按相机离地高度选档，返回 -1 表示星球级（不长草）。</summary>
    int ResolveLodIndex(float h)
    {
        if (lods == null || lods.Length == 0) return -1;
        if (h >= planetHeight) return -1;
        for (int i = 0; i < lods.Length; i++)
            if (h < lods[i].maxHeight) return i;
        return lods.Length - 1;
    }

    static float FadeFactor(LodConfig lod, float h)
    {
        if (lod.fadeIn <= 0.01f) return 1f;
        float f = Mathf.Clamp01((lod.maxHeight - h) / lod.fadeIn);
        return f * f * (3f - 2f * f);
    }

    /// <summary>按当前相机高度换算每环草叶数（三角形数 = 草叶数 × 每根三角形数）。</summary>
    public void ComputeCounts(float[] outCounts)
    {
        ComputeCounts(CurrentCameraHeight(), outCounts);
    }

    void ComputeCounts(float h, float[] outCounts)
    {
        if (rings == null || outCounts == null) return;

        int lod = ResolveLodIndex(h);
        if (lod < 0)
        {
            for (int i = 0; i < outCounts.Length; i++) outCounts[i] = 0f;
            TotalBlades = 0;
            TrisPerBlade = 0;
            CurrentLodName = "星球级";
            return;
        }

        var cfg = lods[lod];
        float baseRadius = Mathf.Max(0.01f, rings[rings.Length - 1].outer);
        float radiusScale = cfg.radius / baseRadius;
        float factor = cfg.density * densityScale * FadeFactor(cfg, h);

        int total = 0;
        for (int i = 0; i < rings.Length && i < outCounts.Length; i++)
        {
            float inner = rings[i].inner * radiusScale;
            float outer = rings[i].outer * radiusScale;
            float area = Mathf.PI * Mathf.Max(0f, outer * outer - inner * inner);
            int n = Mathf.Max(0, Mathf.RoundToInt(area * rings[i].density * factor));
            outCounts[i] = n;
            total += n;
        }

        // 硬性守住三角形预算：超出就整体等比缩减
        long tris = (long)total * cfg.trisPerBlade;
        if (tris > maxTriangles && total > 0)
        {
            float k = maxTriangles / (float)tris;
            total = 0;
            for (int i = 0; i < outCounts.Length; i++)
            {
                outCounts[i] = Mathf.Floor(outCounts[i] * k);
                total += (int)outCounts[i];
            }
        }

        TotalBlades = total;
        TrisPerBlade = cfg.trisPerBlade;
        CurrentLodName = cfg.name;
    }

    float CurrentCameraHeight()
    {
        var t = followTarget != null ? followTarget : (Camera.main != null ? Camera.main.transform : null);
        CameraHeight = t != null ? t.position.y - transform.position.y : 1.7f;
        return CameraHeight;
    }

    void Update()
    {
        if (followTarget != null)
        {
            var p = followTarget.position;
            transform.position = new Vector3(p.x, transform.position.y, p.z);
        }
    }

    void Draw(Camera cam)
    {
        EnsureMaterial();
        if (_mat == null || _cb == null || rings == null || rings.Length == 0) return;
        ApplyMaterialProperties();   // 运行时改草高/宽度也要立刻生效

        CameraHeight = cam.transform.position.y - transform.position.y;
        _cb.Clear();

        int lod = ResolveLodIndex(CameraHeight);
        if (lod < 0)
        {
            // 星球级：一根草都不画，只露出地表青色
            TotalBlades = 0;
            TrisPerBlade = 0;
            CurrentLodName = "星球级";
            return;
        }
        var cfg = lods[lod];
        TrisPerBlade = cfg.trisPerBlade;
        CurrentLodName = cfg.name;

        Vector3 center = followTarget != null ? followTarget.position : transform.position;
        float groundY = transform.position.y;

        var counts = new float[rings.Length];
        ComputeCounts(CameraHeight, counts);

        _cb.SetGlobalFloat(TrisId, TrisPerBlade);
        _cb.SetGlobalFloat(LodWidthId, cfg.widthBoost);
        _cb.SetGlobalFloat(LodShadeId, cfg.shade);
        _cb.SetGlobalVectorArray(NoGrassId, noGrassRects);

        float radiusScale = cfg.radius / Mathf.Max(0.01f, rings[rings.Length - 1].outer);

        for (int i = 0; i < rings.Length; i++)
        {
            if (debugOnlyRing >= 0 && i != debugOnlyRing) continue;
            int n = (int)counts[i];
            if (n <= 0) continue;

            // 每条命令按顺序执行，参数不会像共享材质那样串味
            _cb.SetGlobalVector(CenterId, new Vector4(center.x, groundY, center.z, 0f));
            _cb.SetGlobalFloat(InnerId, rings[i].inner * radiusScale);
            _cb.SetGlobalFloat(OuterId, rings[i].outer * radiusScale);
            _cb.SetGlobalFloat(SeedId, 17.31f + i * 97.53f);

            float size = Mathf.Max(1f, rings[i].outer * radiusScale * 2.2f);
            _bounds = new Bounds(new Vector3(center.x, groundY + 2f, center.z), new Vector3(size, 12f, size));

            // 顶点着色器自己算世界坐标，矩阵传单位阵即可
            _cb.DrawProcedural(Matrix4x4.identity, _mat, 0, MeshTopology.Triangles, n * TrisPerBlade * 3, 1);

            if (!_logged)
            {
                Debug.Log($"[Grass] LOD={CurrentLodName} ring{i} inner={rings[i].inner * radiusScale:F1} outer={rings[i].outer * radiusScale:F1} blades={n} tris={n * TrisPerBlade}");
            }
        }
        _logged = true;
    }
}
