using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 近景明暗条纹 / 同心环诊断面板（UI 层，IMGUI，运行时自动挂载）。
/// 左下角昼夜图上方「条纹诊断」：可单独关掉 Unity 阴影、级联、地表微起伏、草毯、3D 草、草 LOD 圆环，
/// 方便对照「关掉哪个条纹就消失」。不做永久修复；PseudoSun 每帧 ForceApply 会尊重阴影开关。
/// </summary>
public class PlanetStripeDebugOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float ButtonW = 132f;
    const float ButtonH = 44f;
    const float PanelW = 280f;
    const float RowH = 34f;

    static PlanetStripeDebugOverlay _instance;
    public static bool IsOpen { get; private set; }
    public static int EscBlockFrame { get; private set; } = -1;
    public static bool PointerOverUi { get; private set; }

    PlanetCameraManager _rig;
    PlanetManager _planet;
    PseudoSunLightManager _sun;
    GrassManager _grass;

    bool _shadows = true;
    bool _twoCascades = true;
    bool _microRelief = true;
    bool _grassCarpet = true;
    bool _grass3d = true;
    bool _grassLodRings = true;

    Rect _buttonRect, _panelRect;
    GUIStyle _btnStyle, _btnOnStyle, _panelStyle, _titleStyle, _textStyle, _hintStyle, _rowStyle;
    Texture2D _panelTex, _rowTex, _rowHoverTex, _onTex, _offTex;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("PlanetStripeDebugOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<PlanetStripeDebugOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    void OnSceneLoaded()
    {
        _rig = null;
        _planet = null;
        _sun = null;
        _grass = null;
        SetOpen(false);
        PointerOverUi = false;
    }

    void Update()
    {
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_sun == null) _sun = FindObjectOfType<PseudoSunLightManager>();
        if (_grass == null) _grass = FindObjectOfType<GrassManager>();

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
        PointerOverUi = _buttonRect.Contains(mp) || (IsOpen && _panelRect.Contains(mp));
    }

    void SetOpen(bool open)
    {
        IsOpen = open;
        if (open)
        {
            SyncFromScene();
            ApplyAll();
        }
    }

    public static void CloseIfOpen()
    {
        if (_instance != null && IsOpen) _instance.SetOpen(false);
    }

    void SyncFromScene()
    {
        if (_sun != null)
        {
            _shadows = _sun.debugShadowsEnabled;
            int cascades = _sun.debugCascadeOverride > 0
                ? _sun.debugCascadeOverride
                : QualitySettings.shadowCascades;
            _twoCascades = cascades >= 2;
        }
        if (_planet != null && _planet.landMaterial != null)
        {
            var mat = _planet.landMaterial;
            if (mat.HasProperty("_MicroRelief"))
                _microRelief = mat.GetFloat("_MicroRelief") > 0.5f;
            if (mat.HasProperty("_GrassCarpet"))
                _grassCarpet = mat.GetFloat("_GrassCarpet") > 0.5f;
        }
        if (_grass != null)
        {
            _grass3d = _grass.debugDrawEnabled;
            _grassLodRings = !_grass.debugForceNoLodRings;
        }
    }

    void ApplyAll()
    {
        ApplyShadows();
        ApplyLand();
        ApplyGrass();
    }

    void ApplyShadows()
    {
        if (_sun == null) _sun = FindObjectOfType<PseudoSunLightManager>();
        if (_sun == null) return;
        _sun.debugShadowsEnabled = _shadows;
        _sun.debugCascadeOverride = _shadows ? (_twoCascades ? 2 : 1) : 0;
        _sun.RefreshShadowBudgetNow();
    }

    void ApplyLand()
    {
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_planet == null || _planet.landMaterial == null) return;
        var mat = _planet.landMaterial;
        if (mat.HasProperty("_MicroRelief"))
            mat.SetFloat("_MicroRelief", _microRelief ? 1f : 0f);
        if (mat.HasProperty("_GrassCarpet"))
            mat.SetFloat("_GrassCarpet", _grassCarpet ? 1f : 0f);
    }

    void ApplyGrass()
    {
        if (_grass == null) _grass = FindObjectOfType<GrassManager>();
        if (_grass == null) return;
        _grass.debugDrawEnabled = _grass3d;
        _grass.debugForceNoLodRings = !_grassLodRings;
    }

    void OnGUI()
    {
        if (_rig == null || PlanetCameraInputController.SettingsOpen || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        EnsureStyles();

        // 叠在昼夜图按钮上方（昼夜图在资源层之上）
        float resY = Screen.height - Margin - ButtonH;
        float dayY = resY - 12f - ButtonH;
        _buttonRect = new Rect(Margin, dayY - 12f - ButtonH, ButtonW, ButtonH);
        if (GUI.Button(_buttonRect, IsOpen ? "条纹诊断  ●" : "条纹诊断", IsOpen ? _btnOnStyle : _btnStyle))
            SetOpen(!IsOpen);

        PointerOverUi = _buttonRect.Contains(Event.current.mousePosition);
        if (!IsOpen) return;

        float panelH = 44f + RowH * 6f + 36f;
        _panelRect = new Rect(Margin, _buttonRect.y - 12f - panelH, PanelW, panelH);
        GUI.Box(_panelRect, GUIContent.none, _panelStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 8f, PanelW - 28f, 28f), "条纹诊断（关哪个消失）", _titleStyle);

        float y = _panelRect.y + 42f;
        DrawRow(ref y, "Unity 阴影 Soft", _shadows, v => { _shadows = v; ApplyShadows(); });
        DrawRow(ref y, "双 Cascade（关=单）", _twoCascades, v =>
        {
            _twoCascades = v;
            if (_shadows) ApplyShadows();
        });
        DrawRow(ref y, "地表微起伏 MicroRelief", _microRelief, v => { _microRelief = v; ApplyLand(); });
        DrawRow(ref y, "地表草毯 GrassCarpet", _grassCarpet, v => { _grassCarpet = v; ApplyLand(); });
        DrawRow(ref y, "3D 草叶", _grass3d, v => { _grass3d = v; ApplyGrass(); });
        DrawRow(ref y, "草 LOD 圆环 (<100m)", _grassLodRings, v => { _grassLodRings = v; ApplyGrass(); });
        GUI.Label(new Rect(_panelRect.x + 14f, y + 4f, PanelW - 28f, 22f),
            "阴影栅格=陆地自投影 · 草环=格子Moire · Esc关", _hintStyle);

        if (_panelRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
    }

    void DrawRow(ref float y, string label, bool on, System.Action<bool> set)
    {
        var r = new Rect(_panelRect.x + 12f, y, PanelW - 24f, RowH - 4f);
        if (GUI.Button(r, GUIContent.none, _rowStyle))
            set(!on);
        GUI.DrawTexture(new Rect(r.x + 8f, r.y + r.height * 0.5f - 7f, 14f, 14f), on ? _onTex : _offTex);
        GUI.Label(new Rect(r.x + 30f, r.y, r.width - 36f, r.height), label, on ? _textStyle : _hintStyle);
        y += RowH;
    }

    void EnsureStyles()
    {
        if (_panelStyle != null) return;

        _panelTex = MakeTex(new Color(0.04f, 0.05f, 0.07f, 0.94f));
        _rowTex = MakeTex(new Color(0.13f, 0.15f, 0.19f, 0.9f));
        _rowHoverTex = MakeTex(new Color(0.19f, 0.23f, 0.29f, 0.95f));
        _onTex = MakeTex(new Color(0.30f, 0.78f, 0.44f, 1f));
        _offTex = MakeTex(new Color(0.24f, 0.27f, 0.32f, 1f));

        _panelStyle = new GUIStyle(GUI.skin.box);
        _panelStyle.normal.background = _panelTex;
        _panelStyle.border = new RectOffset(8, 8, 8, 8);

        _btnStyle = new GUIStyle(GUI.skin.button);
        _btnStyle.fontSize = 15;
        _btnStyle.fontStyle = FontStyle.Bold;
        _btnStyle.alignment = TextAnchor.MiddleCenter;
        _btnStyle.normal.textColor = new Color(0.88f, 0.90f, 0.94f);
        _btnStyle.hover.textColor = Color.white;
        _btnStyle.active.textColor = Color.white;
        _btnStyle.normal.background = _rowTex;
        _btnStyle.hover.background = _rowHoverTex;
        _btnStyle.active.background = _rowHoverTex;

        _btnOnStyle = new GUIStyle(_btnStyle);
        _btnOnStyle.normal.textColor = new Color(0.55f, 0.95f, 0.70f);
        _btnOnStyle.normal.background = _rowHoverTex;

        _titleStyle = new GUIStyle(GUI.skin.label);
        _titleStyle.fontSize = 16;
        _titleStyle.fontStyle = FontStyle.Bold;
        _titleStyle.normal.textColor = new Color(0.92f, 0.94f, 0.98f);

        _textStyle = new GUIStyle(GUI.skin.label);
        _textStyle.fontSize = 14;
        _textStyle.alignment = TextAnchor.MiddleLeft;
        _textStyle.normal.textColor = new Color(0.90f, 0.92f, 0.96f);

        _hintStyle = new GUIStyle(GUI.skin.label);
        _hintStyle.fontSize = 12;
        _hintStyle.alignment = TextAnchor.MiddleLeft;
        _hintStyle.normal.textColor = new Color(0.55f, 0.58f, 0.64f);

        _rowStyle = new GUIStyle(GUI.skin.button);
        _rowStyle.normal.background = _rowTex;
        _rowStyle.hover.background = _rowHoverTex;
        _rowStyle.active.background = _rowHoverTex;
        _rowStyle.border = new RectOffset(4, 4, 4, 4);
    }

    static Texture2D MakeTex(Color c)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, c);
        t.Apply(false, true);
        return t;
    }
}
