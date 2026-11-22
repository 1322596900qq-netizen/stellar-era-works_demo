using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 昼夜图：假彩色 + 轴 + 经度0地方时；打开即进入「观测星球自转」（不跟随）。
/// 可勾选观测；底部中央按钮取消；N/拖拽/滚轮等玩家操作也会取消观测并恢复跟随建设。
/// </summary>
public class PlanetDayNightLayerOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float ButtonW = 132f;
    const float ButtonH = 44f;
    const float PanelW = 300f;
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
    bool _observeToggle = true;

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

        // 同步勾选框与实际观测状态（玩家拖拽/N 可能已取消）
        if (_rig != null)
            _observeToggle = _rig.ObservingPlanetSpin;

        if (IsOpen && Input.GetKeyDown(KeyCode.Escape))
        {
            SetOpen(false);
            EscBlockFrame = Time.frameCount;
        }

        Vector2 mp = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
        PointerOverUi = _buttonRect.Contains(mp)
            || (IsOpen && _panelRect.Contains(mp))
            || (_rig != null && _rig.ObservingPlanetSpin && _observeBtnRect.Contains(mp));
    }

    void SetOpen(bool open)
    {
        if (open) PlanetResourceLayerOverlay.CloseIfOpen();
        IsOpen = open;
        Shader.SetGlobalFloat("_DayNightLayerOn", open ? 1f : 0f);
        EnsureAxis(open);
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (open)
        {
            // 打开昼夜图：直接观测自转（不跟随）
            _observeToggle = true;
            if (_rig != null) _rig.SetObservingPlanetSpin(true);
        }
        else
        {
            // 关闭昼夜图：恢复跟随建设
            if (_rig != null) _rig.CancelObservingPlanetSpin();
            _observeToggle = false;
        }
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

        // 观测中：水平居中、靠近底部的取消按钮（昼夜图开或关都可显示，只要在观测）
        if (_rig.ObservingPlanetSpin)
        {
            _observeBtnRect = new Rect(
                (Screen.width - ObserveBtnW) * 0.5f,
                Screen.height - Margin - ObserveBtnH - 8f,
                ObserveBtnW, ObserveBtnH);
            if (GUI.Button(_observeBtnRect, "正在观测星球自转 / 取消", _observeBtnStyle))
            {
                _rig.CancelObservingPlanetSpin();
                _observeToggle = false;
            }
            if (_observeBtnRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
        }
        else
        {
            _observeBtnRect = default;
        }

        if (!IsOpen) return;

        float panelH = 168f;
        _panelRect = new Rect(Margin, _buttonRect.y - 12f - panelH, PanelW, panelH);
        GUI.Box(_panelRect, GUIContent.none, _panelStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 8f, PanelW - 28f, 26f), "昼夜图", _titleStyle);

        string solar = FormatLon0SolarTime();
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 40f, PanelW - 28f, 22f),
            "经度0 地方时  " + solar, _textStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 64f, PanelW - 28f, 22f),
            "绿=白天 · 橙=黄昏 · 蓝=黑夜", _hintStyle);

        bool wantObserve = GUI.Toggle(
            new Rect(_panelRect.x + 14f, _panelRect.y + 92f, PanelW - 28f, 24f),
            _observeToggle, "  观测星球自转（不跟随镜头）", _textStyle);
        if (wantObserve != _observeToggle)
        {
            _observeToggle = wantObserve;
            _rig.SetObservingPlanetSpin(wantObserve);
        }

        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 122f, PanelW - 28f, 36f),
            "默认建设时镜头跟随自转；观测中 N/拖拽/滚轮会取消", _hintStyle);

        if (_panelRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
    }

    string FormatLon0SolarTime()
    {
        float year = _time != null ? _time.YearPhase01 : 0f;
        float day = _time != null ? _time.SiderealDayPhase01 : 0f;
        float hours = EarthOrientationManager.Lon0SolarHours(year, day);
        int h = Mathf.FloorToInt(hours);
        int m = Mathf.FloorToInt((hours - h) * 60f);
        return string.Format("{0:00}:{1:00}  (恒星日 {2:0.000})", h, m, day);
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
