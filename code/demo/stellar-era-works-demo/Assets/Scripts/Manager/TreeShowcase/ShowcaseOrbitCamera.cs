using UnityEngine;

/// <summary>
/// 展示场景用的轨道相机：右键拖拽旋转、滚轮推拉、中键平移。
/// 只依赖旧版 Input Manager（工程 activeInputHandler = 0，未安装 Input System 包）。
/// </summary>
public class ShowcaseOrbitCamera : MonoBehaviour
{
    /// <summary>围绕的目标点。</summary>
    public Vector3 target = Vector3.zero;
    /// <summary>与目标的距离（米）。</summary>
    public float distance = 95f;
    /// <summary>水平朝向（度）。</summary>
    public float yaw = 0f;
    /// <summary>俯仰（度），越小越平视。</summary>
    public float pitch = 16f;

    public float minDistance = 6f;
    public float maxDistance = 420f;
    public float minPitch = 3f;
    public float maxPitch = 82f;
    public float rotateSpeed = 3.0f;
    public float zoomSpeed = 0.9f;
    public float panSpeed = 0.0016f;
    /// <summary>屏幕左上角坐标系下的 UI 屏蔽矩形（宽/高 > 0 时屏蔽该区域内的拖拽与滚轮）。</summary>
    public Rect uiBlockRect;

    public bool IsUserInteracting => _rotating || _panning;

    bool _rotating;
    bool _panning;
    Vector3 _lastMouse;

    bool IsPointerOverUi()
    {
        if (uiBlockRect.width <= 0f || uiBlockRect.height <= 0f) return false;
        Vector2 guiPos = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
        return uiBlockRect.Contains(guiPos);
    }

    void LateUpdate()
    {
        bool overUi = IsPointerOverUi();
        if (!overUi && Input.GetMouseButtonDown(1))
        {
            _rotating = true;
            _lastMouse = Input.mousePosition;
        }
        if (Input.GetMouseButtonUp(1)) _rotating = false;

        if (!overUi && Input.GetMouseButtonDown(2))
        {
            _panning = true;
            _lastMouse = Input.mousePosition;
        }
        if (Input.GetMouseButtonUp(2)) _panning = false;

        if (_rotating && Input.GetMouseButton(1))
        {
            Vector3 d = Input.mousePosition - _lastMouse;
            yaw += d.x * rotateSpeed;
            pitch = Mathf.Clamp(pitch - d.y * rotateSpeed, minPitch, maxPitch);
            _lastMouse = Input.mousePosition;
        }

        if (_panning && Input.GetMouseButton(2))
        {
            Vector3 d = Input.mousePosition - _lastMouse;
            Vector3 right = transform.right;
            Vector3 forward = Vector3.ProjectOnPlane(transform.forward, Vector3.up).normalized;
            target -= (right * d.x + forward * d.y) * (distance * panSpeed);
            _lastMouse = Input.mousePosition;
        }

        float scroll = overUi ? 0f : Input.GetAxis("Mouse ScrollWheel");
        if (Mathf.Abs(scroll) > 0.0001f)
            distance = Mathf.Clamp(distance * (1f - scroll * zoomSpeed), minDistance, maxDistance);

        Apply();
    }

    /// <summary>按当前参数摆位并看向目标。</summary>
    public void Apply()
    {
        Quaternion rot = Quaternion.Euler(pitch, yaw, 0f);
        transform.position = target + rot * new Vector3(0f, 0f, -distance);
        transform.rotation = Quaternion.LookRotation(target - transform.position, Vector3.up);
    }

    /// <summary>直接切一个机位（切换模式时用）。</summary>
    public void Frame(Vector3 t, float dist, float y, float p)
    {
        target = t;
        distance = Mathf.Clamp(dist, minDistance, maxDistance);
        yaw = y;
        pitch = Mathf.Clamp(p, minPitch, maxPitch);
        Apply();
    }
}
