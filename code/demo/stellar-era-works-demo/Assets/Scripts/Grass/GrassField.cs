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
        new LodConfig { name = "建筑级", maxHeight = 7f,   fadeIn = 1.5f,  trisPerBlade = 3, radius = 105f, density = 4.0f,  widthBoost = 1.0f, shade = 1.00f },
        new LodConfig { name = "城市级", maxHeight = 70f,  fadeIn = 12f,   trisPerBlade = 2, radius = 140f, density = 1.0f,  widthBoost = 6.0f, shade = 0.86f },
        new LodConfig { name = "大陆级", maxHeight = 900f, fadeIn = 150f,  trisPerBlade = 1, radius = 600f, density = 0.40f, widthBoost = 6.0f, shade = 0.72f },
    };

    [Tooltip("四档合计三角形上限（GTX 1650 实测约 0.85ms/百万，留余量取 80 万）")]
    public int maxTriangles = 800000;

    [Header("不长草区域（挖掘坑 / 土堆）：xy = 中心 xz，zw = 半尺寸")]
    public Vector4[] noGrassRects = new Vector4[4];

    [Header("星球模式（v3.0）：草贴在球面地表，只长在草地生物群系")]
    public bool planetMode = false;
    public ProceduralPlanet planet;
    [Range(64, 256)] public int patchTextureSize = 128;
    [Tooltip("出图/录视频时把草场锁在固定点，避免镜头下降时反复重建高度图")]
    public bool lockPatchDirection = false;
    public Vector3 lockedPatchDirection = Vector3.up;

    [Header("草叶形态")]
    public float heightMin = 0.18f;
    public float heightMax = 0.34f;
    [Range(0.02f, 0.30f)] public float widthRatio = 0.060f;
    [Range(0f, 1f)] public float windStrength = 0.14f;
    public float windSpeed = 1.35f;
    [Tooltip("关闭后着色器会跳过风摆顶点计算（几何量不变），用于性能对比")]
    public bool windEnabled = true;

    [Header("光影（v2.6 实验）")]
    [Tooltip("额外深度 Pass：把整片草再画一遍（只写深度），等价于一次阴影贴图绘制的顶点/光栅开销")]
    public bool extraDepthPass = false;

    [Header("草地投影（v3.1）")]
    [Tooltip("把草沿太阳方向投影到一张贴图，地面着色器采样后就能看到草影")]
    public bool grassShadow = true;
    [Tooltip("投影覆盖的边长（米），跟随相机；越大越糊、越小越锐")]
    [Range(20f, 160f)] public float shadowAreaSize = 24f;
    public int shadowResolution = 1024;
    [Tooltip("草影在地面上的浓度")]
    [Range(0f, 1f)] public float shadowStrength = 0.50f;
    [Tooltip("投影时把草叶加宽，细叶才不会被 1024² 的贴图吃掉")]
    [Range(1f, 5f)] public float shadowWidthBoost = 2.6f;

    [Header("配色（与星球地表青色一致）")]
    public Color rootColor = new Color(0.26f, 0.56f, 0.19f, 1f);
    public Color tipColor = new Color(0.62f, 0.93f, 0.40f, 1f);
    public Color dryColor = new Color(0.72f, 0.82f, 0.36f, 1f);
    [Range(0f, 1f)] public float dryMix = 0.10f;

    [Header("光照（与 Demo4 场景一致）")]
    public Vector3 sunDirection = new Vector3(0.52f, 0.72f, 0.45f);
    public Color sunColor = new Color(1.0f, 0.95f, 0.84f, 1f);
    public Color ambientColor = new Color(0.34f, 0.42f, 0.50f, 1f);

    /// <summary>调试用：上一帧的草地投影贴图（alpha = 覆盖遮罩）。</summary>
    public RenderTexture ShadowMap => _shadowRT;

    /// <summary>
    /// v3.2：风场时间覆盖。<0 时用 Time.time；出视频时由取景脚本逐帧写入固定步长，
    /// 保证 450 帧正好 15 秒，不受批处理渲染耗时影响。
    /// </summary>
    public static float windTimeOverride = -1f;

    [Header("诊断（正式出图时保持 -1 / false）")]
    public int debugOnlyRing = -1;
    public bool debugRed = false;

    [Tooltip("草地材质资源：必须由场景引用，否则 Shader.Find 的着色器会被打包剔除")]
    public Material grassMaterial;

    Material _mat;
    Bounds _bounds;
    bool _logged;
    string _lastLoggedLod;

    // 用 CommandBuffer 画而不是 Graphics.DrawProcedural + MaterialPropertyBlock：
    // 独立播放器里 MPB 对 procedural draw 不可靠（参数没下发 → _Outer=0 → 叶片全退化 → 画了等于没画）。
    // CommandBuffer 里的 SetGlobal* 与 DrawProcedural 严格按顺序执行，编辑器和播放器行为一致。
    CommandBuffer _cb;
    Camera _cbCam;

    // 额外深度 Pass：在相机前向不透明绘制之前，用 ShadowCaster Pass（pass 1）再画一遍草。
    // 顶点/三角形数量与主绘制完全相同，用于测量“草投影”的 GPU 开销。
    CommandBuffer _depthCb;
    const int ShadowPass = 1;
    const int ShadowGlyphPass = 2;
    const string WindOffKeyword = "GRASS_WIND_OFF";

    // 自建草地投影：沿太阳方向把草正交投影到一张 RT，地面着色器按世界坐标采样。
    RenderTexture _shadowRT;

    /// <summary>当前档位实际绘制的草叶总数与三角形总数（性能表用）。</summary>
    public int TotalBlades { get; private set; }
    public int TotalTriangles => TotalBlades * TrisPerBlade;
    public int TrisPerBlade { get; private set; }
    public string CurrentLodName { get; private set; } = "星球级";
    public float CameraHeight { get; private set; }

    /// <summary>风场当前时间：出视频时走固定步长覆盖，运行时跟 Time.time。</summary>
    public static float CurrentWindTime => windTimeOverride >= 0f ? windTimeOverride : Time.time;

    static readonly int CenterId = Shader.PropertyToID("_Center");
    static readonly int InnerId = Shader.PropertyToID("_Inner");
    static readonly int OuterId = Shader.PropertyToID("_Outer");
    static readonly int SeedId = Shader.PropertyToID("_Seed");
    static readonly int TrisId = Shader.PropertyToID("_TrisPerBlade");
    static readonly int NoGrassId = Shader.PropertyToID("_NoGrassRects");
    static readonly int LodWidthId = Shader.PropertyToID("_LodWidth");
    static readonly int LodShadeId = Shader.PropertyToID("_LodShade");
    static readonly int PlanetModeId = Shader.PropertyToID("_PlanetMode");
    static readonly int PatchDirId = Shader.PropertyToID("_PatchDir");
    static readonly int PlanetRadiusId = Shader.PropertyToID("_PlanetRadius");
    static readonly int GroundElevId = Shader.PropertyToID("_GroundElev");
    static readonly int PatchSizeId = Shader.PropertyToID("_PatchSize");
    static readonly int HeightRangeId = Shader.PropertyToID("_HeightRange");
    static readonly int PatchTexId = Shader.PropertyToID("_PatchTex");
    static readonly int PlanetCenterId = Shader.PropertyToID("_PlanetCenter");
    static readonly int PlanetAxisId = Shader.PropertyToID("_PlanetAxis");
    static readonly int GrassTimeId = Shader.PropertyToID("_GrassTime");
    static readonly int WidthScaleId = Shader.PropertyToID("_WidthScale");
    static readonly int ShadowTexId = Shader.PropertyToID("_GrassShadowTex");
    static readonly int ShadowStrengthId = Shader.PropertyToID("_GrassShadowStrength");
    static readonly int RightId = Shader.PropertyToID("_GrassShadowRight");
    static readonly int FwdId = Shader.PropertyToID("_GrassShadowFwd");
    static readonly int ShadowCenterId = Shader.PropertyToID("_GrassShadowCenter");
    static readonly int VFlipId = Shader.PropertyToID("_GrassShadowVFlip");

    // v3.0 星球模式：运行时生成的一小块高度/草地遮罩贴图（不是美术资源，随镜头走向重算）
    Texture2D _patchTex;
    Color32[] _patchPixels;
    float[] _patchElev;
    float[] _patchMask;
    float[] _patchFert;
    Vector3 _patchDir;
    float _patchCenterElev;
    float _patchSize;
    float _heightRange;
    int _patchLod = -2;

    void OnEnable()
    {
        EnsureMaterial();
        Camera.onPreRender += OnPreRenderCallback;
    }

    void OnDisable()
    {
        Camera.onPreRender -= OnPreRenderCallback;
        DetachCommandBuffer();
        ReleaseShadowTexture();
        TotalBlades = 0;
        ReleasePatchTexture();
    }

    void ReleasePatchTexture()
    {
        if (_patchTex == null) return;
        if (Application.isPlaying) Destroy(_patchTex);
        else DestroyImmediate(_patchTex);
        _patchTex = null;
        _patchLod = -2;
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
        _depthCb = new CommandBuffer { name = "GrassFieldDepth" };
        cam.AddCommandBuffer(CameraEvent.BeforeForwardOpaque, _depthCb);
        _cbCam = cam;
    }

    void DetachCommandBuffer()
    {
        if (_cbCam != null && _cb != null) _cbCam.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque, _cb);
        if (_cbCam != null && _depthCb != null) _cbCam.RemoveCommandBuffer(CameraEvent.BeforeForwardOpaque, _depthCb);
        _cb = null;
        _depthCb = null;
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
        _mat.SetFloat("_GrassTime", CurrentWindTime);

        // 地面着色器与草共用同一套光照参数，保证草和地面的明暗、色温一致
        Shader.SetGlobalVector("_SunDir", sunDirection.normalized);
        Shader.SetGlobalColor("_SunColor", sunColor);
        Shader.SetGlobalColor("_Ambient", ambientColor);

        // 风场编译变体开关（几何量不变，只影响顶点 ALU）
        if (windEnabled) _mat.DisableKeyword(WindOffKeyword);
        else _mat.EnableKeyword(WindOffKeyword);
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

        if (planetMode && planet != null && planet.IsBuilt)
        {
            DrawPlanet(cam);
            return;
        }

        CameraHeight = cam.transform.position.y - transform.position.y;
        _cb.Clear();

        int lod = ResolveLodIndex(CameraHeight);
        if (lod < 0)
        {
            // 星球级：一根草都不画，只露出地表青色
            TotalBlades = 0;
            TrisPerBlade = 0;
            CurrentLodName = "星球级";
            ClearShadowDraws();
            return;
        }
        var cfg = lods[lod];
        TrisPerBlade = cfg.trisPerBlade;
        CurrentLodName = cfg.name;

        Vector3 center = followTarget != null ? followTarget.position : transform.position;
        float groundY = transform.position.y;

        var counts = new float[rings.Length];
        ComputeCounts(CameraHeight, counts);
        float radiusScale = cfg.radius / Mathf.Max(0.01f, rings[rings.Length - 1].outer);

        EmitShadowProjection(cfg, counts, radiusScale, center, groundY);
        EmitFlat(_cb, 0, cfg, counts, radiusScale, center, groundY);

        // 额外深度 Pass：等价于把草再画进一次阴影贴图（只写深度）
        if (extraDepthPass && _depthCb != null)
        {
            EmitFlat(_depthCb, ShadowPass, cfg, counts, radiusScale, center, groundY);
        }
    }

    /// <summary>
    /// 自建草地投影：沿太阳方向把整片草正交投影到 1024² 贴图（只写 alpha），
    /// 地面着色器采样后即可看到草影。命令放在相机前向不透明之前，避免地面读到上一帧。
    /// </summary>
    void EmitShadowProjection(LodConfig cfg, float[] counts, float radiusScale,
                              Vector3 center, float groundY)
    {
        if (_depthCb == null) return;
        _depthCb.Clear();

        if (!grassShadow || !EnsureShadowTexture())
        {
            _depthCb.SetGlobalFloat(ShadowStrengthId, 0f);
            return;
        }

        Vector3 sun = sunDirection.sqrMagnitude > 1e-6f ? sunDirection.normalized : Vector3.up;

        // 以太阳方向为法线建一个正交投影平面：right/fwd 是平面内的两根轴。
        // 投影坐标只由这两根轴 + 中心点决定，不经过相机 VP，所以不会出现平台 Y 翻转导致的镜像。
        Vector3 refUp = Mathf.Abs(Vector3.Dot(sun, Vector3.up)) > 0.98f ? Vector3.forward : Vector3.up;
        Vector3 right = Vector3.Cross(refUp, sun).normalized;
        Vector3 fwd = Vector3.Cross(sun, right).normalized;

        _depthCb.SetGlobalVector(RightId, right);
        _depthCb.SetGlobalVector(FwdId, fwd);
        // w = 2 / 覆盖边长，把 [-half, half] 映射到 [-1, 1]
        _depthCb.SetGlobalVector(ShadowCenterId, new Vector4(center.x, center.y, center.z, 2f / shadowAreaSize));
        _depthCb.SetGlobalFloat(VFlipId, SystemInfo.graphicsUVStartsAtTop ? 1f : -1f);

        _depthCb.SetGlobalTexture(ShadowTexId, _shadowRT);
        _depthCb.SetGlobalFloat(ShadowStrengthId, shadowStrength);

        _depthCb.SetRenderTarget(_shadowRT);
        _depthCb.ClearRenderTarget(true, true, new Color(0f, 0f, 0f, 0f));
        EmitFlat(_depthCb, ShadowGlyphPass, cfg, counts, radiusScale, center, groundY);
        _depthCb.SetRenderTarget(BuiltinRenderTextureType.CameraTarget);
    }

    bool EnsureShadowTexture()
    {
        int res = Mathf.Clamp(shadowResolution, 128, 2048);
        if (_shadowRT != null && _shadowRT.width == res && _shadowRT.IsCreated()) return true;
        ReleaseShadowTexture();
        _shadowRT = new RenderTexture(res, res, 16, RenderTextureFormat.ARGB32);
        _shadowRT.filterMode = FilterMode.Bilinear;
        _shadowRT.wrapMode = TextureWrapMode.Clamp;
        _shadowRT.Create();
        return _shadowRT.IsCreated();
    }

    void ReleaseShadowTexture()
    {
        if (_shadowRT == null) return;
        _shadowRT.Release();
        if (Application.isPlaying) Destroy(_shadowRT);
        else DestroyImmediate(_shadowRT);
        _shadowRT = null;
    }

    /// <summary>把整片草叶提交到指定 CommandBuffer 的指定 Pass（0=主渲染，1=阴影）。</summary>
    void EmitFlat(CommandBuffer cb, int pass, LodConfig cfg, float[] counts, float radiusScale,
                  Vector3 center, float groundY)
    {
        cb.SetGlobalFloat(PlanetModeId, 0f);
        cb.SetGlobalFloat(GrassTimeId, CurrentWindTime);
        cb.SetGlobalFloat(TrisId, TrisPerBlade);
        cb.SetGlobalFloat(LodWidthId, cfg.widthBoost);
        cb.SetGlobalFloat(LodShadeId, cfg.shade);
        cb.SetGlobalFloat(WidthScaleId, pass == ShadowGlyphPass ? shadowWidthBoost : 1f);
        cb.SetGlobalVectorArray(NoGrassId, noGrassRects);

        for (int i = 0; i < rings.Length; i++)
        {
            if (debugOnlyRing >= 0 && i != debugOnlyRing) continue;
            int n = (int)counts[i];
            if (n <= 0) continue;

            // 每条命令按顺序执行，参数不会像共享材质那样串味
            cb.SetGlobalVector(CenterId, new Vector4(center.x, groundY, center.z, 0f));
            cb.SetGlobalFloat(InnerId, rings[i].inner * radiusScale);
            cb.SetGlobalFloat(OuterId, rings[i].outer * radiusScale);
            cb.SetGlobalFloat(SeedId, 17.31f + i * 97.53f);

            float size = Mathf.Max(1f, rings[i].outer * radiusScale * 2.2f);
            _bounds = new Bounds(new Vector3(center.x, groundY + 2f, center.z), new Vector3(size, 12f, size));

            // 顶点着色器自己算世界坐标，矩阵传单位阵即可
            cb.DrawProcedural(Matrix4x4.identity, _mat, pass, MeshTopology.Triangles, n * TrisPerBlade * 3, 1);

            if (pass == 0 && !_logged)
            {
                Debug.Log($"[Grass] LOD={CurrentLodName} ring{i} inner={rings[i].inner * radiusScale:F1} outer={rings[i].outer * radiusScale:F1} blades={n} tris={n * TrisPerBlade}");
            }
        }
        if (pass == 0) _logged = true;
    }

    // ------------------------------------------------------------------ v3.0 星球模式

    /// <summary>
    /// 球面模式：草场中心取相机脚下的球面点（或锁定点），
    /// 运行时生成一小块「高程 + 草地遮罩」贴图，顶点着色器把草叶贴到球面上。
    /// </summary>
    void DrawPlanet(Camera cam)
    {
        _cb.Clear();
        // 球面模式暂不做草地投影（星球地表着色器还没接），直接关掉，避免读到上一帧的旧贴图
        Shader.SetGlobalFloat(ShadowStrengthId, 0f);

        Vector3 center = planet.transform.position;
        float radius = planet.radius;
        Vector3 camOffset = cam.transform.position - center;
        Vector3 camDir = camOffset.normalized;
        Vector3 patchDir = (lockPatchDirection && lockedPatchDirection.sqrMagnitude > 1e-6f)
            ? lockedPatchDirection.normalized
            : camDir;

        var patchGround = planet.SampleGround(patchDir);
        var camGround = planet.SampleGround(camDir);
        if (!patchGround.valid || !camGround.valid)
        {
            TotalBlades = 0;
            TrisPerBlade = 0;
            CurrentLodName = "星球级";
            ClearShadowDraws();
            return;
        }

        CameraHeight = camOffset.magnitude - (radius + camGround.elevation);

        int lod = ResolveLodIndex(CameraHeight);
        if (lod < 0)
        {
            // 星球级：不画草，只露出地表青色
            TotalBlades = 0;
            TrisPerBlade = 0;
            CurrentLodName = "星球级";
            ClearShadowDraws();
            return;
        }

        var cfg = lods[lod];
        TrisPerBlade = cfg.trisPerBlade;
        CurrentLodName = cfg.name;

        float patchSize = cfg.radius * 2.05f;
        EnsurePatchTexture(patchDir, patchGround.elevation, patchSize, lod);

        var counts = new float[rings.Length];
        ComputeCounts(CameraHeight, counts);
        float radiusScale = cfg.radius / Mathf.Max(0.01f, rings[rings.Length - 1].outer);

        EmitPlanet(_cb, 0, cfg, counts, radiusScale, patchDir, radius);

        // 额外深度 Pass：等价于把球面草再画进一次阴影贴图（只写深度）
        if (extraDepthPass && _depthCb != null)
        {
            _depthCb.Clear();
            EmitPlanet(_depthCb, ShadowPass, cfg, counts, radiusScale, patchDir, radius);
        }
        else if (_depthCb != null)
        {
            _depthCb.Clear();
        }

        if (!_logged || _lastLoggedLod != CurrentLodName)
        {
            _logged = true;
            _lastLoggedLod = CurrentLodName;
            Debug.Log($"[Grass/Planet] LOD={CurrentLodName} h={CameraHeight:F1}m patch={patchSize:F0}m " +
                      $"blades={TotalBlades} tris={TotalTriangles} ring0={counts[0]:F0} ready={_patchTex != null}");
        }
    }

    /// <summary>球面模式的整片草叶提交（主渲染 / 阴影共用）。</summary>
    void EmitPlanet(CommandBuffer cb, int pass, LodConfig cfg, float[] counts, float radiusScale,
                    Vector3 patchDir, float radius)
    {
        cb.SetGlobalFloat(PlanetModeId, 1f);
        cb.SetGlobalVector(PatchDirId, new Vector4(patchDir.x, patchDir.y, patchDir.z, 0f));
        cb.SetGlobalFloat(PlanetRadiusId, radius);
        cb.SetGlobalVector(PlanetCenterId, planet.transform.position);
        cb.SetGlobalVector(PlanetAxisId, planet.transform.up.normalized);
        cb.SetGlobalFloat(GrassTimeId, CurrentWindTime);
        cb.SetGlobalFloat(GroundElevId, _patchCenterElev);
        cb.SetGlobalFloat(PatchSizeId, _patchSize);
        cb.SetGlobalFloat(HeightRangeId, _heightRange);
        cb.SetGlobalTexture(PatchTexId, _patchTex);
        cb.SetGlobalFloat(TrisId, TrisPerBlade);
        cb.SetGlobalFloat(LodWidthId, cfg.widthBoost);
        cb.SetGlobalFloat(LodShadeId, cfg.shade);
        // v3.2 修复：球面分支以前没下发 _WidthScale，默认 0 → 草叶宽度全 0，
        // 三角形退化，星球模式下“画了等于没画”（v3.1 只出平原图所以没暴露）。
        cb.SetGlobalFloat(WidthScaleId, 1f);

        for (int i = 0; i < rings.Length; i++)
        {
            if (debugOnlyRing >= 0 && i != debugOnlyRing) continue;
            int n = (int)counts[i];
            if (n <= 0) continue;

            cb.SetGlobalFloat(InnerId, rings[i].inner * radiusScale);
            cb.SetGlobalFloat(OuterId, rings[i].outer * radiusScale);
            cb.SetGlobalFloat(SeedId, 17.31f + i * 97.53f);
            cb.DrawProcedural(Matrix4x4.identity, _mat, pass, MeshTopology.Triangles, n * TrisPerBlade * 3, 1);
        }
    }

    // ------------------------------------------------------------------ 阴影

    /// <summary>本帧不画草时清空额外绘制，避免残留上一帧的几何。</summary>
    void ClearShadowDraws()
    {
        if (_depthCb != null)
        {
            _depthCb.Clear();
            _depthCb.SetGlobalFloat(ShadowStrengthId, 0f);
        }
    }

    /// <summary>相机与草场中心都移动够远、或 LOD 变了，才重建这块 128×128 的采样贴图。</summary>
    void EnsurePatchTexture(Vector3 patchDir, float centerElev, float patchSize, int lod)
    {
        bool need = _patchTex == null || _patchLod != lod;
        if (!need && _patchDir.sqrMagnitude > 0f)
        {
            float moved = Vector3.Angle(_patchDir, patchDir) * Mathf.Deg2Rad * planet.radius;
            if (moved > patchSize * 0.12f) need = true;
        }
        if (!need) return;

        int n = Mathf.Clamp(patchTextureSize, 32, 256);
        int total = n * n;
        if (_patchElev == null || _patchElev.Length != total)
        {
            _patchElev = new float[total];
            _patchMask = new float[total];
            _patchFert = new float[total];
            _patchPixels = new Color32[total];
        }
        if (_patchTex == null || _patchTex.width != n)
        {
            ReleasePatchTexture();
            _patchTex = new Texture2D(n, n, TextureFormat.RGBA32, false, true)
            {
                name = "GrassPatchHeight",
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp,
                anisoLevel = 0,
                hideFlags = HideFlags.HideAndDontSave,
            };
        }

        BuildTangentBasis(patchDir, out Vector3 t0, out Vector3 b0);
        float radius = planet.radius;

        // 1) 采样整块地表，顺便求高程相对草场中心的范围（贴图里按范围归一化存）
        float maxAbs = 0.5f;
        for (int y = 0; y < n; y++)
        {
            float v = (y + 0.5f) / n - 0.5f;
            for (int x = 0; x < n; x++)
            {
                float u = (x + 0.5f) / n - 0.5f;
                Vector3 dir = (patchDir * radius + t0 * (u * patchSize) + b0 * (v * patchSize)).normalized;
                var s = planet.SampleGround(dir);
                int idx = y * n + x;
                _patchElev[idx] = s.elevation;
                _patchMask[idx] = s.grass;
                _patchFert[idx] = s.fertility;
                float d = Mathf.Abs(s.elevation - centerElev);
                if (d > maxAbs) maxAbs = d;
            }
        }

        _heightRange = Mathf.Max(1f, Mathf.Ceil(maxAbs * 4f) * 0.25f + 0.25f);
        _patchCenterElev = centerElev;
        _patchSize = patchSize;
        _patchDir = patchDir;

        // 2) R = 归一化高程，G = 草地遮罩（着色器按叶片随机数做软边剔除），
        //    B = 富饶度（v3.2：富饶土壤上的草额外长高 30%），A = 1
        for (int i = 0; i < total; i++)
        {
            float hn = (_patchElev[i] - centerElev) / _heightRange * 0.5f + 0.5f;
            byte r = (byte)Mathf.Clamp(Mathf.RoundToInt(hn * 255f), 0, 255);
            byte g = (byte)Mathf.Clamp(Mathf.RoundToInt(_patchMask[i] * 255f), 0, 255);
            byte b = (byte)Mathf.Clamp(Mathf.RoundToInt(_patchFert[i] * 255f), 0, 255);
            _patchPixels[i] = new Color32(r, g, b, 255);
        }
        _patchTex.SetPixels32(_patchPixels);
        _patchTex.Apply(false, false);
        _patchLod = lod;
    }

    /// <summary>与着色器完全一致的切平面基：t × b × n 右手系。</summary>
    static void BuildTangentBasis(Vector3 up, out Vector3 t, out Vector3 b)
    {
        up = up.normalized;
        Vector3 reference = Mathf.Abs(up.y) > 0.98f ? Vector3.right : Vector3.up;
        t = Vector3.Cross(reference, up).normalized;
        b = Vector3.Cross(up, t).normalized;
    }
}
