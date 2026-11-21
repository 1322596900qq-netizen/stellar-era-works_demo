using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 星球相机输入控制器（Controller 层，单例流程门面式组件，挂在相机 Rig 上，不创建相机实体）。
/// 职责：把滚轮、右键 / 中键拖拽与 Esc 转发成 PlanetCameraManager 的缩放、拖拽与自转调用；Esc 回主菜单。
/// 不做：不计算相机位姿、不做平滑、不读写文件、不绘制 UI；相机几何与手感全部由 PlanetCameraManager 负责。
/// 依赖：PlanetCameraManager 及其 PlanetCameraConfig；由场景入口挂载，直接驱动 Manager。
/// 线程：Update 在主线程执行且只读 Input；IMGUI 页面通过 SuspendCameraControls 在主线程临时屏蔽鼠标控制。
/// </summary>
[RequireComponent(typeof(PlanetCameraManager))]
public class PlanetCameraInputController : MonoBehaviour
{
    /// <summary>目标相机管理器（由场景序列化指定，未指定时 Awake 从本物体获取）；所有输入最终转发给它。</summary>
    public PlanetCameraManager rig;
    /// <summary>返回主菜单的按键（默认 Escape）；在 Inspector 配置，Update 每帧读取一次。</summary>
    public KeyCode backKey = KeyCode.Escape;
    /// <summary>Esc 要返回的场景名（默认 "MainMenu"，需已加入 Build Settings）；由 Inspector 写入。</summary>
    public string mainMenuScene = "MainMenu";

    /// <summary>
    /// IMGUI 面板（如 Demo5 存档列表）正在接收鼠标时置 true：
    /// 避免滚轮/拖动同时驱动星球，Esc 仍然有效。
    /// 由 UI 层（Demo5SavePage）在鼠标位于面板或加载层时写入，离开时恢复 false，页面销毁时必须复位。
    /// </summary>
    public static bool SuspendCameraControls;

    /// <summary>是否处于右键 / 中键拖拽中；由 Update 在按下与松开时写入，SuspendCameraControls 置位时强制复位。</summary>
    bool _dragging;
    /// <summary>当前拖拽的鼠标键：1=右键（环视 / 世界拖拽），2=中键（绕地心自转），-1=未拖拽；由 Update 写入。</summary>
    int _dragButton = -1;

    /// <summary>
    /// 初始化：补齐 rig 引用（未在 Inspector 指定时取本物体上的 PlanetCameraManager）。
    /// </summary>
    /// <returns>void；只写 rig 字段，不改变相机状态。</returns>
    void Awake()
    {
        if (rig == null) rig = GetComponent<PlanetCameraManager>();
    }

    /// <summary>
    /// 每帧读取鼠标与键盘输入并转发给 PlanetCameraManager；
    /// 滚轮改缩放 t，右键按缩放模式拖拽星球 / 地表，中键绕地心自转，Esc 切回主菜单。
    /// </summary>
    /// <returns>void；副作用：修改 rig 的 zoomT、焦点经纬度 / 偏航 / 俯仰或星球朝向；按下返回键时会切换场景。</returns>
    void Update()
    {
        if (Input.GetKeyDown(backKey)) { GoMainMenu(); return; }

        if (SuspendCameraControls)
        {
            _dragging = false;
            _dragButton = -1;
            return;
        }

        if (rig == null || rig.config == null) return;

        float scroll = Input.mouseScrollDelta.y;
        if (Mathf.Abs(scroll) > 0.01f)
            rig.SetZoomDelta(-scroll * rig.config.zoomScrollStep);

        if (!_dragging)
        {
            if (Input.GetMouseButtonDown(1)) { _dragging = true; _dragButton = 1; }
            else if (Input.GetMouseButtonDown(2)) { _dragging = true; _dragButton = 2; }
        }
        else if (!Input.GetMouseButton(_dragButton))
        {
            _dragging = false;
            _dragButton = -1;
        }

        if (_dragging)
        {
            float dx = Input.GetAxisRaw("Mouse X");
            float dy = Input.GetAxisRaw("Mouse Y");
            // Axis 已是近似像素比例，换算成「度」
            float sens = rig.config.dragDegreesPerPixel * PlanetCameraConstants.MouseAxisToPixels;

            if (_dragButton == 2)
            {
                // 中键：绕地心旋转星球本体（任意方向跟手，只转不平移），远近模式都可用
                rig.SpinPlanet(dx * sens * PlanetCameraConstants.MiddleDragScale, dy * sens * PlanetCameraConstants.MiddleDragScale);
            }
            else
            {
                // 模式由「缩放导出的基准倾角」决定：> 分界角（默认 60°）为星球全局，
                // 分界角 ± 过渡带内按权重混合两套手势，切换点连续、无跳变。
                float wGlobe = rig.PlanetModeWeight;
                float wSurface = 1f - wGlobe;

                // 星球全局（Google Earth 世界拖拽）：把屏幕上的点锁在鼠标下，
                // 星球绕球心按屏幕轴跟随鼠标旋转，任意角度可无限转，不受纬度夹取。
                if (wGlobe > 0f)
                    rig.DragGlobe(dx * sens * wGlobe, dy * sens * wGlobe);

                // 地表模式（主轴=地心-P 连线，上下拖拽不改变主轴）：
                // 左右 = 相机绕主轴旋转（鼠标右移为逆时针），上下 = 只改相机俯仰（不低于 20°）。
                if (wSurface > 0f)
                    rig.AddSurfaceDrag(-dx * sens * wSurface, -dy * sens * wSurface);
            }
        }
    }

    /// <summary>
    /// 返回主菜单：场景已在 Build Settings 中则加载，否则只打警告并停留在当前场景。
    /// </summary>
    /// <returns>void；副作用：成功时切换场景（当前相机与星球状态随之销毁）。</returns>
    void GoMainMenu()
    {
        if (Application.CanStreamedLevelBeLoaded(mainMenuScene))
            SceneManager.LoadScene(mainMenuScene);
        else
            Debug.LogWarning("[PlanetCamera] MainMenu not in Build Settings");
    }
}
