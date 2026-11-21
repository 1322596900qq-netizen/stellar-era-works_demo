/// <summary>
/// 星球相机右键拖拽模式（Common 层枚举）。
/// 职责：把「星球全局 / 地表绕轴」这两种语义固定成枚举，供输入层与 HUD 判断，
/// 禁止在逻辑里用 0/1、true/false 之类的魔法值表示模式。
/// 判定来源：PlanetCameraManager.BasePitchDeg 与 PlanetCameraConstants.ModeSwitchPitchDeg 的比较结果。
/// 不做：不持有运行时状态、不参与输入处理、不依赖 UnityEngine。
/// 被谁用：PlanetCameraManager.CurrentDragMode 产出；PlanetCameraInputController 据此分支手势；PlanetOrbitPage 据此显示文案。
/// 序列化约束：本枚举不写入存档；已落地的数值 Globe=0 / SurfaceAxis=1 不得修改，只允许在末尾追加新值。
/// 线程：纯枚举，任意线程只读。
/// </summary>
public enum PlanetDragMode
{
    /// <summary>
    /// 星球全局模式（Google Earth 世界拖拽）：屏幕上的点锁在鼠标下，
    /// 星球绕球心跟随鼠标任意方向旋转，可无限旋转、不受纬度限制。
    /// </summary>
    Globe = 0,

    /// <summary>
    /// 地表旋转模式：主轴 = 屏幕中心地表点 P 与地心的连线；
    /// 左右拖拽绕主轴旋转，上下拖拽只改相机俯仰、不改变主轴。
    /// </summary>
    SurfaceAxis = 1,
}
