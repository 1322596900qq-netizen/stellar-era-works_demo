using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 滚轮改缩放 t；右键/中键拖动环视；Esc 回主菜单。
/// </summary>
[RequireComponent(typeof(PlanetCameraRig))]
public class PlanetCameraInput : MonoBehaviour
{
    public PlanetCameraRig rig;
    public KeyCode backKey = KeyCode.Escape;
    public string mainMenuScene = "MainMenu";

    /// <summary>
    /// IMGUI 面板（如 Demo5 存档列表）正在接收鼠标时置 true：
    /// 避免滚轮/拖动同时驱动星球，Esc 仍然有效。
    /// </summary>
    public static bool SuspendCameraControls;

    bool _dragging;
    int _dragButton = -1;

    void Awake()
    {
        if (rig == null) rig = GetComponent<PlanetCameraRig>();
    }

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

    void GoMainMenu()
    {
        if (Application.CanStreamedLevelBeLoaded(mainMenuScene))
            SceneManager.LoadScene(mainMenuScene);
        else
            Debug.LogWarning("[PlanetCamera] MainMenu not in Build Settings");
    }
}
