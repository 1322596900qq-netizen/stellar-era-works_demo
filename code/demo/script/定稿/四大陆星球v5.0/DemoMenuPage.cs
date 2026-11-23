using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 主菜单页（UI 层，场景入口 Page）：IMGUI 主菜单 + Demo 用例网格（不依赖 com.unity.ugui，PC Demo 够用）。
/// 职责：绘制标题、用例卡片与按钮，把点击转发成场景加载；进入 Demo 场景时隐藏自身，回到主菜单时恢复。
/// 不做：不生成星球、不读写存档、不写业务判断；只做一次「场景是否可加载」检查并提示。
/// 依赖：仅 Unity 的 SceneManager 与 IMGUI；通过 RuntimeInitializeOnLoadMethod 自举挂载并 DontDestroyOnLoad 常驻。
/// 线程：Start / OnGUI 均在主线程；IMGUI 只在 OnGUI 内绘制，不创建线程。
/// </summary>
public class DemoMenuPage : MonoBehaviour
{
    /// <summary>
    /// 菜单当前屏：Main=首页（进入用例 / 退出），Cases=Demo 用例卡片网格。
    /// </summary>
    enum MenuScreen { Main, Cases }

    /// <summary>进程内唯一实例（常驻场景）；由 Boot 写入，用于防止重复创建。</summary>
    static DemoMenuPage _instance;
    /// <summary>当前菜单屏（默认 Main）；由按钮点击与 OnSceneLoaded 写入。</summary>
    MenuScreen _screen = MenuScreen.Main;
    /// <summary>用例网格的滚动位置（像素）；由 GUI.BeginScrollView 读写。</summary>
    Vector2 _scroll;
    /// <summary>首页大标题样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _titleStyle;
    /// <summary>首页副标题样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _subStyle;
    /// <summary>用例卡片标题样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _cardTitle;
    /// <summary>用例卡片说明样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _cardSub;
    /// <summary>按钮样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _btnStyle;
    /// <summary>样式是否已初始化（GUI.skin 只能在 OnGUI 内访问，故延迟创建）；由 EnsureStyles 写入。</summary>
    bool _stylesReady;
    /// <summary>菜单是否显示（默认 true）；进入 Demo 场景时置 false，由 OnSceneLoaded 与各 Open* 方法写入。</summary>
    bool _visible = true;

    /// <summary>
    /// 场景加载后自举：创建常驻的菜单物体（DontDestroyOnLoad），已存在则跳过。
    /// </summary>
    /// <returns>void；副作用：可能新建 GameObject 并写入 _instance。</returns>
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_instance != null) return;
        var go = new GameObject("DemoMenuPage");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<DemoMenuPage>();
    }

    /// <summary>
    /// 订阅场景加载事件，用于在切换场景时同步菜单显隐。
    /// </summary>
    /// <returns>void；副作用：向 SceneManager.sceneLoaded 注册 OnSceneLoaded。</returns>
    void OnEnable()
    {
        SceneManager.sceneLoaded += OnSceneLoaded;
    }

    /// <summary>
    /// 启动时补一次当前场景的显隐判断（Boot 在场景加载之后创建，首帧收不到 sceneLoaded）。
    /// </summary>
    /// <returns>void；副作用：调用 OnSceneLoaded，可能写入 _visible 与 _screen。</returns>
    void Start()
    {
        // Boot 在场景加载之后才创建，sceneLoaded 不会触发；这里补一次初始状态
        OnSceneLoaded(SceneManager.GetActiveScene(), LoadSceneMode.Single);
    }

    /// <summary>
    /// 退订场景加载事件，避免物体销毁后仍收到回调。
    /// </summary>
    /// <returns>void；副作用：从 SceneManager.sceneLoaded 移除 OnSceneLoaded。</returns>
    void OnDisable()
    {
        SceneManager.sceneLoaded -= OnSceneLoaded;
    }

    /// <summary>
    /// 场景加载回调：进入各 Demo 场景时隐藏菜单，回主菜单时显示并重置到首页。
    /// </summary>
    /// <param name="scene">刚加载完成的场景，只读取其 name。</param>
    /// <param name="mode">加载模式（Single / Additive），本方法不使用。</param>
    /// <returns>void；副作用：写入 _visible，必要时把 _screen 复位为 Main。</returns>
    void OnSceneLoaded(Scene scene, LoadSceneMode mode)
    {
        // 进星球 Demo 场景时藏菜单；回主菜单再显示；草地实验室（性能测试）不显示菜单
        _visible = scene.name != "Demo3PlanetGrid" && scene.name != "Demo4PlanetTerrain"
            && scene.name != "Demo5Entry" && scene.name != "Demo5SaveLoad"
            && scene.name != "Demo6PlanetTerrain" && scene.name != "GrassLab";
        if (_visible) _screen = MenuScreen.Main;
    }

    /// <summary>
    /// 懒加载 IMGUI 样式：只在首次调用时创建，之后直接返回。
    /// </summary>
    /// <returns>void；副作用：写入五个样式字段并把 _stylesReady 置 true。</returns>
    void EnsureStyles()
    {
        if (_stylesReady) return;
        _titleStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 42,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.95f, 1f) }
        };
        _subStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 18,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.65f, 0.72f, 0.82f) }
        };
        _cardTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 20,
            fontStyle = FontStyle.Bold,
            wordWrap = true,
            normal = { textColor = Color.white }
        };
        _cardSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14,
            wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.78f, 0.88f) }
        };
        _btnStyle = new GUIStyle(GUI.skin.button) { fontSize = 20 };
        _stylesReady = true;
    }

    /// <summary>
    /// 绘制全屏背景，并按当前屏分发到首页或用例网格。
    /// </summary>
    /// <returns>void；副作用：仅绘制 IMGUI 并可能响应按钮切换 _screen，菜单隐藏时直接返回。</returns>
    void OnGUI()
    {
        if (!_visible) return;
        EnsureStyles();
        float w = Screen.width;
        float h = Screen.height;

        // 背景
        GUI.color = new Color(0.03f, 0.05f, 0.09f, 0.92f);
        GUI.DrawTexture(new Rect(0, 0, w, h), Texture2D.whiteTexture);
        GUI.color = Color.white;

        if (_screen == MenuScreen.Main) DrawMain(w, h);
        else DrawCases(w, h);
    }

    /// <summary>
    /// 绘制首页：标题、副标题与「Demo 用例 / 退出」两个按钮。
    /// </summary>
    /// <param name="w">屏幕宽度（像素），用于居中布局。</param>
    /// <param name="h">屏幕高度（像素），用于按比例定位。</param>
    /// <returns>void；副作用：点击按钮时切换 _screen，或调用 QuitApp 退出应用。</returns>
    void DrawMain(float w, float h)
    {
        GUI.Label(new Rect(0, h * 0.22f, w, 70), "Stellar Era Works Demo", _titleStyle);
        GUI.Label(new Rect(0, h * 0.22f + 70, w, 36), "PC Demo · Unity", _subStyle);

        float bw = 360f, bh = 56f;
        float cx = (w - bw) * 0.5f;
        if (GUI.Button(new Rect(cx, h * 0.48f, bw, bh), "Demo 用例", _btnStyle))
            _screen = MenuScreen.Cases;
        if (GUI.Button(new Rect(cx, h * 0.48f + bh + 24f, bw, bh), "退出", _btnStyle))
            QuitApp();
    }

    /// <summary>
    /// 绘制用例网格：两列卡片滚动视图，每张卡片的「打开」按钮加载对应场景。
    /// </summary>
    /// <param name="w">屏幕宽度（像素），用于计算卡片列宽。</param>
    /// <param name="h">屏幕高度（像素），用于计算列表高度。</param>
    /// <returns>void；副作用：更新滚动位置 _scroll，点击卡片时切场景或切回主屏。</returns>
    void DrawCases(float w, float h)
    {
        GUI.Label(new Rect(40, 24, w * 0.6f, 48), "Demo 用例", _titleStyle);
        if (GUI.Button(new Rect(w - 180, 28, 140, 40), "返回", _btnStyle))
            _screen = MenuScreen.Main;

        var cases = new[]
        {
            new Case("Demo3 · 星球网格建造", "直径 2km · 赤道 512 列 · 细/中/大三级格 · 高纬分区加密", "打开",
                () => OpenPlanetGrid()),
            new Case("Demo4 · 动态星球地形", "Unity 运行时程序化 · 可编辑高度场 · 半透明海湖 · 森林与低山", "打开",
                () => OpenPlanetTerrain()),
            new Case("Demo6 · 四大陆 6km 星球", "直径 6km · 四洲分离 · 每洲一城 · Demo4 大气与海洋 · 分洲资源", "打开",
                () => OpenPlanetTerrain6()),
            new Case("Demo5 · 游戏数据导入与导出（持续更新）", "最后更新 2026-11-21 · 先选「新建世界 / 加载存档」 · 左侧面板切换导入导出 · 数据层 JSON", "打开",
                () => OpenSaveLoad()),
            new Case("地图脚本", "地形生成 Python：code/demo/script/map/build_m0_planet.py", "返回菜单",
                () => { _screen = MenuScreen.Main; }),
        };

        float pad = 40f;
        float cardW = (w - pad * 3) * 0.5f;
        float cardH = 160f;
        float y0 = 100f;
        _scroll = GUI.BeginScrollView(new Rect(pad, y0, w - pad * 2, h - y0 - 40), _scroll,
            new Rect(0, 0, w - pad * 2 - 20, Mathf.Ceil(cases.Length / 2f) * (cardH + 20)));

        for (int i = 0; i < cases.Length; i++)
        {
            int col = i % 2;
            int row = i / 2;
            float x = col * (cardW + pad);
            float y = row * (cardH + 20);
            DrawCard(new Rect(x, y, cardW, cardH), cases[i]);
        }
        GUI.EndScrollView();
    }

    /// <summary>
    /// 绘制单张用例卡片：底色、标题、说明与右下角按钮。
    /// </summary>
    /// <param name="r">卡片矩形（滚动视图局部坐标，像素）。</param>
    /// <param name="c">卡片数据（标题 / 说明 / 按钮文案 / 点击回调）。</param>
    /// <returns>void；副作用：点击按钮时执行 c.onClick（通常为切换场景）。</returns>
    void DrawCard(Rect r, Case c)
    {
        GUI.color = new Color(0.12f, 0.16f, 0.24f, 0.96f);
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = Color.white;
        GUI.Label(new Rect(r.x + 16, r.y + 14, r.width - 32, 40), c.title, _cardTitle);
        GUI.Label(new Rect(r.x + 16, r.y + 58, r.width - 32, 50), c.subtitle, _cardSub);
        if (GUI.Button(new Rect(r.xMax - 150, r.yMax - 50, 130, 36), c.button, _btnStyle))
            c.onClick();
    }

    /// <summary>
    /// 打开 Demo3 星球网格场景；场景不在 Build Settings 时只打警告并停留在菜单。
    /// </summary>
    /// <returns>void；副作用：成功时置 _visible=false 并切换场景，失败时输出警告日志。</returns>
    void OpenPlanetGrid()
    {
        if (Application.CanStreamedLevelBeLoaded("Demo3PlanetGrid"))
        {
            _visible = false;
            SceneManager.LoadScene("Demo3PlanetGrid");
            return;
        }
        Debug.LogWarning("[DemoMenu] Demo3PlanetGrid 未加入 Build Settings。可先执行 StellarEra/Setup Demo3 Planet Grid Scene");
    }

    /// <summary>
    /// 打开 Demo4 动态星球地形场景；场景不在 Build Settings 时只打警告并停留在菜单。
    /// </summary>
    /// <returns>void；副作用：成功时置 _visible=false 并切换场景，失败时输出警告日志。</returns>
    void OpenPlanetTerrain()
    {
        if (Application.CanStreamedLevelBeLoaded("Demo4PlanetTerrain"))
        {
            _visible = false;
            SceneManager.LoadScene("Demo4PlanetTerrain");
            return;
        }
        Debug.LogWarning("[DemoMenu] Demo4PlanetTerrain 未加入 Build Settings。可先执行 StellarEra/Setup Demo4 Planet Terrain Scene");
    }

    /// <summary>
    /// 打开 Demo6 四大陆 6km 星球场景；场景不在 Build Settings 时只打警告并停留在菜单。
    /// </summary>
    /// <returns>void；副作用：成功时置 _visible=false 并切换场景，失败时输出警告日志。</returns>
    void OpenPlanetTerrain6()
    {
        if (Application.CanStreamedLevelBeLoaded("Demo6PlanetTerrain"))
        {
            _visible = false;
            SceneManager.LoadScene("Demo6PlanetTerrain");
            return;
        }
        Debug.LogWarning("[DemoMenu] Demo6PlanetTerrain 未加入 Build Settings。可先执行 Tools/Planet v5/重建 Demo6 场景");
    }

    /// <summary>
    /// 打开 Demo5 选择页（Demo5Entry）；场景不在 Build Settings 时只打警告并停留在菜单。
    /// </summary>
    /// <returns>void；副作用：成功时置 _visible=false 并切换场景，失败时输出警告日志。</returns>
    void OpenSaveLoad()
    {
        if (Application.CanStreamedLevelBeLoaded("Demo5Entry"))
        {
            _visible = false;
            SceneManager.LoadScene("Demo5Entry");
            return;
        }
        Debug.LogWarning("[DemoMenu] Demo5Entry 未加入 Build Settings。可先执行 Stellar Era/Setup Demo5 Save Load Scene");
    }

    /// <summary>
    /// 退出应用：编辑器下通过反射停止播放，打包后调用 Application.Quit。
    /// </summary>
    /// <returns>void；副作用：退出播放模式或关闭应用。</returns>
    static void QuitApp()
    {
#if UNITY_EDITOR
        var t = System.Type.GetType("UnityEditor.EditorApplication,UnityEditor");
        var p = t != null ? t.GetProperty("isPlaying") : null;
        if (p != null) { p.SetValue(null, false, null); return; }
#endif
        Application.Quit();
    }

    /// <summary>
    /// 用例卡片的数据载体（仅本页内部使用，不进序列化）。
    /// </summary>
    struct Case
    {
        /// <summary>卡片标题 / 说明 / 按钮文案（均为界面文本，不支持富文本以外的格式化）。</summary>
        public string title, subtitle, button;
        /// <summary>点击「打开」时执行的回调（通常为加载场景），不可为 null。</summary>
        public System.Action onClick;

        /// <summary>
        /// 构造一张用例卡片。
        /// </summary>
        /// <param name="t">卡片标题。</param>
        /// <param name="s">卡片说明。</param>
        /// <param name="b">按钮文案。</param>
        /// <param name="a">点击回调，不能为 null。</param>
        /// <returns>无返回值；构造后各字段即为界面展示与点击所需数据。</returns>
        public Case(string t, string s, string b, System.Action a)
        { title = t; subtitle = s; button = b; onClick = a; }
    }
}
