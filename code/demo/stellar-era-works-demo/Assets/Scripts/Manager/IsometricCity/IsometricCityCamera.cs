using UnityEngine;

/// <summary>
/// Demo7 相机：复刻 isometric-city 的等轴测正交相机（俯角 45°，朝向/视野宽度随城市数据切换），
/// 并按项目统一键位习惯提供：右键拖动平移、中键拖动旋转朝向、滚轮缩放、WASD 平移、R 复位、H 显隐说明。
/// 职责：只负责相机姿态与交互；城市数据来自 IsometricCityBuilder。
/// 线程：Update 均在主线程。
/// </summary>
[RequireComponent(typeof(Camera))]
public class IsometricCityCamera : MonoBehaviour
{
    /// <summary>取朝向/俯角/中心/视野宽度的数据源。</summary>
    public IsometricCityBuilder builder;

    /// <summary>罗盘朝向（度），切换城市时由数据覆盖。</summary>
    public float headingDeg = 257f;
    /// <summary>俯角（度）：45° 时立面与屋顶等量。</summary>
    public float pitchDeg = 45f;
    /// <summary>开场视野宽度（米）。</summary>
    public float widthM = 3000f;
    /// <summary>缩放范围（米），切换城市时按城市宽度重设。</summary>
    public Vector2 widthRange = new Vector2(500f, 4200f);
    /// <summary>中键拖动旋转灵敏度（度/像素）。</summary>
    public float rotateDegPerPx = 0.28f;
    /// <summary>是否显示操作提示。</summary>
    public bool showHud = true;

    /// <summary>观察目标点（ENU，米）。</summary>
    Vector2 _target;
    /// <summary>当前视野宽度（米）。</summary>
    float _width;
    /// <summary>右键平移状态。</summary>
    bool _panning;
    /// <summary>中键旋转状态。</summary>
    bool _rotating;
    /// <summary>上一帧鼠标位置（屏幕像素）。</summary>
    Vector3 _lastMouse;
    /// <summary>当前城市标题（HUD 用）。</summary>
    string _title = "";

    Camera _cam;

    void Awake()
    {
        _cam = GetComponent<Camera>();
        _cam.orthographic = true;
        _cam.nearClipPlane = 100f;
        _cam.farClipPlane = 12000f;
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = IsometricCityBuilder.Hex("#10141c");
        _width = widthM;
        _target = Vector2.zero;
        Apply();
    }

    void OnDestroy()
    {
        if (builder != null) builder.CityLoaded -= ApplyCityData;
    }

    void Start()
    {
        if (builder == null) builder = FindObjectOfType<IsometricCityBuilder>();
        if (builder != null)
        {
            builder.CityLoaded += ApplyCityData;
            if (builder.Data != null) ApplyCityData(builder.Data);
        }
    }

    /// <summary>按城市数据复位视角：朝向、俯角、中心点、默认宽度。</summary>
    public void ApplyCityData(IsometricCityData data)
    {
        if (data == null) return;
        headingDeg = data.headingDeg > 0f ? data.headingDeg : headingDeg;
        pitchDeg = data.pitchDeg > 0f ? data.pitchDeg : 45f;
        widthM = data.widthM > 0f ? data.widthM : widthM;
        widthRange = new Vector2(widthM * 0.07f, widthM * 1.9f);
        if (data.center != null && data.center.Length >= 2) _target = new Vector2(data.center[0], data.center[1]);
        else _target = Vector2.zero;
        _width = widthM;
        _title = data.title;
        IsometricCityBuilder.ApplySun(headingDeg);
        Apply();
    }

    /// <summary>外部（编辑器出图）刷新视野宽度。</summary>
    public void SetWidth(float width)
    {
        _width = Mathf.Clamp(width, widthRange.x, widthRange.y);
        Apply();
    }

    /// <summary>外部（编辑器出图）指定观察中心。</summary>
    public void SetTarget(Vector2 target)
    {
        _target = target;
        Apply();
    }

    /// <summary>外部（编辑器出图）按当前字段立即摆好相机。</summary>
    public void ApplyView() { Apply(); }

    void Update()
    {
        // 滚轮缩放
        float scroll = Input.mouseScrollDelta.y;
        if (Mathf.Abs(scroll) > 0.01f)
        {
            _width = Mathf.Clamp(_width * (1f - scroll * 0.12f), widthRange.x, widthRange.y);
            Apply();
        }

        // 右键拖动平移（1:1 跟手：修正纵向反向 + 补 1/sin(pitch) 纵深补偿）
        if (Input.GetMouseButtonDown(1))
        {
            _panning = true;
            _lastMouse = Input.mousePosition;
        }
        if (Input.GetMouseButtonUp(1)) _panning = false;

        // 中键拖动旋转朝向（对齐星球 Demo 键位规范，并同步太阳方向保持等轴测明暗）
        if (Input.GetMouseButtonDown(2))
        {
            _rotating = true;
            _lastMouse = Input.mousePosition;
        }
        if (Input.GetMouseButtonUp(2)) _rotating = false;

        if (_panning)
        {
            Vector3 d = Input.mousePosition - _lastMouse;
            _lastMouse = Input.mousePosition;
            float mPerPx = _width / Mathf.Max(1, Screen.width);
            float sinPitch = Mathf.Max(0.2f, Mathf.Sin(pitchDeg * Mathf.Deg2Rad));
            float hRad = headingDeg * Mathf.Deg2Rad;
            Vector2 right = new Vector2(Mathf.Cos(hRad), -Mathf.Sin(hRad));
            Vector2 fwd = new Vector2(Mathf.Sin(hRad), Mathf.Cos(hRad));
            _target -= right * (d.x * mPerPx);
            _target -= fwd * (d.y * mPerPx / sinPitch);
            Apply();
        }
        else if (_rotating)
        {
            Vector3 d = Input.mousePosition - _lastMouse;
            _lastMouse = Input.mousePosition;
            if (Mathf.Abs(d.x) > 0.01f)
            {
                headingDeg = (headingDeg + d.x * rotateDegPerPx + 360f) % 360f;
                IsometricCityBuilder.ApplySun(headingDeg);
                Apply();
            }
        }

        // WASD 平移
        float speed = _width * 0.9f * Time.deltaTime;
        Vector2 move = Vector2.zero;
        float hCur = headingDeg * Mathf.Deg2Rad;
        Vector2 fwdDir = new Vector2(Mathf.Sin(hCur), Mathf.Cos(hCur));
        Vector2 rightDir = new Vector2(Mathf.Cos(hCur), -Mathf.Sin(hCur));
        if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) move += fwdDir;
        if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) move -= fwdDir;
        if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) move += rightDir;
        if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) move -= rightDir;
        if (move.sqrMagnitude > 0f)
        {
            _target += move.normalized * speed;
            Apply();
        }

        if (Input.GetKeyDown(KeyCode.R))
        {
            if (builder != null && builder.Data != null) ApplyCityData(builder.Data);
            else { _target = Vector2.zero; _width = widthM; Apply(); }
        }
        if (Input.GetKeyDown(KeyCode.H)) showHud = !showHud;
    }

    /// <summary>按 isometric-city 的相机公式摆放：position = target − dir·D，up 由俯角决定。</summary>
    void Apply()
    {
        if (_cam == null) _cam = GetComponent<Camera>();
        float h = headingDeg * Mathf.Deg2Rad;
        float p = pitchDeg * Mathf.Deg2Rad;
        Vector3 fwd = new Vector3(Mathf.Sin(h), 0f, Mathf.Cos(h));
        Vector3 up = new Vector3(fwd.x * Mathf.Sin(p), Mathf.Cos(p), fwd.z * Mathf.Sin(p));
        Vector3 dir = new Vector3(fwd.x * Mathf.Cos(p), -Mathf.Sin(p), fwd.z * Mathf.Cos(p));
        Vector3 target = new Vector3(_target.x, 0f, _target.y);
        const float distance = 4000f;
        transform.position = target - dir * distance;
        transform.rotation = Quaternion.LookRotation(dir, up);
        // 视野宽度固定为 _width 米：orthographicSize 是半高
        _cam.orthographicSize = (_width * 0.5f) / Mathf.Max(0.2f, _cam.aspect);
    }

    void OnGUI()
    {
        if (!showHud) return;
        var style = new GUIStyle(GUI.skin.label) { fontSize = 15, normal = { textColor = new Color(0.93f, 0.95f, 1f) } };
        GUI.Label(new Rect(16, 56, 1100, 24), $"isometric-city 复刻 · {_title}", style);
        style.fontSize = 12;
        style.normal.textColor = new Color(0.72f, 0.78f, 0.88f);
        GUI.Label(new Rect(16, 80, 1100, 22), "滚轮缩放 · 右键拖动或 WASD 平移 · 中键拖动旋转 · R 复位 · H 隐藏提示", style);
    }
}
