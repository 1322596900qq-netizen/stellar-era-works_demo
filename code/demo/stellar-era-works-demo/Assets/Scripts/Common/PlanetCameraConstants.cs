/// <summary>
/// 星球相机交互常量（Common 层）。
/// 职责：集中存放「星球什么时候切换为绕轴旋转」「最大缩放时相对地面的角度」等固定阈值，
/// 让 PlanetZoomProfile / PlanetCameraRig / PlanetCameraInput 只引用常量，逻辑代码里不写魔法值。
/// 不做：不持有运行时状态、不依赖 Unity 场景对象（纯常量表）。
/// 被谁用：相机三层（Profile / Rig / Input）与 HUD 展示。
/// </summary>
public static class PlanetCameraConstants
{
    /// <summary>
    /// 拖拽模式分界角（度）：由缩放导出的基准倾角大于该值时，右键走「星球全局（Google Earth）世界拖拽」；
    /// 小于等于该值时切换为「地表绕轴旋转」。2026-11-21 按用户要求由 45° 调整为 60°。
    /// </summary>
    public const float ModeSwitchPitchDeg = 60f;

    /// <summary>两种拖拽模式的平滑过渡带半宽（度）：分界角 ± 该值内按权重混合两套手势，避免临界跳变。</summary>
    public const float ModeBlendHalfWidthDeg = 3f;

    /// <summary>最大缩放（t = 0，最贴近地表）时视线相对当地地面的角度（度）：贴地俯视 20°。</summary>
    public const float MaxZoomGroundPitchDeg = 20f;

    /// <summary>相机倾角下限（度）：最大缩放时继续上拖也不会比该角度更平。</summary>
    public const float MinPitchDeg = MaxZoomGroundPitchDeg;

    /// <summary>相机倾角上限（度）：仅用于避开 LookRotation 在视线与上方向共线时的退化，视觉上等于直视球心。</summary>
    public const float MaxPitchDeg = 89.5f;

    /// <summary>焦点纬度夹取范围（度）：仅用于平滑与存档恢复，世界拖拽本身不再受该限制。</summary>
    public const float LatitudeLimitDeg = 89.5f;

    /// <summary>Unity 鼠标轴值换算成像素的近似比例（Input 的 Mouse X/Y 每帧增量已是准像素量级）。</summary>
    public const float MouseAxisToPixels = 18f;

    /// <summary>中键自转相对右键的灵敏度系数（0~1），只绕星球自身轴心旋转，不参与平移。</summary>
    public const float MiddleDragScale = 0.4f;
}
