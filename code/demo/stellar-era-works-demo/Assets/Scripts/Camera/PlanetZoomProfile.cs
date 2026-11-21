using UnityEngine;

/// <summary>
/// 星球缩放的「视角方案」：只依赖星球半径 R 推导最近/最远高度、俯仰与防穿地间隙。
/// 一颗星球一个实例，换星球时调用 RefreshRadius(R) 即可套用量级匹配的缩放方案。
/// 详细推导见 docs/可行性方案/unity_星球相机/20261121-不同星球半径的缩放视角方案.md
/// </summary>
[System.Serializable]
public class PlanetZoomProfile
{
    [Header("星球半径（米）")]
    public float planetRadius = 2000f;

    [Header("高度（相对半径，米）")]
    [Tooltip("最近观测高度 = clamp(R × ratio, min, max)")]
    public float nearAltitudeRatio = 0.0008f;
    public float nearAltitudeMin = 1.2f;
    public float nearAltitudeMax = 400f;

    [Tooltip("最远观测高度 = clamp(R × multiplier, min, max)；3.2R 在 35° FOV 下整星约占画面 79%")]
    public float farAltitudeMultiplier = 3.2f;
    public float farAltitudeMin = 900f;
    public float farAltitudeMax = 120000f;

    [Header("俯仰（相对当地水平，向下为正）")]
    [Tooltip("最近（贴地）倾角：对齐规格 20°（PlanetCameraConstants.MaxZoomGroundPitchDeg）")]
    public float pitchNear = PlanetCameraConstants.MaxZoomGroundPitchDeg;
    [Tooltip("最远（星球视角）倾角：对齐规格 90°，实际使用时会夹到 pitchMax 避免 LookRotation 退化")]
    public float pitchFar = 90f;
    [Tooltip("近景也不低于该俯仰：最大缩放时锁死 20°，继续上拖不会更平")]
    public float pitchMin = PlanetCameraConstants.MinPitchDeg;
    public float pitchMax = PlanetCameraConstants.MaxPitchDeg;
    public float pitchUserNearMax = 28f;
    public float pitchUserFarMax = 6f;

    [Header("模式切换")]
    [Tooltip("倾角大于该值走「星球全局模式」（枢轴=球心，Google Earth 世界拖拽），小于等于走「地表旋转模式」（主轴=地心-P）")]
    public float planetModePitch = PlanetCameraConstants.ModeSwitchPitchDeg;
    [Tooltip("切换过渡带的半宽（度）：分界角±该值之间混合两套手势，避免临界跳变")]
    public float modeBlendHalfWidth = PlanetCameraConstants.ModeBlendHalfWidthDeg;

    [Header("防穿地间隙（相对半径，米）")]
    [Tooltip("最小球心距 = R + max(0, 地表高程) + clamp(R × ratio, min, max)")]
    public float clearanceRatio = 0.0005f;
    public float clearanceMin = 0.8f;
    public float clearanceMax = 400f;

    public float NearAltitude => Mathf.Clamp(planetRadius * nearAltitudeRatio, nearAltitudeMin, nearAltitudeMax);
    public float FarAltitude => Mathf.Clamp(planetRadius * farAltitudeMultiplier, farAltitudeMin, farAltitudeMax);
    public float Clearance => Mathf.Clamp(planetRadius * clearanceRatio, clearanceMin, clearanceMax);

    public PlanetZoomProfile() { }

    public PlanetZoomProfile(float radius)
    {
        RefreshRadius(radius);
    }

    /// <summary>换星球（或星球尺寸变化）时刷新半径，方案内所有派生值随之改变。</summary>
    public void RefreshRadius(float radius)
    {
        if (radius > 0.01f) planetRadius = radius;
    }

    /// <summary>t=0 最近、t=1 最远，对数插值。</summary>
    public float LogAltitude(float t)
    {
        t = Mathf.Clamp01(t);
        float near = NearAltitude;
        float far = FarAltitude;
        if (near <= 0.01f) return Mathf.Lerp(near, far, t);
        return near * Mathf.Pow(far / near, t);
    }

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

    public float PitchUserMax(float t)
    {
        t = Mathf.Clamp01(t);
        return Mathf.Lerp(pitchUserNearMax, pitchUserFarMax, Mathf.SmoothStep(0f, 1f, t));
    }

    /// <summary>相机相对球心的最小半径：基准球面 + 该方向地表高程 + 安全间隙。</summary>
    public float MinCameraRadius(float groundElevation)
    {
        return planetRadius + Mathf.Max(0f, groundElevation) + Clearance;
    }
}
