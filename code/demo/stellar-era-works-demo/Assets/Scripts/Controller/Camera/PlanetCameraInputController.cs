using UnityEngine;

/// <summary>
/// 星球相机输入控制器（Controller 层，单例流程门面式组件，挂在相机 Rig 上，不创建相机实体）。
/// 职责：把滚轮、鼠标拖拽转发成 PlanetCameraManager 的缩放、世界拖拽与绕轴旋转调用；
/// 读 PlanetInputSettings 决定「哪个键绕地心、哪个键绕轴、中轴灵敏度、滚轮方向、缩放点锁定键」，
/// 并在锁定键按下瞬间记录缩放点、松开时清空。
/// 不做：不计算相机位姿、不做平滑、不读写文件、不绘制 UI；相机几何与手感全部由 PlanetCameraManager 负责。
/// 依赖：PlanetCameraManager 及其 PlanetCameraConfig、PlanetInputSettings；由场景入口挂载，直接驱动 Manager。
/// 线程：Update 在主线程执行且只读 Input；IMGUI 页面通过 SuspendCameraControls、设置面板通过 SettingsOpen 临时屏蔽鼠标控制。
/// </summary>
[RequireComponent(typeof(PlanetCameraManager))]
public class PlanetCameraInputController : MonoBehaviour
{
    /// <summary>目标相机管理器（由场景序列化指定，未指定时 Awake 从本物体获取）；所有输入最终转发给它。</summary>
    public PlanetCameraManager rig;

    /// <summary>
    /// IMGUI 面板（如 Demo5 存档列表）正在接收鼠标时置 true：
    /// 避免滚轮/拖动同时驱动星球，Esc 仍然可用。
    /// 由 UI 层（Demo5SavePage）在鼠标位于面板或加载层时写入，离开时恢复 false，页面销毁时必须复位。
    /// </summary>
    public static bool SuspendCameraControls;

    /// <summary>
    /// 设置面板（PlanetSettingsOverlay）是否打开：打开时相机完全忽略鼠标与滚轮。
    /// 由设置面板在开关时写入，场景切换时必须复位。
    /// </summary>
    public static bool SettingsOpen;

    /// <summary>是否处于鼠标键拖拽中；由 Update 在按下与松开时写入，暂停控制时强制复位。</summary>
    bool _dragging;
    /// <summary>当前拖拽的鼠标键（1=右键，2=中键）；由 Update 写入。</summary>
    int _dragButton = -1;
    /// <summary>本控制器视角下锁定键是否仍视为按住；用于补齐 KeyUp 被面板早退吃掉的情况。</summary>
    bool _zoomLockHeld;

    /// <summary>
    /// 初始化：补齐 rig 引用（未在 Inspector 指定时取本物体上的 PlanetCameraManager），并读取一次鼠标设置。
    /// </summary>
    /// <returns>void；只写 rig 字段与静态设置，不改变相机状态。</returns>
    void Awake()
    {
        if (rig == null) rig = GetComponent<PlanetCameraManager>();
        PlanetInputSettings.EnsureLoaded();
        SettingsOpen = false;
        _zoomLockHeld = false;
    }

    /// <summary>
    /// 每帧读取鼠标输入并按设置分发：滚轮改缩放、绑定的键一绕地心旋转（像素级跟手）、绑定的键二绕主轴旋转。
    /// 缩放点锁定键的按下/松开必须优先于「鼠标在资源层 UI 上」的早退，否则按住锁定键滚轮时
    /// 鼠标蹭到左下角「资源层」按钮会清掉锁定且无法重录，表现为「Ctrl 定点放大又漂了」。
    /// </summary>
    /// <returns>void；副作用：修改 rig 的 zoomT、星球朝向、yawDeg 与 pitchUserDeg。</returns>
    void Update()
    {
        if (rig == null || rig.config == null) return;
        PlanetInputSettings.EnsureLoaded();

        // 设置/存档面板：完全接管输入，清掉缩放点锁定
        if (SettingsOpen || SuspendCameraControls)
        {
            _dragging = false;
            _dragButton = -1;
            _zoomLockHeld = false;
            rig.ClearZoomFocus();
            return;
        }

        // 视图快捷键：P 切换观测自转；N 归正北（均与观测锁业务解耦，可在 ESC→控制→视图 改键）
        if (PlanetInputSettings.IsObservePlanetSpinKeyDown())
            rig.ToggleObservingPlanetSpin();
        if (PlanetInputSettings.IsAlignNorthKeyDown())
            rig.AlignNorthUp();

        // 缩放点锁定（可配置键，默认左 Ctrl；左右 Ctrl 互认）：
        // 按下瞬间记录鼠标下的地表方向，按住期间只朝这个点放大；松开即失效。
        // 必须在 PointerOverUi 早退之前处理，避免 UI 命中把锁定清掉。
        UpdateZoomFocusLock();

        // 资源层 / 昼夜图按钮与面板：只挡住拖拽与滚轮，不清空已记录的缩放点
        if (PlanetResourceLayerOverlay.PointerOverUi
            || PlanetDayNightLayerOverlay.PointerOverUi
            || PlanetBlueprintOverlay.PointerOverUi
            || GameRateOverlay.PointerOverUi
            || PlanetLightDebugOverlay.PointerOverUi
            || PlanetStripeDebugOverlay.PointerOverUi)
        {
            _dragging = false;
            _dragButton = -1;
            return;
        }

        // 滚轮：默认上滚放大（t 减小）；设置里可反转为下滚放大
        float scroll = Input.mouseScrollDelta.y;
        if (Mathf.Abs(scroll) > 0.01f)
        {
            rig.NotifyPlayerZoomInput();
            float dir = PlanetInputSettings.InvertScroll ? 1f : -1f;
            rig.SetZoomDelta(dir * scroll * rig.config.zoomScrollStep);
        }

        int globeButton = PlanetInputSettings.GlobeButton;
        int axisButton = PlanetInputSettings.AxisButton;

        if (!_dragging)
        {
            if (Input.GetMouseButtonDown(globeButton)) { _dragging = true; _dragButton = globeButton; }
            else if (Input.GetMouseButtonDown(axisButton)) { _dragging = true; _dragButton = axisButton; }
        }
        else if (!Input.GetMouseButton(_dragButton))
        {
            _dragging = false;
            _dragButton = -1;
        }

        if (!_dragging) return;

        // Mouse X/Y 轴的增量是准像素量级，乘固定比例换成像素位移
        float dxPx = Input.GetAxisRaw("Mouse X") * PlanetCameraConstants.MouseAxisToPixels;
        float dyPx = Input.GetAxisRaw("Mouse Y") * PlanetCameraConstants.MouseAxisToPixels;

        if (_dragButton == globeButton)
        {
            // 绕地心旋转：角度由当前焦距换算，拖 100px 画面也走 100px，近景不再「一动就飞出很远」
            rig.DragGlobeByPixels(dxPx, dyPx);
        }
        else
        {
            // 绕视角中心轴旋转：左右绕主轴转、上下只改俯仰；灵敏度由设置里的 10%~200% 缩放
            float degPerPx = rig.config.dragDegreesPerPixel * PlanetCameraConstants.AxisDragBaseScale * PlanetInputSettings.AxisSensitivity;
            rig.AddSurfaceDrag(-dxPx * degPerPx, -dyPx * degPerPx);
        }
    }

    /// <summary>
    /// 处理缩放点锁定键：按下记录、按住保持、松开清空。
    /// KeyUp 若被其它早退吃掉，下一帧用「键已抬起」补清，避免锁定残留。
    /// </summary>
    /// <returns>void；副作用：调用 rig.RecordZoomFocus / ClearZoomFocus。</returns>
    void UpdateZoomFocusLock()
    {
        if (PlanetInputSettings.IsZoomLockKeyDown())
        {
            rig.NotifyPlayerZoomInput();
            rig.RecordZoomFocus(Input.mousePosition);
            _zoomLockHeld = true;
            return;
        }

        if (PlanetInputSettings.IsZoomLockKeyUp() || (_zoomLockHeld && !PlanetInputSettings.IsZoomLockKeyHeld()))
        {
            rig.ClearZoomFocus();
            _zoomLockHeld = false;
        }
    }
}
