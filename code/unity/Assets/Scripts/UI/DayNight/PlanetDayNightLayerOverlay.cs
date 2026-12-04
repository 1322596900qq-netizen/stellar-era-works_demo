using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 昼夜图：假彩色 + 轴 + 经度0地方时；打开后左键点星球显示该点经纬与当地时。
/// 观测自转改由快捷键 P（可配置）与底部取消按钮控制，与本面板无关。
/// </summary>
public class PlanetDayNightLayerOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float ButtonW = 132f;
    const float ButtonH = 44f;
    const float PanelW = 320f;
    const float ObserveBtnW = 280f;
    const float ObserveBtnH = 40f;

    static PlanetDayNightLayerOverlay _instance;
    public static bool IsOpen { get; private set; }
    public static int EscBlockFrame { get; private set; } = -1;
    public static bool PointerOverUi { get; private set; }

    PlanetCameraManager _rig;
    PlanetManager _planet;
    PseudoSunLightManager _sun;
    GameTimeManager _time;
    EarthAxisGizmo _axis;

    Rect _buttonRect, _panelRect, _observeBtnRect;
    GUIStyle _btnStyle, _btnOnStyle, _panelStyle, _titleStyle, _textStyle, _hintStyle, _observeBtnStyle;
    Texture2D _panelTex;

    bool _hasPick;
    float _pickLonDeg;
    float _pickLatDeg;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("PlanetDayNightLayerOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<PlanetDayNightLayerOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    void OnSceneLoaded()
    {
        _rig = null; _planet = null; _sun = null; _time = null;
        _hasPick = false;
        SetOpen(false);
    }

    void Update()
    {
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_sun == null) _sun = FindObjectOfType<PseudoSunLightManager>();
        if (_time == null) _time = FindObjectOfType<GameTimeManager>();

        if (_rig == null || (_planet != null && !_planet.IsBuilt))
        {
            if (IsOpen) SetOpen(false);
            PointerOverUi = false;
            return;
        }

        if (IsOpen && Input.GetKeyDown(KeyCode.Escape))
        {
            SetOpen(false);
            EscBlockFrame = Time.frameCount;
        }

        Vector2 mp = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
        PointerOverUi = _buttonRect.Contains(mp)
            || (IsOpen && _panelRect.Contains(mp))
            || (_rig != null && _rig.ObservingPlanetSpin && _observeBtnRect.Contains(mp));

        // 昼夜图打开且未点在 UI 上：左键点星球 → 记下经纬（当地时按历元现算）
        if (IsOpen && !PointerOverUi && Input.GetMouseButtonDown(0)
            && !PlanetCameraInputController.SettingsOpen)
        {
            if (_rig.TryPickPlanetLonLat(Input.mousePosition, out float lon, out float lat))
            {
                _hasPick = true;
                _pickLonDeg = lon;
                _pickLatDeg = lat;
            }
        }
    }

    void SetOpen(bool open)
    {
        if (open)
        {
            PlanetResourceLayerOverlay.CloseIfOpen();
            PlanetBlueprintOverlay.CloseIfOpen();
        }
        IsOpen = open;
        Shader.SetGlobalFloat("_DayNightLayerOn", open ? 1f : 0f);
        EnsureAxis(open);
        if (!open) _hasPick = false;
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
    }

    public static void CloseIfOpen()
    {
        if (_instance != null && IsOpen) _instance.SetOpen(false);
    }

    void EnsureAxis(bool show)
    {
        if (_axis == null) _axis = FindObjectOfType<EarthAxisGizmo>();
        if (show)
        {
            if (_axis == null)
            {
                var go = new GameObject("EarthAxisGizmo");
                _axis = go.AddComponent<EarthAxisGizmo>();
            }
            _axis.SetVisible(true);
        }
        else if (_axis != null) _axis.SetVisible(false);
    }

    void OnGUI()
    {
        if (_rig == null || PlanetCameraInputController.SettingsOpen || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        EnsureStyles();

        float resY = Screen.height - Margin - ButtonH;
        _buttonRect = new Rect(Margin, resY - 12f - ButtonH, ButtonW, ButtonH);
        if (GUI.Button(_buttonRect, IsOpen ? "昼夜图  ●" : "昼夜图", IsOpen ? _btnOnStyle : _btnStyle))
            SetOpen(!IsOpen);

        PointerOverUi = _buttonRect.Contains(Event.current.mousePosition);

        // 观测中：底部取消（与昼夜图开关无关；也可再按 P 取消）
        if (_rig.ObservingPlanetSpin)
        {
            _observeBtnRect = new Rect(
                (Screen.width - ObserveBtnW) * 0.5f,
                Screen.height - Margin - ObserveBtnH - 8f,
                ObserveBtnW, ObserveBtnH);
            if (GUI.Button(_observeBtnRect, "正在观测星球自转 / 取消", _observeBtnStyle))
                _rig.CancelObservingPlanetSpin();
            if (_observeBtnRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
        }
        else
        {
            _observeBtnRect = default;
        }

        if (!IsOpen) return;

        float panelH = _hasPick ? 168f : 132f;
        _panelRect = new Rect(Margin, _buttonRect.y - 12f - panelH, PanelW, panelH);
        GUI.Box(_panelRect, GUIContent.none, _panelStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 8f, PanelW - 28f, 26f), "昼夜图", _titleStyle);

        string solar = FormatLon0SolarTime();
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 38f, PanelW - 28f, 22f),
            "经度0 地方时  " + solar, _textStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 60f, PanelW - 28f, 20f),
            "绿=白天 · 橙=黄昏 · 蓝=黑夜", _hintStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 80f, PanelW - 28f, 20f),
            "左键点星球看经纬与当地时", _hintStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 100f, PanelW - 28f, 20f),
            "观测自转：" + PlanetInputSettings.KeyDisplayName(PlanetInputSettings.ObservePlanetSpinKey) + " 切换", _hintStyle);

        if (_hasPick)
        {
            float year = _time != null ? _time.YearPhase01 : 0f;
            float day = _time != null ? _time.SiderealDayPhase01 : 0f;
            float localH = EarthOrientationManager.LocalSolarHours(year, day, _pickLonDeg);
            GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 124f, PanelW - 28f, 36f),
                FormatPickLine(_pickLonDeg, _pickLatDeg, localH), _textStyle);
        }

        if (_panelRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
    }

    string FormatLon0SolarTime()
    {
        float year = _time != null ? _time.YearPhase01 : 0f;
        float day = _time != null ? _time.SiderealDayPhase01 : 0f;
        float hours = EarthOrientationManager.Lon0SolarHours(year, day);
        return FormatHhMm(hours) + string.Format("  (恒星日 {0:0.000})", day);
    }

    static string FormatPickLine(float lonDeg, float latDeg, float localHours)
    {
        return string.Format("选点  {0}  {1}  当地 {2}",
            FormatLon(lonDeg), FormatLat(latDeg), FormatHhMm(localHours));
    }

    static string FormatHhMm(float hours)
    {
        int h = Mathf.FloorToInt(Mathf.Repeat(hours, 24f));
        int m = Mathf.FloorToInt(Mathf.Repeat(hours, 24f) * 60f) % 60;
        return string.Format("{0:00}:{1:00}", h, m);
    }

    static string FormatLon(float lonDeg)
    {
        float lon = Mathf.Repeat(lonDeg + 180f, 360f) - 180f;
        string hemi = lon >= 0f ? "E" : "W";
        return string.Format("{0:0.00}°{1}", Mathf.Abs(lon), hemi);
    }

    static string FormatLat(float latDeg)
    {
        string hemi = latDeg >= 0f ? "N" : "S";
        return string.Format("{0:0.00}°{1}", Mathf.Abs(latDeg), hemi);
    }

    void EnsureStyles()
    {
        if (_panelStyle != null) return;
        _panelTex = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        _panelTex.SetPixel(0, 0, new Color(0.04f, 0.05f, 0.07f, 0.94f));
        _panelTex.Apply();
        _panelStyle = new GUIStyle(GUI.skin.box);
        _panelStyle.normal.background = _panelTex;
        _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 18, fontStyle = FontStyle.Bold };
        _titleStyle.normal.textColor = new Color(0.95f, 0.96f, 0.98f);
        _textStyle = new GUIStyle(GUI.skin.label) { fontSize = 14 };
        _textStyle.normal.textColor = new Color(0.90f, 0.92f, 0.96f);
        _hintStyle = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true };
        _hintStyle.normal.textColor = new Color(0.56f, 0.60f, 0.66f);
        _btnStyle = MkBtn(new Color(0.10f, 0.12f, 0.15f), new Color(0.88f, 0.91f, 0.95f));
        _btnOnStyle = MkBtn(new Color(0.55f, 0.32f, 0.12f), Color.white);
        _observeBtnStyle = MkBtn(new Color(0.12f, 0.28f, 0.42f), Color.white);
    }

    static GUIStyle MkBtn(Color bg, Color text)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, bg); t.Apply();
        var s = new GUIStyle(GUI.skin.button) { fontSize = 15, alignment = TextAnchor.MiddleCenter };
        s.normal.background = t; s.hover.background = t; s.active.background = t;
        s.normal.textColor = text; s.hover.textColor = text; s.active.textColor = text;
        return s;
    }

    void OnDestroy()
    {
        Shader.SetGlobalFloat("_DayNightLayerOn", 0f);
        if (_instance == this) _instance = null;
        IsOpen = false;
    }
}
