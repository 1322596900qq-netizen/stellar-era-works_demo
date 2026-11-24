using UnityEngine;

/// <summary>
/// 伪太阳 / 真光影晨昏可调配置（Config 层，ScriptableObject）。
/// 职责：集中白昼色温、晨昏/黎明带宽、阴影预算、贴地夕阳环境与太阳球亮度等参数，供 PseudoSunLightManager 读写并推到 Shader 全局量。
/// 不做：不持有运行时太阳方向、不创建灯光、不读输入。
/// 依赖：仅 UnityEngine；枚举来自 Common（CelestialShadowCascadeCount / CelestialShadowMapQuality）。
/// 被谁调用：PseudoSunLightManager（缺省时 CreateRuntimeDefaults）；审核通过后可落盘 Assets/Settings。
/// 线程：ScriptableObject 仅主线程访问。
/// </summary>
[CreateAssetMenu(menuName = "StellarEra/Celestial Lighting Config", fileName = "CelestialLightingConfig")]
public class CelestialLightingConfig : ScriptableObject
{
    // -------------------------------------------------------------------------
    // 白昼平行光（约 5500–6500K：白略黄；禁止整盏染成黄昏橙）
    // -------------------------------------------------------------------------

    /// <summary>
    /// 白昼直射光颜色（线性近似），默认 (1, 0.97, 0.90)。
    /// 取值依据：正午日光约 5500–6500K，白略偏黄；2026-11-22 由过暖橙改为近白。
    /// </summary>
    [Header("Day light (≈5500–6500K)")]
    public Color sunColorDay = new Color(1f, 0.97f, 0.90f, 1f);

    /// <summary>
    /// 白昼环境光颜色，默认 (0.33, 0.36, 0.40)。
    /// 2026-11-24 修正：工程由 Linear 回退 Gamma 后，原 0.11 是「线性值」，换算成 sRGB 约 0.37；
    /// 直接沿用 0.11 会让背光面/地表压得过暗（人物发黑）。这里按 Gamma 空间重新标定为 sRGB 值。
    /// </summary>
    public Color ambientDay = new Color(0.33f, 0.36f, 0.40f, 1f);

    /// <summary>
    /// 平行光强度（无量纲），默认 0.85。
    /// 取值依据（2026-11-24 修正）：项目全部艺术基准图（星球森林 v5.1 六视图 / 近景）都是在场景灯
    /// 0.85 下出的；运行时原用 1.35，再叠加 Fill 补光 0.32 = 1.67 倍直射，而 VertexColorLit 把顶点色
    /// 直接当 albedo（不再 sRGB 转换），浅色裸地/水面会整片打爆成白。改回 0.85 与基准图对齐。
    /// </summary>
    [Min(0f)] public float sunIntensity = 0.85f;

    /// <summary>
    /// 是否写入 RenderSettings.ambientLight，默认 true。
    /// </summary>
    public bool applyAmbient = true;

    // -------------------------------------------------------------------------
    // 晨昏 / 黎明（仅 N·L 窄带；带宽相对初版 ±8° 为 3 倍 ≈ ±24°）
    // -------------------------------------------------------------------------

    /// <summary>
    /// 晨昏峰值橘黄参考（对齐 preview_05 夕阳橙，约 2500–3500K），默认 (1, 0.55, 0.22)。
    /// 用途：天空/地表晨昏最暖端（橘黄，非红）；平行光本身不整盏使用此色。
    /// 调整记录：2026-11-22 峰值对齐 preview_05 橘黄；避免偏红尖峰与突兀跳变。
    /// </summary>
    [Header("Dusk / dawn (N·L band only)")]
    public Color sunColorDusk = new Color(0.90f, 0.33f, 0.12f, 1f);

    /// <summary>
    /// 贴地夕阳时环境光颜色，默认 (0.16, 0.08, 0.09)（Gamma 空间 sRGB 值，随 ambientDay 同步标定）。
    /// </summary>
    public Color ambientDusk = new Color(0.16f, 0.08f, 0.09f, 1f);

    /// <summary>
    /// 晨昏/黎明 N·L 半宽（无量纲，|N·L| 阈值），默认 0.42（约 ±24°）。
    /// 取值依据：相对初版窄带 0.14 的 3 倍；2026-11-22 撤回再 +50%（曾 0.63）。
    /// </summary>
    [Range(0.05f, 1f)] public float duskNdlHalfWidth = 0.42f;

    /// <summary>
    /// 夜侧开始参与晨昏暖的最低 N·L，默认 -0.15（与半宽 0.42 配套）。
    /// </summary>
    [Range(-0.5f, 0.2f)] public float duskNightStartNdl = -0.15f;

    /// <summary>
    /// 地表晨昏暖色混合强度（0~1），默认 0.82。
    /// </summary>
    [Range(0f, 1f)] public float duskWarmBlend = 0.82f;

    /// <summary>
    /// 地表晨昏暖 tint（乘在 albedo 上），默认 (1.55, 0.55, 0.18)，峰值更橙。
    /// </summary>
    public Color duskWarmTint = new Color(1.25f, 0.48f, 0.22f, 1f);

    /// <summary>
    /// 半球 shade 的 smoothstep 低端 N·L，默认 -0.08。
    /// </summary>
    public float shadeNdlLow = -0.08f;

    /// <summary>
    /// 半球 shade 的 smoothstep 高端 N·L，默认 0.20。
    /// </summary>
    public float shadeNdlHigh = 0.20f;

    /// <summary>
    /// 夜侧环境底相对 albedo 的倍率，默认 0.045（无光≠蓝黑盖子）。
    /// </summary>
    [Range(0f, 0.2f)] public float nightAmbFloor = 0.045f;

    /// <summary>
    /// 天空晨昏暖带半宽（与 duskNdlHalfWidth 同语义），默认 0.42。
    /// </summary>
    [Range(0.05f, 1f)] public float skyTermHalfWidth = 0.42f;

    /// <summary>
    /// 天空晨昏暖色混合强度（0~1），默认 0.72；蓝→金黄→橘黄柔和过渡。
    /// </summary>
    [Range(0f, 1f)] public float skyTermBlend = 0.82f;

    /// <summary>
    /// 太空视角天空暖色中段（金黄→橘黄底），默认 (1, 0.72, 0.34)；贴地再向峰值推。
    /// </summary>
    public Color skySunsetBase = new Color(0.88f, 0.40f, 0.18f, 1f);

    /// <summary>
    /// 天空金黄中段色，默认 (1, 0.78, 0.42)；蓝→金黄过渡用。
    /// </summary>
    public Color skyGoldRgb = new Color(0.92f, 0.55f, 0.28f, 1f);

    /// <summary>
    /// 天空橘黄中后段色，默认 (1, 0.62, 0.28)；金黄→橘黄过渡用。
    /// </summary>
    public Color skyAmberRgb = new Color(0.90f, 0.40f, 0.16f, 1f);

    /// <summary>
    /// 天空峰值轻乘（近白，避免压成红），默认 (1.05, 0.95, 0.85)。
    /// </summary>
    public Color skySunsetRgbMul = new Color(1.0f, 0.88f, 0.75f, 1f);

    // -------------------------------------------------------------------------
    // 贴地夕阳环境（不改平行光色；仅抬 ambient / 天空）
    // -------------------------------------------------------------------------

    /// <summary>
    /// 判定「贴地」的高度下限（米）：低于此全算贴地，默认 80。
    /// </summary>
    [Header("Near-ground dusk ambient (does not tint directional light)")]
    public float nearGroundAltFullMeters = 80f;

    /// <summary>
    /// 判定「贴地」的高度上限（米）：高于此不算贴地，默认 400。
    /// </summary>
    public float nearGroundAltNoneMeters = 400f;

    /// <summary>
    /// 贴地 + 低太阳时 ambient 向 ambientDusk 的混合上限，默认 0.55。
    /// </summary>
    [Range(0f, 1f)] public float groundDuskAmbientBlend = 0.55f;

    /// <summary>
    /// 贴地夕阳天空向 sunColorDusk 推浓的混合上限，默认 0.90。
    /// </summary>
    [Range(0f, 1f)] public float groundDuskSkyBlend = 0.90f;

    /// <summary>
    /// 当地太阳高度角：低于此开始算「低太阳」（点积），默认 0.02。
    /// </summary>
    public float sunElevDuskFull = 0.02f;

    /// <summary>
    /// 当地太阳高度角：高于此不算低太阳，默认 0.18。
    /// </summary>
    public float sunElevDuskNone = 0.18f;

    // -------------------------------------------------------------------------
    // 软阴影 GPU 预算（目标增量 ≤1ms @1080p）
    // -------------------------------------------------------------------------

    /// <summary>
    /// 阴影距离（米），默认 1800：够近景树影拉长，又压 GPU。
    /// 取值依据：v4.1 可行性 0.4～0.9ms；过小无长影，过大超 1ms。
    /// </summary>
    [Header("Soft shadow budget")]
    [Min(100f)] public float shadowDistanceMeters = 1800f;

    /// <summary>
    /// 贴地视角阴影距离（米），默认 160：短距 → 阴影图 texel 更密，压 Soft 栅格感。
    /// PseudoSun 按相机高度在 near↔far 之间插值。
    /// </summary>
    [Min(40f)] public float shadowDistanceNearMeters = 160f;

    /// <summary>
    /// 阴影距离夹取下限（米），默认 80（允许贴地短距）。
    /// </summary>
    public float shadowDistanceMinMeters = 80f;

    /// <summary>
    /// 阴影距离夹取上限（米），默认 4000。
    /// </summary>
    public float shadowDistanceMaxMeters = 4000f;

    /// <summary>
    /// 贴地→远距阴影距离插值的高度下限（米），默认 35。
    /// </summary>
    public float shadowDistAltFullMeters = 35f;

    /// <summary>
    /// 贴地→远距阴影距离插值的高度上限（米），默认 320。
    /// </summary>
    public float shadowDistAltNoneMeters = 320f;

    /// <summary>
    /// 阴影图分辨率档，默认 High（贴地 texel 更细）。
    /// </summary>
    public CelestialShadowMapQuality shadowMapQuality = CelestialShadowMapQuality.High;

    /// <summary>
    /// 阴影级联数，默认 Two。
    /// </summary>
    public CelestialShadowCascadeCount shadowCascades = CelestialShadowCascadeCount.Two;

    /// <summary>
    /// 软阴影强度（0~1），默认 0.88。
    /// </summary>
    [Range(0f, 1f)] public float shadowStrength = 0.88f;

    /// <summary>
    /// 阴影深度 Bias，默认 0.055（略抬，压 acne；陆地已不自投影）。
    /// </summary>
    public float shadowBias = 0.055f;

    /// <summary>
    /// 阴影法线 Bias，默认 0.4。
    /// </summary>
    public float shadowNormalBias = 0.4f;

    // -------------------------------------------------------------------------
    // 太阳球体（角径由 CelestialScaleConstants；此处只调观感）
    // -------------------------------------------------------------------------

    /// <summary>
    /// 是否绘制角径太阳球，默认 true。
    /// </summary>
    [Header("Sun disk")]
    public bool drawSunDisk = true;

    /// <summary>
    /// 太阳球 Unlit 颜色（可超 1 表示更亮），默认 (1.6, 1.35, 0.85)。
    /// </summary>
    public Color sunDiskColor = new Color(1.6f, 1.35f, 0.85f, 1f);

    /// <summary>
    /// 太阳球放置距离相对 farClip 的比例，默认 0.92。
    /// </summary>
    [Range(0.5f, 0.99f)] public float sunDiskFarClipFrac = 0.92f;

    /// <summary>
    /// 太阳球放置距离硬上限（米），默认 90000。
    /// </summary>
    public float sunDiskPlaceMaxMeters = 90000f;

    /// <summary>
    /// 创建运行时兜底配置（场景未指定资产时），不写盘。
    /// </summary>
    /// <returns>新建实例，字段为代码默认值。</returns>
    public static CelestialLightingConfig CreateRuntimeDefaults()
    {
        var c = CreateInstance<CelestialLightingConfig>();
        c.name = "CelestialLightingConfig_Runtime";
        return c;
    }

    /// <summary>
    /// 把晨昏/半球参数推到 Shader 全局量（地表 / 水面 / 天空共用）。
    /// </summary>
    /// <returns>void；主线程调用。</returns>
    public void PushShaderGlobals()
    {
        Shader.SetGlobalFloat("_DuskNdlHalfWidth", duskNdlHalfWidth);
        Shader.SetGlobalFloat("_DuskNightStartNdl", duskNightStartNdl);
        Shader.SetGlobalFloat("_DuskWarmBlend", duskWarmBlend);
        Shader.SetGlobalColor("_DuskWarmTint", duskWarmTint);
        Shader.SetGlobalFloat("_ShadeNdlLow", shadeNdlLow);
        Shader.SetGlobalFloat("_ShadeNdlHigh", shadeNdlHigh);
        Shader.SetGlobalFloat("_NightAmbFloor", nightAmbFloor);
        Shader.SetGlobalFloat("_SkyTermHalfWidth", skyTermHalfWidth);
        Shader.SetGlobalFloat("_SkyTermBlend", skyTermBlend);
        Shader.SetGlobalColor("_SkyGoldRgb", skyGoldRgb);
        Shader.SetGlobalColor("_SkyAmberRgb", skyAmberRgb);
        Shader.SetGlobalColor("_SkySunsetPeak", sunColorDusk);
        Shader.SetGlobalColor("_SkySunsetRgbMul", skySunsetRgbMul);
    }
}
