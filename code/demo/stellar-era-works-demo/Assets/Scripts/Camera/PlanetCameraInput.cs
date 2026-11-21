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
            float sens = rig.config.dragDegreesPerPixel * 18f; // Axis 已是近似像素比例

            if (_dragButton == 2)
            {
                // 中键：直接旋转星球本体（屏幕中心为支点），地面跟随鼠标转动
                rig.SpinPlanet(dx * sens * 0.4f, dy * sens * 0.4f);
            }
            else
            {
                // 模式由「缩放导出的有效倾角」决定（倾角 >45° 全局、≤45° 地表），
                // 45°±3° 之间按权重混合两套手势，切换点连续、无跳变。
                float wFar = rig.PlanetModeWeight;
                float wNear = 1f - wFar;

                // 全局模式（枢轴=球心）：拖拽方向 = 相机绕地心移动的方向。
                // 左→右 = 相机向东（经度增大，从北极上方看为逆时针），星球视觉上逆时针；
                // 上→下 = 相机向南（纬度减小），星球视觉上同为逆时针；反向拖拽即顺时针。
                float dLon = dx * sens * wFar;
                float dLat = dy * sens * wFar;

                // 地表模式（主轴=地心-P 连线，上下拖拽不改变主轴）：
                // 左右 = 相机绕主轴旋转（鼠标右移为逆时针），上下 = 只改相机俯仰（不低于 20°）。
                float dYaw = -dx * sens * wNear;
                float dPitchUser = -dy * sens * wNear;

                rig.AddOrbitDegrees(dLon, dLat, dYaw, dPitchUser);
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
