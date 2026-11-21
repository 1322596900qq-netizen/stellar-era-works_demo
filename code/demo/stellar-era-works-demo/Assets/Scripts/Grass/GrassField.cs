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
        [Tooltip("v3.3 星球模式环带（留空则用内置默认值）")]
        public Band[] bands;
    }

    /// <summary>
    /// v3.3 世界锚定环带：每个环带用自己的方格边长。
    /// 草叶挂在「固定经纬网格」的格子上，格子位置只与世界坐标有关，
    /// 所以相机移动时草不会跟着滑动（之前整片草挂在相机切平面上，看起来像地面在草下滑走）。
    /// </summary>
    [System.Serializable]
    public class Band
    {
        public float cellSize = 1f;   // 方格边长（米）
        public float inner = 0f;      // 环带内半径（米）
        public float outer = 10f;     // 环带外半径（米）
        public int side = 15;         // 方格边长（格数，奇数）
        public int perCell = 10;      // 每格草叶数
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
    [Tooltip("高于此高度不再画草叶：更远的叶宽不足 1 像素，画出来就是黑点，铺满感交给地表草毯")]
    public float planetHeight = 20f;              // 高于此高度完全不长草
    public float planetFadeOut = 10f;             // 接近 planetHeight 时密度渐出（米），避免硬切
    public LodConfig[] lods = new LodConfig[]
    {
        new LodConfig { name = "建筑级", maxHeight = 7f,   fadeIn = 1.5f,  trisPerBlade = 3, radius = 45f,  density = 4.0f,  widthBoost = 1.0f, shade = 1.00f },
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
    [Tooltip("打印采样贴图重建耗时，用于定位 LOD 切换卡顿")]
    public static bool logPatchStats = false;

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
    static readonly int WaterLevelId = Shader.PropertyToID("_WaterLevel");
    static readonly int PatchTexId = Shader.PropertyToID("_PatchTex");
    static readonly int PatchTexDirId = Shader.PropertyToID("_PatchTexDir");
    static readonly int CellCamId = Shader.PropertyToID("_CellCam");
    static readonly int CellLatStepId = Shader.PropertyToID("_CellLatStep");
    static readonly int CellLonStepId = Shader.PropertyToID("_CellLonStep");
    static readonly int CellSideId = Shader.PropertyToID("_CellSide");
    static readonly int MeridianId = Shader.PropertyToID("_Meridian");
    static readonly int GrassFadeId = Shader.PropertyToID("_GrassFade");
    static readonly int BandFadeId = Shader.PropertyToID("_BandFade");
    static readonly int PlanetCenterId = Shader.PropertyToID("_PlanetCenter");
    static readonly int PlanetAxisId = Shader.PropertyToID("_PlanetAxis");
    static readonly int GrassTimeId = Shader.PropertyToID("_GrassTime");
    static readonly int PixelSizeId = Shader.PropertyToID("_PixelSize");
    static readonly int WidthScaleId = Shader.PropertyToID("_WidthScale");
    static readonly int ShadowTexId = Shader.PropertyToID("_GrassShadowTex");
    static readonly int ShadowStrengthId = Shader.PropertyToID("_GrassShadowStrength");
    static readonly int RightId = Shader.PropertyToID("_GrassShadowRight");
    static readonly int FwdId = Shader.PropertyToID("_GrassShadowFwd");
    static readonly int ShadowCenterId = Shader.PropertyToID("_GrassShadowCenter");
    static readonly int VFlipId = Shader.PropertyToID("_GrassShadowVFlip");

    // v3.0 星球模式：运行时生成的一小块高度/草地遮罩贴图（不是美术资源，随镜头走向重算）
    Texture2D _patchTex;
    Vector3 _patchTexDir = Vector3.up;   // 当前贴图自己的世界中心方向（UV 反算基准）
    float _patchCenterElev;
    float _patchSize;
    float _heightRange;
    int _patchLod = -2;

    // v3.3：贴图改成后台线程重建，主线程只做上传，避免 LOD 切换时卡 1 秒
    struct PatchData
    {
        public int n;
        public Color32[] pixels;
        public float heightRange;
        public float centerElev;
        public float patchSize;
        public Vector3 dir;
        public int lod;
        public double buildMs;
    }

    System.Threading.Tasks.Task<PatchData> _patchTask;
    Vector3 _patchReqDir;
    int _patchReqLod = -99;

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
        _patchTask = null;   // 后台构建结果直接丢弃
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

    /// <summary>
    /// 「距离 1 米处的一个像素」对应的世界尺寸（米/像素/米）。
    /// 着色器用它把叶宽夹到至少 1.6 像素，避免远处草叶退化成亚像素黑点。
    /// 不能用 UNITY_MATRIX_P 现算：CommandBuffer 的程序化绘制里投影矩阵不可靠。
    /// </summary>
    static float PixelMeters(Camera cam)
    {
        float h = Mathf.Max(cam != null ? cam.pixelHeight : Screen.height, 1);
        float fov = cam != null ? cam.fieldOfView : 60f;
        return 2f * Mathf.Tan(Mathf.Deg2Rad * fov * 0.5f) / h;
    }

    /// <summary>把整片草叶提交到指定 CommandBuffer 的指定 Pass（0=主渲染，1=阴影）。</summary>
    void EmitFlat(CommandBuffer cb, int pass, LodConfig cfg, float[] counts, float radiusScale,
                  Vector3 center, float groundY)
    {
        cb.SetGlobalFloat(PlanetModeId, 0f);
        cb.SetGlobalFloat(GrassTimeId, CurrentWindTime);
        cb.SetGlobalFloat(PixelSizeId, PixelMeters(_cbCam != null ? _cbCam : Camera.current));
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

        var camGround = planet.SampleGround(camDir);
        if (!camGround.valid)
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
        var bands = ResolveBands(cfg, lod);
        TrisPerBlade = cfg.trisPerBlade;
        CurrentLodName = cfg.name;

        // LOD 交界处用叶片哈希做密度渐入（几何量不变，不会闪）
        float fade = FadeFactor(cfg, CameraHeight) * Mathf.Clamp01(densityScale);

        // 接近 planetHeight 时整片草叶渐出：这个高度以上叶宽已经不足 1 像素，
        // 再画只会得到一片黑点，所以干脆淡到 0，把铺满感交给地表草毯。
        float topT = Mathf.Clamp01((planetHeight - CameraHeight) / Mathf.Max(planetFadeOut, 0.01f));
        fade *= topT * topT * (3f - 2f * topT);

        // 采样贴图边长：取覆盖半径的 2 倍（原来 3 倍，贴图分辨率在高程上对应的误差太大，
        // 会出现草根浮空/埋进地里）。2 倍刚好把最外环带盖住。
        float patchSize = Mathf.Max(60f, cfg.radius * 2f);
        RequestPatch(patchDir, patchSize, lod);
        PumpPatch();

        // 经纬基准：轴 + 经度 0 方向。都用星球本体的固定朝向，格子才是世界锚定的。
        Vector3 axis = planet.transform.up.normalized;
        Vector3 meridian = planet.transform.forward - axis * Vector3.Dot(planet.transform.forward, axis);
        if (meridian.sqrMagnitude < 1e-6f) meridian = Vector3.Cross(axis, Vector3.right);
        meridian.Normalize();
        Vector3 east0 = Vector3.Cross(axis, meridian);
        float latCam = Mathf.Clamp(Mathf.Asin(Mathf.Clamp(Vector3.Dot(patchDir, axis), -1f, 1f)),
                                   -88f * Mathf.Deg2Rad, 88f * Mathf.Deg2Rad);
        float lonCam = Mathf.Atan2(Vector3.Dot(patchDir, east0), Vector3.Dot(patchDir, meridian));
        float cosLatCam = Mathf.Max(Mathf.Cos(latCam), 0.2f);

        if (_patchTex == null)
        {
            // 首帧贴图还在后台算：先不画，避免把草插到错误高度
            TotalBlades = 0;
            ClearShadowDraws();
            return;
        }

        EmitPlanet(_cb, 0, cfg, bands, meridian, latCam, lonCam, cosLatCam, patchDir, radius, fade);

        // 额外深度 Pass：等价于把球面草再画进一次阴影贴图（只写深度）
        if (extraDepthPass && _depthCb != null)
        {
            _depthCb.Clear();
            EmitPlanet(_depthCb, ShadowPass, cfg, bands, meridian, latCam, lonCam, cosLatCam, patchDir, radius, fade);
        }
        else if (_depthCb != null)
        {
            _depthCb.Clear();
        }

        if (!_logged || _lastLoggedLod != CurrentLodName)
        {
            _logged = true;
            _lastLoggedLod = CurrentLodName;
            Debug.Log($"[Grass/Planet] LOD={CurrentLodName} h={CameraHeight:F1}m patch={_patchSize:F0}m " +
                      $"blades={TotalBlades} tris={TotalTriangles} bands={bands.Length} fade={fade:F2}");
        }
    }

    /// <summary>球面模式的整片草叶提交（主渲染 / 阴影共用）。</summary>
    void EmitPlanet(CommandBuffer cb, int pass, LodConfig cfg, Band[] bands, Vector3 meridian,
                    float latCam, float lonCam, float cosLatCam, Vector3 patchDir, float radius, float fade)
    {
        cb.SetGlobalFloat(PlanetModeId, 1f);
        cb.SetGlobalVector(PatchDirId, new Vector4(patchDir.x, patchDir.y, patchDir.z, 0f));
        cb.SetGlobalVector(PatchTexDirId, new Vector4(_patchTexDir.x, _patchTexDir.y, _patchTexDir.z, 0f));
        cb.SetGlobalFloat(PlanetRadiusId, radius);
        cb.SetGlobalVector(PlanetCenterId, planet.transform.position);
        cb.SetGlobalVector(PlanetAxisId, planet.transform.up.normalized);
        cb.SetGlobalVector(MeridianId, new Vector4(meridian.x, meridian.y, meridian.z, 0f));
        cb.SetGlobalFloat(GrassTimeId, CurrentWindTime);
        cb.SetGlobalFloat(PixelSizeId, PixelMeters(_cbCam != null ? _cbCam : Camera.current));
        cb.SetGlobalFloat(GroundElevId, _patchCenterElev);
        cb.SetGlobalFloat(PatchSizeId, Mathf.Max(_patchSize, 1f));
        cb.SetGlobalFloat(HeightRangeId, _heightRange);
        cb.SetGlobalFloat(WaterLevelId, planet != null ? planet.waterLevel : 0f);
        cb.SetGlobalFloat(GrassFadeId, fade);
        cb.SetGlobalTexture(PatchTexId, _patchTex);
        cb.SetGlobalFloat(TrisId, TrisPerBlade);
        cb.SetGlobalFloat(LodWidthId, cfg.widthBoost);
        cb.SetGlobalFloat(LodShadeId, cfg.shade);
        // 球面分支必须显式下发 _WidthScale（默认 0 会让草叶宽度全 0）
        cb.SetGlobalFloat(WidthScaleId, 1f);

        // 三角形预算：超了就整体降每格草叶数
        long want = 0;
        for (int i = 0; i < bands.Length; i++)
            want += (long)bands[i].side * bands[i].side * bands[i].perCell;
        float k = 1f;
        long tris = want * Mathf.Max(1, cfg.trisPerBlade);
        if (tris > maxTriangles) k = maxTriangles / (float)tris;

        int total = 0;
        for (int i = 0; i < bands.Length; i++)
        {
            if (debugOnlyRing >= 0 && i != debugOnlyRing) continue;
            var b = bands[i];
            int perCell = Mathf.Max(1, Mathf.FloorToInt(b.perCell * k));
            int n = b.side * b.side * perCell;
            if (n <= 0) continue;

            // 经度方向每格的米宽 = 纬度余弦 × 纬度方向格宽，所以要按纬度补偿。
            // 补偿系数用 2° 分带取整：同一带内 lonStep 恒定，格子完全世界锚定（相机移动不滑）；
            // 只有跨带时才会整体重排一次（赤道附近位移 <0.1%，肉眼不可见）。
            float bandDeg = Mathf.Floor(Mathf.Abs(latCam) * Mathf.Rad2Deg / 2f) * 2f + 1f;
            float cosBand = Mathf.Max(Mathf.Cos(bandDeg * Mathf.Deg2Rad), 0.2f);
            float latStep = b.cellSize / radius;
            float lonStep = b.cellSize / (radius * cosBand);
            // 注意顺序：x = 经度格、y = 纬度格，必须和着色器里 pcell.x/pcell.y 的用法一致
            cb.SetGlobalVector(CellCamId, new Vector4(
                Mathf.Floor(lonCam / lonStep + 0.5f),
                Mathf.Floor(latCam / latStep + 0.5f), cosBand, 0f));
            cb.SetGlobalFloat(CellLatStepId, latStep);
            cb.SetGlobalFloat(CellLonStepId, lonStep);
            cb.SetGlobalFloat(CellSideId, b.side);
            cb.SetGlobalFloat(InnerId, b.inner);
            cb.SetGlobalFloat(OuterId, b.outer);
            cb.SetGlobalFloat(SeedId, 17.31f + i * 97.53f);
            // 环带边界交叉淡入宽度：不小于 2 个格宽，也不小于外径的 10%，限制在 0.5~40m
            cb.SetGlobalFloat(BandFadeId,
                Mathf.Clamp(Mathf.Max(2f * b.cellSize, 0.10f * b.outer), 0.5f, 40f));
            cb.DrawProcedural(Matrix4x4.identity, _mat, pass, MeshTopology.Triangles, n * TrisPerBlade * 3, 1);
            total += n;
        }
        if (pass == 0) TotalBlades = total;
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

    static Band[][] _defaultBands;

    /// <summary>取本档环带：场景里配了就用场景的，否则用内置默认（老场景没有 bands 字段）。</summary>
    static Band[] ResolveBands(LodConfig cfg, int lod)
    {
        if (cfg.bands != null && cfg.bands.Length > 0) return cfg.bands;
        if (_defaultBands == null)
        {
            _defaultBands = new Band[][]
            {
                // 建筑级 <7m：只铺到 30m。草叶在 30m 外只剩不到 1 像素宽，
                // 再远就交给地表草毯，避免出现「稀疏黑点」。
                new Band[]
                {
                    new Band { cellSize = 0.5f, inner = 0f,  outer = 3f,   side = 13, perCell = 40  },
                    new Band { cellSize = 1f,   inner = 3f,  outer = 8f,   side = 17, perCell = 90  },
                    new Band { cellSize = 2f,   inner = 8f,  outer = 20f,  side = 19, perCell = 120 },
                    new Band { cellSize = 4f,   inner = 20f, outer = 30f,  side = 15, perCell = 80  },
                },
                // 城市级 7~25m：60m 外不再画（更远的草叶只是亚像素黑点，铺满感交给地表草毯）
                new Band[]
                {
                    new Band { cellSize = 1.5f, inner = 0f,  outer = 10f,  side = 15, perCell = 45 },
                    new Band { cellSize = 3f,   inner = 10f, outer = 25f,  side = 17, perCell = 70 },
                    new Band { cellSize = 6f,   inner = 25f, outer = 45f,  side = 17, perCell = 55 },
                    new Band { cellSize = 10f,  inner = 45f, outer = 60f,  side = 13, perCell = 30 },
                },
                // 大陆级：Demo4 的相机最近只到 110m，这一档正常游玩不可达；
                // 保留极简配置只为极端情况兜底（真正铺满由地表草毯负责）。
                new Band[]
                {
                    new Band { cellSize = 10f, inner = 0f, outer = 60f, side = 13, perCell = 60 },
                },
            };
        }
        return _defaultBands[Mathf.Clamp(lod, 0, _defaultBands.Length - 1)];
    }

    /// <summary>
    /// 决定要不要重算采样贴图：首帧、换档、或草场中心移动超过 10% 贴图边长。
    /// 重算全部放在后台线程，主线程只做纹理上传，所以不会再卡住一整秒。
    /// </summary>
    void RequestPatch(Vector3 dir, float patchSize, int lod)
    {
        if (_patchTask != null) return;   // 已有一个在算

        bool need = _patchTex == null || _patchReqLod != lod;
        if (!need)
        {
            float moved = Vector3.Angle(_patchReqDir, dir) * Mathf.Deg2Rad * planet.radius;
            need = moved > patchSize * 0.10f;
        }
        if (!need) return;

        _patchReqDir = dir;
        _patchReqLod = lod;
        int n = Mathf.Clamp(patchTextureSize, 32, 256);
        // 先在主线程采样一次：一是取中心高程，二是触发顶点哈希的懒构建，
        // 避免后台线程同时去建同一份索引。
        float centerElev = planet.SampleGround(dir).elevation;
        _patchTask = System.Threading.Tasks.Task.Run(() => BuildPatchData(dir, patchSize, lod, n, centerElev));
    }

    /// <summary>后台构建完成后，在主线程上传纹理。</summary>
    void PumpPatch()
    {
        var t = _patchTask;
        if (t == null || !t.IsCompleted) return;
        _patchTask = null;
        if (t.IsFaulted)
        {
            Debug.LogWarning("[GrassPatch] 后台重建失败：" + t.Exception);
            return;
        }
        UploadPatch(t.Result);
    }

    /// <summary>后台线程：纯数据计算，只读 planet 的数组，不碰任何 Unity 对象。</summary>
    PatchData BuildPatchData(Vector3 dir, float patchSize, int lod, int n, float centerElev)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        int total = n * n;
        var elev = new float[total];
        var mask = new float[total];
        var fert = new float[total];

        BuildTangentBasis(dir, out Vector3 t0, out Vector3 b0);
        float radius = planet.radius;

        System.Threading.Tasks.Parallel.For(0, n, y =>
        {
            float v = (y + 0.5f) / n - 0.5f;
            for (int x = 0; x < n; x++)
            {
                float u = (x + 0.5f) / n - 0.5f;
                Vector3 d = (dir * radius + t0 * (u * patchSize) + b0 * (v * patchSize)).normalized;
                var s = planet.SampleGround(d);
                int idx = y * n + x;
                elev[idx] = s.elevation;
                mask[idx] = s.grass;
                fert[idx] = s.fertility;
            }
        });

        float maxAbs = 0.5f;
        for (int i = 0; i < total; i++)
        {
            float d = Mathf.Abs(elev[i] - centerElev);
            if (d > maxAbs) maxAbs = d;
        }
        float heightRange = Mathf.Max(1f, Mathf.Ceil(maxAbs * 4f) * 0.25f + 0.25f);

        // R = 归一化高程，G = 草地遮罩（着色器按叶片随机数做软边剔除），
        // B = 富饶度（v3.2：富饶土壤上的草额外长高 30%），A = 1
        var px = new Color32[total];
        for (int i = 0; i < total; i++)
        {
            float hn = (elev[i] - centerElev) / heightRange * 0.5f + 0.5f;
            px[i] = new Color32(
                (byte)Mathf.Clamp(Mathf.RoundToInt(hn * 255f), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(mask[i] * 255f), 0, 255),
                (byte)Mathf.Clamp(Mathf.RoundToInt(fert[i] * 255f), 0, 255),
                255);
        }

        sw.Stop();
        return new PatchData
        {
            n = n,
            pixels = px,
            heightRange = heightRange,
            centerElev = centerElev,
            patchSize = patchSize,
            dir = dir,
            lod = lod,
            buildMs = sw.Elapsed.TotalMilliseconds,
        };
    }

    void UploadPatch(PatchData p)
    {
        int n = p.n;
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
        _patchTex.SetPixels32(p.pixels);
        _patchTex.Apply(false, false);

        _patchLod = p.lod;
        _patchTexDir = p.dir;
        _patchSize = p.patchSize;
        _heightRange = p.heightRange;
        _patchCenterElev = p.centerElev;

        if (logPatchStats)
        {
            int c = (n / 2) * n + n / 2;
            byte gMin = 255, gMax = 0;
            // v3.4：相邻格高程最大跳变（米）。>1m 说明高程仍被量化成顶点台阶，草根会浮空/埋地。
            float maxStep = 0f;
            for (int y = 0; y < n; y++)
            {
                for (int x = 0; x < n - 1; x++)
                {
                    int i0 = y * n + x, i1 = i0 + 1;
                    float d = Mathf.Abs(p.pixels[i0].r - p.pixels[i1].r) / 255f * 2f * p.heightRange;
                    if (d > maxStep) maxStep = d;
                }
            }
            for (int i = 0; i < p.pixels.Length; i++)
            {
                byte g = p.pixels[i].g;
                if (g < gMin) gMin = g;
                if (g > gMax) gMax = g;
            }
            Debug.Log($"[GrassPatch] up n={n} lod={p.lod} size={p.patchSize:F0}m " +
                      $"build={p.buildMs:F1}ms range={p.heightRange:F2}m step={maxStep:F2}m " +
                      $"center=({p.pixels[c].r},{p.pixels[c].g},{p.pixels[c].b}) mask={gMin}~{gMax} " +
                      $"centerElev={p.centerElev:F1} dir={p.dir}");
            try
            {
                string dbg = System.IO.Path.Combine(Application.dataPath, "..", "..", "..", "Build", "diag_grass");
                System.IO.Directory.CreateDirectory(dbg);
                var tmp = new Texture2D(n, n, TextureFormat.RGBA32, false, true);
                tmp.SetPixels32(p.pixels);
                tmp.Apply(false, false);
                System.IO.File.WriteAllBytes(System.IO.Path.Combine(dbg, $"patch_lod{p.lod}.png"), tmp.EncodeToPNG());
                DestroyImmediate(tmp);
            }
            catch (System.Exception e) { Debug.LogWarning("[GrassPatch] dump 失败 " + e.Message); }
        }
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
