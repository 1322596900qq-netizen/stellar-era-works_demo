using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 程序化星球（Manager 层，MonoBehaviour，继承 CelestialBody）：运行时生成可编辑的球面高度场地形、顶点色、半透明水体、低模森林与低山。
/// 职责：持有地球的网格 / 水体 / 树木对象与全部高度场数据，编排「后台算数据 → 主线程建网格」的生成流程，
/// 对外提供高程采样（SampleElevation / SampleGround）、地形编辑（ApplyHeightDelta）与重建（Rebuild / RebuildAsync）门面。
/// 不做：不做相机控制、不做 UI、不读写存档；外观参数对齐 code/demo/script/map 下的 Blender 星球脚本（RADIUS=1000，PALETTE 与区域色块）。
/// 依赖：继承 CelestialBody 的球面网格与高程数据；被相机（防穿地采样）、草地、取景 / 存档脚本调用。
/// 线程与生命周期：GenerateData 及其调用的噪声 / 地形算法是纯数据计算，运行在后台线程，禁止在其中访问任何 Unity 对象；
/// Mesh、Material、GameObject 的创建与赋值只在主线程（BuildRoutine 协程或 Rebuild 同步路径）执行。
/// 地形高度保存在 Elevation[] 中，编辑后调用 RebuildLandMesh() 即可重建，供后续挖掘/堆叠系统使用。
/// </summary>
[DisallowMultipleComponent]
public class PlanetManager : CelestialBody
{
    [Header("生成")]
    /// <summary>是否在 Awake 时自动开始生成，默认 true；由 Inspector 写入，仅 Awake 读取。</summary>
    public bool buildOnAwake = true;

    /// <summary>
    /// v5.0：四大陆文明均衡布局开关。false = 旧随机泛大陆（Demo4 默认，行为完全不变）；
    /// true = 晨曦 / 翡翠 / 赤铜 / 霜脊 四洲分离，资源按洲赋禀。仅 Demo6 场景开启。
    /// </summary>
    public bool useFourContinentLayout = false;

    // v5.2 四大陆布局：北极大地洲 + 三块环列在南半球的裂解大陆。
    // 对应「超级大陆裂解后板块漂移」：最大块留在北极，三块较小的克拉通沿三个方向漂到南半球，
    // 与北极大陆之间留出 500m 以上的洋面，南极点保持开阔大洋（东/西大洋）。
    // 大小关系对齐现实直觉：欧亚型（最大，极北）> 非洲型 > 美洲型 > 澳洲型（最小）。
    /// <summary>四洲中心方向（本地坐标单位向量）：晨曦（北极，最大）、翡翠、赤铜、霜脊（南半球，最小）。</summary>
    static readonly Vector3[] V5Centers =
    {
        LatLonDir(90f, 0f), LatLonDir(-24f, 25f), LatLonDir(-26f, 145f), LatLonDir(-32f, 265f)
    };
    /// <summary>四洲地理特征半径（度）：只用于海湾/半岛/湖泊/山脉的尺度，不决定海岸线。</summary>
    static readonly float[] V5RadiusDeg = { 50f, 38f, 35f, 30f };
    /// <summary>四洲椭圆度 0~0.4：数值越大，长轴/短轴差越明显，形态越不圆；北极洲降低以摆脱长圆弧。</summary>
    static readonly float[] V5Ecc = { 0.18f, 0.26f, 0.30f, 0.20f };
    /// <summary>四洲椭圆长轴旋转角（弧度）：决定各洲的不对称方向。</summary>
    static readonly float[] V5Rot = { 0.60f, 1.10f, 2.40f, 0.90f };
    /// <summary>
    /// 四洲软偏置的特征尺度（度）：只决定「大陆大致在哪、多大」，具体海岸交给噪声与水线。
    /// v5.3：南半球三洲各收 2°，让 B/C/D 的相向海岸再退开约 140~180m，
    /// 配合洲间深槽，确保文明初期只能海运、不存在陆桥。
    /// </summary>
    static readonly float[] V5SigmaDeg = { 52f, 38f, 35f, 29f };
    /// <summary>每洲深海湾数量：大陆越大，海湾越多；多到各方向都有凹湾，避免出现长圆弧海岸。</summary>
    static readonly int[] V5BayCount = { 8, 6, 6, 5 };
    /// <summary>每洲半岛数量：大陆越大，半岛越多。</summary>
    static readonly int[] V5PenCount = { 6, 4, 4, 3 };
    /// <summary>v5.0 目标水面占比：陆地约 50%，保证每洲资源与可建面积充足。</summary>
    const float V5WaterFraction = 0.50f;
    /// <summary>四洲森林资源乘子：翡翠洲热带雨林最密，赤铜洲干草原最稀。</summary>
    static readonly float[] V5ForestMul = { 0.85f, 1.50f, 0.60f, 0.80f };
    /// <summary>四洲肥沃度乘子：晨曦洲温带粮仓最高，赤铜洲最低。</summary>
    static readonly float[] V5FertilityMul = { 1.60f, 0.80f, 0.55f, 0.90f };
    /// <summary>四洲矿脉乘子：赤铜洲工业矿带最高，霜脊洲次之。</summary>
    static readonly float[] V5OreMul = { 0.90f, 1.00f, 1.30f, 1.15f };
    /// <summary>四洲干旱乘子：赤铜洲最干，翡翠洲最湿。</summary>
    static readonly float[] V5AridMul = { 0.82f, 0.72f, 1.22f, 0.98f };

    [Header("海洋 / 湖泊")]
    /// <summary>海盆基准深度（米），默认 4.0；由 Inspector 写入，ApplyHeightDelta 用它约束挖方下限。</summary>
    public float basinDepth = 4.0f;

    [Header("山脉")]
    /// <summary>山脉数量上限，默认 2；由 Inspector 写入，BuildMountainSpecs 读取。</summary>
    public int mountainCount = 2;
    /// <summary>山峰高度范围（米），x = 最小值、y = 最大值；由 Inspector 写入，BuildMountainSpecs 插值取值。</summary>
    public Vector2 mountainHeight = new Vector2(34f, 56f);
    /// <summary>山体基础半径范围（米），x = 最小值、y = 最大值；由 Inspector 写入，BuildMountainSpecs 插值取值。</summary>
    public Vector2 mountainBaseRadius = new Vector2(90f, 140f);
    /// <summary>
    /// v3.5：山体形态混合度 0~1。0 = v3.4 正圆锥（正圆假山），1 = 噪声轮廓山体（山脊 + 外裙）。
    /// 湖岸不受本开关影响，保持 v3.4 原样。
    /// </summary>
    [Range(0f, 1f)] public float naturalTerrainMix = 0f;
    /// <summary>
    /// v3.5 修订：山体噪声幅度系数。首版 1.0 噪声过强、与卡通画风不符，用户审核后收到 0.4。
    /// 只缩放「偏离 1 的噪声量」，径向剖面与肩部形状不变。
    /// </summary>
    const float MountainNoiseGain = 0.4f;

    [Header("森林")]
    /// <summary>是否生成森林，默认 true；由 Inspector 写入，GenerateData 据此决定是否调用 BuildTreeSpecs。</summary>
    public bool enableTrees = true;
    /// <summary>每个大陆的森林斑块数（v6.1：2~5，默认 4）；由 Inspector 写入，PickForestSites 读取。</summary>
    public int forestClusterCount = 64;
    /// <summary>树的总数上限，默认 12000；由 Inspector 写入，BuildTreeSpecs 与建网格时读取。</summary>
    public int treeCount = 12000;
    /// <summary>海岸留空距离（米），默认 110；由 Inspector 写入，CoastClear 据此判断离岸是否够远。</summary>
    public float coastClearMeters = 110f;

    [Header("材质")]
    /// <summary>地表材质；由 Inspector 写入，BuildLandObject 赋给 Land 的 MeshRenderer。</summary>
    public Material landMaterial;
    /// <summary>水体材质；由 Inspector 写入，BuildWaterObject 赋给 Water 的 MeshRenderer。</summary>
    public Material waterMaterial;
    /// <summary>树木材质；由 Inspector 写入，BuildTreeObject 赋给 Trees 的 MeshRenderer。</summary>
    public Material treeMaterial;

    // ---- 可编辑地形数据 ----
    // v2.1：Elevation / Wet / Directions / IsBuilt 已上移到 CelestialBody 基类

    // 挖填痕迹：0=原始地表，1=完全露出土壤
    /// <summary>每个顶点的挖填痕迹 0~1（0 = 原始地表，1 = 完全露出土壤）；由 ApplyHeightDelta 写入，BuildColors 读取。</summary>
    float[] _soil;

    // v2.1：每个顶点到海岸线的近似测地距离（米），水下顶点为 0。
    // 沙滩带与近岸水深都按这个距离铺开，而不是按高度——高度判定会让整块平原都变成沙黄。
    /// <summary>每个顶点到海岸线的近似测地距离（米），水下顶点为 0；由 ComputeShoreDistance 写入，配色 / 水深 / 草地读取。</summary>
    float[] _shoreDist;

    // v2.3：陆地微地形修正量（米）与 70/90 分位的分区阈值（平原/丘陵/小山）
    /// <summary>每个顶点的微地形修正量（米）；由 ApplyRelief 写入，建树与取景脚本读取。</summary>
    float[] _relief;
    /// <summary>平原 / 丘陵的分区阈值（ZoneField 的 70 分位，无量纲）；由 ApplyRelief 写入并读取。</summary>
    float _zonePlainCut;
    /// <summary>丘陵 / 小山的分区阈值（ZoneField 的 90 分位，无量纲）；由 ApplyRelief 写入并读取。</summary>
    float _zoneHillCut;
    /// <summary>v2.3：每个顶点的微地形修正量（米），供取景脚本挑选丘陵/小山位置。</summary>
    public float[] Relief => _relief;

    /// <summary>v3.0：每个顶点到海岸线的近似测地距离（米），水下为 0。</summary>
    public float[] ShoreDistance => _shoreDist;

    // v2.4.1：只保留「沙石 / 草地」两类地表。用低频域扭曲噪声定荒漠分布，
    // 阈值取陆地 70 分位（约 30% 荒漠），边界带很宽，形成云团状草原而不是迷彩。
    /// <summary>荒漠场阈值（陆地荒漠场的 70 分位，无量纲）；由 ComputeSurfaceCuts 写入，配色 / 草地判定读取。</summary>
    float _aridCut;
    /// <summary>每个顶点的荒漠场值（约 0~1，越大越干旱）；由 ComputeSurfaceCuts 写入，配色 / 草地判定读取。</summary>
    float[] _aridVal;
    /// <summary>沙地顶点计数与草地顶点计数，仅用于生成后打印配比日志；由 BuildColors 写入。</summary>
    int _sandCount, _grassCount;
    /// <summary>地表配比日志是否已打印（只打一次）；由 GenerateData 重置、BuildColors 置位。</summary>
    bool _loggedColorShare;
    /// <summary>参与配比统计的陆地顶点数；由 BuildColors 累加写入。</summary>
    int _landCount;

    // v3.2：富饶土壤（肥沃度）。只在数据层使用——草地按富饶度额外长高 30%，UI 不展示。
    // 成因取「不干旱 + 低海拔冲积平原 + 中尺度斑块噪声」，用数据层已有的场推导，不新增视觉色块。
    /// <summary>每个顶点的富饶度 0~1（水下为 0）；由 ComputeSurfaceCuts 写入，SampleGround 与草地高度读取。</summary>
    float[] _fertility;
    /// <summary>v3.2：每个顶点的富饶度 0~1（水下为 0）。</summary>
    public float[] Fertility => _fertility;

    // v3.6 资源层：森林 / 矿脉逐顶点权重（肥沃度复用 _fertility，水资源由水面着色器统一高亮）。
    // 数据在后台线程算完，主线程烘成一张等距圆柱投影贴图，供 VertexColorLit 采样；
    // 开关与配色由 PlanetResourceLayerOverlay 通过全局 uniform 控制，本类只负责数据。
    /// <summary>每个顶点的森林资源权重 0~1（水下为 0）；由 BuildResourceMasks 写入，BuildResourceMaskTexture 烘焙。</summary>
    float[] _forestMask;
    /// <summary>每个顶点的成林势 0~1（数字孪生数据层）；由 ComputeForestField 写入，撒树与森林资源层同源读取。</summary>
    float[] _forestField;
    /// <summary>每个顶点的矿脉资源权重 0~1（水下为 0）；由 BuildResourceMasks 写入，BuildResourceMaskTexture 烘焙。</summary>
    float[] _oreMask;
    /// <summary>资源掩码贴图（R=森林、G=肥沃度、B=矿脉，等距圆柱投影）；懒创建，随地形重建刷新。</summary>
    Texture2D _resourceMaskTex;
    /// <summary>资源掩码烘焙累加缓冲（R/G/B 与权重各一份），按双线性权重把逐顶点权重摊到相邻像素，复用以避免反复分配。</summary>
    float[] _resAccR, _resAccG, _resAccB, _resAccW;
    /// <summary>资源掩码贴图宽度：经度方向 1024 像素，赤道处约 12m/像素。</summary>
    const int ResourceTexWidth = 1024;
    /// <summary>资源掩码贴图高度：纬度方向 512 像素。</summary>
    const int ResourceTexHeight = 512;

    // 参考 map 脚本的调色板
    // v3.0 戴森球风格：明快鲜绿草地 + 暖黄沙滩 + 饱和青绿海水；彻底去掉卡其/土褐等“死色”
    /// <summary>浅草地色，RGB 0~1；静态只读，BuildColors / RegionColor 用于区域底色。</summary>
    static readonly Color GrassLight = new Color(0.55f, 0.86f, 0.32f);
    /// <summary>深草地色，RGB 0~1；静态只读，RegionColor 用于第二类区域底色。</summary>
    static readonly Color GrassDark = new Color(0.36f, 0.72f, 0.26f);
    /// <summary>干沙滩颜色，RGB 0~1；静态只读，BuildColors 用于岸上沙带过渡。</summary>
    static readonly Color Sand = new Color(1.0f, 0.93f, 0.66f);
    // 黄绿色斑：只做很轻微的冷暖差，避免出现橄榄色/卡其色的“迷彩色块”
    /// <summary>黄绿草甸色，RGB 0~1；静态只读，RegionColor 与深草混合形成第三类区域。</summary>
    static readonly Color Steppe = new Color(0.60f, 0.83f, 0.32f);
    // v2.4.1：荒漠沙石——对齐戴森球左图的暖沙地，比沙滩深一档、偏土黄而不是灰白
    /// <summary>荒漠基色，RGB 0~1；静态只读，BuildColors 中与荒漠亮色插值。</summary>
    static readonly Color DesertBase = new Color(0.85f, 0.78f, 0.60f);
    /// <summary>荒漠亮色，RGB 0~1；静态只读，BuildColors 中与荒漠基色插值。</summary>
    static readonly Color DesertLight = new Color(0.92f, 0.87f, 0.70f);
    /// <summary>岩石基色，RGB 0~1；静态只读，BuildColors 用于高山 / 陡坡过渡。</summary>
    static readonly Color Rock = new Color(0.36f, 0.35f, 0.36f);
    /// <summary>深岩石色，RGB 0~1；静态只读，BuildColors 用于高处岩石压暗。</summary>
    static readonly Color RockDark = new Color(0.20f, 0.19f, 0.20f);
    /// <summary>积雪色，RGB 0~1；静态只读，当前版本未使用（保留给后续雪线）。</summary>
    static readonly Color Snow = new Color(0.95f, 0.96f, 0.98f);
    /// <summary>极地冻土色，RGB 0~1；静态只读，BuildColors 用于 |纬度| &gt; 68° 的地表混合。</summary>
    static readonly Color Tundra = new Color(0.72f, 0.74f, 0.52f);
    // 海床：浅处必须保持亮沙/泥底，水面的半透明层才透出“清浅”的感觉；
    // 只有深处才压暗偏蓝。之前把海床涂得太亮，叠加光照后直接过曝成白色，
    // 透过水面看就是一片死白——这里整体压暗并加饱和，留出被水色叠加的空间。
    /// <summary>浅海床湿沙色，RGB 0~1；静态只读，BuildColors 用于水深 0~30m 的近岸海床。</summary>
    static readonly Color SandWet = new Color(0.86f, 0.80f, 0.60f);
    // v2.4.1：海床不再用藏青，改成偏青的深水色；海面的“亮蓝”由大气层负责。
    // 浅海床保持青蓝而不是草绿，否则透上来会把整片海染成薄荷绿。
    /// <summary>浅海床青绿色，RGB 0~1；静态只读，BuildColors 用于浅海过渡。</summary>
    static readonly Color ShallowSea = new Color(0.30f, 0.58f, 0.64f);
    /// <summary>深海床色，RGB 0~1；静态只读，BuildColors 用于深水区。</summary>
    static readonly Color SeabedDeep = new Color(0.16f, 0.34f, 0.44f);
    /// <summary>挖填后裸露的土壤色，RGB 0~1；静态只读，BuildColors 按 _soil 混合。</summary>
    static readonly Color SoilCut = new Color(0.36f, 0.25f, 0.17f);

    // map/build_m0_planet.py 的 12 个大区域色块
    /// <summary>
    /// 12 个大区域色块定义，每行 { 纬度(°), 经度(°), 半径(°), 类型(0=浅草/1=深草/2=草甸) }；
    /// 静态只读，RegionColor 按方向与区域中心的夹角做平滑加权。
    /// </summary>
    static readonly float[,] RegionSpecs =
    {
        { 12f, -8f, 55f, 0f }, { 28f, 22f, 38f, 1f }, { -5f, 30f, 32f, 1f },
        { -20f, 10f, 26f, 2f }, { -2f, -38f, 22f, 2f }, { 35f, -28f, 30f, 0f },
        { -12f, 95f, 26f, 2f }, { -25f, -85f, 42f, 1f }, { 42f, -125f, 35f, 0f },
        { -38f, 145f, 24f, 2f }, { 8f, 160f, 40f, 0f }, { 18f, -100f, 36f, 1f },
    };

    /// <summary>当前生成的 icosphere 顶点方向，长度 = 10·4^subdivisions+2；由 GenerateData 在后台线程写入。</summary>
    Vector3[] _icoDirs;
    /// <summary>当前生成的 icosphere 三角形索引，每 3 个一组；由 GenerateData 在后台线程写入。</summary>
    int[] _icoTris;
    /// <summary>基础高度场（噪声值，约 0~1，越大越高），与顶点一一对应；由 GenerateData 在后台线程写入。</summary>
    float[] _field;
    /// <summary>水线阈值（_field 的分位数，无量纲）；由 GenerateData 在后台线程写入，陆海判定读取。</summary>
    float _threshold;
    /// <summary>内陆湖盆列表；由 PickLakeCenters 在后台线程重建，ApplyLakes / LakeDepthCap 读取。</summary>
    List<LakeSpec> _lakes = new List<LakeSpec>();
    /// <summary>山脉列表；由 BuildMountainSpecs 在后台线程重建，MountainHeight 读取。</summary>
    List<MountainSpec> _mountains = new List<MountainSpec>();
    /// <summary>树木列表；由 BuildTreeSpecs 在后台线程重建，BuildTreeObject 与取景脚本读取。</summary>
    List<TreeSpec> _trees = new List<TreeSpec>();

    /// <summary>地表网格；由 EnsureLandObject 在主线程创建，之后反复写入顶点 / 颜色。</summary>
    Mesh _landMesh;
    /// <summary>地表子物体；由 EnsureLandObject 在主线程创建，OnDestroy 销毁。</summary>
    GameObject _landGo;
    /// <summary>水面子物体；由 BuildWaterObject 在主线程创建，OnDestroy 销毁。</summary>
    GameObject _waterGo;
    /// <summary>树木子物体；由 BuildTreeObject 在主线程创建，OnDestroy 销毁。</summary>
    GameObject _treesGo;

    // 地形可见性：蓝图模式可隐藏“星球实体”，只留下地下网格；村民仍作为星球子物体保留。
    bool _terrainVisible = true;
    bool _treesVisible = true;

    /// <summary>山脉规格：方向、峰高与基础半径，供 MountainHeight 叠加地形。</summary>
    struct MountainSpec
    {
        /// <summary>山脉中心方向（本地坐标系单位向量）；由 BuildMountainSpecs 写入。</summary>
        public Vector3 dir;
        /// <summary>山峰高度（米）；由 BuildMountainSpecs 在 mountainHeight 区间内插值写入。</summary>
        public float height;
        /// <summary>山体基础半径（米）；由 BuildMountainSpecs 在 mountainBaseRadius 区间内插值写入。</summary>
        public float baseRadius;
    }

    /// <summary>树木规格：生长方向、树种、树高与个体变体，供 BuildTreeObject 拼合实例网格。</summary>
    struct TreeSpec
    {
        /// <summary>树根的生长方向（本地坐标系单位向量）；由 BuildTreeSpecs 写入。</summary>
        public Vector3 dir;
        /// <summary>树高（米，约 8~38，随树种与个体抖动）；由 BuildTreeSpecs 写入。</summary>
        public float height;
        /// <summary>树种（数字孪生 v3.10 十树种之一）；由 BuildTreeSpecs 写入，BuildTreeObject 据此取网格模板。</summary>
        public TreeSpeciesId species;
        /// <summary>所属群落下标（ForestCommunities；255 = 孤树/散树/荒漠散树）；由 BuildTreeSpecs 写入，统计与出图用。</summary>
        public byte community;
        /// <summary>同种个体的网格变体号 0~1；由 BuildTreeSpecs 写入，避免整片森林长得一模一样。</summary>
        public byte variant;
    }

    /// <summary>v3.0：取景脚本挑“没有树遮挡的草原”用。</summary>
    public int TreeCount => _trees != null ? _trees.Count : 0;
    /// <summary>取第 i 棵树根的生长方向（本地坐标系单位向量）；i 必须在 0~TreeCount-1 内。</summary>
    /// <param name="i">树的索引，范围 0~TreeCount-1，越界会抛异常。</param>
    /// <returns>该树根的方向（单位向量）。</returns>
    public Vector3 TreeDirection(int i) => _trees[i].dir;
    /// <summary>取第 i 棵树的树种；出图脚本按树种挑代表树用。</summary>
    /// <param name="i">树的索引，范围 0~TreeCount-1。</param>
    /// <returns>树种枚举。</returns>
    public TreeSpeciesId TreeSpeciesAt(int i) => _trees[i].species;
    /// <summary>取第 i 棵树的生境标签（由树种档案反查）；旧版取景脚本按生境挑点用。</summary>
    /// <param name="i">树的索引，范围 0~TreeCount-1。</param>
    /// <returns>该树种覆盖的生境位掩码。</returns>
    public TreeBiomeMask TreeHabitatAt(int i) => TreeSpeciesCatalog.Get(_trees[i].species).Biomes;
    /// <summary>取第 i 棵树的树高（米）；近景取景按树高推算机位与镜头。</summary>
    /// <param name="i">树的索引，范围 0~TreeCount-1。</param>
    /// <returns>树高（米）。</returns>
    public float TreeHeightAt(int i) => _trees[i].height;
    /// <summary>
    /// 树根所在的球半径：直接取最近顶点的 Elevation（陆地网格顶点就是 radius + Elevation[i]）。
    /// 不能用 ElevationFor + ReliefFor 重算——Elevation[] 里已经含过一次 relief，重算会把树埋进山里（实测埋 5~10m）。
    /// </summary>
    /// <param name="dir">树根方向（本地坐标）。</param>
    /// <returns>该处地表的世界半径（米）。</returns>
    float TreeGroundRadius(Vector3 dir)
    {
        int vi = FindNearestVertex(dir);
        float elev = (vi >= 0 && Elevation != null && vi < Elevation.Length) ? Elevation[vi] : 0.5f;
        return radius + Mathf.Max(elev, 0.5f);
    }

    /// <summary>取第 i 棵树的树根世界坐标（含微地形与星球变换）；只用于取景与调试。</summary>
    /// <param name="i">树的索引，范围 0~TreeCount-1。</param>
    /// <returns>树根的世界坐标。</returns>
    public Vector3 TreeBaseWorldPosition(int i)
    {
        var t = _trees[i];
        return transform.TransformPoint(t.dir * (TreeGroundRadius(t.dir) - 0.4f));
    }
    /// <summary>森林逐顶点成林势 0~1（数字孪生数据层，出图与调试用；未生成时为 null）。</summary>
    public float[] ForestField => _forestField;
    /// <summary>逐顶点干旱度 0~1（含四洲乘子）；由 ComputeSurfaceCuts 写入，出图挑「真沙地」用。</summary>
    public float[] Aridity => _aridVal;
    /// <summary>荒漠阈值：干旱度 ≥ 该值才算沙地；由 ComputeSurfaceCuts 写入。</summary>
    public float AridCut => _aridCut;

    /// <summary>是否正在生成（HUD 显示加载层用）。</summary>
    public bool IsGenerating { get; private set; }
    /// <summary>当前生成阶段名，后台线程写入。</summary>
    public string BuildStage => System.Threading.Volatile.Read(ref _stage);
    /// <summary>生成进度 0~100，后台线程写入。</summary>
    public int BuildProgress => System.Threading.Volatile.Read(ref _progress);

    /// <summary>当前生成阶段名（中文短句，空串表示空闲）；由 SetStage 用 Volatile 写入，主线程 Volatile 读取。</summary>
    string _stage = "";
    /// <summary>生成进度 0~100；由 SetStage 用 Volatile 写入，主线程 Volatile 读取。</summary>
    int _progress;
    /// <summary>后台线程是否已完成（true = 已退出 GenerateThread）；由后台线程 Volatile 写入，协程轮询。</summary>
    bool _workerDone;
    /// <summary>后台线程抛出的异常（null 表示成功）；由后台线程写入，主线程在 Join 后读取。</summary>
    System.Exception _workerError;

    /// <summary>更新生成阶段名与进度（可跨线程调用）。</summary>
    /// <param name="stage">阶段名（中文短句），不能为 null。</param>
    /// <param name="progress">进度 0~100。</param>
    /// <returns>void；用 Volatile.Write 写入 _stage / _progress，供主线程轮询显示。</returns>
    void SetStage(string stage, int progress)
    {
        System.Threading.Volatile.Write(ref _stage, stage);
        System.Threading.Volatile.Write(ref _progress, progress);
    }

    /// <summary>Unity 生命周期回调（主线程）：按 buildOnAwake 决定是否启动异步生成协程。</summary>
    /// <returns>void；会启动 BuildRoutine 协程。</returns>
    void Awake()
    {
        if (buildOnAwake) StartCoroutine(BuildRoutine());
    }

    /// <summary>运行时异步重建：地形计算放后台线程，主线程只画进度并在最后建网格。</summary>
    /// <returns>void；已在生成中时直接返回，否则先停止旧协程再启动新协程。</returns>
    public void RebuildAsync()
    {
        if (IsGenerating) return;
        StopAllCoroutines();
        StartCoroutine(BuildRoutine());
    }

    /// <summary>Unity 生命周期回调（主线程）：释放地表网格与三个子物体。</summary>
    /// <returns>void；会 Destroy Mesh / GameObject，必须在主线程调用。</returns>
    void OnDestroy()
    {
        if (_landMesh != null) Destroy(_landMesh);
        if (_landGo != null) Destroy(_landGo);
        if (_waterGo != null) Destroy(_waterGo);
        if (_treesGo != null) Destroy(_treesGo);
    }

    // ------------------------------------------------------------------ 生成

    /// <summary>同步重建（编辑器 / 批处理出图用）。</summary>
    /// <returns>void；会同步算完数据并重建地表 / 水体 / 树木网格，必须在主线程调用，耗时较长会阻塞当前帧。</returns>
    public override void Rebuild()
    {
        IsGenerating = true;
        IsBuilt = false;
        try
        {
            GenerateData();
            SetStage("生成地表网格", 93);
            BuildLandObject();
            SetStage("生成水体", 96);
            BuildWaterObject();
            SetStage("生成树木", 99);
            BuildTreeObject();
            ApplyTerrainVisibility();
            IsBuilt = true;
            SetStage("", 100);
        }
        finally
        {
            IsGenerating = false;
        }
    }

    /// <summary>运行时异步重建：地形计算放到后台线程，主线程只画进度并在最后建网格。</summary>
    /// <returns>IEnumerator；协程在主线程分帧推进，后台线程 Join 后建网格并置 IsBuilt = true；
    /// 可用 StopAllCoroutines 取消（取消时 IsGenerating 可能仍为 true，需调用方自行复位）。</returns>
    System.Collections.IEnumerator BuildRoutine()
    {
        IsGenerating = true;
        IsBuilt = false;
        SetStage("准备", 0);
        yield return null;

        _workerError = null;
        System.Threading.Volatile.Write(ref _workerDone, false);
        var worker = new System.Threading.Thread(GenerateThread) { IsBackground = true };
        worker.Start();
        while (!System.Threading.Volatile.Read(ref _workerDone)) yield return null;
        worker.Join();

        if (_workerError != null)
        {
            Debug.LogError("[Planet] 生成失败：" + _workerError);
            SetStage("", 0);
            IsGenerating = false;
            yield break;
        }

        SetStage("生成地表网格", 93);
        yield return null;
        BuildLandObject();
        SetStage("生成水体", 96);
        yield return null;
        BuildWaterObject();
        SetStage("生成树木", 99);
        yield return null;
        BuildTreeObject();
        ApplyTerrainVisibility();
        IsBuilt = true;
        IsGenerating = false;
        SetStage("", 100);
    }

    /// <summary>后台线程入口：只调用纯数据生成，并把异常与完成标记写回给主线程。</summary>
    /// <returns>void；在后台线程执行，完成后 Volatile 写 _workerDone，异常写入 _workerError（不访问 Unity 对象）。</returns>
    void GenerateThread()
    {
        try { GenerateData(); }
        catch (System.Exception e) { _workerError = e; }
        finally { System.Threading.Volatile.Write(ref _workerDone, true); }
    }

    /// <summary>纯数据计算（不创建 Unity 对象），可在后台线程执行。</summary>
    /// <returns>void；会写入 _icoDirs / _icoTris / _field / _threshold / _lakes / _mountains / _trees、
    /// Elevation / Wet / _shoreDist / _relief / _aridVal / _fertility 等数据，并通过 SetStage 上报进度。</returns>
    void GenerateData()
    {
        var swAll = System.Diagnostics.Stopwatch.StartNew();
        SetStage("构建球面网格", 2);
        BuildIcosphere(subdivisions, out _icoDirs, out _icoTris);
        Directions = _icoDirs;
        // v3.3：方向数组一变就重建顶点哈希（放在这里，运行时是后台线程，
        // 不会把 12MB 索引的构建成本压到主线程第一帧）。
        _vhHead = null;
        _vtStart = null;
        _vtTri = null;
        BuildVertexHash();
        int n = _icoDirs.Length;
        Debug.Log($"[Perf] icosphere {swAll.ElapsedMilliseconds} ms ({n} verts)");
        SetStage("塑造地形", 10);

        // v2.4：每次重建都重新统计一次地表配比（2km / 4km 两次出图各要看一次日志）
        _loggedColorShare = false;
        _landCount = 0; _sandCount = 0; _grassCount = 0;

        // 先用未挖湖的场求一个粗略阈值，用来挑选海拔较高的湖心
        // 每个顶点彼此独立，按 CPU 核数并行（Mono 下 Mathf.Sin 是主要开销）
        _field = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i => _field[i] = BaseField(_icoDirs[i]));
        // v5.0：四洲布局把陆地目标提到 50%，水线按 0.50 分位取，
        // 让海岸始终落在穹顶坡面上，而不是切进洋底噪声。
        float roughThreshold = useFourContinentLayout ? Quantile(_field, V5WaterFraction) : Quantile(_field, waterFraction);

        // 内陆湖盆：从高地中挑 2 湖 + 1 池，给水体制造内陆形态
        _lakes = PickLakeCenters(roughThreshold);
        System.Threading.Tasks.Parallel.For(0, n, i => _field[i] = ApplyLakes(_icoDirs[i], _field[i]));

        // 按目标水面占比取分位数阈值（v5.0 目标陆地 50%）
        _threshold = useFourContinentLayout ? Quantile(_field, V5WaterFraction) : Quantile(_field, waterFraction);
        if (useFourContinentLayout) Debug.Log($"[V5] threshold={_threshold:F4}");

        BuildMountainSpecs();

        Elevation = new float[n];
        Wet = new bool[n];
        _soil = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i => Wet[i] = _field[i] < _threshold);

        // v2.1：先算离岸距离，再据此塑造地形——近岸水深随距离平缓加深，水面边缘不再出现深色“护城河”
        _shoreDist = ComputeShoreDistance(Wet);
        System.Threading.Tasks.Parallel.For(0, n, i => Elevation[i] = ElevationFor(_icoDirs[i], _field[i], _shoreDist[i]));

        // v1.2：岸线圆润——近水扰动 + 局部平滑，做出被水冲刷的自然边界
        ErodeShores();
        Debug.Log($"[Perf] field+lakes+shore {swAll.ElapsedMilliseconds} ms");
        SetStage("微地形", 45);

        // v2.3：陆地微地形——平原 70% / 丘陵 20% / 小山 10%，边缘带褶皱，近岸淡出
        var swRelief = System.Diagnostics.Stopwatch.StartNew();
        ApplyRelief();
        swRelief.Stop();
        Debug.Log($"[Perf] ApplyRelief {swRelief.ElapsedMilliseconds} ms");
        SetStage("地表配色", 62);

        // v2.4：沙地/土壤/草地的分位数阈值（25/25/50），在树与配色之前定好
        var swSurf = System.Diagnostics.Stopwatch.StartNew();
        ComputeSurfaceCuts();
        swSurf.Stop();
        Debug.Log($"[Perf] ComputeSurfaceCuts {swSurf.ElapsedMilliseconds} ms");
        SetStage("森林分布", 74);

        // v6.1 数字孪生：先建数据层（群落斑块 + 林外树簇 → 成林势），再由数据层生成 UI（树/资源图）
        PickForestSites();
        PickScatteredGroves();
        ComputeForestField();
        if (enableTrees) BuildTreeSpecs();
        Debug.Log($"[Perf] trees {swAll.ElapsedMilliseconds} ms");
        SetStage("资源层", 88);
        // v3.6：森林 / 矿脉逐顶点权重（纯数据，并行；肥沃度已在 ComputeSurfaceCuts 算好）
        var swRes = System.Diagnostics.Stopwatch.StartNew();
        BuildResourceMasks();
        swRes.Stop();
        Debug.Log($"[Perf] resource masks {swRes.ElapsedMilliseconds} ms");
        SetStage("整理数据", 92);
        Debug.Log($"[Perf] rebuild data {swAll.ElapsedMilliseconds} ms");
    }

    /// <summary>v1.2 岸线圆润：水线附近叠加噪声扰动，再做两遍局部拉普拉斯平滑，磨掉三角网尖角。</summary>
    /// <returns>void；会改写 Elevation[] 并重新计算 Wet[]，纯数据计算，可在后台线程调用。</returns>
    void ErodeShores()
    {
        int n = Directions.Length;

        // 1) 只在近水区（±2m 权重衰减）加低频扰动，让岸线自然弯曲出海湾与小沙嘴
        var wob = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            float d = Mathf.Abs(Elevation[i] - waterLevel);
            float near = Mathf.Exp(-d / 2.2f);
            if (near < 0.02f) return;
            wob[i] = (Fbm(Directions[i] * 46f, seed + 907f, 3) - 0.5f) * 2.4f * near;
        });
        for (int i = 0; i < n; i++) Elevation[i] += wob[i];

        // 2) 两遍邻域平均（仅近水区），把尖锐的三角折角磨圆，模拟水流冲刷
        var sum = new float[n];
        var cnt = new int[n];
        for (int pass = 0; pass < 2; pass++)
        {
            System.Array.Clear(sum, 0, n);
            System.Array.Clear(cnt, 0, n);
            for (int t = 0; t < _icoTris.Length; t += 3)
            {
                int a = _icoTris[t], b = _icoTris[t + 1], c = _icoTris[t + 2];
                sum[a] += Elevation[b] + Elevation[c]; cnt[a] += 2;
                sum[b] += Elevation[a] + Elevation[c]; cnt[b] += 2;
                sum[c] += Elevation[a] + Elevation[b]; cnt[c] += 2;
            }
            for (int i = 0; i < n; i++)
            {
                if (cnt[i] == 0) continue;
                float d = Mathf.Abs(Elevation[i] - waterLevel);
                float w = Mathf.Clamp01(1f - d / 5f);
                if (w <= 0f) continue;
                Elevation[i] = Mathf.Lerp(Elevation[i], sum[i] / cnt[i], w * 0.6f);
            }
        }

        for (int i = 0; i < n; i++) Wet[i] = Elevation[i] <= waterLevel;
    }

    // ------------------------------------------------------------------ v2.3 陆地微地形

    /// <summary>
    /// v2.3：给陆地叠加三级微地形——平原 70%（±5cm）、丘陵 20%（峰谷 0.5~2m）、小山 10%（2~5m）。
    /// 分区阈值取陆地区域的分位数，保证统计面积达标；分区噪声先做域扭曲，
    /// 边界自然带褶皱，不会出现圆形铺开的大色块。
    /// 所有起伏在近岸 18~90m 内平滑淡出，沙滩与水线保持干净。
    /// </summary>
    /// <returns>void；会写入 _relief / _zonePlainCut / _zoneHillCut 并抬高 Elevation[]，纯数据计算，可在后台线程调用。</returns>
    void ApplyRelief()
    {
        int n = Directions.Length;
        _relief = new float[n];

        var zone = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i => zone[i] = ZoneField(Directions[i]));
        var landZone = new List<float>(n);
        for (int i = 0; i < n; i++)
        {
            if (!Wet[i]) landZone.Add(zone[i]);
        }
        if (landZone.Count < 16)
        {
            _zonePlainCut = 0.5f;
            _zoneHillCut = 0.6f;
            return;
        }
        landZone.Sort();
        _zonePlainCut = QuantileSorted(landZone, 0.70f);
        _zoneHillCut = QuantileSorted(landZone, 0.90f);

        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            if (Wet[i]) return;
            float shore = _shoreDist != null ? _shoreDist[i] : -1f;
            float r = ReliefFor(Directions[i], zone[i], shore);
            _relief[i] = r;
            Elevation[i] += r;
        });

        int plainCnt = 0, hillCnt = 0, knollCnt = 0;
        float minR = 0f, maxR = 0f;
        for (int i = 0; i < n; i++)
        {
            if (Wet[i]) continue;
            if (zone[i] < _zonePlainCut) plainCnt++;
            else if (zone[i] < _zoneHillCut) hillCnt++;
            else knollCnt++;
            if (_relief[i] < minR) minR = _relief[i];
            if (_relief[i] > maxR) maxR = _relief[i];
        }

        int land = plainCnt + hillCnt + knollCnt;
        Debug.Log($"[Relief] land={land} plain={plainCnt * 100f / land:F1}% " +
                  $"hill={hillCnt * 100f / land:F1}% knoll={knollCnt * 100f / land:F1}% " +
                  $"cut={_zonePlainCut:F4}/{_zoneHillCut:F4} range={minR:F2}..{maxR:F2}m");
    }

    /// <summary>分区噪声：域扭曲后取 fBm，再叠一层高频打碎边界，避免出现圆滑的团块轮廓。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>分区噪声值（无量纲，约 0~1），越大越偏向丘陵 / 小山。</returns>
    float ZoneField(Vector3 d)
    {
        Vector3 w = DomainWarp(d * 2.4f, seed + 941f, 0.85f);
        float f = Fbm(w, seed + 947f, 3);
        f += (Fbm(w * 2.7f, seed + 953f, 2) - 0.5f) * 0.22f;
        return f;
    }

    /// <summary>按分区噪声与离岸距离计算单点的微地形修正量（米）。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="zone">该点的分区噪声值（无量纲），由 ZoneField 得到。</param>
    /// <param name="shoreDist">离岸距离（米），水下或未知传 -1 表示不做近岸淡出。</param>
    /// <returns>相对地表的修正量（米），近岸 18m 内为 0、90m 外满幅。</returns>
    float ReliefFor(Vector3 d, float zone, float shoreDist)
    {
        // 近岸淡出：沙滩带与水线保持干净，18m 内完全不动，90m 外满幅
        float fade = shoreDist >= 0f ? SmoothRange(18f, 90f, shoreDist) : 1f;
        if (fade <= 0f) return 0f;

        float hillW = SmoothRange(_zonePlainCut - 0.035f, _zonePlainCut + 0.035f, zone);
        float knollW = SmoothRange(_zoneHillCut - 0.030f, _zoneHillCut + 0.030f, zone);
        hillW *= 1f - knollW;

        // 平原：±5cm、波长约 60m 的细微起伏（视觉上不再是一块光滑三角面，对建筑无影响）
        float plain = (Fbm(d * 17f, seed + 961f, 2) - 0.5f) * 0.10f;

        if (hillW > 0.001f)
        {
            // 丘陵：峰谷 0.5~2m，主波长约 200m → 最大坡度 ≈ 2πA/λ ≈ 3.6°，满足 ≤5°
            float amp = Mathf.Lerp(0.25f, 1.0f, Fbm(d * 1.6f, seed + 965f, 2));
            float hill = (Fbm(d * 5.0f, seed + 963f, 3) - 0.5f) * 2f * amp;
            // 叠中频扰动：丘体不对称、边缘带褶皱，而不是规则的圆包
            hill *= 0.72f + 0.56f * Fbm(d * 9.0f, seed + 971f, 2);
            plain += hill * hillW;
        }
        if (knollW > 0.001f)
        {
            // 小山：峰高 8~20m（约占半径 1~2%），ridged 噪声生成带脊线的不规则丘体；
            // 这是六视图里唯一能看出“球面不平”的尺度，同时坡度约 15~20°，不做建筑用地
            float amp = Mathf.Lerp(8.0f, 20.0f, Fbm(d * 1.2f, seed + 967f, 2));
            float ridge = 1f - Mathf.Abs(Fbm(d * 2.6f, seed + 969f, 3) * 2f - 1f);
            float knoll = Mathf.Pow(Mathf.Clamp01(ridge * 1.15f - 0.15f), 1.35f) * amp;
            plain += knoll * knollW;
        }
        return plain * fade;
    }

    /// <summary>在已排序的列表上按比例取分位数（不复制、不排序）。</summary>
    /// <param name="sorted">已升序排序的数值列表，不能为空。</param>
    /// <param name="fraction">分位比例 0~1（0 = 最小值，1 = 最大值）。</param>
    /// <returns>该分位对应的数值；列表为空时会越界，调用方需先保证非空。</returns>
    static float QuantileSorted(List<float> sorted, float fraction)
    {
        int idx = Mathf.Clamp(Mathf.RoundToInt(fraction * (sorted.Count - 1)), 0, sorted.Count - 1);
        return sorted[idx];
    }

    /// <summary>
    /// v2.1：从所有湿顶点出发做一次图上的 BFS，得到每个顶点到海岸的近似测地距离（米）。
    /// 顶点间距约 8m，用“跳数 × 平均边长”近似，足够驱动沙滩带和近岸水深。
    /// </summary>
    /// <param name="wet">每个顶点是否在水下，长度必须与 Directions 一致，不能为空。</param>
    /// <returns>每个顶点到海岸线的近似测地距离（米），非种子顶点从 0 开始按跳数累加。</returns>
    float[] ComputeShoreDistance(bool[] wet)
    {
        int n = Directions.Length;
        var dist = new float[n];

        // 邻接表（CSR 风格）：冰球网格每个顶点最多 6 个邻居
        var adj = new int[n * 7];
        var deg = new byte[n];
        float edgeSum = 0f;
        int edgeCnt = 0;

        void AddNeighbor(int a, int b)
        {
            int o = a * 7;
            for (int k = 0; k < deg[a]; k++) if (adj[o + k] == b) return;
            if (deg[a] >= 7) return;
            adj[o + deg[a]] = b;
            deg[a]++;
        }

        for (int t = 0; t < _icoTris.Length; t += 3)
        {
            int a = _icoTris[t], b = _icoTris[t + 1], c = _icoTris[t + 2];
            AddNeighbor(a, b); AddNeighbor(b, a);
            AddNeighbor(b, c); AddNeighbor(c, b);
            AddNeighbor(c, a); AddNeighbor(a, c);
        }
        for (int i = 0; i < n; i++)
        {
            int o = i * 7;
            for (int k = 0; k < deg[i]; k++)
            {
                edgeSum += Vector3.Distance(Directions[i], Directions[adj[o + k]]);
                edgeCnt++;
            }
        }
        // Directions 是单位向量，边长需换算回米
        float avgEdge = (edgeCnt > 0 ? edgeSum / edgeCnt : 0.008f) * radius;

        var hops = new int[n];
        var queue = new Queue<int>(n);

        // v2.1：种子取“跨水线的岸线顶点”（自身与邻居干湿状态不同），
        // 这样水下顶点拿到的是离岸距离，而不是 0——否则近岸限深会把整个海洋压成浅滩。
        for (int i = 0; i < n; i++)
        {
            hops[i] = -1;
            int o = i * 7;
            for (int k = 0; k < deg[i]; k++)
            {
                if (wet[adj[o + k]] != wet[i]) { hops[i] = 0; queue.Enqueue(i); break; }
            }
        }
        // 兜底：若整片干/湿连成一体（无岸线），用湿顶点做种子
        if (queue.Count == 0)
        {
            for (int i = 0; i < n; i++) if (wet[i]) { hops[i] = 0; queue.Enqueue(i); }
        }
        while (queue.Count > 0)
        {
            int v = queue.Dequeue();
            int o = v * 7;
            int nh = hops[v] + 1;
            for (int k = 0; k < deg[v]; k++)
            {
                int u = adj[o + k];
                if (hops[u] >= 0) continue;
                hops[u] = nh;
                dist[u] = nh * avgEdge;
                queue.Enqueue(u);
            }
        }
        return dist;
    }

    /// <summary>对外暴露的地形编辑入口：以球面方向为中心，在半径范围内抬高/下挖（米）。</summary>
    /// <param name="worldDir">编辑中心方向（本地坐标或世界方向均可，内部归一化），不能为零向量。</param>
    /// <param name="radiusMeters">影响半径（米），必须大于 0。</param>
    /// <param name="deltaMeters">抬升量（米），负值为下挖；内部钳制到 [-basinDepth-6, 90]。</param>
    /// <param name="paintSoil">是否同时留下挖填土壤痕迹，默认 true。</param>
    /// <returns>void；会改写 Elevation / Wet / _soil 并调用 RebuildLandMesh 重建网格，必须在主线程调用。</returns>
    public void ApplyHeightDelta(Vector3 worldDir, float radiusMeters, float deltaMeters, bool paintSoil = true)
    {
        if (!IsBuilt || Elevation == null) return;
        Vector3 center = worldDir.normalized;
        float rAng = radiusMeters / radius;
        float cosCut = Mathf.Cos(rAng);
        for (int i = 0; i < Directions.Length; i++)
        {
            if (Vector3.Dot(Directions[i], center) < cosCut) continue;
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(Directions[i], center), -1f, 1f));
            float t = ang / Mathf.Max(1e-9f, rAng);
            // 挖方用更陡的剖面，坑壁清晰；堆方保持平滑
            float w = deltaMeters < 0f
                ? Mathf.Pow(Mathf.Clamp01(1f - t), 1.4f)
                : 1f - t * t * (3f - 2f * t);
            Elevation[i] = Mathf.Clamp(Elevation[i] + deltaMeters * w, -basinDepth - 6f, 90f);
            Wet[i] = Elevation[i] <= waterLevel;
            // 挖方露出土壤、堆方覆盖土，让改造痕迹可辨认
            if (paintSoil && _soil != null)
            {
                float soil = deltaMeters < 0f ? w * 0.90f : w * 0.55f;
                if (soil > _soil[i]) _soil[i] = soil;
            }
        }
        RebuildLandMesh();
    }

    /// <summary>按当前 Elevation 重建地表网格与水面顶点色（地形编辑后调用）。</summary>
    /// <returns>void；未生成时直接返回；会重算顶点、法线、颜色与离岸距离，必须在主线程调用。</returns>
    public void RebuildLandMesh()
    {
        if (!IsBuilt) return;
        UpdateLandGeometry(true);
        // 水面顶点色存水深，挖填后需要同步更新
        BuildWaterObject();
        // 挖填可能改变 Wet，资源掩码贴图要同步（矿脉/森林数据本身不重算）
        BuildResourceMaskTexture();
    }

    // ------------------------------------------------------------------ 噪声（对齐 hydrology_m0.py）

    /// <summary>三维哈希噪声：把坐标与种子映射到 [0,1) 的伪随机值。</summary>
    /// <param name="x">采样点 X 坐标（无量纲）。</param>
    /// <param name="y">采样点 Y 坐标（无量纲）。</param>
    /// <param name="z">采样点 Z 坐标（无量纲）。</param>
    /// <param name="sd">噪声种子偏移（无量纲）。</param>
    /// <returns>0~1 的伪随机值；纯函数，可在后台线程调用。</returns>
    static float Hash01(float x, float y, float z, float sd)
    {
        float n = Mathf.Sin(x * 12.9898f + y * 78.233f + z * 37.719f + sd * 19.19f) * 43758.5453f;
        return n - Mathf.Floor(n);
    }

    /// <summary>值噪声的五次平滑插值曲线（Perlin 的 fade 函数）。</summary>
    /// <param name="t">归一化位置 0~1。</param>
    /// <returns>平滑后的权重 0~1；两端一阶、二阶导数为 0。</returns>
    static float Fade(float t) => t * t * t * (t * (t * 6f - 15f) + 10f);

    /// <summary>三维值噪声（三线性插值 + Fade 平滑）。</summary>
    /// <param name="p">采样点坐标（无量纲），可为任意实数。</param>
    /// <param name="sd">噪声种子偏移（无量纲）。</param>
    /// <returns>0~1 的噪声值；纯函数，可在后台线程调用。</returns>
    static float ValueNoise(Vector3 p, float sd)
    {
        float xi = Mathf.Floor(p.x), yi = Mathf.Floor(p.y), zi = Mathf.Floor(p.z);
        float u = Fade(p.x - xi), v = Fade(p.y - yi), w = Fade(p.z - zi);
        float c000 = Hash01(xi, yi, zi, sd);
        float c100 = Hash01(xi + 1, yi, zi, sd);
        float c010 = Hash01(xi, yi + 1, zi, sd);
        float c110 = Hash01(xi + 1, yi + 1, zi, sd);
        float c001 = Hash01(xi, yi, zi + 1, sd);
        float c101 = Hash01(xi + 1, yi, zi + 1, sd);
        float c011 = Hash01(xi, yi + 1, zi + 1, sd);
        float c111 = Hash01(xi + 1, yi + 1, zi + 1, sd);
        float c00 = c000 * (1 - u) + c100 * u;
        float c01 = c010 * (1 - u) + c110 * u;
        float c10 = c001 * (1 - u) + c101 * u;
        float c11 = c011 * (1 - u) + c111 * u;
        float c0 = c00 * (1 - v) + c01 * v;
        float c1 = c10 * (1 - v) + c11 * v;
        return c0 * (1 - w) + c1 * w;
    }

    /// <summary>分形布朗运动：多倍频叠加值噪声并归一化。</summary>
    /// <param name="p">采样点坐标（无量纲）。</param>
    /// <param name="sd">噪声种子偏移（无量纲）。</param>
    /// <param name="octaves">叠加层数，建议 2~5，必须 ≥ 1。</param>
    /// <returns>0~1 的噪声值；层数越多细节越丰富、开销越大。</returns>
    static float Fbm(Vector3 p, float sd, int octaves)
    {
        float amp = 0.5f, freq = 1f, total = 0f, norm = 0f;
        for (int i = 0; i < octaves; i++)
        {
            total += amp * ValueNoise(p * freq, sd + i * 17.13f);
            norm += amp;
            amp *= 0.5f;
            freq *= 2.03f;
        }
        return total / Mathf.Max(1e-9f, norm);
    }

    /// <summary>域扭曲：用三通道 fBm 偏移采样点，让噪声轮廓变成有机的弯曲形状。</summary>
    /// <param name="p">原始采样点坐标（无量纲）。</param>
    /// <param name="sd">噪声种子偏移（无量纲）。</param>
    /// <param name="strength">扭曲强度（与 p 同量纲），越大形变越明显。</param>
    /// <returns>扭曲后的采样点坐标。</returns>
    static Vector3 DomainWarp(Vector3 p, float sd, float strength)
    {
        float wx = Fbm(new Vector3(p.x + 3.1f, p.y - 1.7f, p.z + 0.4f), sd + 101f, 3) - 0.5f;
        float wy = Fbm(new Vector3(p.x - 2.2f, p.y + 4.8f, p.z - 1.1f), sd + 202f, 3) - 0.5f;
        float wz = Fbm(new Vector3(p.x + 0.9f, p.y + 1.3f, p.z + 5.5f), sd + 303f, 3) - 0.5f;
        return p + new Vector3(wx, wy, wz) * strength;
    }

    /// <summary>大陆分布项：按纬度与低频 lob 噪声给出南 / 北半球的大陆倾向。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>大陆项高度贡献（无量纲，约 -0.4~0.6），叠加到基础高度场。</returns>
    float ContinentTerm(Vector3 d)
    {
        float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
        float north = Mathf.Clamp01(0.5f + 0.5f * (lat / 90f));
        float lobe = Fbm(d * 1.35f, 7.7f, 3);
        // 南半球略做海洋化，但用 smoothstep 过渡，避免赤道处出现横向硬接缝
        float southW = 1f - SmoothStep01(Mathf.InverseLerp(-28f, 26f, lat));
        float southPen = southW * 0.42f * (Fbm(d * 3.2f, 19.1f, 3) - 0.35f);
        return 0.58f * (0.55f * north + 0.45f * lobe) - southPen;
    }

    /// <summary>基础高度场：域扭曲后的多层 fBm 叠加大陆项（未挖湖）。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>基础场值（无量纲，约 0~1，越大越高）；纯函数，可在后台线程调用。</returns>
    float BaseField(Vector3 d)
    {
        if (useFourContinentLayout) return BaseFieldV5(d);
        Vector3 w = DomainWarp(d * 2f, seed, 0.78f);
        float h = Fbm(w, seed, 5);
        float detail = Fbm(d * 5.5f, 55, 3);
        float detail2 = Fbm(d * 9f, seed + 91f, 2);
        h = 0.62f * h + 0.26f * detail + 0.12f * detail2;
        return h + ContinentTerm(d);
    }

    // ------------------------------------------------------------------ v5.0 四大陆

    /// <summary>
    /// v5.0：返回方向最近的洲序号 0~3（晨曦 / 翡翠 / 赤铜 / 霜脊）。
    /// 按「球心角 / 该洲角半径」归一化后取最小，避免大洲把小洲的邻域抢走。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>洲序号 0~3；纯函数，可在后台线程调用。</returns>
    int V5ContinentIndex(Vector3 d)
    {
        int best = 0;
        float bestScore = float.MaxValue;
        for (int k = 0; k < 4; k++)
        {
            float dot = Mathf.Clamp(Vector3.Dot(d, V5Centers[k]), -1f, 1f);
            float ang = Mathf.Acos(dot) * Mathf.Rad2Deg;
            float score = ang / V5RadiusDeg[k];
            if (score < bestScore) { bestScore = score; best = k; }
        }
        return best;
    }

    /// <summary>
    /// v5.0：四洲大陆偏置 0~1。每个洲是一个椭圆高斯软偏置，只负责把陆地「拉」到洲心附近；
    /// 真正的海岸线交给多尺度噪声与全局水线，因此不会出现固定半径的圆边。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标，已做域扭曲），不能为零向量。</param>
    /// <param name="secondBest">第二大陆的偏置值 0~1，用于在洲间挖深海槽、消除陆桥。</param>
    /// <returns>大陆偏置（四洲最大值）0~1；纯函数，可在后台线程调用。</returns>
    float ContinentMaskV5(Vector3 d, out float secondBest)
    {
        float best = 0f;
        secondBest = 0f;
        for (int k = 0; k < 4; k++)
        {
            Vector3 c = V5Centers[k];
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, c), -1f, 1f));

            // 洲内切平面坐标，用来算椭圆长轴方向
            Vector3 t1 = Vector3.Cross(c, Vector3.up);
            if (t1.sqrMagnitude < 1e-4f) t1 = Vector3.Cross(c, Vector3.right);
            t1.Normalize();
            Vector3 t2 = Vector3.Cross(c, t1).normalized;
            Vector3 rel = d - c;
            float u = Mathf.Atan2(Vector3.Dot(rel, t2), Vector3.Dot(rel, t1));

            // 椭圆高斯：长轴方向只做轻微拉长，四洲尺度不同
            float ellipse = 1f + V5Ecc[k] * Mathf.Cos(2f * (u - V5Rot[k]));

            // 方位角多尺度起伏：让「等高线」本身呈锯齿状，而不是平坦椭圆边被水线切一刀。
            // 这是裂解边缘的关键——两极方向与左右方向都会出现岬角与凹湾，不再有长圆弧。
            float amp1 = (k == 0) ? 0.34f : 0.28f;
            float amp2 = (k == 0) ? 0.16f : 0.14f;
            float amp3 = (k == 0) ? 0.07f : 0.06f;
            float w1 = Fbm(new Vector3(Mathf.Cos(u) * 2.3f, Mathf.Sin(u) * 2.3f, k * 1.7f + 0.71f), seed + 6101f, 3) - 0.5f;
            float w2 = Fbm(new Vector3(Mathf.Cos(u) * 6.1f, Mathf.Sin(u) * 6.1f, k * 2.3f + 1.37f), seed + 6201f, 2) - 0.5f;
            float w3 = Fbm(new Vector3(Mathf.Cos(u) * 15.7f, Mathf.Sin(u) * 15.7f, k * 3.1f + 2.19f), seed + 6301f, 2) - 0.5f;
            float coastWob = 1f + w1 * amp1 + w2 * amp2 + w3 * amp3;

            float s = Mathf.Max(1e-3f, V5SigmaDeg[k] * Mathf.Deg2Rad * ellipse * coastWob);
            float g = Mathf.Exp(-(ang * ang) / (s * s));

            // —— 地理特征：深海湾 + 半岛，打破椭圆轮廓 ——
            // 洲心切平面近似坐标（度）：用 gnomonic 投影保证边缘不变形
            float kk = 1f / Mathf.Max(0.35f, Mathf.Cos(ang));
            float bx = Vector3.Dot(d, t1) * Mathf.Rad2Deg * kk;
            float by = Vector3.Dot(d, t2) * Mathf.Rad2Deg * kk;
            float rDeg = V5RadiusDeg[k];

            // 每洲海湾数量、方向、长短宽窄都由固定种子派生，四洲形态不会雷同
            int bays = V5BayCount[k];
            for (int b = 0; b < bays; b++)
            {
                float j1 = Fbm(new Vector3(k * 0.73f + b * 1.27f, 5.1f, b * 0.91f), seed + 771f, 2);
                float phi = k * 1.7f + b * (6.2832f / bays) + 0.55f + (j1 - 0.5f) * 0.70f;
                // 海湾中心压在外缘（0.90~1.08R），向海开口形成凹湾，而不是在陆内挖出封闭湖泊
                float dr0 = rDeg * (0.90f + 0.18f * j1);
                float sr = rDeg * (0.30f + 0.22f * (1f - j1));
                float st = rDeg * (0.16f + 0.12f * j1);

                float cx = Mathf.Cos(phi), cy = Mathf.Sin(phi);
                float dr = bx * cx + by * cy;
                float dt = -bx * cy + by * cx;
                float gx = (dr - dr0) / Mathf.Max(1f, sr);
                float gy = dt / Mathf.Max(1f, st);
                g *= 1f - (0.70f + 0.20f * j1) * Mathf.Exp(-(gx * gx + gy * gy));
            }

            // 半岛：数量与尺度同样按洲随机，向外伸出
            int pens = V5PenCount[k];
            for (int p = 0; p < pens; p++)
            {
                float j2 = Fbm(new Vector3(k * 1.37f + p * 0.61f, 9.3f, p * 1.13f), seed + 773f, 2);
                float phi = k * 2.3f + p * (6.2832f / pens) + 1.70f + (j2 - 0.5f) * 0.80f;
                float dr0 = rDeg * (0.95f + 0.20f * j2);
                float sr = rDeg * (0.22f + 0.14f * j2);
                float st = rDeg * (0.10f + 0.08f * j2);

                float cx = Mathf.Cos(phi), cy = Mathf.Sin(phi);
                float dr = bx * cx + by * cy;
                float dt = -bx * cy + by * cx;
                float gx = (dr - dr0) / Mathf.Max(1f, sr);
                float gy = dt / Mathf.Max(1f, st);
                g += (0.32f + 0.18f * j2) * Mathf.Exp(-(gx * gx + gy * gy));
            }

            // 内陆海：洲内的大型封闭海（黑海/里海式），打破整块大陆的平板感；
            // 北极大地洲放两处，其余各一处。
            int seas = (k == 0) ? 2 : 1;
            for (int si = 0; si < seas; si++)
            {
                float j3 = Fbm(new Vector3(k * 0.91f + si * 1.53f, 13.7f, si * 2.11f), seed + 775f, 2);
                float phi = k * 1.1f + si * 2.40f + 0.90f + (j3 - 0.5f) * 0.90f;
                float dr0 = rDeg * (0.30f + 0.22f * j3);
                float sr = rDeg * (0.14f + 0.10f * j3);
                float st = rDeg * (0.12f + 0.08f * j3);

                float cx = Mathf.Cos(phi), cy = Mathf.Sin(phi);
                float dr = bx * cx + by * cy;
                float dt = -bx * cy + by * cx;
                float gx = (dr - dr0) / Mathf.Max(1f, sr);
                float gy = dt / Mathf.Max(1f, st);
                g *= 1f - (0.55f + 0.20f * j3) * Mathf.Exp(-(gx * gx + gy * gy));
            }

            // 裂解湾：只给北极大地洲。正对三块南半球大陆的方向各切一个「宽而浅」的大陆架凹湾，
            // 让北极洲的南缘像被撕开过，而不是一圈平滑的圆弧。刻意做宽，避免出现像河流的窄槽。
            if (k == 0)
            {
                for (int q = 1; q <= 3; q++)
                {
                    Vector3 cj = V5Centers[q];
                    float phi = Mathf.Atan2(Vector3.Dot(cj, t2), Vector3.Dot(cj, t1));
                    float j4 = Fbm(new Vector3(q * 1.91f + 0.37f, 21.3f, q * 1.71f), seed + 777f, 2);
                    phi += (j4 - 0.5f) * 0.30f;
                    float dr0 = rDeg * (0.90f + 0.18f * j4);
                    float sr = rDeg * (0.34f + 0.10f * j4);
                    float st = rDeg * (0.22f + 0.10f * j4);

                    float cx = Mathf.Cos(phi), cy = Mathf.Sin(phi);
                    float dr = bx * cx + by * cy;
                    float dt = -bx * cy + by * cx;
                    float gx = (dr - dr0) / Mathf.Max(1f, sr);
                    float gy = dt / Mathf.Max(1f, st);
                    g *= 1f - (0.50f + 0.18f * j4) * Mathf.Exp(-(gx * gx + gy * gy));
                }
            }

            if (g > best) { secondBest = best; best = g; }
            else if (g > secondBest) secondBest = g;
        }
        return best;
    }

    /// <summary>
    /// v5.0：四洲基础高度场。四洲高斯偏置只把陆地拉向洲心，海岸线由四层噪声与全局水线切出，
    /// 因此海岸是分形的——有半岛、海湾、内陆海与离岸岛，而不是固定半径的圆边。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>基础场值（无量纲，约 -0.6~1.1，越大越高）；纯函数，可在后台线程调用。</returns>
    float BaseFieldV5(Vector3 d)
    {
        // 域扭曲让洲界与噪声整体走形，避免噪声纹理呈规则的球面斑块
        Vector3 w = DomainWarp(d * 1.7f, seed + 4001f, 0.55f);
        Vector3 wd = w.normalized;

        float bias = ContinentMaskV5(wd, out float rivalBias);

        // 四层噪声：大陆级 → 次大陆级 → 海岸级 → 细节级，合成后直接越过水线即成为陆地
        float macro = Fbm(wd * 1.5f, seed + 3001f, 4);
        float meso = Fbm(wd * 3.7f, seed + 3301f, 4);
        float micro = Fbm(wd * 8.6f, seed + 3601f, 3);
        float detail = Fbm(wd * 18f, seed + 3901f, 2);
        // v5.2：提高海岸级/细节级权重，让四洲海岸都更碎，而不是只有大弧线
        float noise = 0.48f * macro + 0.27f * meso + 0.17f * micro + 0.08f * detail;

        float f = 0.62f * bias + (noise - 0.5f) * 1.30f;

        // v5.2：北极大地洲的裂解地貌——中频脊谷 + 高频碎屑 + 细粒度毛边，
        // 中频让内陆不再是一块平板，高频让水线切出的海岸出现密集岬角、峡湾与离岸岛。
        float angA = Mathf.Acos(Mathf.Clamp(Vector3.Dot(wd, V5Centers[0]), -1f, 1f));
        float aScale = V5SigmaDeg[0] * Mathf.Deg2Rad * 1.12f;
        float aNear = Mathf.Exp(-(angA * angA) / (aScale * aScale));
        float ridge = Fbm(wd * 12f, seed + 4301f, 3) - 0.5f;
        float crag = Fbm(wd * 24f, seed + 4401f, 2) - 0.5f;
        float grain = Fbm(wd * 42f, seed + 4451f, 2) - 0.5f;
        f += aNear * (ridge * 0.40f + crag * 0.24f + grain * 0.10f);

        // v5.2：沿岸带分形扰动——只在「大陆偏置接近海岸」的一圈内叠加中高频噪声，
        // 把海岸线打成锯齿与离岸岛，避免出现像河流一样平滑的裂解水道。
        float coastDelta = bias - 0.55f;
        float coastBand = Mathf.Exp(-(coastDelta * coastDelta) / (0.16f * 0.16f));
        float surf = Fbm(wd * 16f, seed + 4601f, 3) - 0.5f;
        float surf2 = Fbm(wd * 33f, seed + 4701f, 2) - 0.5f;
        f += coastBand * (surf * 0.36f + surf2 * 0.18f);

        // 深海下压：远离洲心的地方整体拉低，保证 50% 水线不会在远洋切出大片浅滩
        f -= (1f - Mathf.Clamp01(bias * 1.4f)) * 0.55f;

        // v5.3 洲间深槽：两块大陆的影响同时覆盖的位置（洲与洲之间）再压低一层，
        // 海底直接进入海盆深度，既不会长出岛链陆桥，也让六视图里的海峡呈现明显深蓝，
        // 文明初期必须海运才能碰面。洲内 rivalBias≈0，不影响海岸。
        f -= rivalBias * 1.10f;
        return f;
    }

    /// <summary>在所有湖盆范围内下压基础场，形成湖底。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="f">该点的原始场值（无量纲）。</param>
    /// <returns>下压后的场值；湖心最多减去 0.98，湖外原样返回。</returns>
    float ApplyLakes(Vector3 d, float f)
    {
        for (int k = 0; k < _lakes.Count; k++)
        {
            var lk = _lakes[k];
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, lk.dir), -1f, 1f));
            // 让湖岸变成不规则自然轮廓，而不是正圆。
            // v5 的湖更小，噪声频率必须相应提高，否则整片湖面落在同一个噪声值上，仍是正圆。
            float maxAng = (useFourContinentLayout ? 1.32f : 1.22f) * lk.radiusM / radius;
            if (ang >= maxAng) continue;
            float lakeFreq = useFourContinentLayout ? 70f : 11f;
            float wobble = (useFourContinentLayout ? 0.66f : 0.78f)
                         + (useFourContinentLayout ? 0.66f : 0.44f)
                         * Fbm(d * lakeFreq, seed + 907f + k * 31f, 3);
            float rAng = lk.radiusM * wobble / radius;
            if (ang >= rAng) continue;
            float t = ang / Mathf.Max(1e-9f, rAng);
            f -= 0.98f * Mathf.Pow(1f - t * t, 1.35f);
        }
        return f;
    }

    /// <summary>最终高度场 = 基础场叠加湖盆下压。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>最终场值（无量纲，约 0~1），用于陆海判定与地形高度。</returns>
    float FinalField(Vector3 d) => ApplyLakes(d, BaseField(d));

    /// <summary>按比例取分位数（内部复制并排序，不修改入参）。</summary>
    /// <param name="values">待统计的数值数组，不能为空。</param>
    /// <param name="fraction">分位比例 0~1（0 = 最小值，1 = 最大值）。</param>
    /// <returns>该分位对应的数值；会分配并排序一份副本，不宜在每帧调用。</returns>
    static float Quantile(float[] values, float fraction)
    {
        float[] sorted = (float[])values.Clone();
        System.Array.Sort(sorted);
        int idx = Mathf.Clamp(Mathf.RoundToInt(fraction * (sorted.Length - 1)), 0, sorted.Length - 1);
        return sorted[idx];
    }

    /// <summary>把最终场值换算成相对基准半径的高程（米）：水下按深度分层，陆地叠加山脉。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="fv">该点的最终场值（无量纲），由 FinalField 得到。</param>
    /// <param name="shoreDist">离岸距离（米），水下传 -1 表示不做近岸限深。</param>
    /// <returns>高程（米，相对基准半径），水下为负；纯函数，可在后台线程调用。</returns>
    float ElevationFor(Vector3 d, float fv, float shoreDist = -1f)
    {
        if (fv < _threshold)
        {
            // 海底必须始终低于水面，否则近岸“湿顶点”会露出水面，渲染成一块块浅蓝台阶
            // Demo6 暂时沿用 Demo4 的海洋表现：深度归一化固定 0.28。
            // （v5 的 0.16 深水版本保留在 code/demo/script 快照中，待审核后再启用）
            float t = Mathf.Clamp01((_threshold - fv) / 0.28f);

            // 深度分层：近岸浅滩 → 大陆架 → 海盆 → 海沟（v3.1 重做）
            // 之前 basin 要 t>0.55 才起作用，导致全星球海深平均只有 2.3m、最深 16m，
            // 水面永远是一层薄薄的“死水”。这里让大陆架之后继续加深到 60m+，形成真正深海。
            // 注意：Mathf.SmoothStep(a,b,t) 的 a/b 是“值”不是“区间”，区间请用 SmoothRange。
            float shelf = Mathf.Lerp(0.6f, 8f, SmoothRange(0f, 0.55f, t));
            float basin = Mathf.Lerp(0f, 85f, SmoothRange(0.30f, 1f, t));
            float depth = shelf + basin;

            // 海底起伏：波长 ≥300m，避免 8.8m 顶点间距下出现尖刺/星芒
            float rw = SmoothRange(0f, 0.32f, t);
            float rel = (Fbm(d * 18f, seed + 611f, 3) - 0.5f) * 5f
                      + (Fbm(d * 46f, seed + 613f, 2) - 0.5f) * 1.6f;

            // 海岭：ridged noise 抬升，形成海底山脉
            float ridge = 1f - Mathf.Abs(Fbm(d * 14f, seed + 619f, 2) * 2f - 1f);
            rel += Mathf.Pow(Mathf.Clamp01(ridge), 3f) * 8f - 3.2f;
            depth += rel * rw;

            // 海沟：沿一条蜿蜒的等值带刻蚀，越深海越明显（加宽过渡避免垂直崖壁）
            float tr = Mathf.Abs(Fbm(d * 6.5f, seed + 701f, 2) - 0.5f);
            float trench = Mathf.SmoothStep(0f, 1f, 1f - Mathf.Clamp01(tr / 0.075f));
            depth += trench * 70f * SmoothRange(0f, 0.45f, t);

            // 湖泊不按海洋分层：湖心 12m、湖边 1.4m（v2.0）
            depth = Mathf.Min(depth, LakeDepthCap(d));

            // v3.1：近岸深度用幂曲线铺开——参考戴森球：浅滩青绿，开阔海域转深蓝。
            // 100m→8m，200m→24m，300m→44m，400m→76m，500m→96m。
            if (shoreDist >= 0f)
            {
                // Demo6 暂时沿用 Demo4 的浅滩色带（520m），与旧的海洋深度曲线配套。
                // （v5 的 430m 收窄版本保留在 code/demo/script 快照中）
                float byDist = 0.40f + 120f * Mathf.Pow(shoreDist / 520f, 1.7f);
                depth = Mathf.Min(depth, byDist);
            }

            depth = Mathf.Clamp(depth, 0.35f, 180f);
            return waterLevel - depth;
        }
        float hBase = Mathf.Max(0f, (fv - _threshold) * 8f);
        float relief = (Fbm(d * 7.3f, seed + 211f, 2) - 0.5f) * 1.4f
                     + (Fbm(d * 13f, seed + 311f, 2) - 0.5f) * 0.5f;
        relief += Mathf.Max(0f, ValueNoise(d * 40f, seed + 411f) - 0.74f) * 2.0f;

        // v3.0：海岸带缓抬升——内陆平原几乎水平，和水面近乎平行，交线会在几十米内来回抖，
        // 渲染出水线斑驳。在离岸 30m 内抬 1.4m，形成真实滩坡，水线立刻变干净。
        if (shoreDist >= 0f)
            hBase += 1.4f * (1f - Mathf.Exp(-shoreDist / 16f));

        return Mathf.Max(0f, hBase + relief) + MountainHeight(d);
    }

    // ------------------------------------------------------------------ 湖泊 / 山脉 / 树

    /// <summary>v2.0：湖泊深度上限，湖心 12m、湖边 1.4m；不在湖内返回极大值。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>该点允许的最大水深（米）；不在湖内返回 1e9，表示不限制。</returns>
    float LakeDepthCap(Vector3 d)
    {
        for (int k = 0; k < _lakes.Count; k++)
        {
            var lk = _lakes[k];
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, lk.dir), -1f, 1f));
            if (ang >= 1.22f * lk.radiusM / radius) continue;   // 必然在湖外，省掉噪声
            float wobble = 0.78f + 0.44f * Fbm(d * 11f, seed + 907f + k * 31f, 3);
            float rAng = lk.radiusM * wobble / radius;
            if (ang >= rAng) continue;
            float u = Mathf.Clamp01(ang / Mathf.Max(1e-9f, rAng));
            return Mathf.Lerp(7f, 1.0f, u);
        }
        return 1e9f;
    }

    /// <summary>湖泊规格：湖心方向与湖面半径（dir 为本地坐标系单位向量，radiusM 单位为米）。</summary>
    struct LakeSpec { public Vector3 dir; public float radiusM; }

    /// <summary>从高地候选中挑选 2 个湖 + 1 个池的湖心，并保证彼此不重叠。</summary>
    /// <param name="roughThreshold">未挖湖时的粗略水线阈值（无量纲），湖心场值须高于它 0.18 以上。</param>
    /// <returns>湖心列表（最多 3 个，半径依次 235m / 180m / 78m）；纯数据计算，可在后台线程调用。</returns>
    List<LakeSpec> PickLakeCenters(float roughThreshold)
    {
        if (useFourContinentLayout) return PickLakeCentersV5(roughThreshold);
        var result = new List<LakeSpec>();
        float[] radii = { 235f, 180f, 78f };
        int candidates = 1500;
        for (int c = 0; c < candidates && result.Count < radii.Length; c++)
        {
            Vector3 d = FibonacciDir(c, candidates);
            float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
            if (Mathf.Abs(lat) > 62f) continue;
            float fv = BaseField(d);
            if (fv < roughThreshold + 0.18f) continue;
            float rm = radii[result.Count];
            bool ok = true;
            for (int i = 0; i < result.Count; i++)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, result[i].dir), -1f, 1f));
                if (ang * radius < 1.25f * (rm + result[i].radiusM)) { ok = false; break; }
            }
            if (ok) result.Add(new LakeSpec { dir = d, radiusM = rm });
        }
        return result;
    }

    /// <summary>
    /// v5.0：每洲最多 1 个内陆湖，保证四个文明都有本洲淡水与渔业水面。
    /// 湖心必须落在洲内偏高、离岸足够远的位置。
    /// </summary>
    /// <param name="roughThreshold">未挖湖时的粗略水线阈值（无量纲）。</param>
    /// <returns>湖心列表（最多 4 个，半径按洲 120/110/115/100m）；纯数据计算，可在后台线程调用。</returns>
    List<LakeSpec> PickLakeCentersV5(float roughThreshold)
    {
        var result = new List<LakeSpec>();
        // v5.3：6km 版本把湖按半径等比放大，保持与 4km 版本相同的视觉比例。
        float rScale = Mathf.Max(1f, radius / 2000f);
        float[] radii = { 120f * rScale, 110f * rScale, 115f * rScale, 100f * rScale };
        var used = new bool[4];
        int candidates = 6000;
        for (int c = 0; c < candidates && result.Count < 4; c++)
        {
            Vector3 d = FibonacciDir(c, candidates);
            int ci = V5ContinentIndex(d);
            if (used[ci]) continue;
            float angC = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, V5Centers[ci]), -1f, 1f)) * Mathf.Rad2Deg;
            // 只取洲内中段：避开海岸，也避开洲心，防止出现「正中一个圆坑」
            if (angC > V5RadiusDeg[ci] * 0.62f) continue;
            if (angC < V5RadiusDeg[ci] * 0.30f) continue;
            if (BaseField(d) < roughThreshold + 0.15f) continue;
            float rm = radii[ci];
            bool ok = true;
            for (int i = 0; i < result.Count; i++)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, result[i].dir), -1f, 1f));
                if (ang * radius < 1.30f * (rm + result[i].radiusM)) { ok = false; break; }
            }
            if (!ok) continue;
            result.Add(new LakeSpec { dir = d, radiusM = rm });
            used[ci] = true;
        }
        return result;
    }

    /// <summary>挑选山脉位置并生成山脉规格（数量受 mountainCount 限制，彼此至少相距 2400m）。</summary>
    /// <returns>void；会清空并重写 _mountains，纯数据计算，可在后台线程调用。</returns>
    void BuildMountainSpecs()
    {
        _mountains.Clear();
        if (useFourContinentLayout) { BuildMountainSpecsV5(); return; }
        int candidates = 2400;
        for (int c = 0; c < candidates && _mountains.Count < mountainCount; c++)
        {
            Vector3 d = FibonacciDir(c, candidates);
            float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
            if (Mathf.Abs(lat) > 58f) continue;
            if (FinalField(d) < _threshold + 0.12f) continue;
            float h = Mathf.Lerp(mountainHeight.x, mountainHeight.y, TreeHash(d.x, d.y, d.z, 21));
            float br = Mathf.Lerp(mountainBaseRadius.x, mountainBaseRadius.y, TreeHash(d.x, d.y, d.z, 22));
            bool ok = true;
            for (int i = 0; i < _mountains.Count; i++)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, _mountains[i].dir), -1f, 1f));
                if (ang * radius < 2400f) { ok = false; break; }
            }
            if (ok) _mountains.Add(new MountainSpec { dir = d, height = h, baseRadius = br });
        }
    }

    /// <summary>
    /// v5.0：每洲最多 2 条山系，洲内最小间距 800m。四洲布局下若沿用旧版全局 2400m 间距，
    /// 整个星球只能放 4 条山，无法形成「每洲山脉—矿带」。
    /// </summary>
    /// <returns>void；会重写 _mountains，纯数据计算，可在后台线程调用。</returns>
    void BuildMountainSpecsV5()
    {
        var perCont = new int[4];
        int candidates = 6000;
        // v5.3：6km 版本的山高、山体半径与洲内间距按半径等比放大，
        // 保持与 4km 版本相同的相对起伏；4km 时 rScale=1，行为不变。
        float rScale = Mathf.Max(1f, radius / 2000f);
        for (int c = 0; c < candidates && _mountains.Count < mountainCount; c++)
        {
            Vector3 d = FibonacciDir(c, candidates);
            int ci = V5ContinentIndex(d);
            if (perCont[ci] >= 2) continue;
            float angC = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, V5Centers[ci]), -1f, 1f)) * Mathf.Rad2Deg;
            if (angC > V5RadiusDeg[ci] * 0.60f) continue;          // 山系放在洲体内部，不压海岸
            if (FinalField(d) < _threshold + 0.10f) continue;

            // 不把山压在湖面上
            bool onLake = false;
            for (int l = 0; l < _lakes.Count; l++)
            {
                float la = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, _lakes[l].dir), -1f, 1f)) * radius;
                if (la < 1.35f * _lakes[l].radiusM + 80f * rScale) { onLake = true; break; }
            }
            if (onLake) continue;

            bool ok = true;
            for (int i = 0; i < _mountains.Count; i++)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, _mountains[i].dir), -1f, 1f));
                if (ang * radius < 800f * rScale) { ok = false; break; }
            }
            if (!ok) continue;

            float h = Mathf.Lerp(mountainHeight.x, mountainHeight.y, TreeHash(d.x, d.y, d.z, 21)) * rScale;
            float br = Mathf.Lerp(mountainBaseRadius.x, mountainBaseRadius.y, TreeHash(d.x, d.y, d.z, 22)) * rScale;
            _mountains.Add(new MountainSpec { dir = d, height = h, baseRadius = br });
            perCont[ci]++;
        }
    }

    /// <summary>叠加所有山脉对指定方向的抬升量；v3.5 起可在正圆锥与噪声轮廓之间混合。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>山脉抬升高度（米），多个山脉取最大值叠加。</returns>
    float MountainHeight(Vector3 d)
    {
        float best = 0f;
        for (int i = 0; i < _mountains.Count; i++)
        {
            var m = _mountains[i];
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, m.dir), -1f, 1f));
            float dist = ang * radius;
            float edge = Mathf.Max(25f, m.baseRadius * 0.85f);

            // v3.4 及以前：径向对称的正圆锥，俯视必然是正圆（假山感的来源）
            float cone = dist < edge ? m.height * Mathf.Pow(1f - dist / edge, 1.65f) : 0f;
            if (naturalTerrainMix <= 0.0001f)
            {
                best = Mathf.Max(best, cone);
                continue;
            }

            float natural = NaturalMountainHeight(d, dist, m, i, edge);
            best = Mathf.Max(best, Mathf.Lerp(cone, natural, naturalTerrainMix));
        }
        return best;
    }

    /// <summary>把目标波长（米）换算成方向采样频率：k = 2πR / 波长。</summary>
    /// <param name="wavelengthMeters">噪声特征波长（米），必须大于 0。</param>
    /// <returns>用于 <c>Fbm(d * k, ...)</c> 的无量纲频率。</returns>
    float FreqForWavelength(float wavelengthMeters) =>
        Mathf.PI * 2f * radius / Mathf.Max(1f, wavelengthMeters);

    /// <summary>
    /// v3.5：噪声轮廓山体。用两层噪声调制有效半径得到不规则山脚，ridged 噪声生成放射状山脊，
    /// 低频噪声让山体一侧陡一侧缓，外缘留一圈外裙与周围地形咬合。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="dist">该点到山心的测地距离（米）。</param>
    /// <param name="m">山体规格（方向、峰高、基础半径）。</param>
    /// <param name="index">山体序号，用于错开噪声种子。</param>
    /// <param name="edge">正圆锥基准边缘半径（米）。</param>
    /// <returns>抬升高度（米），在外裙外缘严格收敛到 0，保证与原地形连续。</returns>
    float NaturalMountainHeight(Vector3 d, float dist, MountainSpec m, int index, float edge)
    {
        float sd = seed + index * 97f;
        float skirtEdge = edge * 1.55f;                     // 外裙：山脚外再留 55% 半径的缓坡
        if (dist >= skirtEdge * 1.60f) return 0f;           // 超出最大轮廓半径：省掉噪声计算

        // 1) 山脚轮廓：主瓣（约 1.25×基础半径波长）+ 碎边（约 0.5×）调制有效半径，
        //    再沿一条确定性的主轴拉长，让山体有「走向」，不是一团圆斑。
        //    噪声幅度统一乘 MountainNoiseGain（0.4），保留自然感但不破坏卡通画风。
        Vector3 tangent = d - m.dir * Vector3.Dot(d, m.dir);
        float tlen = tangent.magnitude;
        Vector3 axis = Vector3.Cross(m.dir, Vector3.up);
        if (axis.sqrMagnitude < 1e-4f) axis = Vector3.Cross(m.dir, Vector3.right);
        axis.Normalize();
        float along = tlen > 1e-6f ? Vector3.Dot(tangent / tlen, axis) : 0f;

        float lobe = 1f
                   + (Fbm(d * FreqForWavelength(m.baseRadius * 1.25f), sd + 1201f, 2) - 0.5f) * 0.78f * MountainNoiseGain
                   + (Fbm(d * FreqForWavelength(m.baseRadius * 0.50f), sd + 1301f, 2) - 0.5f) * 0.30f * MountainNoiseGain;
        lobe *= 1f + 0.22f * MountainNoiseGain * along;
        lobe = Mathf.Clamp(lobe, 0.80f, 1.20f);
        float outer = skirtEdge * lobe;
        if (dist >= outer) return 0f;

        // 2) 山脊：ridged 噪声产生脊线与次峰，峰顶不再是一个孤立尖点。
        float ridge = 1f - Mathf.Abs(Fbm(d * FreqForWavelength(m.baseRadius * 0.42f), sd + 1401f, 3) * 2f - 1f);
        ridge = Mathf.Pow(Mathf.Clamp01(ridge * 1.15f - 0.10f), 1.4f);

        // 3) 低频振幅调制：山体一侧陡、一侧缓，整体高度也不处处相等。
        float asym = 1f + 0.30f * MountainNoiseGain * (Fbm(d * FreqForWavelength(m.baseRadius * 3.6f), sd + 1501f, 2) - 0.5f);

        // 4) 径向剖面：q=0 峰顶、q=1 外缘；肩部隆起让坡面有转折，不是直上直下的锥面。
        float q = Mathf.Clamp01(dist / Mathf.Max(1e-3f, outer));
        float profile = Mathf.Pow(1f - q, 2.0f);
        profile *= 1f + 0.35f * Mathf.Pow(Mathf.Clamp01(1f - q * 2.4f), 2f);

        return m.height * profile * asym * (0.96f + 0.24f * MountainNoiseGain * (ridge - 0.5f));
    }

    // ================================================================ v6.0 森林分布（数字孪生数据层）
    // 气候带（纬度）× 干旱度 × 海拔 × 离岸 × 域扭曲噪声 = 成林势；
    // 由成林势长出「主森林斑块（心密缘疏）→ 卫星小树林 → 平原树丛 → 河畔柳林 → 荒漠疏林」。
    // 北极修复：66° 以上成林势直接归零，56~66° 只留稀疏泰加，极冠不再整片森林。

    /// <summary>气候带对成林的适宜度（按纬度绝对值，度）：极冠 0、泰加稀疏、温带最高、低纬略降。</summary>
    /// <param name="latAbs">纬度绝对值（度），0~90。</param>
    /// <returns>0~1 的成林气候适宜度；0 表示该纬度不允许长树。</returns>
    static float ClimateForestFactor(float latAbs)
    {
        // v6.3：北界收到 58°——极冠边缘（冰雪区）不允许有任何森林与树
        if (latAbs >= 58f) return 0f;
        if (latAbs >= 50f) return Mathf.Lerp(0f, 0.74f, Mathf.InverseLerp(58f, 50f, latAbs));
        if (latAbs >= 34f) return Mathf.Lerp(0.74f, 1f, Mathf.InverseLerp(50f, 34f, latAbs));
        if (latAbs >= 18f) return Mathf.Lerp(1f, 0.84f, Mathf.InverseLerp(34f, 18f, latAbs));
        return Mathf.Lerp(0.84f, 0.64f, Mathf.InverseLerp(18f, 0f, latAbs));
    }

    /// <summary>气候带对肥沃度的影响（按纬度绝对值，度）：极冠冻土贫瘠、温带冲积平原最肥。</summary>
    /// <param name="latAbs">纬度绝对值（度），0~90。</param>
    /// <returns>0.12~1 的肥沃度乘子。</returns>
    static float ClimateFertilityFactor(float latAbs)
    {
        if (latAbs >= 70f) return 0.12f;
        if (latAbs >= 58f) return Mathf.Lerp(0.12f, 0.58f, Mathf.InverseLerp(70f, 58f, latAbs));
        if (latAbs >= 42f) return Mathf.Lerp(0.58f, 1f, Mathf.InverseLerp(58f, 42f, latAbs));
        if (latAbs >= 22f) return Mathf.Lerp(1f, 0.92f, Mathf.InverseLerp(42f, 22f, latAbs));
        return Mathf.Lerp(0.92f, 0.80f, Mathf.InverseLerp(22f, 0f, latAbs));
    }

    /// <summary>
    /// 对候选下标做确定性洗牌。
    /// 斐波那契球面点是从北极开始编号的，若按编号顺序取，配额总是先被北半球吃光（实测整片森林全挤在北极洲）。
    /// </summary>
    /// <param name="idx">候选下标列表，原地洗牌。</param>
    /// <param name="salt">小整数盐，不同撒树阶段用不同值。</param>
    static void ShuffleCandidates(List<int> idx, int salt)
    {
        for (int i = idx.Count - 1; i > 0; i--)
        {
            int j = Mathf.Clamp((int)(TreeHash(i * 0.371f, salt * 0.113f, 0.5f, salt) * (i + 1)), 0, i);
            int t = idx[i]; idx[i] = idx[j]; idx[j] = t;
        }
    }

    /// <summary>取纬度绝对值（度）；撒树、资源层、近景取景共用。</summary>
    /// <param name="d">球面单位方向（本地坐标）。</param>
    /// <returns>0~90 的纬度绝对值。</returns>
    static float LatAbsDeg(Vector3 d) =>
        Mathf.Abs(Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f))) * Mathf.Rad2Deg;

    /// <summary>
    /// 撒树 / 建树专用哈希：salt 用小整数（0~999）。
    /// 不能直接复用 Hash01(..., seed + N)：seed ≈ 2×10⁷ 时 sd×19.19 ≈ 4×10⁸，
    /// float32 在该量级的最小间隔约 32，会把 x/y/z 的有效位全部吃掉，随机数退化成常数。
    /// </summary>
    /// <param name="x">哈希输入 X（一般取方向分量或序号）。</param>
    /// <param name="y">哈希输入 Y。</param>
    /// <param name="z">哈希输入 Z。</param>
    /// <param name="salt">小整数盐（0~999），同一处不同用途取不同值。</param>
    /// <returns>0~1 的伪随机值；纯函数，可在后台线程调用。</returns>
    static float TreeHash(float x, float y, float z, int salt)
    {
        float n = Mathf.Sin(x * 12.9898f + y * 78.233f + z * 37.719f + salt * 0.618034f) * 43758.5453f;
        return n - Mathf.Floor(n);
    }

    /// <summary>四洲成林乘子（由 V5ForestMul 收到的 0.6~1.5 压到 0.85~1.2，避免整洲爆林或全秃）。</summary>
    /// <param name="d">球面单位方向（本地坐标）。</param>
    /// <returns>0.85~1.2 的成林乘子。</returns>
    float ForestContinentMul(Vector3 d)
    {
        if (!useFourContinentLayout) return 1f;
        float raw = V5ForestMul[V5ContinentIndex(d)];
        return Mathf.Lerp(0.85f, 1.2f, Mathf.InverseLerp(0.55f, 1.55f, raw));
    }

    // ============ 森林数据层（v6.1）：群落 → 斑块 → 成林势 → 撒树 / 资源层 UI ============
    // 数字孪生口径：先有数据层（群落/斑块/成林势），再由数据层生成 UI（树木网格、森林资源图）。
    // 一片森林 = 1 个群落 = 2~3 个树种；群落密度是生态属性，预算不足时收缩斑块半径而不是压密度。

    /// <summary>
    /// 森林群落：构成与密度按真实林分折算——
    /// 油松天然林常与蒙古栎、白桦混交（华北山地实测约 2450 株/hm²，即 0.245 株/m²；
    /// 本作树冠 6~9m，取 0.011 株/m² ≈ 冠层刚好闭合）；
    /// 蒙古栎阔叶林以蒙古栎为建群种、混桦与槭；亚高山为云杉暗针叶林；
    /// 河谷为柳+杨；荒漠河岸为胡杨+金合欢（沿湖/干河床，极稀疏）。
    /// </summary>
    struct ForestCommunity
    {
        /// <summary>群落名（日志与文档用）。</summary>
        public string name;
        /// <summary>构成群落的树种（2~3 种）。</summary>
        public TreeSpeciesId[] species;
        /// <summary>各树种占比（与 species 对齐，和为 1）。</summary>
        public float[] weights;
        /// <summary>林分密度（株/m²）。</summary>
        public float density;
        /// <summary>适宜纬度带（绝对纬度，度）。</summary>
        public float latMin, latMax;
        /// <summary>干旱度上限，相对荒漠阈值 _aridCut 的偏移（负 = 要比荒漠线更湿）。</summary>
        public float aridMax;
        /// <summary>适宜海拔上限（米）。</summary>
        public float elevMax;
        /// <summary>离水距离范围（米）；河谷/河岸林必须贴水。</summary>
        public float shoreMin, shoreMax;
        /// <summary>是否荒漠群落（要求干旱度 ≥ _aridCut）。</summary>
        public bool desert;
        /// <summary>斑块自然半径范围（米，6km 定标）。</summary>
        public float radiusMin, radiusMax;
    }

    /// <summary>六个群落：构成/密度见 docs/代码设计/21-森林与树种分布v5.1.md 的群落表。</summary>
    static readonly ForestCommunity[] ForestCommunities =
    {
        new ForestCommunity
        {
            name = "云杉暗针叶林",
            species = new[] { TreeSpeciesId.Spruce, TreeSpeciesId.Birch, TreeSpeciesId.PineOil },
            weights = new[] { 0.65f, 0.25f, 0.10f },
            density = 0.0070f, latMin = 40f, latMax = 56f, aridMax = -0.16f, elevMax = 26f,
            shoreMin = 240f, shoreMax = 9999f, desert = false, radiusMin = 190f, radiusMax = 280f,
        },
        new ForestCommunity
        {
            name = "油松针阔混交林",
            species = new[] { TreeSpeciesId.PineOil, TreeSpeciesId.Oak, TreeSpeciesId.Birch },
            weights = new[] { 0.50f, 0.30f, 0.20f },
            density = 0.0060f, latMin = 30f, latMax = 55f, aridMax = -0.12f, elevMax = 24f,
            shoreMin = 240f, shoreMax = 9999f, desert = false, radiusMin = 180f, radiusMax = 260f,
        },
        new ForestCommunity
        {
            name = "蒙古栎阔叶林",
            species = new[] { TreeSpeciesId.Oak, TreeSpeciesId.Maple, TreeSpeciesId.Ginkgo },
            weights = new[] { 0.55f, 0.30f, 0.15f },
            density = 0.0045f, latMin = 20f, latMax = 46f, aridMax = -0.08f, elevMax = 20f,
            shoreMin = 240f, shoreMax = 9999f, desert = false, radiusMin = 170f, radiusMax = 250f,
        },
        new ForestCommunity
        {
            name = "杨桦次生林",
            species = new[] { TreeSpeciesId.Birch, TreeSpeciesId.Poplar },
            weights = new[] { 0.50f, 0.50f },
            density = 0.0050f, latMin = 24f, latMax = 52f, aridMax = -0.10f, elevMax = 22f,
            shoreMin = 240f, shoreMax = 9999f, desert = false, radiusMin = 170f, radiusMax = 250f,
        },
        new ForestCommunity
        {
            name = "河谷柳杨林",
            species = new[] { TreeSpeciesId.Willow, TreeSpeciesId.Poplar },
            weights = new[] { 0.65f, 0.35f },
            density = 0.0028f, latMin = 14f, latMax = 50f, aridMax = -0.04f, elevMax = 12f,
            shoreMin = 6f, shoreMax = 46f, desert = false, radiusMin = 110f, radiusMax = 180f,
        },
        new ForestCommunity
        {
            name = "荒漠河岸林",
            species = new[] { TreeSpeciesId.EuphratesPoplar, TreeSpeciesId.Acacia },
            weights = new[] { 0.75f, 0.25f },
            density = 0.0012f, latMin = 0f, latMax = 55f, aridMax = 0.06f, elevMax = 18f,
            shoreMin = 6f, shoreMax = 420f, desert = true, radiusMin = 180f, radiusMax = 280f,
        },
    };

    /// <summary>森林形态：斑 = 近圆斑块；带 = 椭圆长条（森林带 / 河岸带）；海 = 大面积连续林区（林海）。</summary>
    enum ForestShape : byte { Patch = 0, Belt = 1, Sea = 2 }

    /// <summary>森林站点（数据层）：三种形态共用；带用 axis/lengthM 描述椭圆。</summary>
    struct ForestPatch
    {
        /// <summary>中心方向（本地坐标系单位向量）。</summary>
        public Vector3 dir;
        /// <summary>斑/海：半径（米）；带：短半轴（带宽的一半）。</summary>
        public float radiusM;
        /// <summary>所属群落下标（ForestCommunities）。</summary>
        public int community;
        /// <summary>气候适宜度，决定心部成林势峰值。</summary>
        public float strength;
        /// <summary>本片撒树预算（株）。面积目标优先：超支只压树量，半径不收缩。</summary>
        public int quota;
        /// <summary>形态。</summary>
        public ForestShape shape;
        /// <summary>带：长轴方向（本地切向单位向量）；斑/海不用。</summary>
        public Vector3 axis;
        /// <summary>带：长半轴（米）；斑/海不用。</summary>
        public float lengthM;
    }

    /// <summary>林外零散树簇（数据层）：3~9 棵同种树；成林势里给 0.55 权重，资源图能看到「几簇小树」。</summary>
    struct GroveSite
    {
        public Vector3 dir;
        public float radiusM;
        public int community;
    }

    /// <summary>本次生成的森林斑块（数据层）；由 PickForestSites 写入，成林势与撒树读取。</summary>
    readonly List<ForestPatch> _forestSites = new List<ForestPatch>(32);
    /// <summary>本次生成的林外树簇（数据层）；由 PickScatteredGroves 写入，成林势与撒树读取。</summary>
    readonly List<GroveSite> _groveSites = new List<GroveSite>(240);

    /// <summary>纬度/海拔带内打分：带内 1，向带外 soft 度线性衰减到 0。</summary>
    static float BandScore(float v, float lo, float hi, float soft)
    {
        if (v >= lo && v <= hi) return 1f;
        float d = v < lo ? lo - v : v - hi;
        return Mathf.Clamp01(1f - d / soft);
    }

    /// <summary>按群落权重挑一个树种（一片林内部按权重混交，但相邻树成组，见 FillForestPatch 的“树种团”）。</summary>
    /// <param name="comIdx">群落下标。</param>
    /// <param name="u01">0~1 随机数。</param>
    /// <returns>树种。</returns>
    static TreeSpeciesId PickCommunitySpecies(int comIdx, float u01)
    {
        var com = ForestCommunities[comIdx];
        float u = Mathf.Clamp01(u01);
        for (int i = 0; i < com.species.Length; i++)
        {
            u -= com.weights[i];
            if (u <= 0f) return com.species[i];
        }
        return com.species[com.species.Length - 1];
    }

    /// <summary>
    /// 数据层第一步：按形态选址。每大陆 = 1 片林海（内陆大面积连续林区）+ 1 条内陆杨桦带
    /// + 1 条河岸柳杨带（只走窄水/河，绝不贴海）+ 若干斑块（forestClusterCount-3 片）。
    /// 依据：海岸带受盐雾与强风限制只发育矮树灌丛（maritime forest 矮化），成片森林都在内陆；
    /// 文明6 标准图森林占陆地 18% 且强群聚，Valheim 黑森林是大环带连续林区——本项目森林是
    /// 玩家初期核心物资，按 30% 陆地覆盖设计，形态用「林海 + 森林带 + 斑块」混合，不做一堆圆斑。
    /// </summary>
    /// <returns>void；写入 _forestSites（含每片 quota；半径不收缩——面积目标优先于树量）。</returns>
    void PickForestSites()
    {
        _forestSites.Clear();
        const int candidates = 24000;
        var dirs = new Vector3[candidates];
        var score = new float[candidates];
        var community = new int[candidates];
        var continent = new int[candidates];
        var narrowWater = new bool[candidates];   // 贴水候选处是否窄水（河）——河岸带只走河

        System.Threading.Tasks.Parallel.For(0, candidates, c =>
        {
            dirs[c] = FibonacciDir(c, candidates);
            community[c] = -1;
            continent[c] = useFourContinentLayout ? V5ContinentIndex(dirs[c]) : 0;
            if (!TrySampleVertex(dirs[c], out float elev, out float arid, out float shore, out _)) return;

            float lat = LatAbsDeg(dirs[c]);
            for (int k = 0; k < ForestCommunities.Length; k++)
            {
                var com = ForestCommunities[k];
                float latScore = BandScore(lat, com.latMin + 2f, com.latMax - 2f, 8f);
                if (latScore <= 0.01f) continue;
                // 干旱判定带半干旱放宽（+0.08、分数×0.62）：干旱洲（如 D 洲）也能出林海，
                // 真实世界蒙古栎/辽东栎林可延伸进半干旱区；放宽的站点 strength 随 score 自动打折
                bool normalFit = com.desert ? arid >= _aridCut - 0.005f : arid <= _aridCut + com.aridMax;
                bool semiFit = com.desert ? arid >= _aridCut - 0.005f : arid <= _aridCut + com.aridMax + 0.14f;
                if (!semiFit) continue;
                if (elev > com.elevMax) continue;
                if (shore < com.shoreMin || shore > com.shoreMax) continue;

                float s = latScore * Mathf.Lerp(0.62f, 1f, TreeHash(dirs[c].x, dirs[c].y, dirs[c].z, 900 + k));
                if (!normalFit) s *= 0.55f;
                if (s > score[c]) { score[c] = s; community[c] = k; }
            }
            // 贴水点判断是河还是海：12 个方位 280m 处 ≥5 个是水 = 开阔水（海/湖）
            if (community[c] >= 0 && shore < 90f && !OpenWaterNearby(dirs[c], 280f))
                narrowWater[c] = true;
        });

        var order = new List<int>(candidates / 4);
        for (int c = 0; c < candidates; c++) if (community[c] >= 0) order.Add(c);
        order.Sort((a2, b2) => score[b2].CompareTo(score[a2]));

        float rScale = Mathf.Clamp(radius / 3000f, 0.5f, 1.6f);

        // 每洲陆地面积 → 等效半径：站点尺寸与数量按洲自适应（大洲大站点，小洲小站点），
        // 否则同一套参数下小洲被糊满（C 洲 42%）而荒漠洲几乎无林（D 洲 7%）
        var contLandCnt = new int[4];
        for (int i = 0; i < Directions.Length; i++)
        {
            if (Wet[i]) continue;
            int ci = useFourContinentLayout ? V5ContinentIndex(Directions[i]) : 0;
            if (ci >= 0 && ci < 4) contLandCnt[ci]++;
        }
        var eqR = new float[4];
        for (int k = 0; k < 4; k++) eqR[k] = Mathf.Sqrt(contLandCnt[k] * 145f / Mathf.PI);
        Debug.Log($"[Forest] 洲等效半径 A={eqR[0]:F0} B={eqR[1]:F0} C={eqR[2]:F0} D={eqR[3]:F0} m");

        float ShoreOf(Vector3 d)
        {
            int vi = FindNearestVertex(d);
            return vi >= 0 && _shoreDist != null && vi < _shoreDist.Length ? _shoreDist[vi] : 9999f;
        }
        var pickedDirsAll = new List<Vector3>(24);
        bool FarFromCheck(int c, List<int> picked, Vector3[] allDirs)
        {
            // ripPicked 存的是数量占位；这里用 pickedDirsAll 里最近的河岸带方向做排除
            foreach (Vector3 p2 in pickedDirsAll)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(allDirs[c], p2), -1f, 1f)) * radius;
                if (ang < 700f * rScale) return true;
            }
            return false;
        }
        bool FarFrom(Vector3 d, float gap)
        {
            foreach (Vector3 p2 in pickedDirsAll)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, p2), -1f, 1f)) * radius;
                if (ang < gap) return false;
            }
            return true;
        }

        var usedSeaCom = new List<int>();   // 林海群落洲间去重：避免四洲全是同一种林海
        for (int continentId = 0; continentId < 4; continentId++)
        {
            // —— 1) 林海 ×1 大（R1150–1350）+ ×2 中（R550–750）：内陆（离海 ≥280m）低地 ——
            // 大海是「聚集在一起的大森林」，中海补覆盖并把森林铺到大陆另一侧
            int seaGot = 0;
            foreach (int c in order)
            {
                if (seaGot >= 3) break;
                if (continent[c] != continentId || community[c] < 0) continue;
                if (seaGot == 0 && usedSeaCom.Contains(community[c])) continue;
                if (ShoreOf(dirs[c]) < 280f * rScale) continue;
                if (!FarFrom(dirs[c], (seaGot == 0 ? 600f : 1400f) * rScale)) continue;
                float rr = seaGot == 0
                    ? Mathf.Clamp(eqR[continentId] * 0.50f, 750f, 1350f)
                    : Mathf.Clamp(eqR[continentId] * 0.27f, 380f, 750f);
                rr *= Mathf.Lerp(0.92f, 1.08f, TreeHash(dirs[c].x, dirs[c].y, dirs[c].z, 930 + seaGot)) * rScale;
                _forestSites.Add(new ForestPatch
                {
                    dir = dirs[c], radiusM = rr, community = community[c],
                    strength = Mathf.Lerp(0.88f, 1f, score[c]) * (seaGot == 0 ? 1f : 0.85f),
                    quota = 0, shape = ForestShape.Sea,
                });
                if (seaGot == 0) usedSeaCom.Add(community[c]);
                pickedDirsAll.Add(dirs[c]);
                seaGot++;
            }

            // —— 2) 内陆杨桦带 ×2：椭圆长条（800~1250m × 140~210m），离海 ≥ 240m ——
            int beltsGot = 0;
            foreach (int c in order)
            {
                if (beltsGot >= 2) break;
                if (continent[c] != continentId || (community[c] != 3 && community[c] != 0)) continue;
                if (ShoreOf(dirs[c]) < 240f * rScale) continue;
                float shrink = beltsGot == 0 ? 1f : 0.72f;
                float len = Mathf.Lerp(800f, 1250f, TreeHash(dirs[c].y, dirs[c].z, dirs[c].x, 931)) * rScale * shrink;
                float wid = Mathf.Lerp(140f, 210f, TreeHash(dirs[c].z, dirs[c].x, dirs[c].y, 932)) * rScale * shrink;
                if (!FarFrom(dirs[c], len * 0.55f + 220f)) continue;
                _forestSites.Add(MakeBeltSite(dirs[c], community[c], len, wid,
                    Mathf.Lerp(0.72f, 0.92f, score[c]) * (beltsGot == 0 ? 1f : 0.9f)));
                pickedDirsAll.Add(dirs[c]);
                beltsGot++;
            }

            // —— 3) 河岸带 ×2：贴水（≤90m）且窄水（河）；群落含河谷柳杨林(4)与荒漠河岸林(5) ——
            // 荒漠洲（D）的森林主体就是沿河的胡杨绿洲廊道，所以每洲都给两条河岸带
            var ripPicked = new List<int>();
            for (int ripIdx = 0; ripIdx < 2; ripIdx++)
            {
                int ripCom = -1;
                Vector3 ripDir = Vector3.zero;
                float ripBest = -1f;
                foreach (int c in order)
                {
                    if (continent[c] != continentId || (community[c] != 4 && community[c] != 5)) continue;
                    if (ripPicked.Contains(c)) continue;
                    if (FarFromCheck(c, ripPicked, dirs)) continue;
                    if (ShoreOf(dirs[c]) > 90f * rScale) continue;
                    float sc2 = score[c] + (narrowWater[c] ? 1f : 0f) + (ripIdx == 0 ? 0.5f : 0f);
                    if (sc2 > ripBest) { ripBest = sc2; ripDir = dirs[c]; ripCom = community[c]; }
                }
                if (ripCom < 0) break;
                float shrink2 = ripIdx == 0 ? 1f : 0.72f;
                float len = Mathf.Lerp(550f, 900f, TreeHash(ripDir.y, ripDir.z, ripDir.x, 933)) * rScale * shrink2;
                float wid = Mathf.Lerp(110f, 150f, TreeHash(ripDir.z, ripDir.x, ripDir.y, 934)) * rScale * shrink2;
                float fit = ripBest > 1f ? ripBest - 1f : ripBest;
                if (ripBest > 2f) fit = ripBest - 2f;
                _forestSites.Add(MakeBeltSite(ripDir, ripCom, len, wid, Mathf.Lerp(0.70f, 0.90f, Mathf.Clamp01(fit))));
                pickedDirsAll.Add(ripDir);
                ripPicked.Add(-1);   // 占位；FarFromCheck 内部按方向距离排除
            }

            // —— 4) 碎斑 ×8~16：R60–140 的小片零碎林斑，强啃边自然形状；含荒漠群落小丛（稀树草原感） ——
            int brambleWant = Mathf.Clamp(Mathf.RoundToInt(eqR[continentId] / 110f), 8, 16);
            int brambleGot = 0;
            foreach (int c in order)
            {
                if (brambleGot >= brambleWant) break;
                if (continent[c] != continentId || community[c] < 0) continue;
                if (ShoreOf(dirs[c]) < 240f * rScale) continue;
                float rr = Mathf.Lerp(60f, 140f,
                    TreeHash(dirs[c].x, dirs[c].y, dirs[c].z, 950 + continentId)) * rScale;
                if (!FarFrom(dirs[c], rr + 260f * rScale)) continue;
                _forestSites.Add(new ForestPatch
                {
                    dir = dirs[c], radiusM = rr, community = community[c],
                    strength = Mathf.Lerp(0.50f, 0.68f, score[c]),
                    quota = 0, shape = ForestShape.Patch,
                });
                pickedDirsAll.Add(dirs[c]);
                brambleGot++;
            }

            // —— 5) 斑块：数量与半径随洲尺寸，间距 500m 全洲分散，离海 ≥ 240m ——
            int patchWant = Mathf.Clamp(Mathf.RoundToInt(eqR[continentId] / 260f), 4, 8);
            int patchGot = 0;
            foreach (int c in order)
            {
                if (patchGot >= patchWant) break;
                if (continent[c] != continentId || community[c] < 0) continue;
                if (ShoreOf(dirs[c]) < 240f * rScale) continue;
                float rr = Mathf.Clamp(eqR[continentId] * 0.10f, 180f, 300f)
                         * Mathf.Lerp(0.90f, 1.10f, TreeHash(dirs[c].x, dirs[c].y, dirs[c].z, 910 + community[c])) * rScale;
                if (!FarFrom(dirs[c], 500f * rScale)) continue;   // 大间距强制全洲分散
                _forestSites.Add(new ForestPatch
                {
                    dir = dirs[c], radiusM = rr, community = community[c],
                    strength = Mathf.Lerp(0.62f, 1f, score[c]),
                    quota = 0, shape = ForestShape.Patch,
                });
                pickedDirsAll.Add(dirs[c]);
                patchGot++;
            }
        }

        // 预算：主林 62%。面积全部保留（半径不收缩——30% 陆地覆盖优先），
        // 树量按「面积 × 形态密度」分配，超支时压低树密度（林地深绿底色与资源层面积不变）。
        int mainQuota = Mathf.RoundToInt(treeCount * 0.62f);
        float wsum = 0f;
        var natural = new float[_forestSites.Count];
        for (int i = 0; i < _forestSites.Count; i++)
        {
            var site = _forestSites[i];
            float area = site.shape == ForestShape.Belt
                ? Mathf.PI * site.lengthM * site.radiusM
                : Mathf.PI * site.radiusM * site.radiusM * 0.9f;   // 海/斑按啃边后的有效面积
            float dens = site.shape == ForestShape.Sea ? 0.00095f
                       : site.shape == ForestShape.Belt && site.community == 4 ? 0.0028f
                       : site.shape == ForestShape.Belt ? 0.0022f
                       : ForestCommunities[site.community].density * 0.75f;
            natural[i] = area * dens * Mathf.Lerp(0.85f, 1f, site.strength);
            wsum += natural[i];
        }
        if (wsum > 0.001f)
        {
            for (int i = 0; i < _forestSites.Count; i++)
            {
                var site = _forestSites[i];
                int cap = site.radiusM >= 1000f ? 3000
                        : site.shape == ForestShape.Sea ? 1200
                        : site.shape == ForestShape.Belt ? 900
                        : site.radiusM < 150f ? 90 : 700;
                int floor = site.shape == ForestShape.Belt ? (site.community == 4 ? 200 : 240)
                          : site.radiusM < 150f ? 36 : 60;
                site.quota = Mathf.Clamp(Mathf.RoundToInt(mainQuota * natural[i] / wsum), floor, cap);
                _forestSites[i] = site;
            }
        }

        var log = new System.Text.StringBuilder("[Forest] 选址 ");
        foreach (var s in _forestSites)
            log.Append(ForestCommunities[s.community].name)
               .Append(s.shape == ForestShape.Sea ? "[海]" : s.shape == ForestShape.Belt ? "[带]" : "[斑]")
               .Append(Mathf.RoundToInt(s.shape == ForestShape.Belt ? s.lengthM * 2f : s.radiusM))
               .Append("m×").Append(s.quota).Append("株  ");
        Debug.Log(log.ToString());
    }

    /// <summary>造一个带状森林站点：长轴随机取向（本地切平面），radiusM 存短半轴、lengthM 存长半轴。</summary>
    ForestPatch MakeBeltSite(Vector3 dir, int community, float lengthM, float widthM, float strength)
    {
        Vector3 t1 = Vector3.Cross(dir, Mathf.Abs(dir.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(dir, t1).normalized;
        float az = TreeHash(dir.x, dir.y, dir.z, 940) * Mathf.PI * 2f;
        return new ForestPatch
        {
            dir = dir, radiusM = widthM * 0.5f, community = community,
            strength = strength, quota = 0, shape = ForestShape.Belt,
            axis = (t1 * Mathf.Cos(az) + t2 * Mathf.Sin(az)).normalized,
            lengthM = lengthM * 0.5f,
        };
    }

    /// <summary>
    /// 指定方向周边 meters 处是否开阔水（海/湖）：12 个方位探水，≥5 个是水算开阔。
    /// 区分河（窄水）与海——河岸带只允许走河，避免「河岸林」跑到海滩上（盐雾带不发育高林）。
    /// </summary>
    bool OpenWaterNearby(Vector3 d, float meters)
    {
        float ang = meters / Mathf.Max(1f, radius);
        Vector3 t1 = Vector3.Cross(d, Mathf.Abs(d.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(d, t1).normalized;
        int wet = 0;
        for (int k = 0; k < 12; k++)
        {
            float a = k / 12f * Mathf.PI * 2f;
            Vector3 p = (d + (t1 * Mathf.Cos(a) + t2 * Mathf.Sin(a)) * ang).normalized;
            int vi = FindNearestVertex(p);
            if (vi >= 0 && Wet != null && vi < Wet.Length && Wet[vi]) wet++;
        }
        return wet >= 5;
    }

    /// <summary>
    /// 数据层第二步：挑林外零散树簇。没有森林的地方也要有「几簇小树零零散散」；
    /// 簇与森林斑块保持距离（≥ 斑块半径 × 1.25），彼此 ≥ 90m，最多 140 簇。
    /// </summary>
    /// <returns>void；写入 _groveSites。</returns>
    void PickScatteredGroves()
    {
        _groveSites.Clear();
        const int candidates = 16000;
        var dirs = new Vector3[candidates];
        var community = new int[candidates];

        System.Threading.Tasks.Parallel.For(0, candidates, c =>
        {
            dirs[c] = FibonacciDir(c, candidates);
            community[c] = -1;
            if (!TrySampleVertex(dirs[c], out float elev, out float arid, out float shore, out _)) return;
            float lat = LatAbsDeg(dirs[c]);

            for (int k = 0; k < ForestCommunities.Length; k++)
            {
                var com = ForestCommunities[k];
                float latScore = BandScore(lat, com.latMin, com.latMax, 10f);
                if (latScore <= 0.05f) continue;
                if (com.desert ? arid < _aridCut + 0.005f : arid > _aridCut + com.aridMax) continue;
                if (elev > com.elevMax + 2f) continue;
                // 树簇不挑“必须贴水”的河谷林，避免簇贴着湖岸和主林抢地；
                // 簇只要求离水 35m（盐雾带草地上也允许零散小树），不吃群落 shoreMin（那是成片林的内陆要求）
                if (com.shoreMax < 999f) continue;
                if (shore < 35f) continue;
                community[c] = k;
                break;
            }
        });

        var order = new List<int>(candidates / 4);
        for (int c = 0; c < candidates; c++)
        {
            if (community[c] < 0) continue;
            bool nearSite = false;
            foreach (var s in _forestSites)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(dirs[c], s.dir), -1f, 1f)) * radius;
                float excl = s.shape == ForestShape.Belt ? s.lengthM + s.radiusM + 60f : s.radiusM + 60f;
                if (ang < excl) { nearSite = true; break; }
            }
            if (!nearSite) order.Add(c);
        }
        ShuffleCandidates(order, 907);

        foreach (int c in order)
        {
            if (_groveSites.Count >= 240) break;
            Vector3 d = dirs[c];
            bool farEnough = true;
            foreach (var g in _groveSites)
            {
                float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, g.dir), -1f, 1f)) * radius;
                if (ang < 90f) { farEnough = false; break; }
            }
            if (!farEnough) continue;
            float rr = Mathf.Lerp(14f, 30f, TreeHash(d.x, d.y, d.z, 920));
            _groveSites.Add(new GroveSite { dir = d, radiusM = rr, community = community[c] });
        }
        Debug.Log($"[Forest] 林外树簇 {_groveSites.Count} 簇");
    }

    /// <summary>
    /// 数据层输出：逐顶点成林势 = max(各斑块贡献, 各树簇贡献 × 0.55)。
    /// 斑块内部 (1-u)^1.2 自然形成“心密缘疏”，边界被低频噪声啃成犬牙交错；
    /// 树簇给弱权重，让森林资源图上也能看到林外的零散小树。
    /// </summary>
    /// <returns>void；写入 _forestField，长度与 Directions 一致。</returns>
    void ComputeForestField()
    {
        int n = Directions.Length;
        _forestField = new float[n];
        int siteCount = _forestSites.Count;
        int groveCount = _groveSites.Count;
        var siteDirs = new Vector3[siteCount];
        var siteR = new float[siteCount];
        var siteS = new float[siteCount];
        var siteShape = new byte[siteCount];
        var siteAxis = new Vector3[siteCount];
        var siteAxis2 = new Vector3[siteCount];
        var siteLen = new float[siteCount];
        var siteExp = new float[siteCount];   // 场剖面指数：海平顶（0.85）、带 1.0、斑心密（1.1）
        for (int s = 0; s < siteCount; s++)
        {
            siteDirs[s] = _forestSites[s].dir;
            siteR[s] = _forestSites[s].radiusM;
            siteS[s] = _forestSites[s].strength;
            siteShape[s] = (byte)_forestSites[s].shape;
            siteAxis[s] = _forestSites[s].axis;
            siteAxis2[s] = Vector3.Cross(_forestSites[s].dir, _forestSites[s].axis).normalized;
            siteLen[s] = _forestSites[s].lengthM;
            siteExp[s] = _forestSites[s].shape == ForestShape.Sea ? 0.78f
                       : _forestSites[s].shape == ForestShape.Belt ? 1.0f : 1.1f;
        }
        var groveDirs = new Vector3[groveCount];
        var groveR = new float[groveCount];
        for (int g = 0; g < groveCount; g++)
        {
            groveDirs[g] = _groveSites[g].dir;
            groveR[g] = _groveSites[g].radiusM;
        }

        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            if (Wet[i]) { _forestField[i] = 0f; return; }
            Vector3 d = Directions[i];
            float f = 0f;
            // 边界啃蚀噪声每顶点只算一次（65 万顶点 × 20 站点逐次算 Fbm 会拖慢重建）
            float edgeN = (Fbm(d * 26f, 811, 3) - 0.5f) * 2f;
            for (int s = 0; s < siteCount; s++)
            {
                float cosA = Vector3.Dot(d, siteDirs[s]);
                if (cosA < 0.35f) continue;
                if (siteShape[s] == (byte)ForestShape.Belt)
                {
                    float roughM = Mathf.Acos(cosA) * radius;
                    if (roughM > siteLen[s] + siteR[s] * 1.45f) continue;
                    // 带 = 椭圆场：切平面局部坐标 (x/半长)² + (y/半宽)²，边缘同样被噪声啃。
                    // rel 的模长是 sinA（单位球面，≤1），必须先乘 radius 换算成米再除物理半长——
                    // 否则 u≈sinA/568≈0，整条带会把整个半球都染成高场值（实测 91.6% 陆地 >0.7 的元凶）。
                    Vector3 rel = (d - siteDirs[s] * cosA) * radius;
                    float x = Vector3.Dot(rel, siteAxis[s]) / Mathf.Max(1f, siteLen[s]);
                    float y = Vector3.Dot(rel, siteAxis2[s]) / Mathf.Max(1f, siteR[s]);
                    float wob = 1f + 0.30f * edgeN;
                    float u = Mathf.Sqrt(x * x + y * y) / Mathf.Max(0.55f, wob);
                    if (u >= 1f) continue;
                    float v = Mathf.Pow(1f - u, siteExp[s]) * siteS[s];
                    if (v > f) f = v;
                }
                else
                {
                    float angM = Mathf.Acos(cosA) * radius;
                    if (angM > siteR[s] * 1.55f) continue;
                    // 林海 ±40% 像一大片不规则林海；小斑（碎斑）±50% 啃成零碎自然形状
                    float wobAmp = siteShape[s] == (byte)ForestShape.Sea ? 0.40f
                                 : siteR[s] < 150f ? 0.50f : 0.30f;
                    float wob = 1f + wobAmp * edgeN;
                    float u = angM / (siteR[s] * Mathf.Max(0.55f, wob));
                    if (u >= 1f) continue;
                    float v = Mathf.Pow(1f - u, siteExp[s]) * siteS[s];
                    if (v > f) f = v;
                }
            }
            for (int g = 0; g < groveCount; g++)
            {
                float cosA = Vector3.Dot(d, groveDirs[g]);
                if (cosA < 0.9f) continue;
                float angM = Mathf.Acos(cosA) * radius;
                if (angM > groveR[g] * 1.2f) continue;
                float u = angM / groveR[g];
                if (u >= 1f) continue;
                float v = Mathf.Pow(1f - u, 1.1f) * 0.62f;
                if (v > f) f = v;
            }
            // v6.3：纬度截断与撒树同源（ClimateForestFactor）——极冠冰雪区场值归零
            f *= ClimateForestFactor(LatAbsDeg(d));
            _forestField[i] = Mathf.Clamp01(f);
        });
        int land = 0;
        var buckets = new int[6];   // 0.05/0.16/0.25/0.45/0.7 分档
        float fmax = 0f;
        for (int i = 0; i < n; i++)
        {
            if (Wet[i]) continue;
            land++;
            float v = _forestField[i];
            if (v > 0.70f) buckets[5]++;
            else if (v > 0.45f) buckets[4]++;
            else if (v > 0.25f) buckets[3]++;
            else if (v > 0.16f) buckets[2]++;
            else if (v > 0.05f) buckets[1]++;
            fmax = Mathf.Max(fmax, v);
        }
        float pct(int k) => buckets[k] * 100f / Mathf.Max(1, land);
        Debug.Log($"[Forest] 成林势 max={fmax:F2} 陆地顶点={land} | " +
                  $"0.05-0.16={pct(1):F1}%  0.16-0.25={pct(2):F1}%  0.25-0.45={pct(3):F1}%  " +
                  $"0.45-0.7={pct(4):F1}%  >0.7={pct(5):F1}% | 视觉森林(>0.16)={pct(2) + pct(3) + pct(4) + pct(5):F1}%（目标≥30%）");

        // 每洲覆盖均衡检查（目标 25–35%）
        var contForest = new int[4];
        var contLand = new int[4];
        for (int i = 0; i < n; i++)
        {
            if (Wet[i]) continue;
            int ci = useFourContinentLayout ? V5ContinentIndex(Directions[i]) : 0;
            if (ci < 0 || ci > 3) continue;
            contLand[ci]++;
            if (_forestField[i] > 0.16f) contForest[ci]++;
        }
        var cb2 = new System.Text.StringBuilder("[Forest] 各洲覆盖(>0.16): ");
        for (int k = 0; k < 4; k++)
            cb2.Append((char)('A' + k)).Append('=').Append(contForest[k] * 100f / Mathf.Max(1, contLand[k])).Append("% ");
        Debug.Log(cb2.ToString());
    }

    /// <summary>某个方向周边 8 个采样点里是否有水（用于河畔柳林判定，不依赖顶点索引）。</summary>
    /// <param name="d">球面单位方向（本地坐标）。</param>
    /// <param name="meters">探测半径（米）。</param>
    /// <returns>true = 半径内有水面。</returns>
    bool WaterWithin(Vector3 d, float meters)
    {
        float ang = meters / Mathf.Max(1f, radius);
        Vector3 t1 = Vector3.Cross(d, Mathf.Abs(d.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(d, t1).normalized;
        for (int k = 0; k < 8; k++)
        {
            float a = k * Mathf.PI * 0.25f;
            Vector3 p = (d + (t1 * Mathf.Cos(a) + t2 * Mathf.Sin(a)) * ang).normalized;
            if (FinalField(p) < _threshold) return true;
        }
        return false;
    }

    /// <summary>取该方向的干旱度（含四洲乘子），与 ComputeSurfaceCuts 的 _aridVal 口径一致。</summary>
    /// <param name="d">球面单位方向（本地坐标）。</param>
    /// <param name="elev">高程（米）。</param>
    /// <returns>干旱度（无量纲）。</returns>
    float AridAt(Vector3 d, float elev)
    {
        float mul = useFourContinentLayout ? V5AridMul[V5ContinentIndex(d)] : 1f;
        return AridValue(d, elev) * mul;
    }

    /// <summary>
    /// 按最近顶点采样地表数据（干湿 / 高程 / 干旱度 / 离岸距离 / 成林势）。
    /// 撒树候选筛选每帧要算几万个点，逐点重算噪声太慢（实测 56s）；顶点间距约 12m，完全够用。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标）。</param>
    /// <param name="elev">输出：高程（米）。</param>
    /// <param name="arid">输出：含洲乘子的干旱度。</param>
    /// <param name="shore">输出：离水距离（米）。</param>
    /// <param name="pot">输出：成林势 0~1。</param>
    /// <returns>true = 该点在陆地上；false = 水下或索引未就绪。</returns>
    bool TrySampleVertex(Vector3 d, out float elev, out float arid, out float shore, out float pot)
    {
        elev = 0f; arid = 0f; shore = 0f; pot = 0f;
        int vi = FindNearestVertex(d);
        if (vi < 0 || Wet == null || vi >= Wet.Length) return false;
        if (Wet[vi]) return false;
        elev = Elevation[vi];
        arid = _aridVal != null ? _aridVal[vi] : 0f;
        shore = _shoreDist != null ? _shoreDist[vi] : 999f;
        pot = _forestField != null ? _forestField[vi] : 0f;
        return true;
    }

    /// <summary>撒树用球面近邻网格：按 3D 单元桶存已放置的树根方向，查询只扫邻近桶。</summary>
    sealed class TreeSpaceGrid
    {
        /// <summary>单元边长（米）：14m 与冠幅同量级，查询最多扫 5×5×5 桶。</summary>
        const float CellMeters = 14f;
        readonly Dictionary<long, List<Vector3>> _cells = new Dictionary<long, List<Vector3>>();
        readonly float _radius;

        /// <summary>构造网格。</summary>
        /// <param name="radius">星球半径（米），用于把方向换算成米制单元。</param>
        public TreeSpaceGrid(float radius) { _radius = Mathf.Max(1f, radius); }

        int Cell(float v) => Mathf.FloorToInt(v * _radius / CellMeters);

        static long Key(int x, int y, int z) =>
            ((long)(x + 50000) << 42) ^ ((long)(y + 50000) << 21) ^ (long)(z + 50000);

        /// <summary>查询在 minMeters 内是否已有树。</summary>
        /// <param name="dir">待插入方向（单位向量）。</param>
        /// <param name="minMeters">最小允许间距（米）。</param>
        /// <returns>true = 太近，应放弃该点。</returns>
        public bool HasNeighbor(Vector3 dir, float minMeters)
        {
            if (minMeters <= 0.01f) return false;
            int span = Mathf.Clamp(Mathf.CeilToInt(minMeters / CellMeters), 1, 4);
            int cx = Cell(dir.x), cy = Cell(dir.y), cz = Cell(dir.z);
            float cosMin = Mathf.Cos(minMeters / _radius);
            for (int dx = -span; dx <= span; dx++)
            for (int dy = -span; dy <= span; dy++)
            for (int dz = -span; dz <= span; dz++)
            {
                if (!_cells.TryGetValue(Key(cx + dx, cy + dy, cz + dz), out List<Vector3> list)) continue;
                for (int i = 0; i < list.Count; i++)
                    if (Vector3.Dot(list[i], dir) > cosMin) return true;
            }
            return false;
        }

        /// <summary>把已放置的树根方向写入网格。</summary>
        /// <param name="dir">树根方向（单位向量）。</param>
        public void Add(Vector3 dir)
        {
            long k = Key(Cell(dir.x), Cell(dir.y), Cell(dir.z));
            if (!_cells.TryGetValue(k, out List<Vector3> list))
            {
                list = new List<Vector3>(8);
                _cells[k] = list;
            }
            list.Add(dir);
        }
    }

    /// <summary>
    /// 撒树主流程（UI 层）：全部从数据层（_forestSites / _groveSites / _forestField）生成——
    /// 主林 → 卫星林 → 林外树簇 → 荒漠散树 → 平原孤树，按预算分层。
    /// </summary>
    /// <returns>void；重写 _trees，可在后台线程调用。</returns>
    void BuildTreeSpecs()
    {
        _trees.Clear();
        _satellitePlaced = 0;
        if (treeCount <= 0) return;

        var grid = new TreeSpaceGrid(radius);
        int budget = treeCount;
        // 预算必须留够树簇/荒漠：全给主林会让林外零散小树消失
        int patchQuota = Mathf.RoundToInt(budget * 0.69f);
        int satQuota = Mathf.RoundToInt(budget * 0.06f);
        int groveQuota = Mathf.RoundToInt(budget * 0.10f);
        int desertQuota = Mathf.RoundToInt(budget * 0.07f);
        int loneQuota = Mathf.Max(0, budget - patchQuota - satQuota - groveQuota - desertQuota);

        foreach (var site in _forestSites)
            FillForestPatch(site, grid);
        foreach (var site in _forestSites)
        {
            // 林海/带自身连续成片，不需要卫星坨；卫星小树林只缀在斑块林缘
            if (site.shape != ForestShape.Patch) continue;
            FillSatelliteGroves(site, Mathf.Max(0, satQuota - (SatellitePlaced())), grid);
        }
        FillScatteredGroves(groveQuota, grid);
        FillDesertGrove(desertQuota, grid);
        FillLoneTrees(loneQuota, grid);
        EnsureSpeciesCoverage(grid);
        LogTreeStats();
    }

    int _satellitePlaced;
    int SatellitePlaced() => _satellitePlaced;

    /// <summary>
    /// 填充一个主森林斑块（UI 层）：接受概率直接用数据层的成林势（心密缘疏），
    /// 树种按「树种团」混交——每 6~14 棵同一树种，团与团相邻，整片林是 2~3 个树种的拼花。
    /// </summary>
    /// <param name="site">森林斑块（数据层）。</param>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；只追加 _trees。</returns>
    void FillForestPatch(ForestPatch site, TreeSpaceGrid grid)
    {
        if (site.quota <= 0 || _trees.Count >= treeCount) return;
        var com = ForestCommunities[site.community];
        Vector3 c = site.dir;
        Vector3 t1 = Vector3.Cross(c, Mathf.Abs(c.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(c, t1).normalized;

        // 群落密度 → 间距乘子：越密的林间距越小（云杉 0.77，蒙古栎 1.25）
        float comMul = Mathf.Clamp(0.010f / com.density, 0.70f, 2.2f);
        int attempts = site.quota * 22;
        int placed = 0;
        float angScale = 1f / Mathf.Max(1f, radius);
        int clumpLeft = 0;
        TreeSpeciesId clumpSp = TreeSpeciesId.PineOil;

        for (int a = 0; a < attempts && placed < site.quota && _trees.Count < treeCount; a++)
        {
            Vector3 d;
            if (site.shape == ForestShape.Belt)
            {
                // 带 = 椭圆参数化：沿长轴均匀 t∈[-1,1]，短轴按面积均匀 √(u)，符号随机
                float tB = TreeHash(a * 0.371f, c.x, c.z, 801) * 2f - 1f;
                float rrB = TreeHash(a * 0.537f, c.y, c.x, 802);
                float side = TreeHash(a * 0.617f, c.z, c.y, 803) > 0.5f ? 1f : -1f;
                float yB = site.radiusM * Mathf.Sqrt(rrB) * side;
                float angT = tB * site.lengthM / Mathf.Max(1f, radius);
                Vector3 baseDir = (c * Mathf.Cos(angT) + site.axis * Mathf.Sin(angT)).normalized;
                float angY = Mathf.Abs(yB) / Mathf.Max(1f, radius);
                Vector3 t2B = Vector3.Cross(c, site.axis).normalized;
                d = (baseDir * Mathf.Cos(angY) + t2B * (Mathf.Sin(angY) * Mathf.Sign(yB))).normalized;
            }
            else
            {
                float ru = TreeHash(a * 0.371f, c.x, c.z, 801);
                float ra = TreeHash(a * 0.537f, c.y, c.x, 802) * Mathf.PI * 2f;
                float localR = site.radiusM * Mathf.Sqrt(ru);
                Vector3 tangent = t1 * Mathf.Cos(ra) + t2 * Mathf.Sin(ra);
                float angM = localR * angScale;
                d = (c * Mathf.Cos(angM) + tangent * Mathf.Sin(angM)).normalized;
            }

            if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out float pot)) continue;
            if (pot < 0.06f) continue;
            // 林海面积大，圆内边缘会略旱/略高：气候宽容 ±0.06 / +6m，只有明显出界才砍
            float aridSlack = site.shape == ForestShape.Sea ? 0.06f : 0f;
            float elevSlack = site.shape == ForestShape.Sea ? 6f : 3f;
            if (com.desert ? arid < _aridCut - 0.005f : arid > _aridCut + com.aridMax + aridSlack) continue;
            if (elev > com.elevMax + elevSlack) continue;
            // 贴水带（河谷/荒漠河岸）横向覆盖更宽的 shore 区间，落位容差 +45m
            float shoreSlack = site.shape == ForestShape.Belt && com.shoreMax < 999f ? 45f : 0f;
            if (shore < com.shoreMin || shore > com.shoreMax + shoreSlack) continue;

            // 心密缘疏：接受概率 = 成林势（数据层），中心几乎必放、林缘自然稀疏
            if (TreeHash(a * 0.911f, d.x, d.y, 812) > pot * 1.6f) continue;

            // 树种团：6~14 棵同种，用完再按群落权重抽下一个团
            if (clumpLeft <= 0)
            {
                clumpSp = PickCommunitySpecies(site.community, TreeHash(a * 0.277f, d.z, d.y, 813));
                clumpLeft = 6 + Mathf.FloorToInt(TreeHash(a * 0.523f, d.y, d.x, 814) * 9f);
            }
            clumpLeft--;

            float h = TreeDistributionCore.SampleHeight(clumpSp, TreeHash(a * 0.613f, d.x, d.z, 815));
            float spacing = TreeDistributionCore.CanopyWidthM(clumpSp, h)
                          * Mathf.Lerp(2.6f, 0.55f, Mathf.Sqrt(pot)) * comMul;
            if (grid.HasNeighbor(d, spacing)) continue;

            grid.Add(d);
            _trees.Add(new TreeSpec
            {
                dir = d,
                height = h,
                species = clumpSp,
                variant = (byte)(TreeHash(d.x, d.y, d.z, 816) > 0.5f ? 1 : 0),
                community = (byte)site.community,
            });
            placed++;
        }
    }

    /// <summary>在主林周围撒 1~3 坨卫星小树林：同一群落里的单一树种小斑，自然界的林缘总有这种卫星斑。</summary>
    /// <param name="site">母斑块（数据层）。</param>
    /// <param name="quota">本次最多再放几棵。</param>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；只追加 _trees。</returns>
    void FillSatelliteGroves(ForestPatch site, int quota, TreeSpaceGrid grid)
    {
        if (quota <= 0 || _trees.Count >= treeCount) return;
        var com = ForestCommunities[site.community];
        Vector3 c = site.dir;
        Vector3 t1 = Vector3.Cross(c, Mathf.Abs(c.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(c, t1).normalized;

        int n = 1 + Mathf.FloorToInt(TreeHash(c.x, c.y, c.z, 821) * 3f);
        for (int s = 0; s < n && _trees.Count < treeCount && quota > 0; s++)
        {
            float az = TreeHash(c.x, c.z, s * 0.77f, 822) * Mathf.PI * 2f;
            float dist = site.radiusM * Mathf.Lerp(1.3f, 2.3f, TreeHash(c.y, c.z, s * 0.53f, 823));
            Vector3 tangent = t1 * Mathf.Cos(az) + t2 * Mathf.Sin(az);
            float angM = dist / Mathf.Max(1f, radius);
            Vector3 sc = (c * Mathf.Cos(angM) + tangent * Mathf.Sin(angM)).normalized;

            if (!TrySampleVertex(sc, out float elevS, out float aridS, out float shoreS, out _)) continue;
            if (com.desert ? aridS < _aridCut - 0.005f : aridS > _aridCut + com.aridMax) continue;
            if (elevS > com.elevMax + 3f) continue;
            if (shoreS < com.shoreMin || shoreS > com.shoreMax) continue;

            float groveR = Mathf.Lerp(9f, 20f, TreeHash(sc.x, sc.y, sc.z, 824));
            int want = Mathf.Clamp(Mathf.RoundToInt(groveR * groveR * 0.010f), 6, 24);
            want = Mathf.Min(want, quota);
            if (want <= 0) return;

            // 每个卫星斑单一树种（从群落权重里抽），更像真实林缘的更新斑
            TreeSpeciesId sp = PickCommunitySpecies(site.community, TreeHash(sc.x, sc.z, sc.y, 825));
            Vector3 st1 = Vector3.Cross(sc, Mathf.Abs(sc.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 st2 = Vector3.Cross(sc, st1).normalized;
            int placed = 0;
            for (int a = 0; a < want * 18 && placed < want && _trees.Count < treeCount; a++)
            {
                float ru = TreeHash(a * 0.417f, sc.x, sc.z, 826);
                float ra = TreeHash(a * 0.631f, sc.y, sc.x, 827) * Mathf.PI * 2f;
                float localR = groveR * Mathf.Sqrt(ru);
                Vector3 tangent2 = st1 * Mathf.Cos(ra) + st2 * Mathf.Sin(ra);
                float ang2 = localR / Mathf.Max(1f, radius);
                Vector3 d = (sc * Mathf.Cos(ang2) + tangent2 * Mathf.Sin(ang2)).normalized;

                float dens = Mathf.Pow(1f - Mathf.Clamp01(localR / groveR), 1.1f);
                if (TreeHash(a * 0.733f, d.x, d.y, 828) > dens * 1.2f) continue;
                if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out _)) continue;
                if (com.desert ? arid < _aridCut - 0.005f : arid > _aridCut + com.aridMax) continue;
                if (elev > com.elevMax + 3f) continue;
                if (shore < com.shoreMin || shore > com.shoreMax) continue;

                float h = TreeDistributionCore.SampleHeight(sp, TreeHash(a * 0.719f, d.y, d.z, 829));
                float comMul = Mathf.Clamp(0.010f / com.density, 0.70f, 2.2f);
                float spacing = TreeDistributionCore.CanopyWidthM(sp, h) * Mathf.Lerp(2.2f, 0.9f, dens) * comMul;
                if (grid.HasNeighbor(d, spacing)) continue;

                grid.Add(d);
                _trees.Add(new TreeSpec
                {
                    dir = d,
                    height = h,
                    species = sp,
                    variant = (byte)(TreeHash(d.x, d.y, d.z, 830) > 0.5f ? 1 : 0),
                    community = (byte)site.community,
                });
                placed++;
                _satellitePlaced++;
            }
        }
    }

    /// <summary>林外零散树簇（UI 层）：直接按数据层的 _groveSites 落树，每簇单一树种、3~9 棵。</summary>
    /// <param name="quota">本次预算。</param>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；只追加 _trees。</returns>
    void FillScatteredGroves(int quota, TreeSpaceGrid grid)
    {
        if (quota <= 0 || _trees.Count >= treeCount) return;
        int covered = 0;
        foreach (var grove in _groveSites)
        {
            if (covered >= quota || _trees.Count >= treeCount) break;
            var com = ForestCommunities[grove.community];
            TreeSpeciesId sp = PickCommunitySpecies(grove.community, TreeHash(grove.dir.x, grove.dir.y, grove.dir.z, 841));
            int want = 3 + Mathf.FloorToInt(TreeHash(grove.dir.z, grove.dir.x, grove.dir.y, 842) * 6.99f);
            want = Mathf.Min(want, quota - covered);

            Vector3 t1 = Vector3.Cross(grove.dir, Mathf.Abs(grove.dir.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 t2 = Vector3.Cross(grove.dir, t1).normalized;
            int placed = 0;
            for (int a = 0; a < want * 14 && placed < want && _trees.Count < treeCount; a++)
            {
                float ru = TreeHash(a * 0.451f, grove.dir.x, grove.dir.z, 843);
                float ra = TreeHash(a * 0.587f, grove.dir.y, grove.dir.x, 844) * Mathf.PI * 2f;
                float localR = grove.radiusM * Mathf.Sqrt(ru);
                Vector3 tangent = t1 * Mathf.Cos(ra) + t2 * Mathf.Sin(ra);
                float angM = localR / Mathf.Max(1f, radius);
                Vector3 d = (grove.dir * Mathf.Cos(angM) + tangent * Mathf.Sin(angM)).normalized;

                if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out _)) continue;
                if (com.desert ? arid < _aridCut + 0.005f : arid > _aridCut + com.aridMax) continue;
                if (elev > com.elevMax + 3f) continue;
                if (shore < 35f) continue;

                float h = TreeDistributionCore.SampleHeight(sp, TreeHash(a * 0.677f, d.y, d.x, 846));
                float spacing = TreeDistributionCore.CanopyWidthM(sp, h) * Mathf.Lerp(1.9f, 0.85f, 1f - localR / grove.radiusM);
                if (grid.HasNeighbor(d, spacing)) continue;

                grid.Add(d);
                _trees.Add(new TreeSpec
                {
                    dir = d,
                    height = h,
                    species = sp,
                    variant = (byte)(TreeHash(d.x, d.y, d.z, 847) > 0.5f ? 1 : 0),
                    community = (byte)grove.community,
                });
                placed++;
                covered++;
            }
        }
    }

    /// <summary>荒漠散树：胡杨与金合欢单株点缀，间隔 35~60m，只做点缀不做林（荒漠的林归「荒漠河岸林」斑块）。</summary>
    /// <param name="quota">本次预算。</param>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；只追加 _trees。</returns>
    void FillDesertGrove(int quota, TreeSpaceGrid grid)
    {
        if (quota <= 0 || _trees.Count >= treeCount) return;
        const int candidates = 14000;
        var ok = new bool[candidates];
        System.Threading.Tasks.Parallel.For(0, candidates, c =>
        {
            Vector3 d = FibonacciDir(c, candidates);
            if (ClimateForestFactor(LatAbsDeg(d)) < 0.25f) return;
            if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out _)) return;
            if (elev > 18f || shore < 25f) return;
            // 旱生树种只站在真沙地上（≥ 荒漠阈值），否则胡杨会孤零零立在草地上
            if (arid < _aridCut + 0.005f) return;
            ok[c] = true;
        });

        var order = new List<int>(candidates / 8);
        for (int c = 0; c < candidates; c++) if (ok[c]) order.Add(c);
        ShuffleCandidates(order, 904);
        int okCount = order.Count;
        int placed = 0;
        for (int oi = 0; oi < order.Count && placed < quota && _trees.Count < treeCount; oi++)
        {
            Vector3 d = FibonacciDir(order[oi], candidates);
            float u = TreeHash(d.x, d.z, d.y, 861);
            TreeSpeciesId sp = u < 0.60f ? TreeSpeciesId.EuphratesPoplar : TreeSpeciesId.Acacia;
            float h = TreeDistributionCore.SampleHeight(sp, TreeHash(d.y, d.x, d.z, 862));
            float spacing = TreeDistributionCore.CanopyWidthM(sp, h) * Mathf.Lerp(2.6f, 3.6f, TreeHash(d.z, d.x, d.y, 863));
            if (grid.HasNeighbor(d, spacing)) continue;

            grid.Add(d);
            _trees.Add(new TreeSpec
            {
                dir = d,
                height = h,
                species = sp,
                variant = (byte)(TreeHash(d.x, d.y, d.z, 864) > 0.5f ? 1 : 0),
                community = 255,
            });
            placed++;
        }
        Debug.Log($"[Trees] 荒漠散树 候选={okCount} 预算={quota} 实放={placed} aridCut={_aridCut:F3}");
    }

    /// <summary>平原孤树：森林与树簇之外的散生乔木，间距 55~85m，按气候带选种。</summary>
    /// <param name="quota">本次预算。</param>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；只追加 _trees。</returns>
    void FillLoneTrees(int quota, TreeSpaceGrid grid)
    {
        if (quota <= 0 || _trees.Count >= treeCount) return;
        const int candidates = 12000;
        var ok = new bool[candidates];
        System.Threading.Tasks.Parallel.For(0, candidates, c =>
        {
            Vector3 d = FibonacciDir(c, candidates);
            if (ClimateForestFactor(LatAbsDeg(d)) < 0.22f) return;
            if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out float p)) return;
            if (elev > 18f || shore < Mathf.Min(coastClearMeters, 40f)) return;
            if (arid > _aridCut - 0.02f) return;
            if (p > 0.10f) return;   // 只站在林外
            ok[c] = true;
        });

        var order = new List<int>(candidates / 3);
        for (int c = 0; c < candidates; c++) if (ok[c]) order.Add(c);
        ShuffleCandidates(order, 908);

        int placed = 0;
        for (int oi = 0; oi < order.Count && placed < quota && _trees.Count < treeCount; oi++)
        {
            Vector3 d = FibonacciDir(order[oi], candidates);
            if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out _)) continue;
            float u01 = TreeHash(d.x, d.y, d.z, 881);
            TreeSpeciesId sp = PickTreeSpecies(d, elev, arid, 999f, u01);
            float h = TreeDistributionCore.SampleHeight(sp, TreeHash(d.z, d.y, d.x, 882));
            if (grid.HasNeighbor(d, TreeDistributionCore.CanopyWidthM(sp, h) * 3.2f)) continue;

            grid.Add(d);
            _trees.Add(new TreeSpec
            {
                dir = d,
                height = h,
                species = sp,
                variant = (byte)(TreeHash(d.y, d.z, d.x, 883) > 0.5f ? 1 : 0),
                community = 255,
            });
            placed++;
        }
    }

    /// <summary>兜底：若某树种在这颗种子上完全没出现，就在它的适生区补几棵，保证近景能覆盖全部树种。</summary>
    /// <param name="grid">近邻网格。</param>
    /// <returns>void；最多给每个缺失树种补 5 棵。</returns>
    void EnsureSpeciesCoverage(TreeSpaceGrid grid)
    {
        var counts = new int[System.Enum.GetValues(typeof(TreeSpeciesId)).Length];
        for (int i = 0; i < _trees.Count; i++) counts[(int)_trees[i].species]++;

        for (int s = 0; s < counts.Length; s++)
        {
            if (counts[s] > 0) continue;
            var sp = (TreeSpeciesId)s;
            int added = 0;
            for (int c = 0; c < 6000 && added < 5 && _trees.Count < treeCount; c++)
            {
                Vector3 d = FibonacciDir(c * 7 + 13, 6000);
                if (!TrySampleVertex(d, out float elev, out float arid, out float shore, out _)) continue;
                if (elev > 24f || shore < 20f) continue;
                bool desert = sp == TreeSpeciesId.Acacia || sp == TreeSpeciesId.EuphratesPoplar;
                if (desert && arid < _aridCut + 0.005f) continue;
                if (!desert && arid > _aridCut - 0.03f) continue;
                if (ClimateForestFactor(LatAbsDeg(d)) < 0.2f) continue;

                float h = TreeDistributionCore.SampleHeight(sp, TreeHash(d.x, d.y, d.z, 871));
                if (grid.HasNeighbor(d, TreeDistributionCore.CanopyWidthM(sp, h) * 1.4f)) continue;
                grid.Add(d);
                _trees.Add(new TreeSpec
                {
                    dir = d,
                    height = h,
                    species = sp,
                    variant = (byte)(TreeHash(d.y, d.z, d.x, 872) > 0.5f ? 1 : 0),
                });
                added++;
            }
        }
    }
    /// <summary>输出树木统计日志：总数、各树种数量、森林覆盖（便于审核「北极有没有被森林糊满」）。</summary>
    /// <returns>void；只写 Debug.Log，不访问 Unity 对象。</returns>
    void LogTreeStats()
    {
        var counts = new int[System.Enum.GetValues(typeof(TreeSpeciesId)).Length];
        int polar = 0;
        var comCounts = new int[ForestCommunities.Length + 1];   // 最后一格 = 孤树/散树
        for (int i = 0; i < _trees.Count; i++)
        {
            counts[(int)_trees[i].species]++;
            if (LatAbsDeg(_trees[i].dir) > 62f) polar++;
            byte c = _trees[i].community;
            comCounts[c >= 255 ? ForestCommunities.Length : c]++;
        }
        var sb = new System.Text.StringBuilder();
        for (int s = 0; s < counts.Length; s++)
            sb.Append(TreeSpeciesCatalog.Get((TreeSpeciesId)s).DisplayNameZh).Append('=').Append(counts[s]).Append(' ');
        var cb = new System.Text.StringBuilder();
        for (int c = 0; c < ForestCommunities.Length; c++)
            if (comCounts[c] > 0)
                cb.Append(ForestCommunities[c].name).Append('=').Append(comCounts[c]).Append(' ');
        Debug.Log($"[Trees] total={_trees.Count} 高纬(>62°)={polar} | {sb}");
        Debug.Log($"[Trees] 群落分布 | {cb}孤树/散树={comCounts[ForestCommunities.Length]}");
    }

    /// <summary>按气候带与生境挑树种：高纬针叶、中纬针阔混交、低纬常绿、荒漠旱生、近水杨柳。</summary>
    /// <param name="d">树根方向（本地坐标）。</param>
    /// <param name="elev">高程（米）。</param>
    /// <param name="arid">干旱度（含洲乘子）。</param>
    /// <param name="shoreM">离水距离（米）；≥60 表示不看水。</param>
    /// <param name="u01">0~1 随机数，决定同带内具体树种。</param>
    /// <returns>树种枚举。</returns>
    static TreeSpeciesId PickTreeSpecies(Vector3 d, float elev, float arid, float shoreM, float u01)
    {
        float latAbs = LatAbsDeg(d);
        float u = Mathf.Clamp01(u01);

        if (shoreM < 60f && elev < 12f && u < 0.55f)
            return u < 0.72f ? TreeSpeciesId.Willow : TreeSpeciesId.Poplar;

        if (latAbs >= 52f)
        {
            if (u < 0.40f) return TreeSpeciesId.PineOil;
            if (u < 0.72f) return TreeSpeciesId.Spruce;
            if (u < 0.90f) return TreeSpeciesId.Birch;
            return TreeSpeciesId.Oak;
        }
        if (latAbs >= 36f)
        {
            if (u < 0.20f) return TreeSpeciesId.Spruce;
            if (u < 0.36f) return TreeSpeciesId.PineOil;
            if (u < 0.54f) return TreeSpeciesId.Birch;
            if (u < 0.72f) return TreeSpeciesId.Oak;
            if (u < 0.84f) return TreeSpeciesId.Maple;
            if (u < 0.93f) return TreeSpeciesId.Ginkgo;
            return TreeSpeciesId.Poplar;
        }
        if (latAbs >= 20f)
        {
            if (u < 0.26f) return TreeSpeciesId.Oak;
            if (u < 0.44f) return TreeSpeciesId.Maple;
            if (u < 0.62f) return TreeSpeciesId.Ginkgo;
            if (u < 0.76f) return TreeSpeciesId.Poplar;
            if (u < 0.88f) return TreeSpeciesId.Birch;
            return TreeSpeciesId.Willow;
        }
        if (u < 0.32f) return TreeSpeciesId.Oak;
        if (u < 0.55f) return TreeSpeciesId.Ginkgo;
        if (u < 0.72f) return TreeSpeciesId.Poplar;
        if (u < 0.88f) return TreeSpeciesId.Willow;
        return TreeSpeciesId.Acacia;
    }

    /// <summary>判断指定方向是否离海岸足够远（四周采样点都在水面以上）。</summary>
    /// <param name="d">待判断的球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="clearMeters">留空距离（米），必须 ≥ 0。</param>
    /// <returns>true = 四个正方向采样点都在陆地且高出水线 0.01 以上；false = 太靠近海岸。</returns>
    bool CoastClear(Vector3 d, float clearMeters)
    {
        float ang = clearMeters / radius;
        Vector3 t1 = Vector3.Cross(d, Mathf.Abs(d.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(d, t1).normalized;
        for (int k = 0; k < 4; k++)
        {
            Vector3 offset = k == 0 ? t1 : k == 1 ? -t1 : k == 2 ? t2 : -t2;
            Vector3 p = (d + offset * ang).normalized;
            if (FinalField(p) < _threshold + 0.01f) return false;
        }
        return true;
    }

    // ------------------------------------------------------------------ 资源层

    /// <summary>
    /// 计算森林与矿脉的逐顶点资源权重（纯数据，可在后台线程调用）。
    /// 森林沿用 BuildTreeSpecs 的成林场；矿脉用脊状噪声，越靠近丘陵/山地越富集。
    /// 肥沃度复用 _fertility，水资源由水面着色器整片高亮，这里不生成。
    /// </summary>
    /// <returns>void；写入 _forestMask / _oreMask，长度与 Directions 一致。</returns>
    void BuildResourceMasks()
    {
        int n = Directions.Length;
        _forestMask = new float[n];
        _oreMask = new float[n];
        float oreFreq = FreqForWavelength(240f);
        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            if (Wet[i]) return;
            Vector3 d = Directions[i];
            float elev = Elevation[i];
            // v5.0：按洲叠加矿脉乘子，资源层直接体现四洲禀赋差异
            int ci = useFourContinentLayout ? V5ContinentIndex(d) : 0;
            float oreMul = useFourContinentLayout ? V5OreMul[ci] : 1f;

            // v6.0：森林层直接读撒树用的同一张成林势，资源图与实景树木严丝合缝
            _forestMask[i] = _forestField != null ? _forestField[i] : 0f;

            // 矿脉：波长约 240m 的脊状噪声；高处（丘陵/山地）权重更高，低地只留少量露头
            float ridge = 1f - Mathf.Abs(Fbm(d * oreFreq, seed + 1701f, 3) * 2f - 1f);
            float vein = SmoothStep01(Mathf.InverseLerp(0.58f, 0.88f, ridge));
            float highland = SmoothStep01(Mathf.InverseLerp(8f, 26f, elev));
            _oreMask[i] = Mathf.Clamp01(vein * Mathf.Lerp(0.35f, 1f, highland) * oreMul);
        });
    }

    /// <summary>
    /// 把逐顶点资源权重烘成等距圆柱投影贴图并绑到地表材质（主线程）。
    /// R=森林、G=肥沃度、B=矿脉；地形重建或挖填后调用，素材常驻复用。
    /// </summary>
    /// <returns>void；写入/复用 _resourceMaskTex，并设置 landMaterial 的 _ResMaskTex。</returns>
    void BuildResourceMaskTexture()
    {
        if (landMaterial == null || _forestMask == null || _fertility == null) return;
        if (_resourceMaskTex == null)
        {
            _resourceMaskTex = new Texture2D(ResourceTexWidth, ResourceTexHeight, TextureFormat.RGBA32, false, false)
            {
                name = "PlanetResourceMask",
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear
            };
        }
        int total = ResourceTexWidth * ResourceTexHeight;
        if (_resAccR == null || _resAccR.Length != total)
        {
            _resAccR = new float[total];
            _resAccG = new float[total];
            _resAccB = new float[total];
            _resAccW = new float[total];
        }
        System.Array.Clear(_resAccR, 0, total);
        System.Array.Clear(_resAccG, 0, total);
        System.Array.Clear(_resAccB, 0, total);
        System.Array.Clear(_resAccW, 0, total);

        // 双线性加权摊铺：每个顶点把权重按到相邻 4 个像素的距离权重累加，
        // 再统一除以权重和。相比「3×3 取最大值」的点溅射，资源边界不会出现方块阶梯。
        int n = Directions.Length;
        for (int i = 0; i < n; i++)
        {
            Vector3 d = Directions[i];
            float u = Mathf.Atan2(d.z, d.x) * 0.15915494f + 0.5f;                // 1/(2π)
            float v = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * 0.31830989f + 0.5f; // 1/π
            float fx = u * ResourceTexWidth - 0.5f;
            float fy = v * ResourceTexHeight - 0.5f;
            int x0 = Mathf.FloorToInt(fx);
            int y0 = Mathf.FloorToInt(fy);
            float tx = fx - x0;
            float ty = fy - y0;
            float r = Mathf.Clamp01(_forestMask[i]);
            float g = Mathf.Clamp01(Wet[i] ? 0f : _fertility[i]);
            float b = Mathf.Clamp01(_oreMask[i]);

            for (int dy = 0; dy <= 1; dy++)
            {
                int y = Mathf.Clamp(y0 + dy, 0, ResourceTexHeight - 1);
                float wy = dy == 0 ? 1f - ty : ty;
                if (wy <= 0f) continue;
                int row = y * ResourceTexWidth;
                for (int dx = 0; dx <= 1; dx++)
                {
                    float wx = dx == 0 ? 1f - tx : tx;
                    if (wx <= 0f) continue;
                    int x = (x0 + dx) % ResourceTexWidth;
                    if (x < 0) x += ResourceTexWidth;
                    int idx = row + x;
                    float w = wx * wy;
                    _resAccR[idx] += r * w;
                    _resAccG[idx] += g * w;
                    _resAccB[idx] += b * w;
                    _resAccW[idx] += w;
                }
            }
        }

        var pixels = new Color32[total];
        for (int i = 0; i < total; i++)
        {
            float w = _resAccW[i];
            byte r = w > 0f ? (byte)Mathf.RoundToInt(Mathf.Clamp01(_resAccR[i] / w) * 255f) : (byte)0;
            byte g = w > 0f ? (byte)Mathf.RoundToInt(Mathf.Clamp01(_resAccG[i] / w) * 255f) : (byte)0;
            byte b = w > 0f ? (byte)Mathf.RoundToInt(Mathf.Clamp01(_resAccB[i] / w) * 255f) : (byte)0;
            pixels[i] = new Color32(r, g, b, 255);
        }

        _resourceMaskTex.SetPixels32(pixels);
        _resourceMaskTex.Apply(false, false);
        landMaterial.SetTexture("_ResMaskTex", _resourceMaskTex);
    }

    /// <summary>资源层显示时隐藏树木，避免树冠挡住地表资源色（只切子物体可见性，不改数据）。</summary>
    /// <param name="visible">true = 正常显示树木；false = 隐藏。</param>
    /// <returns>void；树木子物体尚未创建时什么都不做。</returns>
    public void SetTreesVisible(bool visible)
    {
        _treesVisible = visible;
        if (_treesGo != null && _treesGo.activeSelf != (visible && _terrainVisible))
            _treesGo.SetActive(visible && _terrainVisible);
    }

    /// <summary>当前“星球实体”（陆地 / 水面 / 树木 / 草地）是否可见。</summary>
    public bool TerrainVisible => _terrainVisible;

    /// <summary>
    /// 显示/隐藏星球实体，保留村民、网格壳层与天空。
    /// 这是蓝图模式【隐藏星球 / 显示星球】的运行时接口；隐藏后下空间网格不再被地形遮挡。
    /// </summary>
    public void SetTerrainVisible(bool visible)
    {
        _terrainVisible = visible;
        ApplyTerrainVisibility();
    }

    void ApplyTerrainVisibility()
    {
        if (_landGo != null) _landGo.SetActive(_terrainVisible);
        if (_waterGo != null) _waterGo.SetActive(_terrainVisible);
        if (_treesGo != null) _treesGo.SetActive(_terrainVisible && _treesVisible);
        // GrassField 是 PlanetTerrainDemo 的子物体，不属于 PlanetManager 的网格；一并隐藏。
        var grass = transform.Find("GrassField");
        if (grass != null) grass.gameObject.SetActive(_terrainVisible);
        // 兼容旧版大气球壳 / 内胆遮挡球：隐藏星球时必须一起关掉，否则中间黑盘露馅。
        HideChildIfExists("AtmosphereShell", _terrainVisible);
        HideChildIfExists("AtmosphereGlow", _terrainVisible);
        HideChildIfExists("InnerDarkSphere", _terrainVisible);
        HideChildIfExists("PlanetOccluder", _terrainVisible);
        var atmo = GetComponent<AtmosphereManager>();
        if (atmo != null) atmo.SetVisible(_terrainVisible);
    }

    void HideChildIfExists(string childName, bool visible)
    {
        var t = transform.Find(childName);
        if (t != null && t.gameObject.activeSelf != visible) t.gameObject.SetActive(visible);
    }

    /// <summary>
    /// 切换树木投影/受影。
    /// 星球六视图必须关（亚像素树影会被滤成泥斑），近景必须开（否则整片林子像贴纸）。
    /// 出图脚本在两组镜头之间切换。
    /// </summary>
    /// <param name="on">true = 投影并接收阴影。</param>
    public void SetTreeShadows(bool on)
    {
        if (_treesGo == null) return;
        var mr = _treesGo.GetComponent<MeshRenderer>();
        if (mr == null) return;
        mr.shadowCastingMode = on ? ShadowCastingMode.On : ShadowCastingMode.Off;
        mr.receiveShadows = on;
    }

    /// <summary>用 Fibonacci 球面分布取第 i 个均匀方向（用于整球撒点候选）。</summary>
    /// <param name="i">序号，范围 0~total-1。</param>
    /// <param name="total">候选点总数，必须大于 0。</param>
    /// <returns>均匀分布在单位球面上的方向向量。</returns>
    static Vector3 FibonacciDir(int i, int total)
    {
        float y = 1f - (i + 0.5f) * 2f / total;
        float r = Mathf.Sqrt(Mathf.Max(0f, 1f - y * y));
        float phi = i * Mathf.PI * (3f - Mathf.Sqrt(5f));
        return new Vector3(Mathf.Cos(phi) * r, y, Mathf.Sin(phi) * r);
    }

    /// <summary>确保地表子物体与网格已存在（只创建一次），并挂好 MeshFilter / MeshRenderer。</summary>
    /// <returns>void；会创建 Land 子物体与 PlanetLand 网格（UInt32 索引），必须在主线程调用。</returns>
    void EnsureLandObject()
    {
        if (_landGo == null)
        {
            _landGo = new GameObject("Land");
            _landGo.transform.SetParent(transform, false);
            _landGo.AddComponent<MeshFilter>();
            _landGo.AddComponent<MeshRenderer>();
            _landMesh = new Mesh { name = "PlanetLand" };
            _landMesh.indexFormat = IndexFormat.UInt32;
            _landGo.GetComponent<MeshFilter>().sharedMesh = _landMesh;
        }
        var mr = _landGo.GetComponent<MeshRenderer>();
        mr.sharedMaterial = landMaterial;
        // Soft 自阴影在行星尺度会糊出大块「泥斑」/世界栅格；地表不投射、不接收，明暗只走主光 N·L。
        mr.shadowCastingMode = ShadowCastingMode.Off;
        mr.receiveShadows = false;
    }

    /// <summary>按 Directions + Elevation 生成地表网格（顶点、三角形、法线、颜色）。</summary>
    /// <returns>void；会写入 _landMesh 并调用 UpdateLandGeometry 重算颜色，必须在主线程调用。</returns>
    void BuildLandObject()
    {
        EnsureLandObject();
        // 热重载/旧场景：Ensure 早退时也强制关掉陆地自投影
        var landMr = _landGo != null ? _landGo.GetComponent<MeshRenderer>() : null;
        if (landMr != null)
        {
            landMr.shadowCastingMode = ShadowCastingMode.Off;
            landMr.receiveShadows = true;
        }
        int n = Directions.Length;
        var verts = new Vector3[n];
        for (int i = 0; i < n; i++) verts[i] = Directions[i] * (radius + Elevation[i]);
        _landMesh.Clear();
        _landMesh.indexFormat = IndexFormat.UInt32;
        _landMesh.vertices = verts;
        _landMesh.triangles = _icoTris;
        _landMesh.RecalculateNormals();
        _landMesh.RecalculateBounds();
        _landMesh.bounds = new Bounds(Vector3.zero, Vector3.one * (radius * 2.2f));
        // 重建时必须重算顶点色：Mesh.Clear() 后颜色流已失效，但 Unity 的 colors 属性
        // 可能仍返回旧长度，走「长度相同就不重建」的分支会得到白色地表（导入存档后颜色丢失的根因）。
        UpdateLandGeometry(true);
        BuildResourceMaskTexture();
    }

    /// <summary>按当前高程刷新地表顶点 / 法线，并按需重算顶点色与离岸距离。</summary>
    /// <param name="recolor">true = 强制重算顶点色；false = 仅在颜色流长度不匹配时重算。</param>
    /// <returns>void；会写 Mesh 顶点 / 法线 / 颜色并重算 _shoreDist，必须在主线程调用。</returns>
    void UpdateLandGeometry(bool recolor)
    {
        int n = Directions.Length;
        var verts = new Vector3[n];
        for (int i = 0; i < n; i++) verts[i] = Directions[i] * (radius + Elevation[i]);
        _landMesh.vertices = verts;
        _landMesh.RecalculateNormals();

        // v2.1：挖填后水面线会变，重新求离岸距离；着色器从顶点色 alpha 读取（0~160m 归一化）
        _shoreDist = ComputeShoreDistance(Wet);

        if (recolor) _landMesh.colors = BuildColors(_landMesh.normals);
        else if (_landMesh.colors == null || _landMesh.colors.Length != n) _landMesh.colors = BuildColors(_landMesh.normals);
    }

    /// <summary>逐顶点计算地表颜色：海床分带、区域草色、荒漠混合、岩石、冻土、顶点 AO、土壤与离岸 alpha。</summary>
    /// <param name="normals">顶点法线数组，可为 null 或长度不足（内部回退到方向向量）。</param>
    /// <returns>与顶点一一对应的颜色数组；alpha 存归一化离岸距离（0~160m）。</returns>
    Color[] BuildColors(Vector3[] normals)
    {
        int n = Directions.Length;
        var cols = new Color[n];

        // 邻域平均高程：低于邻域即谷地/坑缘，用它烘焙廉价顶点 AO（无后处理也能有暗部）
        var nbSum = new float[n];
        var nbCnt = new int[n];
        for (int t = 0; t < _icoTris.Length; t += 3)
        {
            int a = _icoTris[t], b = _icoTris[t + 1], c = _icoTris[t + 2];
            nbSum[a] += Elevation[b] + Elevation[c]; nbCnt[a] += 2;
            nbSum[b] += Elevation[a] + Elevation[c]; nbCnt[b] += 2;
            nbSum[c] += Elevation[a] + Elevation[b]; nbCnt[c] += 2;
        }

        for (int i = 0; i < n; i++)
        {
            Vector3 d = Directions[i];
            bool wet = Wet[i];   // v1.2：以最终高程为准（岸线扰动后会有顶点跨过水线）
            float elev = Elevation[i];
            Vector3 nrm = normals != null && i < normals.Length ? normals[i] : d;

            if (wet)
            {
                // v3.1：海床按真实深度分带（亮沙底 → 浅海砂泥 → 深海），供半透水体透视。
                // 关键：亮沙底要一直保留到 30m 以上，浅海才是“能看见底”的通透感；
                // v2.4.1：本行星海域多为 0~20m 浅海，色阶按 45m 收口——
                // 近岸留一圈湿沙，其余迅速转成青绿海床，避免半透水透出大面积卡其色（看着发脏）。
                float depth = Mathf.Max(0f, waterLevel - elev);
                float t = Mathf.Clamp01(depth / 45f);
                Color c = Color.Lerp(SandWet, ShallowSea, SmoothRange(0f, 0.35f, t));
                c = Color.Lerp(c, SeabedDeep, SmoothRange(0.35f, 1f, t));
                c.a = 0f;   // v2.1：水下顶点离岸距离记 0，着色器据此不画岸沙
                cols[i] = c;
                continue;
            }
            // 大块区域色（草/深草/沙地）
            Color col = useFourContinentLayout ? RegionColorV5(d) : RegionColor(d);

            // v2.4.1 两类地表：草地（底） + 荒漠沙石（约 30%）。
            // 荒漠权重来自低频场 + 宽过渡带，所以草地上浮着大团云状的沙地，
            // 边界是几十米的渐变；不再有第三种土壤色，也不会逐顶点碎斑。
            float sandW = SandWeight(i, d, elev);
            // v5.0：四洲布局用更暖、更深的荒漠色（v3.x 的 DesertLight 在强日照下会发白发灰，
            // 赤铜洲大面积荒漠看上去像雪原；这里压暗并抬高红绿、压低蓝，保持干草原质感）。
            Color dBase = useFourContinentLayout ? new Color(0.78f, 0.67f, 0.45f) : DesertBase;
            Color dLight = useFourContinentLayout ? new Color(0.88f, 0.79f, 0.56f) : DesertLight;
            Color desertCol = Color.Lerp(dBase, dLight,
                Mathf.Clamp01(0.30f + Fbm(d * 2.6f, seed + 751f, 2) * 1.0f));
            col = Color.Lerp(col, desertCol, sandW);
            if (!_loggedColorShare)
            {
                if (sandW >= 0.5f) _sandCount++;
                else _grassCount++;
                _landCount++;
            }

            // v1.2：岸线沙带不再逐顶点涂色（会沿三角网出现阶梯/菱形），
            // 改由 VertexColorLit 用逐像素 SDF + 噪声混合，见 shader 中 _ShoreWidth。

            // 山体岩石（只在高山顶部轻微过渡，参考 blend 整体以草地为主）
            float slope = 1f - Mathf.Clamp01(Vector3.Dot(nrm, d));
            if (elev > 26f || slope > 0.32f)
            {
                float rw = Mathf.Clamp01((elev - 24f) / 22f) * 0.55f + Mathf.Clamp01((slope - 0.32f) / 0.30f) * 0.30f;
                Color rock = Color.Lerp(Rock, RockDark, Mathf.Clamp01(elev / 60f));
                col = Color.Lerp(col, rock, Mathf.Clamp01(rw));
            }
            // 参考 blend 无雪线：低山山顶保持岩石/草地，不加雪

            // 极地冻土（80° 以上让位给雪冠，避免把雪冠染成卡其色）
            float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
            float snowCap = SmoothRange(80f, 89f, Mathf.Abs(lat));
            if (Mathf.Abs(lat) > 68f)
            {
                float w = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(68f, 82f, Mathf.Abs(lat)));
                col = Color.Lerp(col, Tundra, w * 0.7f * (1f - snowCap));
            }

            // v5.1：高纬山体积雪——纬度越高雪线越低，北极大陆的山脊/峰顶盖雪，一眼可辨极区
            if (useFourContinentLayout)
            {
                float polar = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(46f, 68f, Mathf.Abs(lat)));
                if (polar > 0f)
                {
                    float peak = Mathf.Clamp01((elev - 12f) / 26f);
                    col = Color.Lerp(col, Snow, Mathf.Clamp01(polar * peak * 1.25f));
                }
                // 极冠：70° 以上整片压白，避免荒漠/岩石色把极点盖住
                float cap = SmoothRange(70f, 84f, Mathf.Abs(lat));
                col = Color.Lerp(col, Snow, cap * 0.95f);
            }

            // 谷地/坑缘压暗（顶点 AO）：低于邻域越多越暗，陡坡再压一档
            // v2.1：AO 减半，避免整片陆地灰暗“死气沉沉”
            float nbAvg = nbCnt[i] > 0 ? nbSum[i] / nbCnt[i] : elev;
            float dip = Mathf.Clamp01((nbAvg - elev) / 7f);
            float ao = Mathf.Lerp(1f, 0.86f, dip)
                     * Mathf.Lerp(1f, 0.93f, Mathf.Clamp01((slope - 0.18f) / 0.50f));
            col.r *= ao; col.g *= ao; col.b *= ao;

            // 挖填痕迹：露出土壤色
            if (_soil != null && _soil[i] > 0f)
                col = Color.Lerp(col, SoilCut, Mathf.Clamp01(_soil[i]));

            // 极轻微噪声，避免纯色
            float nse = (Hash01(d.x * 0.8f, d.y * 0.8f, d.z * 0.8f, 3f) - 0.5f) * 0.018f;
            col.r = Mathf.Clamp01(col.r + nse);
            col.g = Mathf.Clamp01(col.g + nse * 0.5f);
            col.b = Mathf.Clamp01(col.b + nse * 0.25f);
            // v2.1：alpha 存归一化离岸距离（0~160m），供着色器做沙滩→草地渐变
            col.a = _shoreDist != null ? Mathf.Clamp01(_shoreDist[i] / 160f) : 1f;
            cols[i] = col;
        }

        if (!_loggedColorShare && _landCount > 0)
        {
            _loggedColorShare = true;
            Debug.Log($"[Color] land={_landCount} grass={_grassCount * 100f / _landCount:F1}% " +
                      $"desert={_sandCount * 100f / _landCount:F1}%");
        }
        return cols;
    }

    // ------------------------------------------------------------------ v2.4.1 沙石 / 草地

    /// <summary>
    /// 荒漠场：低频（d*1.55）+ 域扭曲 + 3/2 个八度，只保留大尺度起伏。
    /// 高地更绿（-0.10），低地更易积沙；没有高频层，所以荒漠是大团云雾状，
    /// 而不是逐顶点的高频碎斑（上一版 25/25/50 三色混合看起来像迷彩的根因）。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <param name="elev">该点高程（米，相对基准半径），用于按海拔降低干旱度。</param>
    /// <returns>荒漠场值（无量纲，约 0~1，越大越干旱）。</returns>
    float AridValue(Vector3 d, float elev)
    {
        Vector3 w = DomainWarp(d * 1.55f, seed + 731f, 0.90f);
        float v = Fbm(w, seed + 733f, 3) * 0.75f + Fbm(w * 2.1f, seed + 737f, 2) * 0.25f;
        v -= Mathf.Clamp01((elev - 4f) / 40f) * 0.10f;
        return v;
    }

    /// <summary>荒漠阈值取陆地 70 分位：约 30% 荒漠、70% 草地，面积由分位数保证不随种子漂移。</summary>
    /// <returns>void；会写入 _aridVal / _aridCut / _fertility，纯数据计算，可在后台线程调用。</returns>
    void ComputeSurfaceCuts()
    {
        int n = Directions.Length;
        _aridVal = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            if (!Wet[i])
            {
                // v5.0：按洲缩放干旱场——赤铜洲更干、翡翠洲更湿，草地/森林/荒漠随之分布
                float mul = useFourContinentLayout ? V5AridMul[V5ContinentIndex(Directions[i])] : 1f;
                _aridVal[i] = AridValue(Directions[i], Elevation[i]) * mul;
            }
        });
        var land = new List<float>(n);
        for (int i = 0; i < n; i++)
        {
            if (!Wet[i]) land.Add(_aridVal[i]);
        }
        if (land.Count < 16) _aridCut = 0.5f;
        else
        {
            land.Sort();
            // v5.0：四洲布局把全球荒漠压到 7%（0.93 分位），赤铜洲靠干旱乘子成为唯一大面积荒漠的洲，
            // 避免赤铜整块大陆被沙地吃掉。
            _aridCut = QuantileSorted(land, useFourContinentLayout ? 0.93f : 0.70f);
        }
        Debug.Log($"[Surface] aridCut={_aridCut:F4} land={land.Count}");

        // v3.2 富饶度：越不干旱、海拔越低（冲积平原）越肥，再叠一层中尺度斑块，
        // 让“肥地”成片出现而不是整条纬线一样肥。全程只是数据，不改地表颜色。
        _fertility = new float[n];
        System.Threading.Tasks.Parallel.For(0, n, i =>
        {
            if (Wet[i]) { _fertility[i] = 0f; return; }
            float moist = 1f - SmoothStep01(Mathf.InverseLerp(_aridCut - 0.22f, _aridCut - 0.01f, _aridVal[i]));
            float lowland = 1f - SmoothStep01(Mathf.InverseLerp(6f, 30f, Elevation[i]));
            float patch = Fbm(DomainWarp(Directions[i] * 7.0f, seed + 911f, 0.55f), seed + 917f, 3);
            float f = moist * 0.40f + lowland * 0.22f + patch * 0.55f - 0.18f;
            // v5.0：晨曦洲温带粮仓最高，赤铜洲最低
            float fmul = useFourContinentLayout ? V5FertilityMul[V5ContinentIndex(Directions[i])] : 1f;
            // v6.0：气候带修正——极冠冻土几乎不长粮，温带冲积平原最肥（森林与农田的分布随之分开）
            float climateFert = ClimateFertilityFactor(LatAbsDeg(Directions[i]));
            _fertility[i] = Mathf.Clamp01(f * fmul * climateFert);
        });

        float fsum = 0f;
        int fcnt = 0;
        for (int i = 0; i < n; i++) { if (!Wet[i]) { fsum += _fertility[i]; fcnt++; } }
        Debug.Log($"[Surface] fertility avg={(fcnt > 0 ? fsum / fcnt : 0f):F3} land={fcnt}");
    }

    /// <summary>荒漠权重：±0.055 的宽过渡带，边界跨几十米，颜色是渐变而不是硬边。</summary>
    /// <param name="i">顶点下标，用于直接取 _aridVal；越界时回退到实时计算。</param>
    /// <param name="d">球面单位方向（本地坐标），仅在回退计算时使用。</param>
    /// <param name="elev">该点高程（米），仅在回退计算时使用。</param>
    /// <returns>荒漠权重 0~1（0 = 纯草地，1 = 纯荒漠）。</returns>
    float SandWeight(int i, Vector3 d, float elev)
    {
        const float band = 0.055f;
        float v = (_aridVal != null && i >= 0 && i < _aridVal.Length) ? _aridVal[i] : AridValue(d, elev);
        return SmoothStep01(Mathf.InverseLerp(_aridCut - band, _aridCut + band, v));
    }

    /// <summary>树只长在草地上：离荒漠阈值留 0.02 余量，避免树站在沙边。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>true = 该处属于草地、可以长树；false = 荒漠 / 水下。</returns>
    bool IsGrassGround(Vector3 d)
    {
        float elev = ElevationFor(d, FinalField(d));
        return AridValue(d, elev) < _aridCut - 0.02f;
    }

    // ------------------------------------------------------------------ v3.0 草地地表采样

    /// <summary>v3.0 草地需要的地表信息（按最近顶点近似，平面精度约 1 个顶点间距）。</summary>
    public struct GroundSample
    {
        /// <summary>高程（米，相对基准半径），由内插三角面得到的真实地表高度。</summary>
        public float elevation;   // 高程（米，相对基准半径）
        /// <summary>草地遮罩 0~1（已含离岸 / 荒漠 / 水下衰减），0 = 不能长草。</summary>
        public float grass;       // 草地遮罩 0~1（已含离岸/荒漠/水下衰减）
        /// <summary>v3.2 富饶度 0~1（只给草地高度用，UI 不展示）。</summary>
        public float fertility;   // v3.2 富饶度 0~1（只给草地高度用，UI 不展示）
        /// <summary>离岸距离（米），水下为 -1 表示未知。</summary>
        public float shoreDist;   // 离岸距离（米），水下为 -1
        /// <summary>该点是否在水面以下；由 SampleGround 写入。</summary>
        public bool wet;
        /// <summary>采样是否成功（false = 星球尚未生成或找不到顶点）。</summary>
        public bool valid;
    }

    // v3.3：48 → 144。草皮采样一次要查 25600 个方向，48 的格子太粗（每格约 90 个顶点），
    // 每帧同步重建高度贴图时会直接卡 0.4~0.8 秒；144 的格子每格约 10 个顶点，查询快一个数量级。
    /// <summary>顶点哈希网格每轴的分辨率（48→144，v3.3）；静态常量，决定查找精度与内存。</summary>
    const int VHGrid = 144;
    /// <summary>顶点哈希桶头指针，长度 VHGrid³，-1 表示空桶；由 BuildVertexHash 写入，FindNearestVertex 读取。</summary>
    int[] _vhHead;
    /// <summary>顶点哈希链表下一节点，长度 = 顶点数；由 BuildVertexHash 写入，FindNearestVertex 读取。</summary>
    int[] _vhNext;

    // v3.4 邻接三角：每个顶点所在一圈三角形的「首索引」紧凑表，用来做面内重心插值。
    // 只取最近顶点的高程会让地表高度变成一块块 9.4m 的平台（顶点间距），
    // 草根就会浮空或埋进地里；插值后草根才真正贴在渲染出来的三角面上。
    /// <summary>每个顶点的邻接三角形在 _vtTri 中的起始下标，长度 n+1（CSR 风格）；由 BuildVertexTriangles 写入。</summary>
    int[] _vtStart;   // 长度 n+1
    /// <summary>每个顶点邻接三角形的首索引列表（每项 = _icoTris 里该三角形的首下标）；由 BuildVertexTriangles 写入。</summary>
    int[] _vtTri;     // 每项 = _icoTris 里该三角形的首下标

    /// <summary>v3.0：方向 → 最近顶点的均匀网格索引（只依赖方向，与高度无关）。</summary>
    /// <returns>void；会分配并填充 _vhHead / _vhNext 并调用 BuildVertexTriangles；已构建时直接返回。</returns>
    void BuildVertexHash()
    {
        if (_vhHead != null || Directions == null) return;
        int n = Directions.Length;
        _vhHead = new int[VHGrid * VHGrid * VHGrid];
        for (int i = 0; i < _vhHead.Length; i++) _vhHead[i] = -1;
        _vhNext = new int[n];
        for (int i = 0; i < n; i++)
        {
            Vector3 d = Directions[i];
            int k = CellIndex(d);
            _vhNext[i] = _vhHead[k];
            _vhHead[k] = i;
        }
        BuildVertexTriangles(n);
    }

    /// <summary>v3.4：把三角网转成「每个顶点所在三角形表」，供面内重心插值使用。</summary>
    /// <param name="n">顶点数，必须与 Directions 长度一致。</param>
    /// <returns>void；会写入 _vtStart（长度 n+1）与 _vtTri；三角网为空时直接返回。</returns>
    void BuildVertexTriangles(int n)
    {
        if (_icoTris == null || _icoTris.Length == 0) return;
        int triCount = _icoTris.Length / 3;
        var count = new int[n + 1];
        for (int t = 0; t < triCount; t++)
        {
            int b = t * 3;
            count[_icoTris[b]]++;
            count[_icoTris[b + 1]]++;
            count[_icoTris[b + 2]]++;
        }
        _vtStart = new int[n + 1];
        int sum = 0;
        for (int i = 0; i < n; i++) { _vtStart[i] = sum; sum += count[i]; }
        _vtStart[n] = sum;
        _vtTri = new int[sum];
        var cursor = new int[n];
        System.Array.Copy(_vtStart, cursor, n);
        for (int t = 0; t < triCount; t++)
        {
            int b = t * 3;
            _vtTri[cursor[_icoTris[b]]++] = b;
            _vtTri[cursor[_icoTris[b + 1]]++] = b;
            _vtTri[cursor[_icoTris[b + 2]]++] = b;
        }
    }

    /// <summary>
    /// v3.4：按「方向所在三角面」做重心插值，返回真实地表高度。
    /// 之前只取最近顶点，整个地面会被量化成 9.4m 的台阶，草根浮空/埋地都来自这里。
    /// </summary>
    /// <param name="dir">待采样的球面方向（本地坐标），内部按单位向量处理。</param>
    /// <param name="nearest">该方向最近的顶点下标，用于定位邻接三角形。</param>
    /// <returns>三角面重心插值后的高程（米，相对基准半径）；无邻接表或未命中时退回顶点高程。</returns>
    float InterpolatedElevation(Vector3 dir, int nearest)
    {
        if (_vtStart == null || _vtTri == null) return Elevation[nearest];
        int s0 = _vtStart[nearest], s1 = _vtStart[nearest + 1];
        for (int k = s0; k < s1; k++)
        {
            int b = _vtTri[k];
            int ia = _icoTris[b], ib = _icoTris[b + 1], ic = _icoTris[b + 2];
            Vector3 A = Directions[ia], B = Directions[ib], C = Directions[ic];
            float wa = Vector3.Dot(Vector3.Cross(B, C), dir);
            float wb = Vector3.Dot(Vector3.Cross(C, A), dir);
            float wc = Vector3.Dot(Vector3.Cross(A, B), dir);
            float wsum = wa + wb + wc;
            if (Mathf.Abs(wsum) < 1e-9f) continue;
            float inv = 1f / wsum;
            float na = wa * inv, nb = wb * inv, nc = wc * inv;
            if (na >= -1e-4f && nb >= -1e-4f && nc >= -1e-4f)
                return na * Elevation[ia] + nb * Elevation[ib] + nc * Elevation[ic];
        }
        return Elevation[nearest];
    }

    /// <summary>把单位方向映射到顶点哈希网格的线性下标。</summary>
    /// <param name="d">球面单位方向（本地坐标），分量应在 -1~1。</param>
    /// <returns>0 ~ VHGrid³-1 的桶下标（坐标均已钳制到网格内）。</returns>
    static int CellIndex(Vector3 d)
    {
        int x = Mathf.Clamp((int)((d.x * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);
        int y = Mathf.Clamp((int)((d.y * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);
        int z = Mathf.Clamp((int)((d.z * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);
        return (z * VHGrid + y) * VHGrid + x;
    }

    /// <summary>返回球面方向上最近的网格顶点下标（-1 表示未生成）。</summary>
    /// <param name="dir">查询方向（本地坐标），内部归一化，不能为零向量。</param>
    /// <returns>最近顶点的下标；星球未生成或哈希为空时返回 -1。</returns>
    public int FindNearestVertex(Vector3 dir)
    {
        BuildVertexHash();
        if (_vhHead == null || Directions == null || Directions.Length == 0) return -1;
        dir = dir.normalized;
        int cx = Mathf.Clamp((int)((dir.x * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);
        int cy = Mathf.Clamp((int)((dir.y * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);
        int cz = Mathf.Clamp((int)((dir.z * 0.5f + 0.5f) * VHGrid), 0, VHGrid - 1);

        int best = -1;
        float bestDot = -2f;
        for (int dz = -1; dz <= 1; dz++)
        {
            int z = cz + dz;
            if (z < 0 || z >= VHGrid) continue;
            for (int dy = -1; dy <= 1; dy++)
            {
                int y = cy + dy;
                if (y < 0 || y >= VHGrid) continue;
                for (int dx = -1; dx <= 1; dx++)
                {
                    int x = cx + dx;
                    if (x < 0 || x >= VHGrid) continue;
                    for (int i = _vhHead[(z * VHGrid + y) * VHGrid + x]; i >= 0; i = _vhNext[i])
                    {
                        float dot = Vector3.Dot(Directions[i], dir);
                        if (dot > bestDot) { bestDot = dot; best = i; }
                    }
                }
            }
        }
        return best;
    }

    /// <summary>相机防穿地用：返回方向（本地坐标）上三角面插值后的地表高程；未生成时返回 0。</summary>
    /// <param name="dir">查询方向（本地坐标），内部归一化，不能为零向量。</param>
    /// <returns>地表高程（米，相对基准半径）；未生成或找不到顶点时返回 0。</returns>
    public override float SampleElevation(Vector3 dir)
    {
        if (!IsBuilt || Directions == null || Elevation == null) return 0f;
        int i = FindNearestVertex(dir);
        if (i < 0) return 0f;
        return InterpolatedElevation(dir.normalized, i);
    }

    /// <summary>v3.0：给草地渲染提供“这里地表多高、能不能长草”。</summary>
    /// <param name="dir">查询方向（本地坐标），内部归一化，不能为零向量。</param>
    /// <returns>地表采样结果；valid = false 时其余字段不可用（elevation = 0、grass = 0、shoreDist = -1）。</returns>
    public GroundSample SampleGround(Vector3 dir)
    {
        var g = new GroundSample { shoreDist = -1f };
        dir = dir.normalized;
        int i = FindNearestVertex(dir);
        if (i < 0) return g;
        g.valid = true;
        // v3.4：高度必须取「三角面重心插值」，不能取最近顶点——
        // 8 级细分顶点间距 9.4m，取顶点高程会把地表量化成 9.4m 台阶，草根就会浮空或埋地。
        g.elevation = InterpolatedElevation(dir, i);
        g.wet = Wet != null && Wet[i];
        g.shoreDist = _shoreDist != null ? _shoreDist[i] : -1f;
        g.fertility = (_fertility != null && i < _fertility.Length) ? _fertility[i] : 0f;

        if (g.wet || g.elevation <= waterLevel + 0.35f || g.shoreDist < 14f) return g;
        float arid = (_aridVal != null && i < _aridVal.Length) ? _aridVal[i] : 1f;
        float a = 1f - SmoothStep01(Mathf.InverseLerp(_aridCut - 0.035f, _aridCut + 0.01f, arid));
        a *= SmoothRange(14f, 45f, g.shoreDist);   // 沙滩带留空，草从离岸 14m 起渐入
        // v3.9：矿脉是裸岩资源区，不长草。阈值与地表着色器的矿脉高亮一致（0.35~0.72），
        // 保证「看得见橙色矿脉」的地方和「没有草」的地方是同一片区域。
        float ore = (_oreMask != null && i < _oreMask.Length) ? _oreMask[i] : 0f;
        a *= 1f - SmoothStep01(Mathf.InverseLerp(0.35f, 0.72f, ore));
        g.grass = Mathf.Clamp01(a);
        return g;
    }

    /// <summary>v3.0：取景脚本挑草地用的顶点级判定（与 SampleGround 同规则）。</summary>
    /// <param name="i">顶点下标，范围 0~顶点数-1；越界或数据未生成返回 false。</param>
    /// <returns>true = 该顶点在水面以上、离岸 ≥ 45m 且属于草地；false = 水下 / 沙滩 / 荒漠。</returns>
    public bool IsGrassVertex(int i)
    {
        if (Wet == null || _aridVal == null || i < 0 || i >= Wet.Length) return false;
        if (Wet[i] || Elevation[i] <= waterLevel + 0.35f) return false;
        if (_shoreDist != null && _shoreDist[i] < 45f) return false;
        // v3.9：矿脉区域不长草（与 SampleGround 同一阈值）
        if (_oreMask != null && i < _oreMask.Length && _oreMask[i] >= 0.53f) return false;
        return _aridVal[i] < _aridCut - 0.035f;
    }

    /// <summary>按 12 个大区域色块对方向做平滑加权，得到区域底色。</summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>加权后的区域底色；不在任何区域时返回 GrassLight。</returns>
    Color RegionColor(Vector3 d)
    {
        float accR = 0f, accG = 0f, accB = 0f, wsum = 0f;
        for (int k = 0; k < 12; k++)
        {
            float lat = RegionSpecs[k, 0], lon = RegionSpecs[k, 1];
            float halfDeg = RegionSpecs[k, 2], hard = RegionSpecs[k, 3];
            Vector3 center = LatLonDir(lat, lon);
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(d, center), -1f, 1f));
            float halfAng = halfDeg * Mathf.Deg2Rad;
            // hard: 0=大范围柔和, 1=中等, 2=核心稍实；所有档位都保留柔和边缘，避免出现多边形硬边
            // v1.2.1：核心区扩大（0.45~0.80），边界收窄，色块之间不再互相渗透成一片
            float coreFrac = Mathf.Lerp(0.45f, 0.80f, Mathf.Clamp01(hard / 2f));
            float core = halfAng * coreFrac;
            float w;
            if (ang <= core) w = 1f;
            else if (ang >= halfAng) w = 0f;
            else w = 1f - SmoothStep01((ang - core) / Mathf.Max(1e-9f, halfAng - core));
            if (w <= 0f) continue;
            Color c = RegionSpecs[k, 3] < 0.5f ? GrassLight : (RegionSpecs[k, 3] < 1.5f ? GrassDark : Color.Lerp(GrassDark, Steppe, 0.25f));
            accR += c.r * w; accG += c.g * w; accB += c.b * w; wsum += w;
        }
        if (wsum < 1e-6f) return GrassLight;
        float baseW = Mathf.Max(0f, 1f - wsum);
        float denom = wsum + baseW;
        return new Color(
            (accR + GrassLight.r * baseW) / denom,
            (accG + GrassLight.g * baseW) / denom,
            (accB + GrassLight.b * baseW) / denom);
    }

    /// <summary>
    /// v5.0：四洲地表色。只做轻微色相偏移，保持 v3.x 明快画风：
    /// 晨曦=明亮草甸，翡翠=深绿雨林，赤铜=橄榄干草原，霜脊=冷绿并带南缘冻土。
    /// </summary>
    /// <param name="d">球面单位方向（本地坐标），不能为零向量。</param>
    /// <returns>该方向的基础草色（未叠加荒漠/岩石/雪等后续规则）。</returns>
    Color RegionColorV5(Vector3 d)
    {
        int ci = V5ContinentIndex(d);
        float n = Fbm(d * 3.2f, seed + 751f, 2);
        float n2 = Fbm(d * 7.5f, seed + 757f, 2);
        Color c;
        switch (ci)
        {
            case 0: // 晨曦：温带粮仓，亮黄绿
                c = Color.Lerp(GrassLight, Steppe, 0.18f + n * 0.22f);
                break;
            case 1: // 翡翠：热带雨林，深饱和绿
                c = Color.Lerp(GrassDark, new Color(0.28f, 0.68f, 0.26f), 0.35f + n * 0.35f);
                break;
            case 2: // 赤铜：草原-荒漠过渡，橄榄干草黄
                c = Color.Lerp(Steppe, new Color(0.70f, 0.72f, 0.40f), 0.25f + n * 0.30f);
                break;
            default: // 霜脊：寒温带，冷绿偏青
                c = Color.Lerp(GrassDark, new Color(0.42f, 0.66f, 0.50f), 0.30f + n * 0.35f);
                break;
        }
        float shade = 0.96f + n2 * 0.08f;
        c = new Color(c.r * shade, c.g * shade, c.b * shade);

        float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
        float cold = SmoothRange(80f, 89f, Mathf.Abs(lat));
        return Color.Lerp(c, Snow, cold);
    }

    /// <summary>把输入钳制到 0~1 后做三次平滑（smoothstep）。</summary>
    /// <param name="t">输入值，任意实数（内部钳制到 0~1）。</param>
    /// <returns>平滑权重 0~1。</returns>
    static float SmoothStep01(float t)
    {
        t = Mathf.Clamp01(t);
        return t * t * (3f - 2f * t);
    }

    /// <summary>在 [a,b] 区间内做平滑插值（0→1），避免误用 Mathf.SmoothStep 的值语义。</summary>
    /// <param name="a">区间下界（含）。</param>
    /// <param name="b">区间上界（含），必须大于 a。</param>
    /// <param name="x">输入值。</param>
    /// <returns>平滑权重：x ≤ a 时为 0，x ≥ b 时为 1。</returns>
    static float SmoothRange(float a, float b, float x)
    {
        return SmoothStep01(Mathf.InverseLerp(a, b, x));
    }

    /// <summary>把经纬度（度）转换为本地坐标系的单位方向。</summary>
    /// <param name="latDeg">纬度（度），范围 -90~90。</param>
    /// <param name="lonDeg">经度（度），范围不限（内部按三角函数周期处理）。</param>
    /// <returns>对应的单位方向向量。</returns>
    static Vector3 LatLonDir(float latDeg, float lonDeg)
    {
        float la = latDeg * Mathf.Deg2Rad, lo = lonDeg * Mathf.Deg2Rad;
        float cl = Mathf.Cos(la);
        return new Vector3(cl * Mathf.Cos(lo), Mathf.Sin(la), cl * Mathf.Sin(lo));
    }

    // ------------------------------------------------------------------ 水 / 树

    /// <summary>创建 / 刷新水面网格：复用球面拓扑，顶点色 r 存归一化水深、g 存归一化离岸距离。</summary>
    /// <returns>void；会创建 Water 子物体与 PlanetWater 网格并写入顶点 / 颜色，必须在主线程调用。</returns>
    void BuildWaterObject()
    {
        if (_waterGo == null)
        {
            _waterGo = new GameObject("Water");
            _waterGo.transform.SetParent(transform, false);
            _waterGo.AddComponent<MeshFilter>();
            var mr = _waterGo.AddComponent<MeshRenderer>();
            mr.sharedMaterial = waterMaterial;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        // v2.1：水面直接复用孪生网格拓扑，每个顶点色 r 通道存该处水深（0~120m 归一化），
        // g 通道存离岸距离（0~120m 归一化）——着色器据此在岸边画一圈更亮更透的浅水带。
        int vn = Directions.Length;
        var verts = new Vector3[vn];
        var cols = new Color[vn];
        for (int i = 0; i < vn; i++)
        {
            verts[i] = Directions[i] * (radius + waterLevel);
            float depth = Mathf.Max(0f, waterLevel - Elevation[i]);
            float shore = _shoreDist != null ? Mathf.Clamp01(_shoreDist[i] / 120f) : 1f;
            cols[i] = new Color(Mathf.Clamp01(depth / 120f), shore, 0f, 1f);
        }
        var mesh = _waterGo.GetComponent<MeshFilter>().sharedMesh;
        if (mesh == null)
        {
            mesh = new Mesh { name = "PlanetWater" };
            mesh.indexFormat = IndexFormat.UInt32;
            _waterGo.GetComponent<MeshFilter>().sharedMesh = mesh;
        }
        mesh.Clear();
        mesh.indexFormat = IndexFormat.UInt32;
        mesh.vertices = verts;
        mesh.triangles = _icoTris;
        mesh.colors = cols;
        mesh.RecalculateNormals();
        mesh.bounds = new Bounds(Vector3.zero, Vector3.one * (radius * 2.2f));
    }

    /// <summary>树种网格模板：`TreeV310.ProceduralTreeMeshCore` 生成的单位高度（1m）程序化树，实例按树高缩放。</summary>
    struct TreeMeshTemplate
    {
        /// <summary>模板顶点（单位树高，本地 Y 向上）。</summary>
        public Vector3[] verts;
        /// <summary>模板顶点色（叶 / 干已按品种上色）。</summary>
        public Color[] colors;
        /// <summary>模板法线（已做外向柔和，必须逐实例搬用；重建法线会按三角形绕序算出朝内的法线，整棵树变黑）。</summary>
        public Vector3[] normals;
        /// <summary>模板三角形索引。</summary>
        public int[] tris;
    }

    /// <summary>模板缓存：key = 树种 * 4 + 变体号；重建树木时复用，不重复建网格。</summary>
    readonly Dictionary<int, TreeMeshTemplate> _treeTemplates = new Dictionary<int, TreeMeshTemplate>();

    /// <summary>取（或首次生成）某树种某变体的单位树模板。</summary>
    /// <param name="species">树种。</param>
    /// <param name="variant">个体变体号 0~1；不同变体的树冠随机种子不同。</param>
    /// <returns>可复用的模板数据（顶点 / 颜色 / 索引）。</returns>
    TreeMeshTemplate GetTreeTemplate(TreeSpeciesId species, int variant)
    {
        int key = (int)species * 4 + variant;
        if (_treeTemplates.TryGetValue(key, out TreeMeshTemplate tpl) && tpl.verts != null) return tpl;

        Mesh mesh = ProceduralTreeMeshCore.Build(species, new TreeBuildParams
        {
            unitNormalized = true,
            heightScale = 1f,
            absoluteHeightM = 0f,
            trunkRadiusScale = 1f,
            canopyScale = 1f,
            leafColor = new Color(0f, 0f, 0f, 0f),
            foliageAmount = 1f,
            season = TreeSeason.SpringSummer,
            seed = 9001 + key * 131,
        });
        tpl = new TreeMeshTemplate
        {
            verts = mesh.vertices,
            colors = mesh.colors,
            normals = mesh.normals,
            tris = mesh.triangles,
        };
        UnityEngine.Object.DestroyImmediate(mesh);
        _treeTemplates[key] = tpl;
        return tpl;
    }

    /// <summary>把 _trees 里每棵树实例化为对应树种的程序化网格并拼成一个树木网格。</summary>
    /// <returns>void；会创建 Trees 子物体与 PlanetTrees 网格，树根按微地形贴合地表，必须在主线程调用。</returns>
    void BuildTreeObject()
    {
        if (_treesGo == null)
        {
            _treesGo = new GameObject("Trees");
            _treesGo.transform.SetParent(transform, false);
            _treesGo.AddComponent<MeshFilter>();
            var mr = _treesGo.AddComponent<MeshRenderer>();
            mr.sharedMaterial = treeMaterial;
            // 星球全景下 Soft 树影会被滤成大块泥斑/死青，误读成「土地改色」；近景阴影以后再开。
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        int estimate = Mathf.Max(64, _trees.Count) * 340;
        var allVerts = new List<Vector3>(estimate);
        var allCols = new List<Color>(estimate);
        var allNormals = new List<Vector3>(estimate);
        var allTris = new List<int>(estimate * 2);

        for (int i = 0; i < _trees.Count; i++)
        {
            TreeSpec t = _trees[i];
            // 树根贴着陆地网格顶点走，避免重算微地形导致埋树/浮空
            Vector3 pos = t.dir * (TreeGroundRadius(t.dir) - 0.4f);

            // 生长方向 + 轻微歪斜（0~3°）+ 随机自转。
            // 自转必须绕「模板自身的 Y 轴」：此刻还没 align，模板仍是 +Y 朝上的局部坐标；
            // 若绕世界轴 axis 转（上一版写法），等于把树按 yaw 掰倒，整片林子会东倒西歪。
            Vector3 up = t.dir;
            Vector3 tangent = Vector3.Cross(up, Mathf.Abs(up.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 tangent2 = Vector3.Cross(up, tangent);
            float yaw = TreeHash(t.dir.x, t.dir.y, t.dir.z, 77) * Mathf.PI * 2f;
            float lean = (TreeHash(t.dir.z, t.dir.x, t.dir.y, 78) - 0.5f) * 0.055f;
            Vector3 axis = (up + (tangent * Mathf.Cos(yaw) + tangent2 * Mathf.Sin(yaw)) * lean).normalized;
            Quaternion align = Quaternion.FromToRotation(Vector3.up, axis);
            Quaternion spin = Quaternion.AngleAxis(yaw * Mathf.Rad2Deg, Vector3.up);

            TreeMeshTemplate tpl = GetTreeTemplate(t.species, t.variant);
            Vector3[] tv = tpl.verts;
            Color[] tc = tpl.colors;
            Vector3[] tn = tpl.normals;
            int[] tt = tpl.tris;
            // 个体间再给 0.85~1.15 的高度差：同种树在近景里不会像复制粘贴。
            // 写回 TreeSpec：TreeHeightAt / 取景算高度必须与真实网格一致，否则主体会跑出画幅。
            float h = t.height * (0.85f + TreeHash(t.dir.y, t.dir.z, t.dir.x, 81) * 0.30f);
            t.height = h;
            _trees[i] = t;
            // 整体压暗一档：树冠是低模大色块，亮度和草地持平时远景会读成「白绿噪点」而不是森林
            float shade = 0.86f + TreeHash(t.dir.x, t.dir.z, t.dir.y, 79) * 0.16f;
            // 叶色去饱和：直接用 profile 里的高饱和绿，近景会变成荧光塑料。
            // 往灰绿方向拉 18%，再加 ±4% 的冷暖漂移，同种树之间也有差别。
            float warm = (TreeHash(t.dir.z, t.dir.y, t.dir.x, 83) - 0.5f) * 0.08f;
            int baseIdx = allVerts.Count;
            for (int v = 0; v < tv.Length; v++)
            {
                allVerts.Add(pos + align * (spin * (tv[v] * h)));
                allNormals.Add(align * (spin * tn[v]));
                Color c = tc[v];
                float lum = c.r * 0.30f + c.g * 0.59f + c.b * 0.11f;
                c = Color.Lerp(new Color(lum, lum, lum, 1f), c, 0.82f);
                c = new Color(c.r * (1f + warm), c.g, c.b * (1f - warm), 1f);
                allCols.Add(new Color(
                    Mathf.Clamp01(c.r * shade),
                    Mathf.Clamp01(c.g * shade),
                    Mathf.Clamp01(c.b * shade), 1f));
            }
            for (int k = 0; k < tt.Length; k++) allTris.Add(baseIdx + tt[k]);
        }

        var mesh = _treesGo.GetComponent<MeshFilter>().sharedMesh;
        if (mesh == null)
        {
            mesh = new Mesh { name = "PlanetTrees" };
            mesh.indexFormat = IndexFormat.UInt32;
            _treesGo.GetComponent<MeshFilter>().sharedMesh = mesh;
        }
        mesh.Clear();
        mesh.indexFormat = IndexFormat.UInt32;
        mesh.SetVertices(allVerts);
        mesh.SetColors(allCols);
        mesh.SetNormals(allNormals);
        mesh.SetTriangles(allTris, 0);
        mesh.bounds = new Bounds(Vector3.zero, Vector3.one * (radius * 2.2f));
        Debug.Log($"[Trees] mesh verts={allVerts.Count} tris={allTris.Count / 3} species={_treeTemplates.Count} templates");
    }
}
