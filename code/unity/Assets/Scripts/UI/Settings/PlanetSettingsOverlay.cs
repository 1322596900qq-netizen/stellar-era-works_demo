using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 星球场景设置面板（UI 层，IMGUI 全屏弹层，运行时自动挂载）。
/// 职责：拦截 Esc 打开/关闭设置；左侧导航（控制 / 退出），右侧「鼠标操作」+「视图」快捷键配置
/// （观测自转 P、归正北 N，点击后按任意键录入），退出时二次确认。
/// 不做：不改相机位姿、不直接读鼠标拖拽（只通过 PlanetInputSettings 与 PlanetCameraInputController.SettingsOpen 协作）。
/// 依赖：PlanetInputSettings（读写配置）、PlanetCameraInputController.SettingsOpen（打开时屏蔽相机输入）、
///       PlanetCameraManager（判断当前场景是否有星球相机）、SceneManager（返回主页面）。
/// 线程：Update/OnGUI 只在主线程执行；面板关闭时不绘制任何内容，开销为一次场景内相机存在性检查。
/// </summary>
public class PlanetSettingsOverlay : MonoBehaviour
{
    /// <summary>面板宽度（像素）。</summary>
    const float PanelWidth = 860f;
    /// <summary>面板高度（像素）。</summary>
    const float PanelHeight = 780f;
    /// <summary>下拉展开时为下方各行预留的额外高度（两项选项高 38×2 + 间距），避免选项盖住下一行按钮而误点。</summary>
    const float MenuReserve = 90f;
    /// <summary>左侧导航栏宽度（像素）。</summary>
    const float NavWidth = 210f;
    /// <summary>主页面场景名（退出到主页面时加载）。</summary>
    public string mainMenuScene = "MainMenu";

    /// <summary>单例实例；Bootstrap 创建后随场景常驻，避免每个场景重复挂载。</summary>
    static PlanetSettingsOverlay _instance;
    /// <summary>当前场景里的星球相机管理器；为空表示当前场景不支持设置面板（主菜单等）。</summary>
    PlanetCameraManager _rig;

    /// <summary>面板是否打开；由 Esc 与界面按钮切换。</summary>
    bool _open;
    /// <summary>是否显示退出确认弹层。</summary>
    bool _confirmExit;
    /// <summary>展开中的按键下拉：0=无，1=绕地心旋转，2=绕轴旋转；由下拉按钮切换。</summary>
    int _keyMenu;
    /// <summary>缩放方向下拉是否展开。</summary>
    bool _scrollMenuOpen;
    /// <summary>正在录入的快捷键：0=无，1=缩放点锁定，2=观测自转，3=归正北。</summary>
    int _capturingKey;

    /// <summary>面板背景纹理（深色半透明），懒创建。</summary>
    Texture2D _panelTex;
    /// <summary>条目背景纹理（浅一档的深灰），懒创建。</summary>
    Texture2D _rowTex;
    /// <summary>高亮背景纹理（选中导航 / 按键值），懒创建。</summary>
    Texture2D _accentTex;
    /// <summary>纯色白纹理，用于给文字/控件做底色，懒创建。</summary>
    Texture2D _whiteTex;

    /// <summary>面板主样式（背景框），懒创建。</summary>
    GUIStyle _panelStyle;
    /// <summary>标题样式，懒创建。</summary>
    GUIStyle _titleStyle;
    /// <summary>正文样式，懒创建。</summary>
    GUIStyle _textStyle;
    /// <summary>次要说明样式（更小、更暗），懒创建。</summary>
    GUIStyle _hintStyle;
    /// <summary>左侧导航按钮样式，懒创建。</summary>
    GUIStyle _navStyle;
    /// <summary>左侧导航选中样式，懒创建。</summary>
    GUIStyle _navOnStyle;
    /// <summary>普通操作按钮样式，懒创建。</summary>
    GUIStyle _buttonStyle;
    /// <summary>按键值展示按钮样式（带高亮底色），懒创建。</summary>
    GUIStyle _keyStyle;

    /// <summary>
    /// 场景加载完成后自动挂载一次：只创建一个常驻对象，之后靠场景内是否存在 PlanetCameraManager 决定是否响应 Esc。
    /// </summary>
    /// <returns>void；副作用：创建 GameObject 与组件，并注册场景切换回调。</returns>
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("PlanetSettingsOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<PlanetSettingsOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    /// <summary>
    /// 每个场景加载后复位：清空相机缓存、关闭面板、解除相机输入屏蔽，避免跨场景残留。
    /// </summary>
    /// <returns>void；只改本类状态与静态屏蔽位。</returns>
    void OnSceneLoaded()
    {
        _rig = null;
        _confirmExit = false;
        _keyMenu = 0;
        _scrollMenuOpen = false;
        _capturingKey = 0;
        SetOpen(false);
    }

    /// <summary>
    /// 每帧处理按键录入与 Esc：录入中 Esc 只取消录入；否则依次关闭退出确认框、收起下拉、开关面板。
    /// </summary>
    /// <returns>void；副作用：切换面板开关、收起下拉、写入缩放锁定键、同步相机屏蔽位。</returns>
    void Update()
    {
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (_rig == null)
        {
            if (_open) SetOpen(false);
            return;
        }

        // 录入快捷键：Esc 取消，其它任意键盘键生效（鼠标键不参与绑定）
        if (_open && _capturingKey != 0)
        {
            if (Input.GetKeyDown(KeyCode.Escape)) { _capturingKey = 0; return; }
            if (Input.anyKeyDown)
            {
                KeyCode captured = CaptureKeyDown();
                if (captured != KeyCode.None)
                {
                    if (_capturingKey == 1) PlanetInputSettings.SetZoomLockKey(captured);
                    else if (_capturingKey == 2) PlanetInputSettings.SetObservePlanetSpinKey(captured);
                    else if (_capturingKey == 3) PlanetInputSettings.SetAlignNorthKey(captured);
                    _capturingKey = 0;
                }
                return;
            }
        }

        if (!Input.GetKeyDown(KeyCode.Escape)) return;

        // 资源层 / 昼夜图优先接管 Esc：打开时自行退出；同帧已消费的 Esc 不再打开设置
        if (PlanetResourceLayerOverlay.IsOpen) return;
        if (PlanetResourceLayerOverlay.EscBlockFrame == Time.frameCount) return;
        if (PlanetDayNightLayerOverlay.IsOpen) return;
        if (PlanetDayNightLayerOverlay.EscBlockFrame == Time.frameCount) return;
        if (PlanetBlueprintOverlay.IsOpen) return;
        if (PlanetBlueprintOverlay.EscBlockFrame == Time.frameCount) return;
        if (PlanetStripeDebugOverlay.IsOpen) return;
        if (PlanetStripeDebugOverlay.EscBlockFrame == Time.frameCount) return;

        if (!_open)
        {
            // 其它 IMGUI 面板（如存档列表）占用鼠标时不抢 Esc
            if (PlanetCameraInputController.SuspendCameraControls) return;
            SetOpen(true);
            return;
        }

        if (_confirmExit) { _confirmExit = false; return; }
        if (_keyMenu != 0 || _scrollMenuOpen)
        {
            _keyMenu = 0;
            _scrollMenuOpen = false;
            return;
        }
        SetOpen(false);
    }

    /// <summary>取本帧刚按下的第一个键盘按键（跳过鼠标键、None 与 Esc）。</summary>
    /// <returns>捕获到的按键；没有键盘按键按下时返回 KeyCode.None。</returns>
    static KeyCode CaptureKeyDown()
    {
        foreach (KeyCode kc in System.Enum.GetValues(typeof(KeyCode)))
        {
            if (kc >= KeyCode.Mouse0 && kc <= KeyCode.Mouse6) continue;
            if (kc == KeyCode.None || kc == KeyCode.Escape) continue;
            if (Input.GetKeyDown(kc)) return kc;
        }
        return KeyCode.None;
    }

    /// <summary>打开或关闭设置面板，同时同步相机输入屏蔽位。</summary>
    /// <param name="open">true = 打开并屏蔽相机输入；false = 关闭并恢复。</param>
    /// <returns>void；副作用：写 <see cref="PlanetCameraInputController.SettingsOpen"/>。</returns>
    void SetOpen(bool open)
    {
        _open = open;
        PlanetCameraInputController.SettingsOpen = open;
        if (!open)
        {
            _confirmExit = false;
            _keyMenu = 0;
            _scrollMenuOpen = false;
            _capturingKey = 0;
        }
    }

    /// <summary>
    /// 绘制面板：全屏压暗 + 左侧导航（控制 / 退出）+ 右侧配置项 + 退出确认弹层。
    /// </summary>
    /// <returns>void；只读设置并绘制；用户操作通过按钮回调写入设置。</returns>
    void OnGUI()
    {
        if (!_open) return;
        EnsureStyles();

        GUI.DrawTexture(new Rect(0f, 0f, Screen.width, Screen.height), _panelTex);

        float x = (Screen.width - PanelWidth) * 0.5f;
        float y = (Screen.height - PanelHeight) * 0.5f;
        GUI.Box(new Rect(x, y, PanelWidth, PanelHeight), GUIContent.none, _panelStyle);
        GUI.Label(new Rect(x + 28f, y + 20f, 400f, 34f), "设置", _titleStyle);

        // 左栏：控制（选中）+ 退出（置底）
        GUI.Button(new Rect(x + 20f, y + 70f, NavWidth, 48f), "控制", _navOnStyle);
        if (GUI.Button(new Rect(x + 20f, y + PanelHeight - 70f, NavWidth, 48f), "退出", _navStyle))
        {
            _confirmExit = true;
            _keyMenu = 0;
            _scrollMenuOpen = false;
            _capturingKey = 0;
        }

        DrawControlPage(x + NavWidth + 50f, y + 70f, PanelWidth - NavWidth - 80f);

        if (_confirmExit) DrawExitConfirm();
    }

    /// <summary>绘制「控制」页：鼠标操作 + 视图快捷键。</summary>
    void DrawControlPage(float x, float y, float w)
    {
        const float RowH = 44f;
        GUI.Label(new Rect(x, y, w, 30f), "鼠标操作", _titleStyle);
        float cy = y + 40f;

        // 第一行：绕地心旋转（下拉：右键 / 中键）
        GUI.Label(new Rect(x, cy + 6f, 250f, 32f), "绕地心旋转控制", _textStyle);
        var globeRect = new Rect(x + 260f, cy, 320f, 40f);
        if (GUI.Button(globeRect, PlanetInputSettings.ButtonName(PlanetInputSettings.GlobeButton), _buttonStyle))
        {
            _keyMenu = _keyMenu == 1 ? 0 : 1;
            _scrollMenuOpen = false;
            _capturingKey = 0;
        }
        cy += RowH + 18f;
        if (_keyMenu == 1) cy += MenuReserve;

        // 第二行：绕视角中心轴旋转（下拉：右键 / 中键）
        GUI.Label(new Rect(x, cy + 6f, 250f, 32f), "绕视角中心轴旋转", _textStyle);
        var axisRect = new Rect(x + 260f, cy, 320f, 40f);
        if (GUI.Button(axisRect, PlanetInputSettings.ButtonName(PlanetInputSettings.AxisButton), _buttonStyle))
        {
            _keyMenu = _keyMenu == 2 ? 0 : 2;
            _scrollMenuOpen = false;
            _capturingKey = 0;
        }
        cy += RowH + 18f;
        if (_keyMenu == 2) cy += MenuReserve;

        GUI.Label(new Rect(x, cy, w, 22f), "两项互斥：把一项改成中键，另一项会自动改为右键（反之亦然）。", _hintStyle);
        cy += 34f;

        // 第三行：中轴旋转灵敏度
        GUI.Label(new Rect(x, cy + 4f, 250f, 32f), "中轴旋转灵敏度", _textStyle);
        float pct = PlanetInputSettings.AxisSensitivity;
        float newPct = GUI.HorizontalSlider(new Rect(x + 260f, cy + 10f, 240f, 24f), pct,
            PlanetInputSettings.SensitivityMin, PlanetInputSettings.SensitivityMax);
        if (!Mathf.Approximately(newPct, pct)) PlanetInputSettings.SetAxisSensitivity(newPct);
        GUI.Label(new Rect(x + 516f, cy + 4f, 90f, 32f), Mathf.RoundToInt(PlanetInputSettings.AxisSensitivity * 100f) + "%", _textStyle);
        cy += RowH + 14f;

        // 第四行：缩放方向（下拉）
        GUI.Label(new Rect(x, cy + 4f, 250f, 32f), "缩放方向", _textStyle);
        var scrollRect = new Rect(x + 260f, cy, 320f, 40f);
        if (GUI.Button(scrollRect, PlanetInputSettings.InvertScroll ? "滚轮下滚放大" : "滚轮上滚放大", _buttonStyle))
        {
            _scrollMenuOpen = !_scrollMenuOpen;
            _keyMenu = 0;
            _capturingKey = 0;
        }
        cy += 54f;

        // 第五行：缩放点锁定键
        GUI.Label(new Rect(x, cy + 4f, 250f, 32f), "缩放点锁定键", _textStyle);
        var lockRect = new Rect(x + 260f, cy, 320f, 40f);
        string lockLabel = _capturingKey == 1
            ? "请录入需要配置的按键"
            : PlanetInputSettings.KeyDisplayName(PlanetInputSettings.ZoomLockKey);
        if (GUI.Button(lockRect, lockLabel, _buttonStyle))
        {
            _capturingKey = _capturingKey == 1 ? 0 : 1;
            _keyMenu = 0;
            _scrollMenuOpen = false;
        }
        cy += 52f;
        GUI.Label(new Rect(x, cy, w, 36f),
            "按住该键滚轮只朝按下瞬间鼠标所指的地表点放大；录入时按 Esc 取消。", _hintStyle);
        cy += 44f;

        // —— 视图 ——
        GUI.Label(new Rect(x, cy, w, 30f), "视图", _titleStyle);
        cy += 36f;

        GUI.Label(new Rect(x, cy + 4f, 250f, 32f), "相机跟随星球自转", _textStyle);
        var observeRect = new Rect(x + 260f, cy, 320f, 40f);
        string observeLabel = _capturingKey == 2
            ? "请录入需要配置的按键"
            : PlanetInputSettings.KeyDisplayName(PlanetInputSettings.ObservePlanetSpinKey);
        if (GUI.Button(observeRect, observeLabel, _buttonStyle))
        {
            _capturingKey = _capturingKey == 2 ? 0 : 2;
            _keyMenu = 0;
            _scrollMenuOpen = false;
        }
        cy += 48f;
        GUI.Label(new Rect(x, cy, w, 36f),
            "切换观测星球自转（不跟随）↔ 跟随建设；观测中可再按一次或点底部「取消」。", _hintStyle);
        cy += 42f;

        GUI.Label(new Rect(x, cy + 4f, 250f, 32f), "定位经度0", _textStyle);
        var northRect = new Rect(x + 260f, cy, 320f, 40f);
        string northLabel = _capturingKey == 3
            ? "请录入需要配置的按键"
            : PlanetInputSettings.KeyDisplayName(PlanetInputSettings.AlignNorthKey);
        if (GUI.Button(northRect, northLabel, _buttonStyle))
        {
            _capturingKey = _capturingKey == 3 ? 0 : 3;
            _keyMenu = 0;
            _scrollMenuOpen = false;
        }
        cy += 48f;
        GUI.Label(new Rect(x, cy, w, 36f),
            "镜头对准地理经度0整星；不改 View/时间/晨昏。", _hintStyle);

        if (_keyMenu == 1) DrawKeyItems(globeRect, PlanetInputSettings.GlobeButton, true);
        if (_keyMenu == 2) DrawKeyItems(axisRect, PlanetInputSettings.AxisButton, false);
        if (_scrollMenuOpen) DrawScrollItems(scrollRect);
    }

    /// <summary>绘制按键下拉的两个选项：右键 / 中键；选中后写入对应条目并收起。</summary>
    /// <param name="anchor">下拉按钮矩形（选项绘制在其下方）。</param>
    /// <param name="current">当前已选鼠标键编号，用于高亮。</param>
    /// <param name="forGlobe">true = 写入绕地心旋转；false = 写入绕视角中心轴旋转。</param>
    /// <returns>void；用户选择后写入 PlanetInputSettings（内部自动处理互斥让键）。</returns>
    void DrawKeyItems(Rect anchor, int current, bool forGlobe)
    {
        var rightRect = new Rect(anchor.x, anchor.yMax + 4f, anchor.width, 38f);
        var midRect = new Rect(anchor.x, anchor.yMax + 46f, anchor.width, 38f);

        if (GUI.Button(rightRect, "鼠标右键", current == PlanetInputSettings.ButtonRight ? _keyStyle : _buttonStyle))
        {
            if (forGlobe) PlanetInputSettings.SetGlobeButton(PlanetInputSettings.ButtonRight);
            else PlanetInputSettings.SetAxisButton(PlanetInputSettings.ButtonRight);
            _keyMenu = 0;
        }
        if (GUI.Button(midRect, "鼠标中键（滚轮按下）", current == PlanetInputSettings.ButtonMiddle ? _keyStyle : _buttonStyle))
        {
            if (forGlobe) PlanetInputSettings.SetGlobeButton(PlanetInputSettings.ButtonMiddle);
            else PlanetInputSettings.SetAxisButton(PlanetInputSettings.ButtonMiddle);
            _keyMenu = 0;
        }
    }

    /// <summary>绘制滚轮缩放方向下拉的两个选项：上滚放大 / 下滚放大；选中后收起。</summary>
    /// <param name="anchor">下拉按钮矩形（选项绘制在其下方）。</param>
    /// <returns>void；用户选择后写入 PlanetInputSettings。</returns>
    void DrawScrollItems(Rect anchor)
    {
        var upRect = new Rect(anchor.x, anchor.yMax + 4f, anchor.width, 38f);
        var downRect = new Rect(anchor.x, anchor.yMax + 46f, anchor.width, 38f);
        if (GUI.Button(upRect, "滚轮上滚放大", !PlanetInputSettings.InvertScroll ? _keyStyle : _buttonStyle))
        {
            PlanetInputSettings.SetInvertScroll(false);
            _scrollMenuOpen = false;
        }
        if (GUI.Button(downRect, "滚轮下滚放大", PlanetInputSettings.InvertScroll ? _keyStyle : _buttonStyle))
        {
            PlanetInputSettings.SetInvertScroll(true);
            _scrollMenuOpen = false;
        }
    }

    /// <summary>绘制退出确认弹层：退出到桌面 / 返回主页面 / 取消。</summary>
    /// <returns>void；按钮直接执行退出动作。</returns>
    void DrawExitConfirm()
    {
        GUI.DrawTexture(new Rect(0f, 0f, Screen.width, Screen.height), _panelTex);

        float w = 460f;
        float h = 230f;
        float x = (Screen.width - w) * 0.5f;
        float y = (Screen.height - h) * 0.5f;
        GUI.Box(new Rect(x, y, w, h), GUIContent.none, _panelStyle);
        GUI.Label(new Rect(x + 30f, y + 24f, w - 60f, 32f), "确认退出？", _titleStyle);
        GUI.Label(new Rect(x + 30f, y + 62f, w - 60f, 26f), "请选择退出方式", _hintStyle);

        if (GUI.Button(new Rect(x + 30f, y + 100f, w - 60f, 40f), "退出到桌面", _buttonStyle))
            Application.Quit();
        if (GUI.Button(new Rect(x + 30f, y + 148f, w - 60f, 40f), "返回主页面", _buttonStyle))
        {
            SetOpen(false);
            SceneManager.LoadScene(mainMenuScene);
        }
        if (GUI.Button(new Rect(x + w - 130f, y + 196f, 100f, 28f), "取消", _buttonStyle))
            _confirmExit = false;
    }

    /// <summary>按需创建一次纹理与样式（OnGUI 每帧多次调用，不能重复 new）。</summary>
    /// <returns>void；只创建缺失的资源。</returns>
    void EnsureStyles()
    {
        if (_panelStyle != null) return;

        _panelTex = MakeTex(new Color(0.04f, 0.05f, 0.07f, 0.94f));
        _rowTex = MakeTex(new Color(0.13f, 0.15f, 0.19f, 1f));
        _accentTex = MakeTex(new Color(0.20f, 0.45f, 0.72f, 1f));
        _whiteTex = MakeTex(Color.white);

        _panelStyle = new GUIStyle(GUI.skin.box) { padding = new RectOffset(0, 0, 0, 0) };
        _panelStyle.normal.background = _panelTex;

        _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 22, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft };
        _titleStyle.normal.textColor = new Color(0.95f, 0.96f, 0.98f);

        _textStyle = new GUIStyle(GUI.skin.label) { fontSize = 16, alignment = TextAnchor.MiddleLeft };
        _textStyle.normal.textColor = new Color(0.86f, 0.88f, 0.92f);

        _hintStyle = new GUIStyle(GUI.skin.label) { fontSize = 13, alignment = TextAnchor.MiddleLeft, wordWrap = true };
        _hintStyle.normal.textColor = new Color(0.62f, 0.66f, 0.72f);

        _navStyle = MakeButton(new Color(0.10f, 0.12f, 0.15f), new Color(0.16f, 0.19f, 0.24f), new Color(0.86f, 0.88f, 0.92f), 16);
        _navOnStyle = MakeButton(new Color(0.18f, 0.40f, 0.66f), new Color(0.22f, 0.46f, 0.74f), Color.white, 16);
        _buttonStyle = MakeButton(new Color(0.13f, 0.15f, 0.19f), new Color(0.19f, 0.23f, 0.29f), new Color(0.90f, 0.92f, 0.95f), 16);
        _keyStyle = MakeButton(new Color(0.20f, 0.45f, 0.72f), new Color(0.24f, 0.51f, 0.80f), Color.white, 16);
    }

    /// <summary>创建带三态的按钮样式。</summary>
    /// <param name="normal">常态底色。</param>
    /// <param name="hover">悬停/按下底色。</param>
    /// <param name="text">文字颜色。</param>
    /// <param name="fontSize">字号（像素）。</param>
    /// <returns>可直接用于 GUI.Button 的样式。</returns>
    GUIStyle MakeButton(Color normal, Color hover, Color text, int fontSize)
    {
        var style = new GUIStyle(GUI.skin.button) { fontSize = fontSize, alignment = TextAnchor.MiddleCenter };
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
}
