using UnityEngine;

/// <summary>
/// 戴森球式星球相机参数（距离系数 → 高度 / 默认俯仰）。
/// </summary>
[CreateAssetMenu(menuName = "StellarEra/Planet Camera Config", fileName = "PlanetCameraConfig")]
public class PlanetCameraConfig : ScriptableObject
{
    [Header("Scale")]
    public float planetRadius = 1000f;
    public float altMin = 55f;
    public float altMax = 3200f;
    public float fieldOfView = 35f;

    [Header("Pitch (deg, down from local horizon)")]
    public float pitchNear = 32f;
    public float pitchFar = 84f;
    public float pitchUserNearMax = 28f;
    public float pitchUserFarMax = 6f;

    [Header("Focus blend toward planet center when zoomed out")]
    [Range(0f, 1f)] public float focusBlendStartT = 0.45f;
    [Range(0f, 1f)] public float focusBlendStrength = 0.9f;

    [Header("Smoothing")]
    public float zoomSmoothTime = 0.18f;
    public float orbitSmoothTime = 0.08f;

    [Header("Input")]
    public float zoomScrollStep = 0.045f;
    public float dragDegreesPerPixel = 0.18f;

    public static PlanetCameraConfig CreateRuntimeDefaults()
    {
        var c = CreateInstance<PlanetCameraConfig>();
        c.name = "PlanetCameraConfig_Runtime";
        return c;
    }

    public float LogAltitude(float t)
    {
        t = Mathf.Clamp01(t);
        if (altMin <= 0.01f) return Mathf.Lerp(altMin, altMax, t);
        return altMin * Mathf.Pow(altMax / altMin, t);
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

    public float FocusBlend(float t)
    {
        t = Mathf.Clamp01(t);
        if (t <= focusBlendStartT) return 0f;
        float u = Mathf.InverseLerp(focusBlendStartT, 1f, t);
        return Mathf.SmoothStep(0f, 1f, u) * focusBlendStrength;
    }
}
