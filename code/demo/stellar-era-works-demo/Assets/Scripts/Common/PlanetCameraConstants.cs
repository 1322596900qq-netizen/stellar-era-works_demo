/// <summary>
/// 星球相机交互常量（Common 层）。
/// 职责：集中存放「星球什么时候切换为绕轴旋转」「最大缩放时相对地面的角度」等固定阈值，
/// 让 ZoomProfileCore / PlanetCameraManager / PlanetCameraInputController 只引用常量，逻辑代码里不写魔法值。
/// 不做：不持有运行时状态、不依赖 Unity 场景对象（纯常量表）。
/// 被谁用：相机三层（Profile / Rig / Input）与 HUD 展示。
/// 约束：纯常量表，无状态、无 UnityEngine 依赖，主线程/后台线程均可只读；不参与序列化，增删不影响存档兼容。
/// </summary>
public static class PlanetCameraConstants
{
    /// <summary>
    /// 拖拽模式分界角（度）：由缩放导出的基准倾角大于该值时，右键走「星球全局（Google Earth）世界拖拽」；
    /// 小于等于该值时切换为「地表绕轴旋转」。2026-11-21 按用户要求由 45° 调整为 60°。
    /// 取值依据：取 20°（贴地）~90°（星球视角）区间的偏上位置，保证远景才进世界拖拽、近景稳定在地表模式。
    /// </summary>
    public const float ModeSwitchPitchDeg = 60f;

    /// <summary>
    /// 两种拖拽模式的平滑过渡带半宽（度）：分界角 ± 该值内按权重混合两套手势，避免临界跳变。
    /// 取值依据：取 3°，约为分界角到两端跨度（60°→20°/90°）的 1/13，只覆盖临界附近，不侵入两种模式的主体区间。
    /// </summary>
    public const float ModeBlendHalfWidthDeg = 3f;

    /// <summary>
    /// 最大缩放（t = 0，最贴近地表）时视线相对当地地面的角度（度）：贴地俯视 20°。
    /// 取值依据：按星球相机交互设计规格取 20°，兼顾「看到地面细节」与「保留地平线」，避免视线过平导致穿地。
    /// </summary>
    public const float MaxZoomGroundPitchDeg = 20f;

    /// <summary>
    /// 相机倾角下限（度）：最大缩放时继续上拖也不会比该角度更平。
    /// 取值依据：直接复用 MaxZoomGroundPitchDeg（20°），保证近景默认倾角与下限一致，不会出现回弹。
    /// </summary>
    public const float MinPitchDeg = MaxZoomGroundPitchDeg;

    /// <summary>
    /// 相机倾角上限（度）：仅用于避开 LookRotation 在视线与上方向共线时的退化，视觉上等于直视球心。
    /// 取值依据：取 89.5°，比 90° 预留 0.5° 余量，确保上方向与视线不共线。
    /// </summary>
    public const float MaxPitchDeg = 89.5f;

    /// <summary>
    /// 焦点纬度夹取范围（度）：仅用于平滑与存档恢复，世界拖拽本身不再受该限制。
    /// 取值依据：与 MaxPitchDeg 一致取 89.5°，避开极点处经度/上方向的奇点。
    /// </summary>
    public const float LatitudeLimitDeg = 89.5f;

    /// <summary>
    /// Unity 鼠标轴值换算成像素的近似比例（倍）：Input 的 Mouse X/Y 每帧增量已是准像素量级。
    /// 取值依据：按 1080p 常规 DPI 每帧轴增量约为准像素量级实测取 18，与 dragDegreesPerPixel（度/像素）相乘得到拖拽角度；
    /// 调整后需同步验证拖拽跟手程度。
    /// </summary>
    public const float MouseAxisToPixels = 18f;

    /// <summary>
    /// 中键自转相对右键的灵敏度系数（无量纲，0~1）：只绕星球自身轴心旋转，不参与平移。
    /// 取值依据：中键仅作辅助翻滚，取 0.4 约为右键的 40%，避免误触时转动过快。
    /// </summary>
    public const float MiddleDragScale = 0.4f;
}
