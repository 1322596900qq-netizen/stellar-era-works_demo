using UnityEngine;

/// <summary>
/// 戴森球式星球相机参数：只放与星球尺度无关的构图 / 平滑 / 输入项。
/// 随星球半径变化的高度、俯仰、防穿地间隙见 PlanetZoomProfile。
/// </summary>
[CreateAssetMenu(menuName = "StellarEra/Planet Camera Config", fileName = "PlanetCameraConfig")]
public class PlanetCameraConfig : ScriptableObject
{
    [Header("Scale")]
    public float planetRadius = 2000f;
    public float fieldOfView = 35f;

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

    public float FocusBlend(float t)
    {
        t = Mathf.Clamp01(t);
        if (t <= focusBlendStartT) return 0f;
        float u = Mathf.InverseLerp(focusBlendStartT, 1f, t);
        return Mathf.SmoothStep(0f, 1f, u) * focusBlendStrength;
    }
}
