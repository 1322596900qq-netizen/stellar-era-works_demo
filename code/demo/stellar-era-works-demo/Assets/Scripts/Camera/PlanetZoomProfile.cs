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
    public float nearAltitudeRatio = 0.055f;
    public float nearAltitudeMin = 12f;
    public float nearAltitudeMax = 400f;

    [Tooltip("最远观测高度 = clamp(R × multiplier, min, max)；3.2R 在 35° FOV 下整星约占画面 79%")]
    public float farAltitudeMultiplier = 3.2f;
    public float farAltitudeMin = 900f;
    public float farAltitudeMax = 120000f;

    [Header("俯仰（相对当地水平，向下为正）")]
    public float pitchNear = 32f;
    public float pitchFar = 84f;
    [Tooltip("近景也不低于该俯仰，避免相机贴着地表擦行")]
    public float pitchMin = 12f;
    public float pitchMax = 89.5f;
    public float pitchUserNearMax = 28f;
    public float pitchUserFarMax = 6f;

    [Header("防穿地间隙（相对半径，米）")]
    [Tooltip("最小球心距 = R + max(0, 地表高程) + clamp(R × ratio, min, max)")]
    public float clearanceRatio = 0.006f;
    public float clearanceMin = 6f;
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
