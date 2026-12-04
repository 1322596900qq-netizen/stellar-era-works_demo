using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 资源层入口与面板（UI 层，IMGUI，运行时自动挂载）。
/// 职责：
/// 1) 左下角「资源层」按钮：开关资源层。打开时通过全局 uniform 让地表/水面/天空去饱和，
///    地表按「森林 / 肥沃土壤 / 矿脉」、水面按「水资源」高亮，并临时隐藏树木；
/// 2) 面板勾选框控制四类资源显隐，开关经 ResourceLayerSettings 持久化（默认全开）；
/// 3) 资源层打开时 Esc 只退出资源层（用 EscBlockFrame 让设置面板本帧不响应）；
/// 不做：不修改地形数据（掩码由 PlanetManager 生成并烘焙），不改相机位姿；归正北由输入层快捷键处理。
/// 依赖：PlanetManager（隐藏树木）、ResourceLayerSettings（持久化）、
///       PlanetCameraInputController.SettingsOpen（设置面板打开时不显示）、PointerOverUi（供输入层避让）。
/// 线程：Update/OnGUI 只在主线程执行；面板关闭时每帧只有一次 FindObjectOfType 与按钮绘制。
/// </summary>
public class PlanetResourceLayerOverlay : MonoBehaviour
{
    /// <summary>屏幕边距（像素）。</summary>
    const float Margin = 20f;
    /// <summary>左下角按钮宽度（像素）。</summary>
    const float ButtonW = 132f;
    /// <summary>左下角按钮高度（像素）。</summary>
    const float ButtonH = 44f;
    /// <summary>资源面板宽度（像素）。</summary>
    const float PanelW = 246f;
    /// <summary>每行资源复选框的高度（像素）。</summary>
    const float RowH = 34f;

    /// <summary>单例；Bootstrap 创建后常驻，避免每个场景重复挂载。</summary>
    static PlanetResourceLayerOverlay _instance;
    /// <summary>资源层是否处于打开状态（全局输入与设置面板都会读它）。</summary>
    public static bool IsOpen { get; private set; }
    /// <summary>本帧 Esc 已被资源层消费的帧号；设置面板据此在同帧不响应 Esc。初值 -1 表示没有。</summary>
    public static int EscBlockFrame { get; private set; } = -1;
    /// <summary>鼠标是否落在资源层 UI 上；为 true 时相机输入层不要响应拖拽/滚轮。</summary>
    public static bool PointerOverUi { get; private set; }

    /// <summary>当前场景的星球相机管理器；为空表示当前场景没有星球。</summary>
    PlanetCameraManager _rig;
    /// <summary>当前场景的星球管理器；用于资源层打开时隐藏树木。</summary>
    PlanetManager _planet;

    /// <summary>按钮与面板的屏幕矩形，OnGUI 内每帧重算，供鼠标命中判断。</summary>
    Rect _buttonRect, _panelRect;

    /// <summary>面板背景纹理（深色半透明）。</summary>
    Texture2D _panelTex;
    /// <summary>行底色纹理。</summary>
    Texture2D _rowTex;
    /// <summary>行悬停色纹理。</summary>
    Texture2D _rowHoverTex;
    /// <summary>开关「开」的方块纹理。</summary>
    Texture2D _onTex;
    /// <summary>开关「关」的方块纹理。</summary>
    Texture2D _offTex;
    /// <summary>资源色块：森林。</summary>
    Texture2D _swForest;
    /// <summary>资源色块：肥沃土壤。</summary>
    Texture2D _swFertile;
    /// <summary>资源色块：水资源。</summary>
    Texture2D _swWater;
    /// <summary>资源色块：矿脉。</summary>
    Texture2D _swOre;

    /// <summary>面板背景样式。</summary>
    GUIStyle _panelStyle;
    /// <summary>左下角按钮常态样式。</summary>
    GUIStyle _btnStyle;
    /// <summary>左下角按钮激活样式。</summary>
    GUIStyle _btnOnStyle;
    /// <summary>标题样式。</summary>
    GUIStyle _titleStyle;
    /// <summary>正文样式（资源名）。</summary>
    GUIStyle _textStyle;
    /// <summary>次要说明样式。</summary>
    GUIStyle _hintStyle;
    /// <summary>行按钮样式（透明，仅用于点击与悬停反馈）。</summary>
    GUIStyle _rowStyle;

    /// <summary>场景加载后自动挂载一次，并注册场景切换回调。</summary>
    /// <returns>void；只创建一个常驻对象。</returns>
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("PlanetResourceLayerOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<PlanetResourceLayerOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    /// <summary>切场景时复位：清空引用、关闭资源层、恢复全局 uniform 与树木可见性。</summary>
    /// <returns>void；副作用：改写 Shader 全局量。</returns>
    void OnSceneLoaded()
    {
        _rig = null;
        _planet = null;
        IsOpen = false;
        EscBlockFrame = -1;
        PointerOverUi = false;
        ApplyState(false);
    }

    /// <summary>每帧处理 N 键、Esc 与树木可见性；缺少星球相机或星球仍在生成时自动关闭资源层。</summary>
    /// <returns>void；副作用：可能旋转星球、关闭资源层、隐藏树木。</returns>
    void Update()
    {
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_rig == null)
        {
            if (IsOpen) SetOpen(false);
            return;
        }

        // 星球还在生成（Demo4 加载页）时不响应任何操作，按钮也不绘制
        if (_planet != null && !_planet.IsBuilt)
        {
            if (IsOpen) SetOpen(false);
            PointerOverUi = false;
            return;
        }

        // 归正北快捷键改由 PlanetCameraInputController 按 PlanetInputSettings.AlignNorthKey 处理

        if (IsOpen && Input.GetKeyDown(KeyCode.Escape))
        {
            SetOpen(false);
            // 让设置面板本帧别把同一次 Esc 当成「打开设置」
            EscBlockFrame = Time.frameCount;
        }

        // 地形重建会重新激活树木子物体，资源层开着时每帧兜底隐藏
        if (IsOpen && _planet != null) _planet.SetTreesVisible(false);

        // 用上一帧的矩形做鼠标命中（Input.mousePosition 原点在左下，GUI 在左上）
        Vector2 mp = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
        PointerOverUi = _buttonRect.Contains(mp) || (IsOpen && _panelRect.Contains(mp));
    }

    /// <summary>打开/关闭资源层并立即同步全局 uniform 与树木可见性。</summary>
    /// <param name="open">true=打开。</param>
    /// <returns>void；副作用：写入 _ResLayerOn / _ResLayerMask 全局量。</returns>
    void SetOpen(bool open)
    {
        if (open)
        {
            PlanetDayNightLayerOverlay.CloseIfOpen();
            PlanetBlueprintOverlay.CloseIfOpen();
        }
        IsOpen = open;
        ApplyState(open);
    }

    /// <summary>供昼夜图互斥关闭：若资源层开着则关掉。</summary>
    public static void CloseIfOpen()
    {
        if (_instance != null && IsOpen) _instance.SetOpen(false);
    }

    /// <summary>供蓝图模式的左侧「资源分布」按钮调用；没有实例时忽略。</summary>
    public static void ToggleExternal()
    {
        if (_instance != null) _instance.SetOpen(!IsOpen);
    }

    /// <summary>把当前开关状态写入着色器全局量，并同步树木可见性。</summary>
    /// <param name="open">资源层是否打开。</param>
    /// <returns>void；只写着色器全局量与树木可见性，不改地形数据。</returns>
    void ApplyState(bool open)
    {
        Shader.SetGlobalFloat("_ResLayerOn", open ? 1f : 0f);
        Shader.SetGlobalVector("_ResLayerMask", new Vector4(
            ResourceLayerSettings.Forest ? 1f : 0f,
            ResourceLayerSettings.Fertile ? 1f : 0f,
            ResourceLayerSettings.Ore ? 1f : 0f,
            ResourceLayerSettings.Water ? 1f : 0f));
        if (_planet != null) _planet.SetTreesVisible(!open);
    }

    /// <summary>绘制左下角按钮与资源面板；关闭时只画按钮。</summary>
    /// <returns>void；用户操作通过按钮回调写入设置。</returns>
    void OnGUI()
    {
        if (_rig == null || PlanetCameraInputController.SettingsOpen || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        EnsureStyles();

        _buttonRect = new Rect(Margin, Screen.height - Margin - ButtonH, ButtonW, ButtonH);
        if (GUI.Button(_buttonRect, IsOpen ? "资源分布  ●" : "资源分布", IsOpen ? _btnOnStyle : _btnStyle))
            SetOpen(!IsOpen);

        PointerOverUi = _buttonRect.Contains(Event.current.mousePosition);
        if (!IsOpen) return;

        float panelH = 44f + RowH * 4f + 34f;
        _panelRect = new Rect(Margin, _buttonRect.y - 12f - panelH, PanelW, panelH);
        GUI.Box(_panelRect, GUIContent.none, _panelStyle);
        GUI.Label(new Rect(_panelRect.x + 14f, _panelRect.y + 8f, PanelW - 28f, 28f), "资源分布", _titleStyle);

        float y = _panelRect.y + 42f;
        DrawRow(ref y, "森林", _swForest, ResourceLayerSettings.Forest, ResourceLayerSettings.SetForest);
        DrawRow(ref y, "肥沃土壤", _swFertile, ResourceLayerSettings.Fertile, ResourceLayerSettings.SetFertile);
        DrawRow(ref y, "水资源", _swWater, ResourceLayerSettings.Water, ResourceLayerSettings.SetWater);
        DrawRow(ref y, "矿脉", _swOre, ResourceLayerSettings.Ore, ResourceLayerSettings.SetOre);
        GUI.Label(new Rect(_panelRect.x + 14f, y + 4f, PanelW - 28f, 20f), "ESC 退出 · N 地轴正北视角", _hintStyle);

        if (_panelRect.Contains(Event.current.mousePosition)) PointerOverUi = true;
    }

    /// <summary>绘制一行资源开关：色块 + 开关方块 + 名称，整行可点击。</summary>
    /// <param name="y">当前行顶部 Y（像素），绘制后下移一行。</param>
    /// <param name="label">资源名称。</param>
    /// <param name="swatch">资源色块纹理。</param>
    /// <param name="on">当前是否显示。</param>
    /// <param name="set">写入打开状态的委托（内部会持久化）。</param>
    /// <returns>void；点击即取反并立即刷新着色器全局量。</returns>
    void DrawRow(ref float y, string label, Texture2D swatch, bool on, System.Action<bool> set)
    {
        var r = new Rect(_panelRect.x + 12f, y, PanelW - 24f, RowH - 4f);
        if (GUI.Button(r, GUIContent.none, _rowStyle))
        {
            set(!on);
            ApplyState(true);
        }
        GUI.DrawTexture(new Rect(r.x + 8f, r.y + r.height * 0.5f - 7f, 14f, 14f), swatch);
        GUI.DrawTexture(new Rect(r.x + 30f, r.y + r.height * 0.5f - 7f, 14f, 14f), on ? _onTex : _offTex);
        GUI.Label(new Rect(r.x + 54f, r.y, r.width - 60f, r.height), label, on ? _textStyle : _hintStyle);
        y += RowH;
    }

    /// <summary>按需创建纹理与样式（OnGUI 每帧多次调用，不能重复 new）。</summary>
    /// <returns>void；只创建缺失的资源。</returns>
    void EnsureStyles()
    {
        if (_panelStyle != null) return;

        _panelTex = MakeTex(new Color(0.04f, 0.05f, 0.07f, 0.94f));
        _rowTex = MakeTex(new Color(0.13f, 0.15f, 0.19f, 0.9f));
        _rowHoverTex = MakeTex(new Color(0.19f, 0.23f, 0.29f, 0.95f));
        _onTex = MakeTex(new Color(0.30f, 0.78f, 0.44f, 1f));
        _offTex = MakeTex(new Color(0.24f, 0.27f, 0.32f, 1f));
        _swForest = MakeTex(new Color(0.20f, 0.88f, 0.34f, 1f));
        _swFertile = MakeTex(new Color(0.98f, 0.84f, 0.30f, 1f));
        _swWater = MakeTex(new Color(0.16f, 0.58f, 0.98f, 1f));
        _swOre = MakeTex(new Color(0.98f, 0.47f, 0.16f, 1f));

        _panelStyle = new GUIStyle(GUI.skin.box) { padding = new RectOffset(0, 0, 0, 0) };
        _panelStyle.normal.background = _panelTex;

        _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 18, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft };
        _titleStyle.normal.textColor = new Color(0.95f, 0.96f, 0.98f);

        _textStyle = new GUIStyle(GUI.skin.label) { fontSize = 15, alignment = TextAnchor.MiddleLeft };
        _textStyle.normal.textColor = new Color(0.90f, 0.92f, 0.96f);

        _hintStyle = new GUIStyle(GUI.skin.label) { fontSize = 13, alignment = TextAnchor.MiddleLeft };
        _hintStyle.normal.textColor = new Color(0.56f, 0.60f, 0.66f);

        _rowStyle = new GUIStyle(GUI.skin.button) { padding = new RectOffset(0, 0, 0, 0) };
        _rowStyle.normal.background = _rowTex;
        _rowStyle.hover.background = _rowHoverTex;
        _rowStyle.active.background = _rowHoverTex;

        _btnStyle = MakeButton(new Color(0.10f, 0.12f, 0.15f), new Color(0.16f, 0.19f, 0.24f), new Color(0.88f, 0.91f, 0.95f));
        _btnOnStyle = MakeButton(new Color(0.18f, 0.40f, 0.66f), new Color(0.22f, 0.46f, 0.74f), Color.white);
    }

    /// <summary>创建带悬停态的按钮样式。</summary>
    /// <param name="normal">常态底色。</param>
    /// <param name="hover">悬停/按下底色。</param>
    /// <param name="text">文字颜色。</param>
    /// <returns>可直接用于 GUI.Button 的样式。</returns>
    GUIStyle MakeButton(Color normal, Color hover, Color text)
    {
        var style = new GUIStyle(GUI.skin.button) { fontSize = 16, alignment = TextAnchor.MiddleCenter };
        style.normal.background = MakeTex(normal);
        style.hover.background = MakeTex(hover);
        style.active.background = MakeTex(hover);
        style.normal.textColor = text;
        style.hover.textColor = text;
        style.active.textColor = text;
        return style;
    }

    /// <summary>创建 1×1 纯色纹理。</summary>
    /// <param name="c">纹理颜色。</param>
    /// <returns>1×1 纹理，供 GUI 拉伸绘制。</returns>
    static Texture2D MakeTex(Color c)
    {
        var tex = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        tex.SetPixel(0, 0, c);
        tex.Apply();
        return tex;
    }

    /// <summary>销毁时恢复全局 uniform，避免退出播放模式后编辑器里地球仍是灰白的。</summary>
    /// <returns>void；只写着色器全局量。</returns>
    void OnDestroy()
    {
        Shader.SetGlobalFloat("_ResLayerOn", 0f);
        if (_instance == this) _instance = null;
        IsOpen = false;
        PointerOverUi = false;
    }
}
