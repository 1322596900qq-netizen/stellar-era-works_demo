using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 游戏速率器 HUD（UI 层，IMGUI）：左下角昼夜图/资源层按钮右侧。
/// 显示日期、经度0地方时、倍速 1～5、暂停/继续；不改业务时钟（只调 GameRateManager）。
/// </summary>
public class GameRateOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float SideButtonW = 132f;
    const float Gap = 16f;
    const float PanelH = 78f;
    const float SpeedBtn = 36f;
    const float PauseBtnW = 72f;

    static GameRateOverlay _instance;
    public static bool PointerOverUi { get; private set; }

    GameRateManager _rate;
    PlanetManager _planet;
    PlanetCameraManager _rig;

    Rect _panelRect;
    GUIStyle _panelStyle, _labelStyle, _btnStyle, _btnOnStyle, _pauseStyle;
    Texture2D _panelTex;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("GameRateOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<GameRateOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    void OnSceneLoaded()
    {
        _rate = null;
        _planet = null;
        _rig = null;
        PointerOverUi = false;
    }

    void Update()
    {
        if (_rate == null) _rate = FindObjectOfType<GameRateManager>();
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();

        if (_rig == null || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }

        // 键 1～5：与 Demo4 顶栏一致，统一走速率器
        for (int s = 1; s <= 5; s++)
        {
            if (Input.GetKeyDown(KeyCode.Alpha0 + s) || Input.GetKeyDown(KeyCode.Keypad0 + s))
            {
                if (_rate == null) _rate = FindObjectOfType<GameRateManager>();
                if (_rate != null) _rate.SetSpeed(s);
            }
        }

    }

    void OnGUI()
    {
        if (_rig == null || PlanetCameraInputController.SettingsOpen || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        if (_rate == null) _rate = FindObjectOfType<GameRateManager>();
        if (_rate == null)
        {
            PointerOverUi = false;
            return;
        }

        EnsureStyles();

        float x = Margin + SideButtonW + Gap;
        float w = Mathf.Min(420f, Screen.width - x - Margin);
        _panelRect = new Rect(x, Screen.height - Margin - PanelH, w, PanelH);

        GUI.Box(_panelRect, GUIContent.none, _panelStyle);

        string line1 = string.Format("{0}  ·  经度0 {1}  ·  ×{2}{3}",
            _rate.CalendarText,
            _rate.Lon0SolarText,
            _rate.Speed,
            _rate.Paused ? "  ·  已暂停" : "");
        GUI.Label(new Rect(_panelRect.x + 10f, _panelRect.y + 6f, w - 20f, 22f), line1, _labelStyle);

        float by = _panelRect.y + 34f;
        float bx = _panelRect.x + 10f;
        for (int s = 1; s <= 5; s++)
        {
            Rect r = new Rect(bx + (s - 1) * (SpeedBtn + 6f), by, SpeedBtn, SpeedBtn);
            bool on = _rate.Speed == s && !_rate.Paused;
            if (GUI.Button(r, "×" + s, on ? _btnOnStyle : _btnStyle))
            {
                _rate.SetSpeed(s);
                if (_rate.Paused) _rate.Resume();
            }
        }

        Rect pauseRect = new Rect(_panelRect.xMax - 10f - PauseBtnW, by, PauseBtnW, SpeedBtn);
        if (GUI.Button(pauseRect, _rate.Paused ? "继续" : "暂停", _pauseStyle))
            _rate.TogglePause();

        PointerOverUi = _panelRect.Contains(Event.current.mousePosition);
    }

    void EnsureStyles()
    {
        if (_panelStyle != null) return;
        _panelTex = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        _panelTex.SetPixel(0, 0, new Color(0.04f, 0.05f, 0.07f, 0.92f));
        _panelTex.Apply();
        _panelStyle = new GUIStyle(GUI.skin.box) { normal = { background = _panelTex } };

        _labelStyle = new GUIStyle(GUI.skin.label) { fontSize = 13 };
        _labelStyle.normal.textColor = new Color(0.90f, 0.93f, 0.96f);

        _btnStyle = MkBtn(new Color(0.10f, 0.12f, 0.15f), new Color(0.88f, 0.91f, 0.95f));
        _btnOnStyle = MkBtn(new Color(0.22f, 0.48f, 0.62f), Color.white);
        _pauseStyle = MkBtn(new Color(0.42f, 0.28f, 0.12f), Color.white);
    }

    static GUIStyle MkBtn(Color bg, Color fg)
    {
        var tex = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        tex.SetPixel(0, 0, bg);
        tex.Apply();
        var st = new GUIStyle(GUI.skin.button)
        {
            fontSize = 13,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { background = tex, textColor = fg },
            hover = { background = tex, textColor = fg },
            active = { background = tex, textColor = fg },
        };
        return st;
    }

    void OnDestroy()
    {
        if (_panelTex != null) Destroy(_panelTex);
        if (_instance == this) _instance = null;
    }
}
