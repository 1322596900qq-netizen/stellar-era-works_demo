using UnityEngine;

/// <summary>
/// 戴森球式星球相机的可调配置（Config 层，ScriptableObject 资产）。
///
/// 是什么：与星球尺度无关的构图 / 平滑 / 输入参数集合，可在 Inspector 调、可被多个 Rig 共享。
/// 职责：提供 FOV、焦点向球心混合曲线、缩放/轨道阻尼时间、滚轮步长与拖拽灵敏度，以及星球半径兜底值。
/// 不做：不放随半径变化的高度/俯仰/防穿地间隙（见 ZoomProfileCore），不持有运行时状态、不做输入处理。
/// 依赖：仅 UnityEngine；被 PlanetCameraManager 以 config 字段引用，PlanetCameraInputController 读 zoomScrollStep / dragDegreesPerPixel。
/// 被谁调用：PlanetCameraManager.Awake 缺省时调用 CreateRuntimeDefaults 兜底；PlanetOrbitPage 间接读取。
/// 序列化：资产位于 Assets/Settings/PlanetCameraConfig.asset，场景按 GUID 引用；公开字段名参与序列化，发布后改名会丢已配数值。
/// 线程：ScriptableObject 属 Unity 对象，只允许主线程读写。
/// 随星球半径变化的高度、俯仰、防穿地间隙见 ZoomProfileCore。
/// </summary>
[CreateAssetMenu(menuName = "StellarEra/Planet Camera Config", fileName = "PlanetCameraConfig")]
public class PlanetCameraConfig : ScriptableObject
{
    /// <summary>星球半径（米），默认 2000；由 Inspector 写入，ResolvePlanetBounds 解析真实半径后会回写，作为找不到星球时的兜底值。</summary>
    [Header("Scale")]
    public float planetRadius = 2000f;
    /// <summary>相机垂直视场角（度），默认 35；由 Inspector 写入，运行时赋给 Camera.fieldOfView。</summary>
    public float fieldOfView = 35f;

    /// <summary>焦点向球心混合的起始缩放系数（0~1），默认 0.45；由 Inspector 写入，t 低于该值不混合。</summary>
    [Header("Focus blend toward planet center when zoomed out")]
    [Range(0f, 1f)] public float focusBlendStartT = 0.45f;
    /// <summary>焦点混合的最大强度（0~1），默认 0.9；由 Inspector 写入，1 = 完全对准球心。</summary>
    [Range(0f, 1f)] public float focusBlendStrength = 0.9f;

    /// <summary>缩放平滑时间（秒），默认 0.18；由 Inspector 写入，喂给 Mathf.SmoothDamp，越大越迟滞。</summary>
    [Header("Smoothing")]
    public float zoomSmoothTime = 0.18f;
    /// <summary>轨道（经/纬/偏航）平滑时间（秒），默认 0.08；由 Inspector 写入，越大转向越拖沓。</summary>
    public float orbitSmoothTime = 0.08f;

    /// <summary>滚轮每格改变的缩放系数增量（0~1 的 t 值），默认 0.045；由 Inspector 写入，越大每格拉近/拉远越多。</summary>
    [Header("Input")]
    public float zoomScrollStep = 0.045f;
    /// <summary>拖拽灵敏度（度/像素），默认 0.18；由 Inspector 写入，输入层再乘 MouseAxisToPixels 换算成实际角度。</summary>
    public float dragDegreesPerPixel = 0.18f;

    /// <summary>创建一份运行时兜底配置（场景未指定 config 时使用），不写入磁盘资产。</summary>
    /// <returns>新建的 PlanetCameraConfig 实例，名字为 "PlanetCameraConfig_Runtime"，字段取代码默认值。</returns>
    public static PlanetCameraConfig CreateRuntimeDefaults()
    {
        var c = CreateInstance<PlanetCameraConfig>();
        c.name = "PlanetCameraConfig_Runtime";
        return c;
    }

    /// <summary>按缩放系数计算焦点向球心混合的权重（0~focusBlendStrength），起始点之前恒为 0。</summary>
    /// <param name="t">缩放系数，0（最近贴地）~1（最远整星），越界会被 Clamp01。</param>
    /// <returns>混合权重，0（不混合）~focusBlendStrength；SmoothStep 平滑过渡。</returns>
    public float FocusBlend(float t)
    {
        t = Mathf.Clamp01(t);
        if (t <= focusBlendStartT) return 0f;
        float u = Mathf.InverseLerp(focusBlendStartT, 1f, t);
        return Mathf.SmoothStep(0f, 1f, u) * focusBlendStrength;
    }
}
