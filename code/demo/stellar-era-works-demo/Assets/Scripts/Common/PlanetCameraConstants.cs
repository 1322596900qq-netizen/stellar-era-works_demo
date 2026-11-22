/// <summary>
/// 星球相机交互常量（Common 层）。
/// 职责：集中存放「最大缩放时相对地面的角度」「倾角上下限」「鼠标轴换算」等固定阈值，
/// 让 ZoomProfileCore / PlanetCameraManager / PlanetCameraInputController 只引用常量，逻辑代码里不写魔法值。
/// 不做：不持有运行时状态、不依赖 Unity 场景对象（纯常量表）。
/// 被谁用：相机三层（Profile / Rig / Input）与 HUD 展示。
/// 约束：纯常量表，无状态、无 UnityEngine 依赖，主线程/后台线程均可只读；不参与序列化，增删不影响存档兼容。
/// </summary>
public static class PlanetCameraConstants
{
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
    /// 绕轴旋转（视角中心轴）相对「度/像素」基准的系数（无量纲，0~1）：100% 灵敏度时每像素转 dragDegreesPerPixel × 该值。
    /// 取值依据：取 0.4，让默认中轴旋转比世界拖拽更细腻；玩家可在设置里用 10%~200% 灵敏度继续缩放。
    /// </summary>
    public const float AxisDragBaseScale = 0.4f;

    /// <summary>
    /// 地轴对齐的星球级默认缩放 t：1 = 最远整星。
    /// 取值依据：新生成 / 按 N 归北都应看到整颗星球，而不是草原中距。
    /// </summary>
    public const float AxisPlanetViewZoomT = 1f;

    /// <summary>
    /// 地轴对齐整星视角的环绕 yaw（度）。
    /// 取值依据：yaw=0 表示「从北侧看向赤道焦点」，远景 LookRotation 后画面上方会指向南极；
    /// 取 180 从南侧看，地理北极（+Y）才在画面上方、南极在下方。
    /// </summary>
    public const float AxisPlanetViewYawDeg = 180f;
}
