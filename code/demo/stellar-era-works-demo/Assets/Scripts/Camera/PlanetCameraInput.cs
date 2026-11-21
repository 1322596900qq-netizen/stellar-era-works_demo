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
            float t = rig.ZoomT;

            if (_dragButton == 2)
            {
                // 中键：直接旋转星球本体（屏幕中心为支点），地面跟随鼠标转动
                rig.SpinPlanet(dx * sens * 0.4f, dy * sens * 0.4f);
            }
            else if (t > 0.55f)
            {
                // 远距：拖动主要转星球兴趣点；近距：改 yaw + 俯仰偏移
                float w = Mathf.InverseLerp(0.55f, 1f, t);
                rig.AddOrbitDegrees(dx * sens, dy * sens * w, dx * sens * (1f - w) * 0.35f, -dy * sens * (1f - w));
            }
            else
            {
                rig.AddOrbitDegrees(dx * sens * 0.35f, 0f, dx * sens, -dy * sens);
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
