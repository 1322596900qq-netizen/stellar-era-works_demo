using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo6 蓝图模式与三层网格 UI（IMGUI，运行时自动挂载）。
/// 左侧：资源分布 / 作业图 / 蓝图模式（互斥）；蓝图面板内提供 0~100% 去饱和滑块与快捷档位。
/// 底部：地表网格 / 上空间网格 / 下空间网格独立开关，可同时点亮；另有【隐藏星球 / 显示星球】。
/// 不做：不生成网格数据、不修改地形；网格与壳层由 PlanetGridOverlay 负责。
/// </summary>
[DefaultExecutionOrder(1500)]
public class PlanetBlueprintOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float ButtonW = 132f;
    const float ButtonH = 44f;
    const float Gap = 12f;
    const float PanelW = 286f;
    const float PanelH = 216f;

    public static bool IsOpen { get; private set; }
    public static bool PointerOverUi { get; private set; }
    public static int EscBlockFrame { get; private set; } = -1;

    static PlanetBlueprintOverlay _instance;
    PlanetManager _planet;
    PlanetGridOverlay _grid;
    ChibiV61.VillagerPlacementV61 _placement;
    PlanetBlueprintDemoProps _props;

    bool _blueprint;
    bool _work;
    bool _wasSurfaceGrid;
    bool _blueprintSynced;
    float _desat = 0.90f;
    int _lastVillagerCount = -1;
    static readonly float[] DesatPresets = { 0.3f, 0.5f, 0.7f, 0.9f };

    Rect _blueprintBtn, _panelRect, _barRect;
    GUIStyle _panelStyle, _titleStyle, _textStyle, _hintStyle, _btnIdle, _btnOn, _chip;
    Texture2D _panelTex, _btnTex, _btnOnTex, _chipTex;
    bool _stylesReady;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (!_hooked)
        {
            _hooked = true;
            SceneManager.sceneLoaded += (s, m) => TryBootstrap(s);
        }
        TryBootstrap(SceneManager.GetActiveScene());
    }

    static bool _hooked;

    static void TryBootstrap(Scene scene)
    {
        if (!scene.IsValid() || string.IsNullOrEmpty(scene.name)) return;
        if (scene.name.IndexOf("Demo6", System.StringComparison.OrdinalIgnoreCase) < 0) return;
        if (FindObjectOfType<PlanetBlueprintOverlay>() != null) return;
        var go = new GameObject("PlanetBlueprintOverlay");
        go.AddComponent<PlanetBlueprintOverlay>();
        Debug.Log("[Blueprint] bootstrapped in " + scene.name);
    }

    void Awake()
    {
        _instance = this;
        IsOpen = false;
        PointerOverUi = false;
    }

    void OnDestroy()
    {
        if (_instance == this) _instance = null;
        IsOpen = false;
        PointerOverUi = false;
        Shader.SetGlobalFloat("_BlueprintOn", 0f);
        Shader.SetGlobalFloat("_BlueprintDesat", 0f);
        Shader.SetGlobalFloat("_WorkLayerOn", 0f);
        Shader.SetGlobalFloat("_GridSurfaceOn", 0f);
        if (_panelTex != null) Destroy(_panelTex);
        if (_btnTex != null) Destroy(_btnTex);
        if (_btnOnTex != null) Destroy(_btnOnTex);
        if (_chipTex != null) Destroy(_chipTex);
    }

    void Update()
    {
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_grid == null) _grid = FindObjectOfType<PlanetGridOverlay>();
        if (_grid == null && _planet != null) _grid = _planet.gameObject.AddComponent<PlanetGridOverlay>();
        if (_placement == null) _placement = FindObjectOfType<ChibiV61.VillagerPlacementV61>();
        if (_props == null) _props = FindObjectOfType<PlanetBlueprintDemoProps>();

        if (_planet == null || !_planet.IsBuilt)
        {
            PointerOverUi = false;
            return;
        }

        // 资源层 / 昼夜图一旦打开，蓝图模式自动退出，保持三种模式互斥。
        if (_blueprint && (PlanetResourceLayerOverlay.IsOpen || PlanetDayNightLayerOverlay.IsOpen))
            SetBlueprint(false);

        // 如果玩家在星球生成完成前就打开蓝图模式，网格组件会稍后才构建；构建完成后补一次同步。
        if (_blueprint && !_blueprintSynced && _grid != null && _grid.IsBuilt)
        {
            _grid.SetBlueprintStyle(true);
            _grid.SetSurfaceGrid(true);
            _blueprintSynced = true;
        }

        if (_blueprint && Input.GetKeyDown(KeyCode.Escape))
        {
            SetBlueprint(false);
            EscBlockFrame = Time.frameCount;
        }

        if (_placement != null)
        {
            _placement.SetBlueprintDesaturation(_blueprint ? _desat : 0f);
            _lastVillagerCount = _placement.PlacedCount;
        }
        if (_props != null) _props.SetBlueprintDesaturation(_blueprint ? _desat : 0f);
    }

    public static void CloseIfOpen()
    {
        if (_instance != null && _instance._blueprint) _instance.SetBlueprint(false);
    }

    void SetBlueprint(bool on)
    {
        _blueprintSynced = false;
        if (on)
        {
            PlanetResourceLayerOverlay.CloseIfOpen();
            PlanetDayNightLayerOverlay.CloseIfOpen();
            _work = false;
            Shader.SetGlobalFloat("_WorkLayerOn", 0f);
            _wasSurfaceGrid = _grid != null && _grid.SurfaceGridOn;
            if (_grid != null)
            {
                _grid.SetBlueprintStyle(true);
                _grid.SetSurfaceGrid(true);
                _blueprintSynced = _grid.IsBuilt;
            }
        }
        else
        {
            if (_grid != null)
            {
                _grid.SetBlueprintStyle(false);
                _grid.SetSurfaceGrid(_wasSurfaceGrid);
            }
        }
        _blueprint = on;
        IsOpen = on;
        ApplyGlobals();
    }

    void ApplyGlobals()
    {
        Shader.SetGlobalFloat("_BlueprintOn", _blueprint ? 1f : 0f);
        Shader.SetGlobalFloat("_BlueprintDesat", _blueprint ? _desat : 0f);
        Shader.SetGlobalFloat("_WorkLayerOn", _work ? 1f : 0f);
        if (_grid != null) _grid.SetBlueprintStyle(_blueprint);
        if (_placement != null) _placement.SetBlueprintDesaturation(_blueprint ? _desat : 0f);
        if (_props == null) _props = FindObjectOfType<PlanetBlueprintDemoProps>();
        if (_props != null) _props.SetBlueprintDesaturation(_blueprint ? _desat : 0f);
    }

    void SetWork(bool on)
    {
        if (on)
        {
            SetBlueprint(false);
            PlanetResourceLayerOverlay.CloseIfOpen();
            PlanetDayNightLayerOverlay.CloseIfOpen();
        }
        _work = on;
        ApplyGlobals();
    }

    void OnGUI()
    {
        if (_planet == null || !_planet.IsBuilt || PlanetCameraInputController.SettingsOpen)
        {
            PointerOverUi = false;
            return;
        }
        EnsureStyles();

        float resY = Screen.height - Margin - ButtonH;
        float dayY = resY - Gap - ButtonH;
        _blueprintBtn = new Rect(Margin, dayY - Gap - ButtonH, ButtonW, ButtonH);
        bool hoverButton = _blueprintBtn.Contains(Event.current.mousePosition);
        if (GUI.Button(_blueprintBtn, _blueprint ? "蓝图模式  ●" : "蓝图模式", _blueprint ? _btnOn : _btnIdle))
            SetBlueprint(!_blueprint);

        if (_blueprint)
        {
            _panelRect = new Rect(Margin, _blueprintBtn.y - Gap - PanelH, PanelW, PanelH);
            GUI.Box(_panelRect, GUIContent.none, _panelStyle);
            GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 9f, PanelW - 28f, 26f), "蓝图与图层", _titleStyle);

            float bx = _panelRect.x + 14f;
            float by = _panelRect.y + 40f;
            float bw = PanelW - 28f;
            if (GUI.Button(new Rect(bx, by, bw, 30f), "资源分布", _btnIdle))
            {
                SetBlueprint(false);
                PlanetResourceLayerOverlay.ToggleExternal();
                return;
            }
            if (GUI.Button(new Rect(bx, by + 34f, bw, 30f), _work ? "作业图  ●" : "作业图", _work ? _btnOn : _btnIdle))
                SetWork(!_work);
            if (GUI.Button(new Rect(bx, by + 68f, bw, 30f), "蓝图模式  ●", _btnOn))
                SetBlueprint(false);

            GUI.Label(new Rect(bx, by + 105f, bw, 20f), string.Format("去饱和 {0:0}%", _desat * 100f), _textStyle);
            float slider = GUI.HorizontalSlider(new Rect(bx, by + 126f, bw, 18f), _desat, 0f, 1f);
            if (Mathf.Abs(slider - _desat) > 0.001f)
            {
                _desat = slider;
                ApplyGlobals();
            }
            float qx = bx;
            for (int i = 0; i < DesatPresets.Length; i++)
            {
                float v = DesatPresets[i];
                if (GUI.Button(new Rect(qx, by + 151f, 58f, 26f), (v * 100f).ToString("0") + "%", _chip))
                {
                    _desat = v;
                    ApplyGlobals();
                }
                qx += 62f;
            }
            GUI.Label(new Rect(bx, by + 181f, bw, 20f), "0%=彩色   100%=纯灰白", _hintStyle);
            PointerOverUi = hoverButton || _panelRect.Contains(Event.current.mousePosition);
        }
        else
        {
            PointerOverUi = hoverButton;
        }

        DrawGridBar();
    }

    void DrawGridBar()
    {
        const float w = 126f, h = 42f, gap = 8f;
        float total = w * 4f + gap * 3f;
        float x = (Screen.width - total) * 0.5f;
        float y = Screen.height - 166f;
        _barRect = new Rect(x - 12f, y - 8f, total + 24f, h + 16f);

        GUI.color = new Color(0.02f, 0.05f, 0.08f, 0.78f);
        GUI.DrawTexture(_barRect, Texture2D.whiteTexture);
        GUI.color = Color.white;

        if (GUI.Button(new Rect(x, y, w, h), _grid != null && _grid.SurfaceGridOn ? "地表网格  ●" : "地表网格", _grid != null && _grid.SurfaceGridOn ? _btnOn : _btnIdle))
        {
            if (_grid != null) _grid.SetSurfaceGrid(!_grid.SurfaceGridOn);
        }
        if (GUI.Button(new Rect(x + w + gap, y, w, h), _grid != null && _grid.UpperGridOn ? "上空间网格  ●" : "上空间网格", _grid != null && _grid.UpperGridOn ? _btnOn : _btnIdle))
        {
            if (_grid != null) _grid.SetUpperGrid(!_grid.UpperGridOn);
        }
        if (GUI.Button(new Rect(x + (w + gap) * 2f, y, w, h), _grid != null && _grid.LowerGridOn ? "下空间网格  ●" : "下空间网格", _grid != null && _grid.LowerGridOn ? _btnOn : _btnIdle))
        {
            if (_grid != null) _grid.SetLowerGrid(!_grid.LowerGridOn);
        }
        bool hidden = _grid != null && _grid.PlanetHidden;
        if (GUI.Button(new Rect(x + (w + gap) * 3f, y, w, h), hidden ? "显示星球" : "隐藏星球", hidden ? _btnOn : _btnIdle))
        {
            if (_grid != null) _grid.SetPlanetHidden(!_grid.PlanetHidden);
        }

        if (_barRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
    }

    void EnsureStyles()
    {
        if (_stylesReady) return;
        _stylesReady = true;
        _panelTex = Tex(new Color(0.035f, 0.055f, 0.085f, 0.94f));
        _btnTex = Tex(new Color(0.10f, 0.14f, 0.20f, 0.96f));
        _btnOnTex = Tex(new Color(0.12f, 0.42f, 0.72f, 0.98f));
        _chipTex = Tex(new Color(0.14f, 0.19f, 0.26f, 0.96f));

        _panelStyle = new GUIStyle(GUI.skin.box);
        _panelStyle.normal.background = _panelTex;
        _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 17, fontStyle = FontStyle.Bold };
        _titleStyle.normal.textColor = new Color(0.75f, 0.93f, 1f);
        _textStyle = new GUIStyle(GUI.skin.label) { fontSize = 14 };
        _textStyle.normal.textColor = new Color(0.86f, 0.92f, 0.96f);
        _hintStyle = new GUIStyle(GUI.skin.label) { fontSize = 12 };
        _hintStyle.normal.textColor = new Color(0.55f, 0.64f, 0.70f);
        _btnIdle = ButtonStyle(_btnTex, new Color(0.84f, 0.92f, 0.98f));
        _btnOn = ButtonStyle(_btnOnTex, Color.white);
        _chip = ButtonStyle(_chipTex, new Color(0.78f, 0.89f, 0.96f));
    }

    static GUIStyle ButtonStyle(Texture2D bg, Color text)
    {
        var s = new GUIStyle(GUI.skin.button) { fontSize = 14, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter };
        s.normal.background = bg;
        s.hover.background = bg;
        s.active.background = bg;
        s.normal.textColor = text;
        s.hover.textColor = Color.white;
        s.active.textColor = Color.white;
        return s;
    }

    static Texture2D Tex(Color c)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, c);
        t.Apply();
        return t;
    }
}
