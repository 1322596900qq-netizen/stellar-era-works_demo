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
/// v3.9 星球草场分档（严格按「不抽稀只模糊」）：
///   无草      ≥450m   不画草叶，铺满感交给地表草地毯
///   远景模糊  450~100m 整屏草叶恒定 1 个三角形，不剔除、不减少根数；颜色只做去噪级收敛
///   近景详细  &lt;100m   启用圆环：圆内（0~60m）每根 3 个三角形完全详细，圆外 1 个三角形模糊；
///                     100~110m 为很窄的启用混合带，避免跨过 100m 时瞬间跳变
/// 覆盖范围：近贴图 720m + 远贴图 2000m，环带按「本帧可见最远地面距离」启用，
/// 因此画面里所有青色地面都有草，不会在 340m / 720m 处出现硬圆边。
/// 叶宽严格 = 高度 × widthRatio（约 10° 锐角），任何距离都不横向加宽。
/// 100m 附近为控制开销，近景带密度按高度从 0.5 平滑回到 1（下降到 60m 才补满）。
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
        /// <summary>近景档（&lt;100m）该带的每根草三角形数（1~3）；远景档会按高度从 1 渐升到该值，由内置默认值写入。</summary>
        public int trisNear = 3;      // 近景档每根草三角形数
        /// <summary>该带的叶宽倍数（默认 1，保持约 10° 锐角）：只允许整体微调，禁止用来横向撑宽亚像素叶片；由内置默认值写入。</summary>
        public float widthBoost = 1f; // 叶宽倍数（默认 1，保持锐角）
        /// <summary>该带的亮度压暗系数（0~1），远处模糊层略压暗以从同色地面里读出来；由内置默认值写入。</summary>
        public float shade = 1f;      // 亮度压暗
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

    /// <summary>不画草的最高相机离地高度（米，默认 450）：高于它不再绘制草叶，只保留地表草毯；由 Inspector 写入。</summary>
    [Header("v3.8 星球草场分档")]
    [Tooltip("高于此高度不再画草叶：远景铺满感交给地表草地毯；450m 以下才开始出现模糊草")]
    public float planetHeight = 450f;             // 高于此高度完全不长草
    /// <summary>接近 planetHeight 时的密度渐出区间（米，≥0.01）：避免高度到顶时草突然消失；由 Inspector 写入。</summary>
    public float planetFadeOut = 60f;             // 接近 planetHeight 时密度渐出（米），避免硬切
    /// <summary>近景详细档的临界高度（米，默认 100）：低于它草叶达到满三角形数并满强度摆动；由 Inspector 写入。</summary>
    [Tooltip("低于此高度进入近景详细档：每根 3 个三角形、风摆满强度")]
    public float planetDetailHeight = 100f;       // 近景详细档临界高度
    /// <summary>采样贴图覆盖边长（米，默认 720，覆盖半径 360m）：负责近景高精度高程与草地遮罩；由 Inspector 写入。</summary>
    [Tooltip("近景采样贴图覆盖边长（米）：720 覆盖 0~360m 的高精度草场")]
    public float patchSize = 720f;
    /// <summary>远景采样贴图覆盖边长（米，默认 2000，覆盖半径 1000m）：负责 360m 以外直到地平线的青色地面；由 Inspector 写入。</summary>
    [Tooltip("远景采样贴图覆盖边长（米）：2000 覆盖到 1000m，保证整屏青色地面都有草")]
    public float farPatchSize = 2000f;
    /// <summary>远景采样贴图边长（像素，64~512），比近景粗但只需覆盖远处亚像素草；由 Inspector 写入。</summary>
    [Range(64, 512)] public int farPatchTextureSize = 512;
    /// <summary>100m 圆环启用时的混合宽度（米，≥0）：100~110m 内三角形数从 1 过渡到满值，避免瞬间跳变；由 Inspector 写入。</summary>
    [Tooltip("圆环启用混合带宽度（米）：0 = 100m 硬切，10 = 100~110m 平滑过渡")]
    [Range(0f, 20f)] public float ringBlendHeight = 10f;
    /// <summary>远景草地色（v3.8.2）：亚像素叶片向它收敛，避免远景出现黑白噪点；由 Inspector 写入。</summary>
    [Tooltip("远景草地色：亚像素叶片收敛到该颜色，与地表草色接近即可")]
    public Color flatColor = new Color(0.42f, 0.72f, 0.28f, 1f);
    /// <summary>LOD 档位数组（由细到粗，maxHeight 递增）；由 Inspector 写入，ResolveLodIndex 按高度选档。</summary>
    public LodConfig[] lods = new LodConfig[]
    {
        new LodConfig { name = "建筑级", maxHeight = 7f,   fadeIn = 1.5f,  trisPerBlade = 3, radius = 45f,  density = 4.0f,  widthBoost = 1.0f, shade = 1.00f },
        new LodConfig { name = "城市级", maxHeight = 70f,  fadeIn = 12f,   trisPerBlade = 2, radius = 140f, density = 1.0f,  widthBoost = 6.0f, shade = 0.86f },
        new LodConfig { name = "大陆级", maxHeight = 900f, fadeIn = 150f,  trisPerBlade = 1, radius = 600f, density = 0.40f, widthBoost = 6.0f, shade = 0.72f },
    };

    /// <summary>四档合计三角形硬上限（个，默认 130 万）：超出时按比例整体缩减草叶数；由 Inspector 写入。</summary>
    [Tooltip("四档合计三角形上限（GTX 1050 实测约 1.0ms/百万，130 万约 1.4ms，仍在 2ms 阈值内）")]
    public int maxTriangles = 1300000;

    /// <summary>不长草的矩形区域（最多 4 个）：xy=中心 xz，zw=半尺寸（米）；由 Inspector 或运行时代码写入，绘制时上传给着色器。</summary>
    [Header("不长草区域（挖掘坑 / 土堆）：xy = 中心 xz，zw = 半尺寸")]
    public Vector4[] noGrassRects = new Vector4[4];

    /// <summary>是否启用星球（球面）模式：true 时改为向 PlanetManager 采样并沿球面铺草；由 Inspector 写入。</summary>
    [Header("星球模式（v3.0）：草贴在球面地表，只长在草地生物群系")]
    public bool planetMode = false;
    /// <summary>星球数据源：球面模式下的地表高程、草地遮罩与半径来源；可为空，为空时退回相机切平面模式；由 Inspector 写入。</summary>
    public PlanetManager planet;
    /// <summary>球面采样贴图边长（像素，64~512）：越大高程越精确、后台重建越慢；由 Inspector 写入。</summary>
    [Range(64, 512)] public int patchTextureSize = 320;
    /// <summary>星球模式环带配置（可选）：留空使用内置 v3.8 分档；由 Inspector 写入，ResolveBands 只读。</summary>
    [Tooltip("星球模式环带（留空用内置 v3.8 分档：0~60m 近景 + 60~340m 模糊层）")]
    public Band[] planetBands;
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
    [Tooltip("叶宽比（半宽/高）：0.085 ≈ 顶角 9.7°，保证小草是约 10° 的锐角")]
    [Range(0.02f, 0.30f)] public float widthRatio = 0.085f;
    /// <summary>风摆强度（0~1，0=不摆）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    [Range(0f, 1f)] public float windStrength = 0.14f;
    /// <summary>风场推进速度（无量纲比例，&gt;0 越快）；由 Inspector 写入，ApplyMaterialProperties 下发给材质。</summary>
    public float windSpeed = 1.35f;
    /// <summary>是否启用风摆顶点计算：关闭后几何量不变、只省顶点 ALU，用于性能对比；由 Inspector 写入。</summary>
    [Tooltip("关闭后着色器会跳过风摆顶点计算（几何量不变），用于性能对比")]
    public bool windEnabled = true;

    /// <summary>条纹诊断：false 时本帧不画任何 3D 草叶（清空 CommandBuffer）。</summary>
    [System.NonSerialized] public bool debugDrawEnabled = true;
    /// <summary>条纹诊断：true 时强制 ringT=0（关闭 &lt;100m 近/远圆环分档）。</summary>
    [System.NonSerialized] public bool debugForceNoLodRings = false;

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
    /// v3.2：风场时间覆盖。<0 时走游戏速率器 SimulationTime（无速率器则 Time.time）；
    /// 出视频时由取景脚本逐帧写入固定步长，保证 450 帧正好 15 秒，不受批处理渲染耗时影响。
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
    /// <summary>上次打印日志时的可见最远距离（米），变化超过 120m 再打印，避免刷屏。</summary>
    float _lastLoggedDMax = -999f;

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
    /// <summary>当前一帧提交的三角形总数（个），逐带把「草叶数 × 该带每根三角形数」累加；性能统计与设计文档只读。</summary>
    public int TotalTriangles { get; private set; }
    /// <summary>近景带（0~60m，最高 3 三角形/根）本帧贡献的三角形数；由 EmitPlanet 写入，性能表只读。</summary>
    public int NearTriangles { get; private set; }
    /// <summary>模糊带（60~1000m，1 三角形/根）本帧贡献的三角形数；由 EmitPlanet 写入，性能表只读。</summary>
    public int FarTriangles { get; private set; }
    /// <summary>当前档位每根草的三角形数（1/2/3，档位内的代表值），由 ComputeCounts/EmitFlat/EmitPlanet 写入。</summary>
    public int TrisPerBlade { get; private set; }
    /// <summary>当前采样贴图覆盖边长（米），由 UploadPatch 写入，性能报告与设计文档只读。</summary>
    public float PatchSizeMeters => _patchSize;
    /// <summary>当前 LOD 档位显示名（如「建筑级」「星球级」），由 ComputeCounts/Draw 写入，日志与 HUD 只读。</summary>
    public string CurrentLodName { get; private set; } = "星球级";
    /// <summary>最近一次计算的相机离地高度（米，负值表示相机在地面以下），由 CurrentCameraHeight/Draw/DrawPlanet 写入。</summary>
    public float CameraHeight { get; private set; }

    /// <summary>风场当前时间：override ≥0 优先；否则 GameRateManager.SimulationTime；再否则 Time.time。</summary>
    public static float CurrentWindTime
    {
        get
        {
            if (windTimeOverride >= 0f) return windTimeOverride;
            var rate = GameRateManager.Instance;
            return rate != null ? rate.SimulationTime : Time.time;
        }
    }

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
    /// <summary>着色器参数 _BandFadeIn 的 ID（环带内边界交叉淡入宽度，米）。</summary>
    static readonly int BandFadeInId = Shader.PropertyToID("_BandFadeIn");
    /// <summary>着色器参数 _BandFadeOut 的 ID（环带外边界交叉淡出宽度，米）。</summary>
    static readonly int BandFadeOutId = Shader.PropertyToID("_BandFadeOut");
    /// <summary>着色器参数 _PlanetCenter 的 ID（星球球心世界坐标，米）。</summary>
    static readonly int PlanetCenterId = Shader.PropertyToID("_PlanetCenter");
    /// <summary>着色器参数 _PlanetAxis 的 ID（星球自转轴世界方向，单位向量）。</summary>
    static readonly int PlanetAxisId = Shader.PropertyToID("_PlanetAxis");
    /// <summary>着色器参数 _GrassTime 的 ID（风场当前时间，秒）。</summary>
    static readonly int GrassTimeId = Shader.PropertyToID("_GrassTime");
    /// <summary>着色器参数 _WindScale 的 ID（风摆强度随高度渐入系数，0=不晃、1=满摆）。</summary>
    static readonly int WindScaleId = Shader.PropertyToID("_WindScale");
    /// <summary>着色器参数 _FarPatchTex 的 ID（远景高程/草地遮罩采样贴图，覆盖 360m 以外）。</summary>
    static readonly int FarPatchTexId = Shader.PropertyToID("_FarPatchTex");
    /// <summary>着色器参数 _FarPatchTexDir 的 ID（远景采样贴图自身的中心方向，星球本地空间）。</summary>
    static readonly int FarPatchTexDirId = Shader.PropertyToID("_FarPatchTexDir");
    /// <summary>着色器参数 _FarGroundElev 的 ID（远景采样贴图中心处的地表高程，米）。</summary>
    static readonly int FarGroundElevId = Shader.PropertyToID("_FarGroundElev");
    /// <summary>着色器参数 _FarPatchSize 的 ID（远景采样贴图覆盖边长，米）。</summary>
    static readonly int FarPatchSizeId = Shader.PropertyToID("_FarPatchSize");
    /// <summary>着色器参数 _FarHeightRange 的 ID（远景采样贴图归一化高程的半幅，米）。</summary>
    static readonly int FarHeightRangeId = Shader.PropertyToID("_FarHeightRange");
    /// <summary>着色器参数 _PixelSize 的 ID（距离 1 米处单像素对应的世界尺寸，米/像素）。</summary>
    static readonly int PixelSizeId = Shader.PropertyToID("_PixelSize");
    /// <summary>着色器参数 _FlatColor 的 ID（远景草地色，亚像素叶片向它收敛）。</summary>
    static readonly int FlatColorId = Shader.PropertyToID("_FlatColor");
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
        /// <summary>贴图边长（像素，32~512）。</summary>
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

    // v3.9：远景采样贴图，负责 360m 以外直到地平线的青色地面，避免出现「草到 340m 就断掉」的圆边
    /// <summary>远景采样贴图（覆盖 farPatchSize 米）；由 UploadPatch 写入，main-thread 独占。</summary>
    Texture2D _farPatchTex;
    /// <summary>远景采样贴图中心方向（星球本地空间单位向量）；由 UploadPatch 写入。</summary>
    Vector3 _farPatchTexDir = Vector3.up;
    /// <summary>远景采样贴图中心处地表高程（米）；由 UploadPatch 写入。</summary>
    float _farPatchCenterElev;
    /// <summary>远景采样贴图覆盖边长（米，≥60）；由 UploadPatch 写入。</summary>
    float _farPatchSize;
    /// <summary>远景采样贴图高程归一化半幅（米，≥1）；由 UploadPatch 写入。</summary>
    float _farPatchHeightRange;
    /// <summary>远景采样贴图对应的 LOD 索引（-2=无贴图）；由 UploadPatch/ReleasePatchTexture 写入。</summary>
    int _farPatchLod = -2;
    /// <summary>正在后台构建的远景采样贴图任务；null 表示无任务。</summary>
    System.Threading.Tasks.Task<PatchData> _farPatchTask;
    /// <summary>最近一次请求的远景采样贴图中心方向（世界单位向量），用于判断是否需要重建。</summary>
    Vector3 _farPatchReqDir;
    /// <summary>最近一次请求的远景 LOD 索引（-99=尚未请求）。</summary>
    int _farPatchReqLod = -99;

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
        _patchTask = null;       // 后台构建结果直接丢弃
        _farPatchTask = null;    // 远景构建结果同样丢弃
        ReleasePatchTexture();
    }

    /// <summary>释放球面采样贴图（近景 + 远景）并复位档位记录（主线程调用）。</summary>
    /// <returns>void；_patchTex/_farPatchTex 置空，下一次 PumpPatch 会重新创建。</returns>
    void ReleasePatchTexture()
    {
        if (_patchTex != null)
        {
            if (Application.isPlaying) Destroy(_patchTex);
            else DestroyImmediate(_patchTex);
            _patchTex = null;
        }
        if (_farPatchTex != null)
        {
            if (Application.isPlaying) Destroy(_farPatchTex);
            else DestroyImmediate(_farPatchTex);
            _farPatchTex = null;
        }
        _patchLod = -2;
        _farPatchLod = -2;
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
            TotalTriangles = 0;
            NearTriangles = 0;
            FarTriangles = 0;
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
        TotalTriangles = total * cfg.trisPerBlade;
        NearTriangles = TotalTriangles;
        FarTriangles = 0;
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
        if (!debugDrawEnabled)
        {
            _cb.Clear();
            if (_depthCb != null) _depthCb.Clear();
            TotalBlades = 0;
            TotalTriangles = 0;
            NearTriangles = 0;
            FarTriangles = 0;
            CurrentLodName = "诊断关闭";
            ClearShadowDraws();
            return;
        }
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
        // 切平面（GrassLab）保留原行为：远景只做颜色收敛，不剔除任何草
        cb.SetGlobalColor(FlatColorId, flatColor);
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

        var camGround = planet.SampleGround(ToLocalDir(camDir));
        if (!camGround.valid)
        {
            ResetPlanetStats("无草");
            ClearShadowDraws();
            return;
        }

        CameraHeight = camOffset.magnitude - (radius + camGround.elevation);

        // v3.11：草场中心改成「视线落点」（而不是相机正下方）。
        // 俯角 33° / 离地 37m 时，画面下边缘已经在星下点外 18.9m，
        // 以星下点为中心会让 0~20m 的 62~160 根/m² 高密度带整片落在画面外，
        // 屏幕上只剩 20m 以外的稀薄层 —— 这就是「37m 了还没几根草」的直接原因。
        // 落点距离限制在 2.5H 以内：俯视时自然退回星下点，平视时也不会甩到地平线外。
        Vector3 viewDir = ViewCenterDirection(cam, camOffset, camDir, radius + camGround.elevation);
        Vector3 patchDir = (lockPatchDirection && lockedPatchDirection.sqrMagnitude > 1e-6f)
            ? lockedPatchDirection.normalized
            : viewDir;

        // v3.8：450m 以上不画草叶，铺满感交给地表青草毯
        if (CameraHeight >= planetHeight)
        {
            ResetPlanetStats("无草");
            ClearShadowDraws();
            return;
        }

        // detail: 450m → 0（每根 1 三角形、不摆），100m 及以下 → 1（每根 3 三角形、满摆）
        float detail = Mathf.SmoothStep(0f, 1f,
            Mathf.InverseLerp(planetHeight, planetDetailHeight, CameraHeight));

        // 接近 planetHeight 时整片草叶渐出，避免镜头刚降到 450m 时突然冒出一整片草
        float topT = Mathf.Clamp01((planetHeight - CameraHeight) / Mathf.Max(planetFadeOut, 0.01f));
        float fade = topT * topT * (3f - 2f * topT) * Mathf.Clamp01(densityScale);

        // 采样贴图固定 720m：必须完整盖住 340m 环带，否则超过贴图边缘的草会被裁掉，
        // 远看就是一个硬圆边（v3.8 首版 400m 贴图正是 200m 外直接消失，导致圆形突兀）。
        bool detailed = CameraHeight < planetDetailHeight;

        // v3.9：圆环（内详外模）只在 100m 以下启用；100~110m 为很窄的启用混合带，避免瞬间跳变。
        float ringBlend = Mathf.Max(ringBlendHeight, 0.01f);
        float ringT = Mathf.Clamp01((planetDetailHeight + ringBlend - CameraHeight) / ringBlend);
        // 100m 附近按比例抽稀近景带（用户要求：100m 超过 2ms 就减半，继续放大再补满）。
        // v3.9.2：100m 实测约 2.0ms，抽稀下限由 0.5 降到 0.42，70m 以下恢复满密度。
        // v3.12：远景密度提高后 100m 实测 2.01~2.03ms（贴着阈值），按用户规则继续按比例抽稀到 0.36。
        float nearDensity = Mathf.Lerp(0.36f, 1f,
            Mathf.Clamp01((planetDetailHeight - CameraHeight) / 30f));
        // 条纹诊断：关掉 LOD 圆环 → 全程远景模糊档（ringT=0），隔离近/远分界圈
        if (debugForceNoLodRings)
        {
            ringT = 0f;
            nearDensity = 1f;
        }

        // v3.9：本帧可见的最远地面距离，只启用落在视野内的环带，避免白画大量屏幕外三角形
        float dMax = VisibleGroundDistance(cam, camDir, radius, camGround.elevation, CameraHeight);

        // 采样贴图仍以星下点为中心：贴图 720m（±360m）本来就覆盖得到视线落点附近的草，
        // 若跟着落点走，转动视角就会每 72m 触发一次重建（草会一阵阵跳）。环带中心与贴图中心是解耦的。
        RequestPatch(camDir, patchSize, 0);
        // 远景贴图负责 360m 以外：只有确实能看到那么远时才构建，覆盖到地平线附近的青色地面
        if (dMax > patchSize * 0.45f) RequestFarPatch(camDir, 0);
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

        CurrentLodName = (detailed || ringT > 0.01f) ? "近景详细级" : "远景模糊级";
        TrisPerBlade = Mathf.Clamp(Mathf.RoundToInt(Mathf.Lerp(1f, 3f, ringT)), 1, 3);

        if (_patchTex == null)
        {
            // 首帧 / 换档后贴图还在后台算：先不画，避免把草插到错误高度
            TotalBlades = 0;
            TotalTriangles = 0;
            NearTriangles = 0;
            FarTriangles = 0;
            ClearShadowDraws();
            return;
        }

        var bands = (planetBands != null && planetBands.Length > 0) ? planetBands : ResolveBands();
        EmitPlanet(_cb, 0, bands, meridian, latCam, lonCam, cosLatCam, patchDir, radius,
                   fade, detail, ringT, nearDensity, dMax);

        // 额外深度 Pass：等价于把球面草再画进一次阴影贴图（只写深度）
        if (extraDepthPass && _depthCb != null)
        {
            _depthCb.Clear();
            EmitPlanet(_depthCb, ShadowPass, bands, meridian, latCam, lonCam, cosLatCam, patchDir, radius,
                       fade, detail, ringT, nearDensity, dMax);
        }
        else if (_depthCb != null)
        {
            _depthCb.Clear();
        }

        if (!_logged || _lastLoggedLod != CurrentLodName || Mathf.Abs(_lastLoggedDMax - dMax) > 120f)
        {
            _logged = true;
            _lastLoggedLod = CurrentLodName;
            _lastLoggedDMax = dMax;
            Debug.Log($"[Grass/Planet] LOD={CurrentLodName} h={CameraHeight:F1}m patch={_patchSize:F0}m " +
                      $"detail={detail:F2} ring={ringT:F2} nearDens={nearDensity:F2} dMax={dMax:F0}m " +
                      $"blades={TotalBlades} tris={TotalTriangles} " +
                      $"(near {NearTriangles} + far {FarTriangles}) fade={fade:F2}");
        }
    }

    /// <summary>
    /// v3.11：求「视线落点」的球面方向，作为草场环带中心。
    /// 用相机前向与地表近似球（半径 = 星球半径 + 星下点高程）求交；
    /// 落点到星下点的弦长夹在 [1m, 2.5H]（上限 1000m）：俯视时几乎等于星下点，平视时也不会甩出远景贴图。
    /// </summary>
    /// <param name="cam">当前相机；为空时返回星下点方向。</param>
    /// <param name="camOffset">相机相对星球中心的位置向量。</param>
    /// <param name="camDir">相机正下方的单位方向。</param>
    /// <param name="groundRadius">地表近似球半径（米）。</param>
    /// <returns>草场中心单位方向（世界空间）。</returns>
    Vector3 ViewCenterDirection(Camera cam, Vector3 camOffset, Vector3 camDir, float groundRadius)
    {
        if (cam == null || CameraHeight <= 1f) return camDir;

        Vector3 rd = cam.transform.forward;
        float b = Vector3.Dot(camOffset, rd);
        float c = camOffset.sqrMagnitude - groundRadius * groundRadius;
        float disc = b * b - c;
        if (disc <= 0f) return camDir;

        float t = -b - Mathf.Sqrt(disc);      // 取近端交点
        if (t <= 0.5f) return camDir;
        Vector3 hitDir = (camOffset + rd * t).normalized;

        float chord = (hitDir - camDir).magnitude * groundRadius;
        if (chord < 1f) return camDir;

        float maxChord = Mathf.Clamp(CameraHeight * 2.5f, 40f, farPatchSize * 0.5f);
        if (chord <= maxChord) return hitDir;

        // 超上限：把落点沿大圆往星下点收回，保证环带仍落在贴图范围内
        float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(camDir, hitDir), -1f, 1f));
        float want = Mathf.Acos(Mathf.Clamp(
            1f - maxChord * maxChord / (2f * groundRadius * groundRadius), -1f, 1f));
        return Vector3.Slerp(camDir, hitDir, ang > 1e-5f ? Mathf.Clamp01(want / ang) : 0f).normalized;
    }

    /// <summary>
    /// 估算本帧能看到的最远地面距离（米）。
    /// 俯视时取「画面上边缘与地面的交点」；接近平视时取星球地平线距离。
    /// 用来裁掉屏幕外的环带，避免为了覆盖地平线而把所有三角形都画一遍。
    /// </summary>
    /// <param name="cam">当前相机；可为空，为空时按 60° FOV 计算。</param>
    /// <param name="camDir">相机正下方的星球方向（单位向量）。</param>
    /// <param name="radius">星球基准半径（米）。</param>
    /// <param name="groundElev">相机星下点地表高程（米）。</param>
    /// <param name="height">相机离地高度（米）。</param>
    /// <returns>可见最远地面距离（米），已加上 40m 余量并夹在 [120, farPatchSize/2+40]。</returns>
    float VisibleGroundDistance(Camera cam, Vector3 camDir, float radius, float groundElev, float height)
    {
        float h = Mathf.Max(height, 0.1f);
        float horizon = Mathf.Sqrt(2f * (radius + Mathf.Max(groundElev, 0f)) * h + h * h);
        float halfFov = (cam != null ? cam.fieldOfView : 60f) * 0.5f;
        float fwd = cam != null ? Vector3.Dot(cam.transform.forward, camDir) : -1f;
        float pitchDown = Mathf.Asin(Mathf.Clamp(-fwd, -1f, 1f)) * Mathf.Rad2Deg;
        float top = pitchDown - halfFov;   // 画面上边缘相对地平线的俯角
        // v3.13：旧版 top>0.5 硬切会在俯角≈半FOV 时让 dMax 从 h/tan 跳到地平线，环带整片进出闪一下。
        // 在 top∈[-2, 4] 之间把两种算法平滑混合。
        float dEdge = top > 0.05f ? h / Mathf.Tan(Mathf.Max(top, 0.05f) * Mathf.Deg2Rad) : horizon;
        float mix = Mathf.SmoothStep(-2f, 4f, top);
        float d = Mathf.Lerp(horizon, dEdge, mix);
        // v3.11：必须按地平线截断。之前只加了 40m 余量就直接返回，
        // 俯角 33° / 离地 37m 时算出 709m 的「可见距离」，把 600~1000m 环带（约 24 万三角形）
        // 全画在地平线以下看不见的地方，近景带反而被预算挤到只剩一半密度。
        d = Mathf.Min(d, horizon);
        return Mathf.Clamp(d + 40f, 120f, Mathf.Max(farPatchSize * 0.5f, patchSize * 0.5f) + 40f);
    }

    /// <summary>
    /// 采样贴图重建的「星下点移动」阈值（米）。
    /// 缩放/俯仰 SmoothDamp 会带动星下点沿弧滑动；阈值过小 → 连串 Upload → 近处进出闪、远处换图闪。
    /// 远景贴图（大 size）换图时远处草整片跳，阈值单独抬更高。
    /// </summary>
    /// <param name="size">贴图覆盖边长（米）。</param>
    /// <returns>触发重建所需的地面弧长（米）。</returns>
    float PatchRebuildMoveThreshold(float size)
    {
        float s = Mathf.Max(size, 1f);
        // 远景贴图（≈farPatchSize）：远处闪的主因，至少约 8°@R=2000
        if (s >= farPatchSize * 0.75f)
            return Mathf.Max(s * 0.22f, 280f);
        // 近景贴图：贴地 / 中空 / 高空分段滞回
        if (CameraHeight < 80f)
            return Mathf.Max(s * 0.28f, 180f);
        if (CameraHeight < 450f)
            return Mathf.Max(s * 0.18f, 120f);
        return Mathf.Max(s * 0.12f, 90f);
    }

    /// <summary>不画草时把统计清零并记录档位名。</summary>
    /// <param name="name">档位显示名（如「无草」）。</param>
    /// <returns>void；只写统计属性。</returns>
    void ResetPlanetStats(string name)
    {
        TotalBlades = 0;
        TotalTriangles = 0;
        NearTriangles = 0;
        FarTriangles = 0;
        TrisPerBlade = 0;
        CurrentLodName = name;
    }

    /// <summary>球面模式的整片草叶提交（主渲染 / 阴影共用）。</summary>
    /// <param name="cb">目标 CommandBuffer，不能为空。</param>
    /// <param name="pass">材质 Pass 索引（0=主渲染，1=阴影）。</param>
    /// <param name="bands">本帧环带数组，不能为空。</param>
    /// <param name="meridian">经度 0 方向（世界空间单位向量）。</param>
    /// <param name="latCam">草场中心纬度（弧度，约 ±1.54）。</param>
    /// <param name="lonCam">草场中心经度（弧度，任意值）。</param>
    /// <param name="cosLatCam">纬度余弦补偿（≥0.2）。</param>
    /// <param name="patchDir">草场中心世界方向（单位向量）。</param>
    /// <param name="radius">星球基准半径（米）。</param>
    /// <param name="fade">整体密度渐入系数（0~1）。</param>
    /// <param name="detail">详细度（0=450m 远景模糊、1=100m 以下近景完整），只驱动风摆与压暗。</param>
    /// <param name="ringT">圆环启用系数（0=100m 以上全模糊，1=100m 以下圆内详细）。</param>
    /// <param name="nearDensity">近景带密度倍率（100m 附近 0.5、60m 以下补满 1）。</param>
    /// <param name="dMax">本帧可见最远地面距离（米），只提交 inner &lt; dMax 的环带。</param>
    /// <returns>void；会写入全局着色器参数并提交各环带 DrawProcedural 命令（仅主线程），pass=0 时更新统计。</returns>
    void EmitPlanet(CommandBuffer cb, int pass, Band[] bands, Vector3 meridian,
                    float latCam, float lonCam, float cosLatCam, Vector3 patchDir, float radius,
                    float fade, float detail, float ringT, float nearDensity, float dMax)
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
        // 风摆随高度渐入：450m 附近几乎不晃，降到 100m 才满强度
        cb.SetGlobalFloat(WindScaleId, detail);
        cb.SetGlobalFloat(PixelSizeId, PixelMeters(_cbCam != null ? _cbCam : Camera.current));
        // 亚像素叶片不再剔除：远景档的草全部保留，只把颜色向地表草色收敛（去噪点）
        cb.SetGlobalColor(FlatColorId, flatColor);
        cb.SetGlobalFloat(GroundElevId, _patchCenterElev);
        cb.SetGlobalFloat(PatchSizeId, Mathf.Max(_patchSize, 1f));
        cb.SetGlobalFloat(HeightRangeId, _heightRange);
        cb.SetGlobalFloat(WaterLevelId, planet != null ? planet.waterLevel : 0f);
        cb.SetGlobalFloat(GrassFadeId, fade);
        cb.SetGlobalTexture(PatchTexId, _patchTex);
        // v3.9 远景贴图：_FarPatchSize = 0 表示还没构建好，着色器会跳过 360m 以外的草而不是插到错误高度
        cb.SetGlobalTexture(FarPatchTexId, _farPatchTex);
        cb.SetGlobalVector(FarPatchTexDirId,
            new Vector4(_farPatchTexDir.x, _farPatchTexDir.y, _farPatchTexDir.z, 0f));
        cb.SetGlobalFloat(FarPatchSizeId, _farPatchTex != null ? Mathf.Max(_farPatchSize, 1f) : 0f);
        cb.SetGlobalFloat(FarGroundElevId, _farPatchCenterElev);
        cb.SetGlobalFloat(FarHeightRangeId, _farPatchHeightRange);
        // 球面分支必须显式下发 _WidthScale（默认 0 会让草叶宽度全 0）
        cb.SetGlobalFloat(WidthScaleId, 1f);

        // v3.9.2：屏幕密度封顶只在 100m 以上生效，降到 95m 以下完全放开，保留完整详细草密度。
        // 上一版无条件封顶，把 66m 的近景带从 25~180 根/m² 压到 3~4 根/m²，导致低于 100m 也几乎看不见草。
        // capWeight：0 = 完全放开（≤95m，完整详细草），1 = 完全封顶（≥115m，避免高处暗核圆盘）。
        float alt = Mathf.Max(CameraHeight, 4f);
        float dRef = Mathf.Sqrt(alt * alt + 90f * 90f);   // 60~120m 环带中径
        float dens = Mathf.Lerp(1f, nearDensity, ringT);
        float capWeight = Mathf.Clamp01((CameraHeight - 95f) / 20f);
        int[] pcBase = new int[bands.Length];
        long wantNear = 0, wantFar = 0;
        for (int i = 0; i < bands.Length; i++)
        {
            var b = bands[i];
            int tri = BandTris(b, ringT);
            if (IsNearBand(b))
            {
                float mid = 0.5f * (b.inner + b.outer);
                float d = Mathf.Sqrt(alt * alt + mid * mid);
                float capDensity = 4.0f * (dRef * dRef) / Mathf.Max(d * d, 1f);   // 根/m²，与 60~120m 带（4 根/m²）一致
                int capPerCell = Mathf.Max(1, Mathf.RoundToInt(capDensity * b.cellSize * b.cellSize));
                // 100m 附近按 nearDensity 抽稀（GPU 超 2ms 时减半），低于 60m 补满
                int decimated = Mathf.Max(1, Mathf.RoundToInt(b.perCell * dens));
                int capped = Mathf.Min(decimated, capPerCell);
                // 低空（capWeight=0）用抽稀后的满密度，高空（capWeight=1）用屏幕密度封顶
                pcBase[i] = Mathf.RoundToInt(Mathf.Lerp(decimated, capped, capWeight));
            }
            else pcBase[i] = b.perCell;

            if (!BandVisible(b, i, dMax)) continue;
            if (IsNearBand(b)) wantNear += (long)b.side * b.side * pcBase[i] * tri;
            else wantFar += (long)b.side * b.side * pcBase[i] * tri;
        }
        // v3.11：近景占 0.62。地表能被看见的草几乎全在 60m 以内，远景只负责地平线附近的铺满感，
        // 把 42% 预算压在远景上会让 20~40m 的草继续稀薄（之前 kNear 只有 0.91）。
        // v3.12：远景份额 0.38→0.28，配合更密的远景环带表，实机远景点数回到 v3.11 水平
        // （400m 由 4.06ms 回到 1.6ms），100m 临界也从 2.30ms 降回 2ms 以内。
        float kNear = wantNear > 0 ? Mathf.Min(1f, maxTriangles * 0.62f / wantNear) : 1f;
        float kFar = wantFar > 0 ? Mathf.Min(1f, maxTriangles * 0.28f / wantFar) : 1f;

        // v3.13：交叉淡入再加宽（4 格，且至少带宽的 35%），把格子频率跳变摊到更宽环带里，压 Moire 同心环。
        float[] fadeIn = new float[bands.Length];
        float[] fadeOut = new float[bands.Length];
        for (int i = 0; i < bands.Length; i++)
        {
            float bandW = Mathf.Max(1f, bands[i].outer - bands[i].inner);
            float byCell = 4f * bands[i].cellSize;
            fadeIn[i] = i == 0 ? 0f : Mathf.Clamp(Mathf.Max(byCell, 0.35f * bandW), 4f, 280f);
            float outCell = i == bands.Length - 1
                ? 4f * bands[i].cellSize
                : 4f * bands[i + 1].cellSize;
            float outBandW = i == bands.Length - 1
                ? bandW
                : Mathf.Max(1f, bands[i + 1].outer - bands[i + 1].inner);
            fadeOut[i] = Mathf.Clamp(Mathf.Max(outCell, 0.35f * outBandW), 4f, 280f);
        }

        int total = 0, nearTris = 0, farTris = 0;
        for (int i = 0; i < bands.Length; i++)
        {
            if (!BandVisible(bands[i], i, dMax)) continue;
            var b = bands[i];
            int tri = BandTris(b, ringT);
            float k = IsNearBand(b) ? kNear : kFar;
            int perCell = Mathf.Max(1, Mathf.FloorToInt(pcBase[i] * k));
            int n = b.side * b.side * perCell;
            if (n <= 0) continue;

            // v3.8.2：叶宽只按草叶自身的锐角比例（约 10°），不再随档位横向放大。
            float width = b.widthBoost;
            float shade = b.shade * Mathf.Lerp(0.92f, 1f, detail);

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
            // v3.12：内外边界各自一份淡入宽度（与相邻带共享同一数值），边界处概率互补。
            cb.SetGlobalFloat(BandFadeInId, fadeIn[i]);
            cb.SetGlobalFloat(BandFadeOutId, fadeOut[i]);
            cb.SetGlobalFloat(TrisId, tri);
            cb.SetGlobalFloat(LodWidthId, width);
            cb.SetGlobalFloat(LodShadeId, shade);
            cb.DrawProcedural(Matrix4x4.identity, _mat, pass, MeshTopology.Triangles, n * tri * 3, 1);
            total += n;
            if (IsNearBand(b)) nearTris += n * tri;
            else farTris += n * tri;
        }

        if (pass == 0)
        {
            TotalBlades = total;
            TotalTriangles = nearTris + farTris;
            NearTriangles = nearTris;
            FarTriangles = farTris;
        }
    }

    /// <summary>该带本帧是否启用：落在可见距离内，或调试指定只画该带。</summary>
    /// <param name="b">环带参数。</param>
    /// <param name="i">环带下标。</param>
    /// <param name="dMax">可见最远地面距离（米）。</param>
    /// <returns>true = 需要提交绘制。</returns>
    bool BandVisible(Band b, int i, float dMax)
    {
        if (debugOnlyRing >= 0) return i == debugOnlyRing;
        return b.inner < dMax;
    }

    /// <summary>v3.13：近景几何层（约 0~90m）。与 trisNear 解耦：外圈虽 1 三角形，仍算近景，受屏幕密度封顶保护。</summary>
    /// <param name="b">环带参数。</param>
    /// <returns>true = 近景层。</returns>
    static bool IsNearBand(Band b)
    {
        return b.outer <= 90.01f;
    }

    /// <summary>v3.9：该带本帧每根草的三角形数。100m 以上恒为 1，100m 以下才按圆环系数升到 trisNear。</summary>
    /// <param name="b">环带参数。</param>
    /// <param name="ringT">圆环启用系数（0~1）。</param>
    /// <returns>1~3 个三角形。</returns>
    static int BandTris(Band b, float ringT)
    {
        return Mathf.Clamp(Mathf.RoundToInt(Mathf.Lerp(1f, b.trisNear, ringT)), 1, 3);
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

    /// <summary>内置星球环带；首次访问初始化，进程内只读。</summary>
    static Band[] _defaultPlanetBands;
    /// <summary>环带表版本；热重载未清 static 时靠版本号强制换表。</summary>
    static int _defaultPlanetBandsVersion;
    const int PlanetBandsVersion = 13;

    /// <summary>
    /// 取星球模式环带：场景配置优先，否则回退内置 v3.13 分档（近景少跳 cellSize，压 Moire 环）。
    /// </summary>
    /// <returns>环带数组，长度≥1。</returns>
    static Band[] ResolveBands()
    {
        if (_defaultPlanetBands != null && _defaultPlanetBandsVersion == PlanetBandsVersion)
            return _defaultPlanetBands;
        _defaultPlanetBandsVersion = PlanetBandsVersion;
        // v3.13：近景格子频率只跳 1~2 档（旧表 0.5/1/2/4/8 五级 Moire → 以相机为心的同心环）。
        // 密度仍缓降；同 cellSize 的相邻带只改 perCell，过渡区不再换格子频率。
        _defaultPlanetBands = new Band[]
        {
            new Band { cellSize = 1f,  inner = 0f,   outer = 22f,  side = 45, perCell = 36,  trisNear = 3 }, // ~36/m²
            new Band { cellSize = 1f,  inner = 22f,  outer = 48f,  side = 97, perCell = 14,  trisNear = 1 }, // ~14/m²
            new Band { cellSize = 2f,  inner = 48f,  outer = 90f,  side = 91, perCell = 22,  trisNear = 1 }, // ~5.5/m²
            new Band { cellSize = 4f,  inner = 90f,  outer = 160f, side = 81, perCell = 28,  trisNear = 1 }, // ~1.8/m²
            new Band { cellSize = 8f,  inner = 160f, outer = 280f, side = 71, perCell = 40,  trisNear = 1 }, // ~0.6/m²
            new Band { cellSize = 16f, inner = 280f, outer = 450f, side = 57, perCell = 48,  trisNear = 1 }, // ~0.19/m²
            new Band { cellSize = 32f, inner = 450f, outer = 700f, side = 45, perCell = 64,  trisNear = 1 }, // ~0.06/m²
            new Band { cellSize = 64f, inner = 700f, outer = 1000f,side = 33, perCell = 80,  trisNear = 1 }, // ~0.02/m²
        };
        return _defaultPlanetBands;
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
            need = moved > PatchRebuildMoveThreshold(patchSize);
        }
        if (!need) return;

        _patchReqDir = dir;
        _patchReqLod = lod;
        int n = Mathf.Clamp(patchTextureSize, 32, 512);
        // 高程/遮罩采样只接受星球本地方向：世界方向先换算一次，
        // 否则星球一转，草根就按「转过之前那块地形」的高度抬高或下沉，表现为草地整片悬空/埋地。
        Vector3 localDir = ToLocalDir(dir);
        // 先在主线程采样一次：一是取中心高程，二是触发顶点哈希的懒构建，
        // 避免后台线程同时去建同一份索引。
        float centerElev = planet.SampleGround(localDir).elevation;
        _patchTask = System.Threading.Tasks.Task.Run(() => BuildPatchData(localDir, patchSize, lod, n, centerElev));
    }

    /// <summary>v3.9：远景采样贴图的重建请求。规则与近景一致，只是覆盖 2000m、边长更粗。</summary>
    /// <param name="dir">远景草场中心方向（世界空间单位向量）。</param>
    /// <param name="lod">当前 LOD 索引。</param>
    /// <returns>void；已有后台任务或不需要重建时直接返回。</returns>
    void RequestFarPatch(Vector3 dir, int lod)
    {
        if (_farPatchTask != null) return;
        float size = Mathf.Max(farPatchSize, 60f);
        bool need = _farPatchTex == null || _farPatchReqLod != lod;
        if (!need)
        {
            float moved = Vector3.Angle(_farPatchReqDir, dir) * Mathf.Deg2Rad * planet.radius;
            need = moved > PatchRebuildMoveThreshold(size);
        }
        if (!need) return;

        _farPatchReqDir = dir;
        _farPatchReqLod = lod;
        int n = Mathf.Clamp(farPatchTextureSize, 64, 512);
        Vector3 localDir = ToLocalDir(dir);
        float centerElev = planet.SampleGround(localDir).elevation;
        _farPatchTask = System.Threading.Tasks.Task.Run(() => BuildPatchData(localDir, size, lod, n, centerElev));
    }

    /// <summary>后台构建完成后，在主线程上传纹理（近景 + 远景各一个）。</summary>
    /// <returns>void；会取走并清空已完成的任务，失败时打印警告。</returns>
    void PumpPatch()
    {
        PumpOne(ref _patchTask, false);
        PumpOne(ref _farPatchTask, true);
    }

    /// <summary>取出一个已完成的后台任务并上传；未完成/失败时保持原状。</summary>
    /// <param name="t">任务引用（近景或远景），完成后置空。</param>
    /// <param name="far">true = 远景贴图，false = 近景贴图。</param>
    /// <returns>void。</returns>
    void PumpOne(ref System.Threading.Tasks.Task<PatchData> t, bool far)
    {
        if (t == null || !t.IsCompleted) return;
        var task = t;
        t = null;
        if (task.IsFaulted)
        {
            Debug.LogWarning((far ? "[GrassFarPatch] " : "[GrassPatch] ") + "后台重建失败：" + task.Exception);
            return;
        }
        UploadPatch(task.Result, far);
    }

    /// <summary>后台线程：纯数据计算，只读 planet 的数组，不碰任何 Unity 对象。</summary>
    /// <param name="dir">贴图中心方向（星球本地空间单位向量），不能为零向量。</param>
    /// <param name="patchSize">覆盖边长（米，&gt;0）。</param>
    /// <param name="lod">构建使用的 LOD 索引。</param>
    /// <param name="n">贴图边长（像素，32~512）。</param>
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
    /// <param name="far">true = 远景贴图（覆盖 360m 以外），false = 近景贴图。</param>
    /// <returns>void；会创建或复用对应贴图，并按 logPatchStats 输出诊断日志与 PNG 转储。</returns>
    void UploadPatch(PatchData p, bool far)
    {
        int n = p.n;
        Texture2D tex = far ? _farPatchTex : _patchTex;
        if (tex == null || tex.width != n)
        {
            // 只释放自己，不能清掉另一张：近景/远景是两张独立贴图
            if (tex != null)
            {
                if (Application.isPlaying) Destroy(tex);
                else DestroyImmediate(tex);
            }
            tex = new Texture2D(n, n, TextureFormat.RGBA32, false, true)
            {
                name = far ? "GrassFarPatchHeight" : "GrassPatchHeight",
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp,
                anisoLevel = 0,
                hideFlags = HideFlags.HideAndDontSave,
            };
            if (far) _farPatchTex = tex;
            else _patchTex = tex;
        }
        tex.SetPixels32(p.pixels);
        tex.Apply(false, false);

        if (far)
        {
            _farPatchLod = p.lod;
            _farPatchTexDir = p.dir;
            _farPatchSize = p.patchSize;
            _farPatchHeightRange = p.heightRange;
            _farPatchCenterElev = p.centerElev;
        }
        else
        {
            _patchLod = p.lod;
            _patchTexDir = p.dir;
            _patchSize = p.patchSize;
            _heightRange = p.heightRange;
            _patchCenterElev = p.centerElev;
        }

        if (logPatchStats)
        {
            string tag = far ? "[GrassFarPatch]" : "[GrassPatch]";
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
            Debug.Log($"{tag} up n={n} lod={p.lod} size={p.patchSize:F0}m " +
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
                string name = far ? $"patch_far_lod{p.lod}.png" : $"patch_lod{p.lod}.png";
                System.IO.File.WriteAllBytes(System.IO.Path.Combine(dbg, name), tmp.EncodeToPNG());
                DestroyImmediate(tmp);
            }
            catch (System.Exception e) { Debug.LogWarning(tag + " dump 失败 " + e.Message); }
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
