using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 草地管理器（Manager 层，原 GrassField）：纯 GPU 程序化草叶，不加载任何贴图或网格资源。
/// 职责：按相机位置维护草场绘制中心与 LOD 档位，每帧通过 CommandBuffer 提交程序化草叶绘制；
/// 星球模式下在后台线程重建小块「高程 + 草地遮罩」贴图（主线程上传），并生成草地投影贴图。
/// 不做：不生成星球地形与生物群系数据（统一向 PlanetManager 采样）、不读取输入、不写存档、
/// 不负责草地材质的资源导入与打包（grassMaterial 必须由场景引用）。
/// 依赖：PlanetManager（球面模式的地表高程/草地遮罩采样）、LittlePlanet/GrassBlade 着色器、
/// Camera.onPreRender 回调；被场景相机驱动，出图脚本（GrassLabCapture / PlanetGrassCapture）通过
/// ShadowMap、TotalTriangles、CurrentLodName 等公开成员读取运行状态。
/// 线程与生命周期：CommandBuffer 的创建/清空/填充/挂载、RenderTexture 与 Texture2D 上传必须在主线程；
/// 后台 Task 只做纯数据采样，禁止访问任何 Unity 对象；OnDisable 会解除相机回调并丢弃未完成的后台任务。
///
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
public class GrassManager : MonoBehaviour
{
    /// <summary>密度环配置：用同心环描述一档草地从中心到边缘的密度剖面，半径以 85m 基准环为参照、运行时按档位等比缩放。</summary>
    [System.Serializable]
    public class Ring
    {
        /// <summary>内半径（米，以 85m 基准环为参照，运行时按 LOD 档位等比缩放）；由 Inspector/场景配置，运行时只读。</summary>
        public float inner = 0f;      // 内半径（米，以 85m 基准环为参照）
        /// <summary>外半径（米，同上按档位等比缩放），必须大于内半径；由 Inspector/场景配置，运行时只读。</summary>
        public float outer = 10f;     // 外半径（米）
        /// <summary>环内草密度（根 / m²，≥0）；由 Inspector/场景配置，运行时只读。</summary>
        public float density = 12f;   // 草密度（根 / m²）
    }

    /// <summary>LOD 档位配置：描述某一相机离地高度区间使用的叶形、覆盖半径、密度与明暗参数。</summary>
    [System.Serializable]
    public class LodConfig
    {
        /// <summary>档位显示名（如「建筑级」），用于日志与 CurrentLodName；由 Inspector 写入。</summary>
        public string name = "建筑级";
        /// <summary>相机离地高度低于该值（米）时使用本档；由 Inspector 写入，ResolveLodIndex 只读。</summary>
        public float maxHeight = 7f;    // 相机离地高度低于该值使用本档
        /// <summary>从本档上界往下 fadeIn 米内密度由 0 渐入到满（米，≤0.01 视为不渐入）；由 Inspector 写入。</summary>
        public float fadeIn = 1.5f;     // 从本档上界往下 fadeIn 米内，密度由 0 渐入到满
        /// <summary>每根草的三角形数（取值 1/2/3）；由 Inspector 写入，决定程序化绘制的顶点数。</summary>
        public int trisPerBlade = 3;    // 每根草的三角形数（1/2/3）
        /// <summary>本档草场覆盖半径（米，&gt;0），Relative 环半径按它等比缩放；由 Inspector 写入。</summary>
        public float radius = 85f;      // 覆盖半径
        /// <summary>相对基准环密度的倍数（无量纲，≥0）；由 Inspector 写入，与 densityScale 相乘。</summary>
        public float density = 4f;      // 相对基准环密度的倍数
        /// <summary>远处叶宽放大倍数（≥1，越大越不易退化成亚像素）；由 Inspector 写入。</summary>
        public float widthBoost = 1f;   // 远处加宽，抵消亚像素宽度导致的“看不见”
        /// <summary>远处亮度压暗系数（0~1，越小越暗）；由 Inspector 写入。</summary>
        public float shade = 1f;        // 远处压暗，让草叶能从同色地面上读出来
        /// <summary>星球模式使用的世界锚定环带数组；为空时 ResolveBands 回退到内置默认配置，由 Inspector 写入。</summary>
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
        /// <summary>方格边长（米，&gt;0），决定环带内草叶锚定网格的粗细；由 Inspector/内置默认值写入。</summary>
        public float cellSize = 1f;   // 方格边长（米）
        /// <summary>环带内半径（米，≥0，相对球面草场中心）；由 Inspector/内置默认值写入。</summary>
        public float inner = 0f;      // 环带内半径（米）
        /// <summary>环带外半径（米，须大于 inner）；由 Inspector/内置默认值写入。</summary>
        public float outer = 10f;     // 环带外半径（米）
        /// <summary>环带横向方格数（奇数，≥1），决定每边覆盖 cellSize×side 的范围；由 Inspector/内置默认值写入。</summary>
        public int side = 15;         // 方格边长（格数，奇数）
        /// <summary>每个方格内的草叶数（≥1，绘制量 = side² × perCell）；由 Inspector/内置默认值写入。</summary>
        public int perCell = 10;      // 每格草叶数
    }

    /// <summary>草场跟随目标 Transform（通常指向主相机）：提供绘制中心与离地高度；可为空，为空时回退 Camera.main 或自身位置。</summary>
    [Header("跟随与密度")]
    public Transform followTarget;                // 通常指向主相机
    /// <summary>全局密度倍数（0~5，1=配置原值）：由 Inspector 或运行时代码写入，ComputeCounts 只读。</summary>
    [Range(0f, 5f)] public float densityScale = 1f;
    /// <summary>基准密度剖面（同心环数组，半径以 85m 为基准、按 LOD 覆盖半径等比缩放）；由 Inspector 配置，运行时只读。</summary>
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

    /// <summary>不画草的最高相机离地高度（米，默认 20）：高于它不再绘制草叶，只保留地表草毯；由 Inspector 写入。</summary>
    [Header("四层 LOD（由细到粗）")]
    [Tooltip("高于此高度不再画草叶：更远的叶宽不足 1 像素，画出来就是黑点，铺满感交给地表草毯")]
    public float planetHeight = 20f;              // 高于此高度完全不长草
    /// <summary>接近 planetHeight 时的密度渐出区间（米，≥0.01）：避免高度到顶时草突然消失；由 Inspector 写入。</summary>
    public float planetFadeOut = 10f;             // 接近 planetHeight 时密度渐出（米），避免硬切
    /// <summary>LOD 档位数组（由细到粗，maxHeight 递增）；由 Inspector 写入，ResolveLodIndex 按高度选档。</summary>
    public LodConfig[] lods = new LodConfig[]
    {
        new LodConfig { name = "建筑级", maxHeight = 7f,   fadeIn = 1.5f,  trisPerBlade = 3, radius = 45f,  density = 4.0f,  widthBoost = 1.0f, shade = 1.00f },
        new LodConfig { name = "城市级", maxHeight = 70f,  fadeIn = 12f,   trisPerBlade = 2, radius = 140f, density = 1.0f,  widthBoost = 6.0f, shade = 0.86f },
        new LodConfig { name = "大陆级", maxHeight = 900f, fadeIn = 150f,  trisPerBlade = 1, radius = 600f, density = 0.40f, widthBoost = 6.0f, shade = 0.72f },
    };

    /// <summary>四档合计三角形硬上限（个，默认 80 万）：超出时按比例整体缩减草叶数；由 Inspector 写入。</summary>
    [Tooltip("四档合计三角形上限（GTX 1650 实测约 0.85ms/百万，留余量取 80 万）")]
    public int maxTriangles = 800000;

    /// <summary>不长草的矩形区域（最多 4 个）：xy=中心 xz，zw=半尺寸（米）；由 Inspector 或运行时代码写入，绘制时上传给着色器。</summary>
    [Header("不长草区域（挖掘坑 / 土堆）：xy = 中心 xz，zw = 半尺寸")]
    public Vector4[] noGrassRects = new Vector4[4];

    /// <summary>是否启用星球（球面）模式：true 时改为向 PlanetManager 采样并沿球面铺草；由 Inspector 写入。</summary>
    [Header("星球模式（v3.0）：草贴在球面地表，只长在草地生物群系")]
    public bool planetMode = false;
    /// <summary>星球数据源：球面模式下的地表高程、草地遮罩与半径来源；可为空，为空时退回相机切平面模式；由 Inspector 写入。</summary>
    public PlanetManager planet;
    /// <summary>球面采样贴图边长（像素，64~256）：越大高程越精确、后台重建越慢；由 Inspector 写入。</summary>
    [Range(64, 256)] public int patchTextureSize = 128;
    /// <summary>是否把草场锁在固定方向：出图/录视频时避免镜头下降反复重建高度图；由 Inspector 或出图脚本写入。</summary>
    [Tooltip("出图/录视频时把草场锁在固定点，避免镜头下降时反复重建高度图")]
    public bool lockPatchDirection = false;
    /// <summary>锁定模式下的草场中心方向（世界空间，内部会归一化）；仅 lockPatchDirection 为 true 时生效，由 Inspector 写入。</summary>
    public Vector3 lockedPatchDirection = Vector3.up;

    /// <summary>单根草的最小高度（米，>0）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    [Header("草叶形态")]
    public float heightMin = 0.18f;
    /// <summary>单根草的最大高度（米，≥heightMin）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    public float heightMax = 0.34f;
    /// <summary>草叶宽度与高度之比（0.02~0.30，无量纲）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    [Range(0.02f, 0.30f)] public float widthRatio = 0.060f;
    /// <summary>风摆强度（0~1，0=不摆）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    [Range(0f, 1f)] public float windStrength = 0.14f;
    /// <summary>风场推进速度（无量纲比例，&gt;0 越快）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    public float windSpeed = 1.35f;
    /// <summary>是否启用风摆顶点计算：关闭后几何量不变、只省顶点 ALU，用于性能对比；由 Inspector 写入。</summary>
    [Tooltip("关闭后着色器会跳过风摆顶点计算（几何量不变），用于性能对比")]
    public bool windEnabled = true;

    /// <summary>是否额外绘制一遍只写深度的草（ShadowCaster Pass），用于测量草投影的 GPU 开销；由 Inspector 写入。</summary>
    [Header("光影（v2.6 实验）")]
    [Tooltip("额外深度 Pass：把整片草再画一遍（只写深度），等价于一次阴影贴图绘制的顶点/光栅开销")]
    public bool extraDepthPass = false;

    /// <summary>是否启用草地投影贴图：开启后地面着色器可采样到草影；由 Inspector 写入。</summary>
    [Header("草地投影（v3.1）")]
    [Tooltip("把草沿太阳方向投影到一张贴图，地面着色器采样后就能看到草影")]
    public bool grassShadow = true;
    /// <summary>投影覆盖边长（米，20~160，跟随相机）：越大越糊、越小越锐；由 Inspector 写入。</summary>
    [Tooltip("投影覆盖的边长（米），跟随相机；越大越糊、越小越锐")]
    [Range(20f, 160f)] public float shadowAreaSize = 24f;
    /// <summary>投影贴图分辨率（像素，内部夹到 128~2048）；由 Inspector 写入，EnsureShadowTexture 只读。</summary>
    public int shadowResolution = 1024;
    /// <summary>草影在地面上的浓度（0~1，0=无影）；由 Inspector 写入，运行时上传为全局参数。</summary>
    [Tooltip("草影在地面上的浓度")]
    [Range(0f, 1f)] public float shadowStrength = 0.50f;
    /// <summary>投影时的草叶加宽倍数（1~5），避免细叶被低分辨率贴图吃掉；由 Inspector 写入。</summary>
    [Tooltip("投影时把草叶加宽，细叶才不会被 1024² 的贴图吃掉")]
    [Range(1f, 5f)] public float shadowWidthBoost = 2.6f;

    /// <summary>草根颜色（RGB，与星球地表一致）；由 Inspector 写入或 debugRed 覆盖为红色。</summary>
    [Header("配色（与星球地表青色一致）")]
    public Color rootColor = new Color(0.26f, 0.56f, 0.19f, 1f);
    /// <summary>草尖颜色（RGB）；由 Inspector 写入或 debugRed 覆盖为红色。</summary>
    public Color tipColor = new Color(0.62f, 0.93f, 0.40f, 1f);
    /// <summary>枯草颜色（RGB），用于与根/尖颜色混合；由 Inspector 写入。</summary>
    public Color dryColor = new Color(0.72f, 0.82f, 0.36f, 1f);
    /// <summary>枯草混入比例（0~1，0=不混）；由 Inspector 写入，ApplyMaterialProperties 下发为 _DryMix。</summary>
    [Range(0f, 1f)] public float dryMix = 0.10f;

    /// <summary>太阳方向（世界空间，内部归一化）：同时下发给草地材质与全局光照；由 Inspector 写入。</summary>
    [Header("光照（与 Demo4 场景一致）")]
    public Vector3 sunDirection = new Vector3(0.52f, 0.72f, 0.45f);
    /// <summary>太阳颜色（RGB）：同时下发给草地材质与全局光照；由 Inspector 写入。</summary>
    public Color sunColor = new Color(1.0f, 0.95f, 0.84f, 1f);
    /// <summary>环境光颜色（RGB）：同时下发给草地材质与全局光照；由 Inspector 写入。</summary>
    public Color ambientColor = new Color(0.34f, 0.42f, 0.50f, 1f);

    /// <summary>调试用：上一帧的草地投影贴图（alpha = 覆盖遮罩）。</summary>
    public RenderTexture ShadowMap => _shadowRT;

    /// <summary>
    /// v3.2：风场时间覆盖。<0 时用 Time.time；出视频时由取景脚本逐帧写入固定步长，
    /// 保证 450 帧正好 15 秒，不受批处理渲染耗时影响。
    /// </summary>
    public static float windTimeOverride = -1f;

    /// <summary>调试：只绘制指定索引的环/环带（-1=全部绘制，≥0=仅该索引）；由 Inspector 写入。</summary>
    [Header("诊断（正式出图时保持 -1 / false）")]
    public int debugOnlyRing = -1;
    /// <summary>调试：草根/草尖全部替换为红色；由 Inspector 写入，ApplyMaterialProperties 只读。</summary>
    public bool debugRed = false;
    /// <summary>诊断：是否打印采样贴图重建耗时与高程跳变，用于定位 LOD 切换卡顿；默认 false，由代码/Inspector 写入。</summary>
    [Tooltip("打印采样贴图重建耗时，用于定位 LOD 切换卡顿")]
    public static bool logPatchStats = false;

    /// <summary>草地材质资源：必须由场景引用，否则 Shader.Find 找到的着色器可能被打包剔除；可为空，为空时运行时尝试 Shader.Find。</summary>
    [Tooltip("草地材质资源：必须由场景引用，否则 Shader.Find 的着色器会被打包剔除")]
    public Material grassMaterial;

    /// <summary>运行时材质实例（grassMaterial 的副本或 Shader.Find 新建），避免改参数污染工程资源；仅主线程读写。</summary>
    Material _mat;
    /// <summary>最近一次提交绘制的草场包围盒（世界空间，米），由 EmitFlat 写入，仅调试/诊断用。</summary>
    Bounds _bounds;
    /// <summary>是否已打印过首帧绘制日志，由 EmitFlat 写入，避免每帧重复打印。</summary>
    bool _logged;
    /// <summary>上次打印日志时的 LOD 档位名，用于档位切换时再打印一次；由 DrawPlanet 写入。</summary>
    string _lastLoggedLod;

    // 用 CommandBuffer 画而不是 Graphics.DrawProcedural + MaterialPropertyBlock：
    // 独立播放器里 MPB 对 procedural draw 不可靠（参数没下发 → _Outer=0 → 叶片全退化 → 画了等于没画）。
    // CommandBuffer 里的 SetGlobal* 与 DrawProcedural 严格按顺序执行，编辑器和播放器行为一致。
    /// <summary>主渲染 CommandBuffer（挂 AfterForwardOpaque），每帧在 OnPreRender 中重建并填充；仅主线程使用。</summary>
    CommandBuffer _cb;
    /// <summary>当前已挂载 CommandBuffer 的相机；null 表示尚未挂载，由 AttachCommandBuffer/DetachCommandBuffer 写入。</summary>
    Camera _cbCam;

    // 额外深度 Pass：在相机前向不透明绘制之前，用 ShadowCaster Pass（pass 1）再画一遍草。
    // 顶点/三角形数量与主绘制完全相同，用于测量“草投影”的 GPU 开销。
    /// <summary>深度/投影 CommandBuffer（挂 BeforeForwardOpaque），负责草影投影与可选额外深度 Pass；仅主线程使用。</summary>
    CommandBuffer _depthCb;
    /// <summary>材质中阴影投射 Pass 的索引（1）。</summary>
    const int ShadowPass = 1;
    /// <summary>草影投影专用 Pass 的索引（2，绘制时加宽草叶）。</summary>
    const int ShadowGlyphPass = 2;
    /// <summary>关闭风摆顶点计算的着色器关键字名。</summary>
    const string WindOffKeyword = "GRASS_WIND_OFF";

    // 自建草地投影：沿太阳方向把草正交投影到一张 RT，地面着色器按世界坐标采样。
    /// <summary>草地投影 RenderTexture（ARGB32，alpha=覆盖遮罩，分辨率 shadowResolution）；仅主线程创建/释放。</summary>
    RenderTexture _shadowRT;

    /// <summary>当前档位实际绘制的草叶总数（根），每帧由 ComputeCounts/EmitFlat/EmitPlanet 写入；性能表只读。</summary>
    public int TotalBlades { get; private set; }
    /// <summary>当前档位三角形总数（个）= 草叶总数 × 每根三角形数，供性能统计读取。</summary>
    public int TotalTriangles => TotalBlades * TrisPerBlade;
    /// <summary>当前档位每根草的三角形数（1/2/3），由 ComputeCounts/EmitFlat/EmitPlanet 写入。</summary>
    public int TrisPerBlade { get; private set; }
    /// <summary>当前 LOD 档位显示名（如「建筑级」「星球级」），由 ComputeCounts/Draw 写入，日志与 HUD 只读。</summary>
    public string CurrentLodName { get; private set; } = "星球级";
    /// <summary>最近一次计算的相机离地高度（米，负值表示相机在地面以下），由 CurrentCameraHeight/Draw/DrawPlanet 写入。</summary>
    public float CameraHeight { get; private set; }

    /// <summary>风场当前时间：出视频时走固定步长覆盖，运行时跟 Time.time。</summary>
    public static float CurrentWindTime => windTimeOverride >= 0f ? windTimeOverride : Time.time;

    /// <summary>着色器参数 _Center 的 ID（草场中心世界坐标 xyz，w 保留）。</summary>
    static readonly int CenterId = Shader.PropertyToID("_Center");
    /// <summary>着色器参数 _Inner 的 ID（当前环内半径，米）。</summary>
    static readonly int InnerId = Shader.PropertyToID("_Inner");
    /// <summary>着色器参数 _Outer 的 ID（当前环外半径，米）。</summary>
    static readonly int OuterId = Shader.PropertyToID("_Outer");
    /// <summary>着色器参数 _Seed 的 ID（每环固定的草叶随机种子）。</summary>
    static readonly int SeedId = Shader.PropertyToID("_Seed");
    /// <summary>着色器参数 _TrisPerBlade 的 ID（每根草三角形数 1/2/3）。</summary>
    static readonly int TrisId = Shader.PropertyToID("_TrisPerBlade");
    /// <summary>着色器参数 _NoGrassRects 的 ID（不长草矩形数组，xy=中心 xz、zw=半尺寸）。</summary>
    static readonly int NoGrassId = Shader.PropertyToID("_NoGrassRects");
    /// <summary>着色器参数 _LodWidth 的 ID（本档叶宽放大倍数）。</summary>
    static readonly int LodWidthId = Shader.PropertyToID("_LodWidth");
    /// <summary>着色器参数 _LodShade 的 ID（本档亮度压暗系数）。</summary>
    static readonly int LodShadeId = Shader.PropertyToID("_LodShade");
    /// <summary>着色器参数 _PlanetMode 的 ID（1=球面模式，0=切平面模式）。</summary>
    static readonly int PlanetModeId = Shader.PropertyToID("_PlanetMode");
    /// <summary>着色器参数 _PatchDir 的 ID（球面草场中心方向，世界空间单位向量）。</summary>
    static readonly int PatchDirId = Shader.PropertyToID("_PatchDir");
    /// <summary>着色器参数 _PlanetRadius 的 ID（星球基准半径，米）。</summary>
    static readonly int PlanetRadiusId = Shader.PropertyToID("_PlanetRadius");
    /// <summary>着色器参数 _GroundElev 的 ID（采样贴图中心处的地表高程，米）。</summary>
    static readonly int GroundElevId = Shader.PropertyToID("_GroundElev");
    /// <summary>着色器参数 _PatchSize 的 ID（采样贴图覆盖边长，米）。</summary>
    static readonly int PatchSizeId = Shader.PropertyToID("_PatchSize");
    /// <summary>着色器参数 _HeightRange 的 ID（采样贴图归一化高程的半幅，米）。</summary>
    static readonly int HeightRangeId = Shader.PropertyToID("_HeightRange");
    /// <summary>着色器参数 _WaterLevel 的 ID（星球水面高程，米）。</summary>
    static readonly int WaterLevelId = Shader.PropertyToID("_WaterLevel");
    /// <summary>着色器参数 _PatchTex 的 ID（高程/草地遮罩采样贴图）。</summary>
    static readonly int PatchTexId = Shader.PropertyToID("_PatchTex");
    /// <summary>着色器参数 _PatchTexDir 的 ID（当前采样贴图自身的中心方向，星球本地空间）。</summary>
    static readonly int PatchTexDirId = Shader.PropertyToID("_PatchTexDir");
    /// <summary>着色器参数 _PlanetWorldToLocal 的 ID（世界→星球本地旋转矩阵，用于把草叶世界方向换算成本地方向查贴图）。</summary>
    static readonly int PlanetWorldToLocalId = Shader.PropertyToID("_PlanetWorldToLocal");
    /// <summary>着色器参数 _CellCam 的 ID（相机所在经纬格坐标 xz + 纬度余弦补偿）。</summary>
    static readonly int CellCamId = Shader.PropertyToID("_CellCam");
    /// <summary>着色器参数 _CellLatStep 的 ID（纬度方向每格弧度，rad）。</summary>
    static readonly int CellLatStepId = Shader.PropertyToID("_CellLatStep");
    /// <summary>着色器参数 _CellLonStep 的 ID（经度方向每格弧度，rad）。</summary>
    static readonly int CellLonStepId = Shader.PropertyToID("_CellLonStep");
    /// <summary>着色器参数 _CellSide 的 ID（环带横向格数）。</summary>
    static readonly int CellSideId = Shader.PropertyToID("_CellSide");
    /// <summary>着色器参数 _Meridian 的 ID（经度 0 方向，世界空间单位向量）。</summary>
    static readonly int MeridianId = Shader.PropertyToID("_Meridian");
    /// <summary>着色器参数 _GrassFade 的 ID（整体密度渐入系数，0~1）。</summary>
    static readonly int GrassFadeId = Shader.PropertyToID("_GrassFade");
    /// <summary>着色器参数 _BandFade 的 ID（环带边界交叉淡入宽度，米）。</summary>
    static readonly int BandFadeId = Shader.PropertyToID("_BandFade");
    /// <summary>着色器参数 _PlanetCenter 的 ID（星球球心世界坐标，米）。</summary>
    static readonly int PlanetCenterId = Shader.PropertyToID("_PlanetCenter");
    /// <summary>着色器参数 _PlanetAxis 的 ID（星球自转轴世界方向，单位向量）。</summary>
    static readonly int PlanetAxisId = Shader.PropertyToID("_PlanetAxis");
    /// <summary>着色器参数 _GrassTime 的 ID（风场当前时间，秒）。</summary>
    static readonly int GrassTimeId = Shader.PropertyToID("_GrassTime");
    /// <summary>着色器参数 _PixelSize 的 ID（距离 1 米处单像素对应的世界尺寸，米/像素）。</summary>
    static readonly int PixelSizeId = Shader.PropertyToID("_PixelSize");
    /// <summary>着色器参数 _WidthScale 的 ID（绘制通道的叶宽倍率：主渲染 1、草影 shadowWidthBoost）。</summary>
    static readonly int WidthScaleId = Shader.PropertyToID("_WidthScale");
    /// <summary>着色器参数 _GrassShadowTex 的 ID（草地投影贴图）。</summary>
    static readonly int ShadowTexId = Shader.PropertyToID("_GrassShadowTex");
    /// <summary>着色器参数 _GrassShadowStrength 的 ID（草影浓度 0~1）。</summary>
    static readonly int ShadowStrengthId = Shader.PropertyToID("_GrassShadowStrength");
    /// <summary>着色器参数 _GrassShadowRight 的 ID（投影平面右轴，世界空间单位向量）。</summary>
    static readonly int RightId = Shader.PropertyToID("_GrassShadowRight");
    /// <summary>着色器参数 _GrassShadowFwd 的 ID（投影平面前向轴，世界空间单位向量）。</summary>
    static readonly int FwdId = Shader.PropertyToID("_GrassShadowFwd");
    /// <summary>着色器参数 _GrassShadowCenter 的 ID（投影中心 xyz + w=2/覆盖边长）。</summary>
    static readonly int ShadowCenterId = Shader.PropertyToID("_GrassShadowCenter");
    /// <summary>着色器参数 _GrassShadowVFlip 的 ID（投影贴图 Y 翻转符号，按图形 API 取 ±1）。</summary>
    static readonly int VFlipId = Shader.PropertyToID("_GrassShadowVFlip");

    // v3.0 星球模式：运行时生成的一小块高度/草地遮罩贴图（不是美术资源，随镜头走向重算）
    /// <summary>球面模式采样贴图（RGBA32，R=高程、G=草地遮罩、B=富饶度）；由主线程 UploadPatch 创建与上传。</summary>
    Texture2D _patchTex;
    /// <summary>当前采样贴图自身的方向（单位向量，星球本地空间；UV 反算基准）；由 UploadPatch 写入。</summary>
    Vector3 _patchTexDir = Vector3.up;   // 当前贴图自己的方向（本地空间，UV 反算基准）
    /// <summary>采样贴图中心处的地表高程（米）；由 UploadPatch 写入，绘制时上传给着色器。</summary>
    float _patchCenterElev;
    /// <summary>采样贴图覆盖边长（米，≥60）；由 UploadPatch 写入。</summary>
    float _patchSize;
    /// <summary>采样贴图高程归一化的半幅（米，≥1）；由 UploadPatch 写入，用于还原真实高程。</summary>
    float _heightRange;
    /// <summary>当前采样贴图对应的 LOD 索引（-2=无贴图，-99 保留）；由 UploadPatch/ReleasePatchTexture 写入。</summary>
    int _patchLod = -2;

    // v3.3：贴图改成后台线程重建，主线程只做上传，避免 LOD 切换时卡 1 秒
    /// <summary>后台构建的采样贴图数据（纯值类型，不引用任何 Unity 对象，可安全跨线程传递）。</summary>
    struct PatchData
    {
        /// <summary>贴图边长（像素，32~256）。</summary>
        public int n;
        /// <summary>RGBA32 像素数组（长度 n²；R=归一化高程、G=草地遮罩、B=富饶度、A=255）。</summary>
        public Color32[] pixels;
        /// <summary>高程归一化半幅（米，≥1），用于把 R 通道还原成真实高程。</summary>
        public float heightRange;
        /// <summary>贴图中心处的地表高程（米）。</summary>
        public float centerElev;
        /// <summary>贴图覆盖边长（米）。</summary>
        public float patchSize;
        /// <summary>贴图中心方向（单位向量，星球本地空间）。</summary>
        public Vector3 dir;
        /// <summary>构建时使用的 LOD 索引。</summary>
        public int lod;
        /// <summary>后台构建耗时（毫秒），仅用于诊断日志。</summary>
        public double buildMs;
    }

    /// <summary>正在后台构建的采样贴图任务；null 表示无任务，由 RequestPatch/PumpPatch/OnDisable 写入。</summary>
    System.Threading.Tasks.Task<PatchData> _patchTask;
    /// <summary>最近一次请求的采样贴图中心方向（世界单位向量），用于判断是否需要重建；由 RequestPatch 写入。</summary>
    Vector3 _patchReqDir;
    /// <summary>最近一次请求的 LOD 索引（-99=尚未请求）；由 RequestPatch 写入。</summary>
    int _patchReqLod = -99;

    /// <summary>启用时补齐草地材质并注册相机预渲染回调（ExecuteAlways 下编辑模式也会执行）。</summary>
    /// <returns>void；会创建 _mat，并把 OnPreRenderCallback 挂到 Camera.onPreRender。</returns>
    void OnEnable()
    {
        EnsureMaterial();
        Camera.onPreRender += OnPreRenderCallback;
    }

    /// <summary>禁用时解除相机回调，释放 CommandBuffer、投影贴图与采样贴图，并丢弃未完成的后台任务。</summary>
    /// <returns>void；会重置 TotalBlades、置空 _patchTask 并释放 GPU 资源。</returns>
    void OnDisable()
    {
        Camera.onPreRender -= OnPreRenderCallback;
        DetachCommandBuffer();
        ReleaseShadowTexture();
        TotalBlades = 0;
        _patchTask = null;   // 后台构建结果直接丢弃
        ReleasePatchTexture();
    }

    /// <summary>释放球面采样贴图并复位档位记录（主线程调用）。</summary>
    /// <returns>void；_patchTex 置空，下一次 PumpPatch 会重新创建。</returns>
    void ReleasePatchTexture()
    {
        if (_patchTex == null) return;
        if (Application.isPlaying) Destroy(_patchTex);
        else DestroyImmediate(_patchTex);
        _patchTex = null;
        _patchLod = -2;
    }

    /// <summary>相机预渲染回调：只处理目标相机，确保 CommandBuffer 已挂载后提交本帧草叶绘制。</summary>
    /// <param name="cam">即将渲染的相机；可为空，为空时直接返回。</param>
    /// <returns>void；会挂载 CommandBuffer 并向其写入绘制命令。</returns>
    void OnPreRenderCallback(Camera cam)
    {
        if (cam == null) return;
        if (targetCamera != null && cam != targetCamera) return;
        AttachCommandBuffer(cam);
        Draw(cam);
    }

    /// <summary>为指定相机创建并挂载主渲染与深度 CommandBuffer（换相机时先解绑旧的）。</summary>
    /// <param name="cam">目标相机，不能为空。</param>
    /// <returns>void；会重建 _cb/_depthCb 并更新 _cbCam。</returns>
    void AttachCommandBuffer(Camera cam)
    {
        if (_cbCam == cam && _cb != null) return;
        DetachCommandBuffer();
        _cb = new CommandBuffer { name = "GrassManager" };
        cam.AddCommandBuffer(CameraEvent.AfterForwardOpaque, _cb);
        _depthCb = new CommandBuffer { name = "GrassFieldDepth" };
        cam.AddCommandBuffer(CameraEvent.BeforeForwardOpaque, _depthCb);
        _cbCam = cam;
    }

    /// <summary>从当前相机移除两个 CommandBuffer 并清空引用（可重复调用）。</summary>
    /// <returns>void；_cb/_depthCb/_cbCam 置空，不释放其他资源。</returns>
    void DetachCommandBuffer()
    {
        if (_cbCam != null && _cb != null) _cbCam.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque, _cb);
        if (_cbCam != null && _depthCb != null) _cbCam.RemoveCommandBuffer(CameraEvent.BeforeForwardOpaque, _depthCb);
        _cb = null;
        _depthCb = null;
        _cbCam = null;
    }

    /// <summary>缓存的目标相机实例（由 targetCamera 属性惰性写入）；null 表示尚未解析。</summary>
    Camera _targetCamera;
    /// <summary>从 followTarget 惰性解析目标相机；未配置或未挂相机时返回 null。</summary>
    Camera targetCamera
    {
        get
        {
            if (_targetCamera == null && followTarget != null)
                _targetCamera = followTarget.GetComponent<Camera>();
            return _targetCamera;
        }
    }

    /// <summary>Inspector 参数变化时补齐材质并立即下发参数，便于编辑器内实时预览。</summary>
    /// <returns>void；仅在组件处于启用状态时生效，会创建或更新 _mat。</returns>
    void OnValidate()
    {
        if (!isActiveAndEnabled) return;
        EnsureMaterial();
        ApplyMaterialProperties();
    }

    /// <summary>确保运行时材质实例存在：优先复制 grassMaterial，缺失时用 Shader.Find 新建，并立即应用参数。</summary>
    /// <returns>void；_mat 已存在时直接返回；新建材质会设 HideAndDontSave。</returns>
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

    /// <summary>把 Inspector 的草形、风、光照参数写入材质，并同步全局光照参数与风摆关键字。</summary>
    /// <returns>void；会修改 _mat 的属性/关键字以及全局 Shader 参数（_mat 为空时直接返回）。</returns>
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

        // 地面/草共用全局光照参数。Demo4 有 PseudoSunLightManager（executionOrder=250）时
        // 会在 LateUpdate 末段覆盖 _SunDir，保证太阳方向不跟着相机。
        Shader.SetGlobalVector("_SunDir", sunDirection.normalized);
        Shader.SetGlobalColor("_SunColor", sunColor);
        Shader.SetGlobalColor("_Ambient", ambientColor);

        // 风场编译变体开关（几何量不变，只影响顶点 ALU）
        if (windEnabled) _mat.DisableKeyword(WindOffKeyword);
        else _mat.EnableKeyword(WindOffKeyword);
    }

    // ---------------- LOD ----------------

    /// <summary>按相机离地高度选档。</summary>
    /// <param name="h">相机离地高度（米），可为负。</param>
    /// <returns>LOD 索引；-1 表示星球级（不长草）。</returns>
    int ResolveLodIndex(float h)
    {
        if (lods == null || lods.Length == 0) return -1;
        if (h >= planetHeight) return -1;
        for (int i = 0; i < lods.Length; i++)
            if (h < lods[i].maxHeight) return i;
        return lods.Length - 1;
    }

    /// <summary>计算某档在给定相机高度下的密度渐入系数（平滑到 0~1）。</summary>
    /// <param name="lod">档位配置，不能为空。</param>
    /// <param name="h">相机离地高度（米）。</param>
    /// <returns>0~1 的平滑系数；fadeIn≤0.01 时恒为 1。</returns>
    static float FadeFactor(LodConfig lod, float h)
    {
        if (lod.fadeIn <= 0.01f) return 1f;
        float f = Mathf.Clamp01((lod.maxHeight - h) / lod.fadeIn);
        return f * f * (3f - 2f * f);
    }

    /// <summary>按当前相机高度换算每环草叶数并写入 outCounts，同时刷新统计属性。</summary>
    /// <param name="outCounts">每环草叶数输出数组，长度应不小于 rings.Length；可为空，为空时不计算也不写入。</param>
    /// <returns>void；会更新 TotalBlades/TrisPerBlade/CurrentLodName。</returns>
    public void ComputeCounts(float[] outCounts)
    {
        ComputeCounts(CurrentCameraHeight(), outCounts);
    }

    /// <summary>按指定高度换算每环草叶数，并在超出三角形预算时整体等比缩减。</summary>
    /// <param name="h">相机离地高度（米）。</param>
    /// <param name="outCounts">每环草叶数输出数组，可为空（为空时直接返回）。</param>
    /// <returns>void；会更新 TotalBlades/TrisPerBlade/CurrentLodName。</returns>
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

    /// <summary>计算并缓存相机相对草场根节点的离地高度。</summary>
    /// <returns>相机高度（米）；无任何相机时取默认 1.7m。</returns>
    float CurrentCameraHeight()
    {
        var t = followTarget != null ? followTarget : (Camera.main != null ? Camera.main.transform : null);
        CameraHeight = t != null ? t.position.y - transform.position.y : 1.7f;
        return CameraHeight;
    }

    /// <summary>每帧把草场根节点的水平位置对齐到跟随目标，同时保留自身的 Y 高度。</summary>
    /// <returns>void；会修改 transform.position。</returns>
    void Update()
    {
        if (followTarget != null)
        {
            var p = followTarget.position;
            transform.position = new Vector3(p.x, transform.position.y, p.z);
        }
    }

    /// <summary>每帧绘制入口：选择切平面或球面分支，清空并重新填充主渲染 CommandBuffer。</summary>
    /// <param name="cam">当前渲染相机，不能为空。</param>
    /// <returns>void；会更新统计属性、投影贴图与 CommandBuffer 内容（仅主线程）。</returns>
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
    /// <param name="cfg">当前 LOD 档位配置，不能为空。</param>
    /// <param name="counts">每环草叶数，不能为空。</param>
    /// <param name="radiusScale">环半径缩放系数（无量纲，&gt;0）。</param>
    /// <param name="center">草场中心世界坐标（米）。</param>
    /// <param name="groundY">草场根节点的地面高度（米）。</param>
    /// <returns>void；会清空并填充 _depthCb，必要时创建投影贴图。</returns>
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

    /// <summary>确保草地投影贴图存在且分辨率与 shadowResolution 匹配。</summary>
    /// <returns>true=贴图可用；false=创建失败。</returns>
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

    /// <summary>释放草地投影贴图（主线程调用）。</summary>
    /// <returns>void；_shadowRT 置空，可重复调用。</returns>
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
    /// <param name="cam">目标相机，可为空（为空时用 Screen 尺寸与 60° 垂直 FOV 估算）。</param>
    /// <returns>距离 1 米处单像素对应的世界尺寸（米/像素）。</returns>
    static float PixelMeters(Camera cam)
    {
        float h = Mathf.Max(cam != null ? cam.pixelHeight : Screen.height, 1);
        float fov = cam != null ? cam.fieldOfView : 60f;
        return 2f * Mathf.Tan(Mathf.Deg2Rad * fov * 0.5f) / h;
    }

    /// <summary>把整片草叶提交到指定 CommandBuffer 的指定 Pass。</summary>
    /// <param name="cb">目标 CommandBuffer，不能为空。</param>
    /// <param name="pass">材质 Pass 索引（0=主渲染，1=阴影，2=草影投影）。</param>
    /// <param name="cfg">当前 LOD 档位配置，不能为空。</param>
    /// <param name="counts">每环草叶数，不能为空。</param>
    /// <param name="radiusScale">环半径缩放系数（无量纲，&gt;0）。</param>
    /// <param name="center">草场中心世界坐标（米）。</param>
    /// <param name="groundY">草场根节点的地面高度（米）。</param>
    /// <returns>void；会写入全局着色器参数并提交 DrawProcedural 命令（仅主线程）。</returns>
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
    /// 世界方向 → 星球本地方向：地形高程/草地遮罩数组都存的是本地方向，采样前必须换算。
    /// 星球本体一旦被拖拽/中键旋转，直接用世界方向采样就会取到错位的地形，草根随之悬空或埋地。
    /// </summary>
    /// <param name="worldDir">世界空间方向（无需归一化）。</param>
    /// <returns>星球本地空间方向；planet 为空时原样返回。</returns>
    Vector3 ToLocalDir(Vector3 worldDir)
    {
        return planet != null ? planet.transform.InverseTransformDirection(worldDir) : worldDir;
    }

    /// <summary>
    /// 球面模式：草场中心取相机脚下的球面点（或锁定点），
    /// 运行时生成一小块「高程 + 草地遮罩」贴图，顶点着色器把草叶贴到球面上。
    /// </summary>
    /// <param name="cam">当前渲染相机，不能为空。</param>
    /// <returns>void；会请求/上传采样贴图，并更新统计属性与 CommandBuffer 内容。</returns>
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

        var camGround = planet.SampleGround(ToLocalDir(camDir));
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
    /// <param name="cb">目标 CommandBuffer，不能为空。</param>
    /// <param name="pass">材质 Pass 索引（0=主渲染，1=阴影）。</param>
    /// <param name="cfg">当前 LOD 档位配置，不能为空。</param>
    /// <param name="bands">本档环带数组，不能为空。</param>
    /// <param name="meridian">经度 0 方向（世界空间单位向量）。</param>
    /// <param name="latCam">草场中心纬度（弧度，约 ±1.54）。</param>
    /// <param name="lonCam">草场中心经度（弧度，任意值）。</param>
    /// <param name="cosLatCam">纬度余弦补偿（≥0.2）。</param>
    /// <param name="patchDir">草场中心世界方向（单位向量）。</param>
    /// <param name="radius">星球基准半径（米）。</param>
    /// <param name="fade">整体密度渐入系数（0~1）。</param>
    /// <returns>void；会写入全局着色器参数并提交各环带 DrawProcedural 命令（仅主线程），pass=0 时更新 TotalBlades。</returns>
    void EmitPlanet(CommandBuffer cb, int pass, LodConfig cfg, Band[] bands, Vector3 meridian,
                    float latCam, float lonCam, float cosLatCam, Vector3 patchDir, float radius, float fade)
    {
        cb.SetGlobalFloat(PlanetModeId, 1f);
        cb.SetGlobalVector(PatchDirId, new Vector4(patchDir.x, patchDir.y, patchDir.z, 0f));
        cb.SetGlobalVector(PatchTexDirId, new Vector4(_patchTexDir.x, _patchTexDir.y, _patchTexDir.z, 0f));
        // 贴图内容是本地空间的（高程数组按本地方向存），草叶方向是世界空间的，查表前先转本地
        cb.SetGlobalMatrix(PlanetWorldToLocalId, Matrix4x4.Rotate(Quaternion.Inverse(planet.transform.rotation)));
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
    /// <returns>void；会清空 _depthCb 并写入草影浓度 0。</returns>
    void ClearShadowDraws()
    {
        if (_depthCb != null)
        {
            _depthCb.Clear();
            _depthCb.SetGlobalFloat(ShadowStrengthId, 0f);
        }
    }

    /// <summary>内置默认环带配置（按 LOD 索引取用），场景未配置 bands 时使用；首次访问初始化，进程内只读。</summary>
    static Band[][] _defaultBands;

    /// <summary>取指定档位的环带配置：场景配置优先，否则回退内置默认。</summary>
    /// <param name="cfg">LOD 档位配置，不能为空。</param>
    /// <param name="lod">LOD 索引，会夹到内置默认数组范围内。</param>
    /// <returns>环带数组，长度≥1。</returns>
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
    /// <param name="dir">草场中心方向（世界空间单位向量）。</param>
    /// <param name="patchSize">贴图覆盖边长（米，&gt;0）。</param>
    /// <param name="lod">当前 LOD 索引。</param>
    /// <returns>void；会启动后台 Task 并记录请求方向/档位；已有任务时直接返回。</returns>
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
        // 高程/遮罩采样只接受星球本地方向：世界方向先换算一次，
        // 否则星球一转，草根就按「转过之前那块地形」的高度抬高或下沉，表现为草地整片悬空/埋地。
        Vector3 localDir = ToLocalDir(dir);
        // 先在主线程采样一次：一是取中心高程，二是触发顶点哈希的懒构建，
        // 避免后台线程同时去建同一份索引。
        float centerElev = planet.SampleGround(localDir).elevation;
        _patchTask = System.Threading.Tasks.Task.Run(() => BuildPatchData(localDir, patchSize, lod, n, centerElev));
    }

    /// <summary>后台构建完成后，在主线程上传纹理。</summary>
    /// <returns>void；会取走并清空 _patchTask，失败时打印警告。</returns>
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
    /// <param name="dir">贴图中心方向（星球本地空间单位向量），不能为零向量。</param>
    /// <param name="patchSize">覆盖边长（米，&gt;0）。</param>
    /// <param name="lod">构建使用的 LOD 索引。</param>
    /// <param name="n">贴图边长（像素，32~256）。</param>
    /// <param name="centerElev">中心高程（米）。</param>
    /// <returns>打包好的 PatchData，在后台线程完成，主线程通过 PumpPatch 取用。</returns>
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

    /// <summary>主线程把后台构建的像素上传到采样贴图，并记录中心高程/边长/方向等参数。</summary>
    /// <param name="p">后台构建结果，pixels 不能为空。</param>
    /// <returns>void；会创建或复用 _patchTex，并按 logPatchStats 输出诊断日志与 PNG 转储。</returns>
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
    /// <param name="up">切平面法线（内部归一化），不能为零向量。</param>
    /// <param name="t">输出切向（单位向量）。</param>
    /// <param name="b">输出副切向（单位向量），与 t/up 构成右手系。</param>
    /// <returns>void；通过 out 参数返回基向量。</returns>
    static void BuildTangentBasis(Vector3 up, out Vector3 t, out Vector3 b)
    {
        up = up.normalized;
        Vector3 reference = Mathf.Abs(up.y) > 0.98f ? Vector3.right : Vector3.up;
        t = Vector3.Cross(reference, up).normalized;
        b = Vector3.Cross(up, t).normalized;
    }
}
