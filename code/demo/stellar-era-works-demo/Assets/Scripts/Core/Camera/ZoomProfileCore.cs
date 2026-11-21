using UnityEngine;

/// <summary>
/// 星球缩放的「视角方案」（Core 层）：只依赖星球半径 R 推导最近/最远高度、俯仰与防穿地间隙。
/// 一颗星球一个实例，换星球时调用 RefreshRadius(R) 即可套用量级匹配的缩放方案。
///
/// 是什么：纯参数 + 派生曲线计算器，内部只做 Mathf 数学运算，不持有相机、Transform 等场景对象。
/// 职责：按 planetRadius 计算 NearAltitude / FarAltitude / Clearance；给出缩放 t → 高度、t → 默认倾角、
///       倾角 → 星球全局模式权重、t → 用户俯仰上限、地表高程 → 相机最小球心距。
/// 不做：不读输入、不做平滑插值（平滑由 PlanetCameraManager 用 SmoothDamp 完成），不修改相机位姿。
/// 依赖：Common 层 PlanetCameraConstants 的固定阈值；被 PlanetCameraManager 作为序列化字段持有，
///       并由 PlanetOrbitPage 只读调用展示当前高度/倾角。
/// 约束：Core 层不得引用 UI/Manager；仅使用 UnityEngine 的 Mathf 与序列化特性（Header/Tooltip/Serializable），
///       无 Unity 对象引用，派生方法可在任意线程做纯计算；但字段随 PlanetCameraManager 一起序列化，发布后不要改名。
/// 详细推导见 docs/可行性方案/unity_星球相机/20261121-不同星球半径的缩放视角方案.md
/// </summary>
[System.Serializable]
public class ZoomProfileCore
{
    /// <summary>行星半径（米），默认 2000；由 Inspector 或 RefreshRadius 写入，是所有派生高度的基准量。</summary>
    [Header("星球半径（米）")]
    public float planetRadius = 2000f;

    /// <summary>最近观测高度系数（无量纲比例），默认 0.0008；由 Inspector 写入，与半径相乘得到原始近距高度。</summary>
    [Header("高度（相对半径，米）")]
    [Tooltip("最近观测高度 = clamp(R × ratio, min, max)")]
    public float nearAltitudeRatio = 0.0008f;
    /// <summary>最近观测高度下限（米），默认 1.2；由 Inspector 写入，防止小半径星球贴得过近。</summary>
    public float nearAltitudeMin = 1.2f;
    /// <summary>最近观测高度上限（米），默认 400；由 Inspector 写入，防止大半径星球近景拉得过远。</summary>
    public float nearAltitudeMax = 400f;

    /// <summary>最远观测高度倍率（相对半径的倍数），默认 3.2；由 Inspector 写入，3.2R 在 35° FOV 下整星约占画面 79%。</summary>
    [Tooltip("最远观测高度 = clamp(R × multiplier, min, max)；3.2R 在 35° FOV 下整星约占画面 79%")]
    public float farAltitudeMultiplier = 3.2f;
    /// <summary>最远观测高度下限（米），默认 900；由 Inspector 写入，保证小星球也能拉远看全貌。</summary>
    public float farAltitudeMin = 900f;
    /// <summary>最远观测高度上限（米），默认 120000；由 Inspector 写入，限制超大星球的相机距离。</summary>
    public float farAltitudeMax = 120000f;

    /// <summary>最近（t=0，贴地）时的默认倾角（度，向下为正），默认取 MaxZoomGroundPitchDeg = 20；由 Inspector 写入。</summary>
    [Header("俯仰（相对当地水平，向下为正）")]
    [Tooltip("最近（贴地）倾角：对齐规格 20°（PlanetCameraConstants.MaxZoomGroundPitchDeg）")]
    public float pitchNear = PlanetCameraConstants.MaxZoomGroundPitchDeg;
    /// <summary>最远（t=1，星球视角）时的默认倾角（度），默认 90；使用时会被 pitchMax 夹取以避开 LookRotation 退化。</summary>
    [Tooltip("最远（星球视角）倾角：对齐规格 90°，实际使用时会夹到 pitchMax 避免 LookRotation 退化")]
    public float pitchFar = 90f;
    /// <summary>相机倾角下限（度），默认取 MinPitchDeg = MaxZoomGroundPitchDeg = 20；最大缩放时继续上拖也不会更平。</summary>
    [Tooltip("近景也不低于该俯仰：最大缩放时锁死 20°，继续上拖不会更平")]
    public float pitchMin = PlanetCameraConstants.MinPitchDeg;
    /// <summary>相机倾角上限（度），默认取 MaxPitchDeg = 89.5；仅用于避开视线与上方向共线时的退化。</summary>
    public float pitchMax = PlanetCameraConstants.MaxPitchDeg;
    /// <summary>近景（t=0）允许用户额外上拖的最大俯仰偏移（度），默认 28；由 Inspector 写入。</summary>
    public float pitchUserNearMax = 28f;
    /// <summary>远景（t=1）允许用户额外上拖的最大俯仰偏移（度），默认 6；由 Inspector 写入，远景限制更小以免脱离构图。</summary>
    public float pitchUserFarMax = 6f;

    /// <summary>拖拽模式分界倾角（度，向下为正），默认取 ModeSwitchPitchDeg = 60；大于该值走星球全局模式，否则走地表绕轴模式。</summary>
    [Header("模式切换")]
    [Tooltip("倾角大于该值走「星球全局模式」（枢轴=球心，Google Earth 世界拖拽），小于等于走「地表旋转模式」（主轴=地心-P）")]
    public float planetModePitch = PlanetCameraConstants.ModeSwitchPitchDeg;
    /// <summary>模式切换过渡带半宽（度），默认取 ModeBlendHalfWidthDeg = 3；分界角 ± 该值内按权重混合两套手势。</summary>
    [Tooltip("切换过渡带的半宽（度）：分界角±该值之间混合两套手势，避免临界跳变")]
    public float modeBlendHalfWidth = PlanetCameraConstants.ModeBlendHalfWidthDeg;

    /// <summary>防穿地间隙系数（无量纲比例），默认 0.0005；由 Inspector 写入，与半径相乘得到原始安全间隙。</summary>
    [Header("防穿地间隙（相对半径，米）")]
    [Tooltip("最小球心距 = R + max(0, 地表高程) + clamp(R × ratio, min, max)")]
    public float clearanceRatio = 0.0005f;
    /// <summary>防穿地间隙下限（米），默认 0.8；由 Inspector 写入，保证贴地时仍有最小安全距离。</summary>
    public float clearanceMin = 0.8f;
    /// <summary>防穿地间隙上限（米），默认 400；由 Inspector 写入，避免大星球把相机推得过远。</summary>
    public float clearanceMax = 400f;

    /// <summary>最近观测高度（米），= clamp(R × nearAltitudeRatio, nearAltitudeMin, nearAltitudeMax)，只读派生值。</summary>
    public float NearAltitude => Mathf.Clamp(planetRadius * nearAltitudeRatio, nearAltitudeMin, nearAltitudeMax);
    /// <summary>最远观测高度（米），= clamp(R × farAltitudeMultiplier, farAltitudeMin, farAltitudeMax)，只读派生值。</summary>
    public float FarAltitude => Mathf.Clamp(planetRadius * farAltitudeMultiplier, farAltitudeMin, farAltitudeMax);
    /// <summary>防穿地间隙（米），= clamp(R × clearanceRatio, clearanceMin, clearanceMax)，只读派生值。</summary>
    public float Clearance => Mathf.Clamp(planetRadius * clearanceRatio, clearanceMin, clearanceMax);

    /// <summary>无参构造：供 Unity 序列化与 Inspector 默认实例使用，半径保持字段默认值 2000 米。</summary>
    /// <returns>构造函数无返回值；不修改任何字段。</returns>
    public ZoomProfileCore() { }

    /// <summary>按指定半径构造并立即套用缩放方案。</summary>
    /// <param name="radius">行星半径（米），须大于 0.01；否则忽略并保留默认 2000 米。</param>
    /// <returns>构造函数无返回值；会通过 RefreshRadius 写入 planetRadius。</returns>
    public ZoomProfileCore(float radius)
    {
        RefreshRadius(radius);
    }

    /// <summary>换星球（或星球尺寸变化）时刷新半径，方案内所有派生值随之改变。</summary>
    /// <param name="radius">新的行星半径（米），仅当大于 0.01 时才写入，避免除零/退化。</param>
    /// <returns>void；会修改 planetRadius 字段，之后 NearAltitude/FarAltitude/Clearance 立即变化。</returns>
    public void RefreshRadius(float radius)
    {
        if (radius > 0.01f) planetRadius = radius;
    }

    /// <summary>t=0 最近、t=1 最远，对数插值。</summary>
    /// <param name="t">缩放系数，0（最近贴地）~1（最远整星），越界会被 Clamp01。</param>
    /// <returns>相机离地高度（米）；近距值 ≤ 0.01 时退化为线性插值。</returns>
    public float LogAltitude(float t)
    {
        t = Mathf.Clamp01(t);
        float near = NearAltitude;
        float far = FarAltitude;
        if (near <= 0.01f) return Mathf.Lerp(near, far, t);
        return near * Mathf.Pow(far / near, t);
    }

    /// <summary>按缩放给出默认倾角（度，向下为正），近端 20° → 远端 90°，使用 SmoothStep 平滑端点。</summary>
    /// <param name="t">缩放系数，0（最近贴地）~1（最远整星），越界会被 Clamp01。</param>
    /// <returns>默认倾角（度）；取值范围由 pitchNear 到 pitchFar。</returns>
    public float DefaultPitch(float t)
    {
        t = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t));
        return Mathf.Lerp(pitchNear, pitchFar, t);
    }

    /// <summary>
    /// 当前缩放对应的倾角（度，向下为正）上，落在「星球全局模式」的权重。
    /// 1 = 完全全局（枢轴球心），0 = 完全地表（主轴=地心-P 连线），中间按过渡带平滑混合。
    /// </summary>
    /// <param name="pitchDeg">由缩放导出的有效倾角，单位度，通常取 DefaultPitch(t)。</param>
    /// <returns>0~1 的权重：倾角越大越接近 1。</returns>
    public float PlanetModeWeight(float pitchDeg)
    {
        float half = Mathf.Max(0.01f, modeBlendHalfWidth);
        return Mathf.SmoothStep(0f, 1f,
            Mathf.InverseLerp(planetModePitch - half, planetModePitch + half, pitchDeg));
    }

    /// <summary>按缩放给出用户可上拖的俯仰上限（度），近端 pitchUserNearMax → 远端 pitchUserFarMax，SmoothStep 平滑。</summary>
    /// <param name="t">缩放系数，0（最近贴地）~1（最远整星），越界会被 Clamp01。</param>
    /// <returns>当前缩放下的用户俯仰上限（度，正数），供 PlanetCameraManager 夹取 pitchUserDeg。</returns>
    public float PitchUserMax(float t)
    {
        t = Mathf.Clamp01(t);
        return Mathf.Lerp(pitchUserNearMax, pitchUserFarMax, Mathf.SmoothStep(0f, 1f, t));
    }

    /// <summary>相机相对球心的最小半径：基准球面 + 该方向地表高程 + 安全间隙。</summary>
    /// <param name="groundElevation">该方向的地表高程（米，相对基准球面），负值按 0 处理，可为 0。</param>
    /// <returns>相机到球心的最小距离（米），= planetRadius + max(0, 高程) + Clearance。</returns>
    public float MinCameraRadius(float groundElevation)
    {
        return planetRadius + Mathf.Max(0f, groundElevation) + Clearance;
    }
}
