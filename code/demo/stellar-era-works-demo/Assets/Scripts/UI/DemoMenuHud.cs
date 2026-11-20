using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// IMGUI 主菜单 + Demo 用例网格（不依赖 com.unity.ugui，PC Demo 够用）。
/// </summary>
public class DemoMenuHud : MonoBehaviour
{
    enum MenuScreen { Main, Cases }

    static DemoMenuHud _instance;
    MenuScreen _screen = MenuScreen.Main;
    Vector2 _scroll;
    GUIStyle _titleStyle;
    GUIStyle _subStyle;
    GUIStyle _cardTitle;
    GUIStyle _cardSub;
    GUIStyle _btnStyle;
    bool _stylesReady;
    bool _visible = true;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_instance != null) return;
        var go = new GameObject("DemoMenuHud");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<DemoMenuHud>();
    }

    void OnEnable()
    {
        SceneManager.sceneLoaded += OnSceneLoaded;
    }

    void Start()
    {
        // Boot 在场景加载之后才创建，sceneLoaded 不会触发；这里补一次初始状态
        OnSceneLoaded(SceneManager.GetActiveScene(), LoadSceneMode.Single);
    }

    void OnDisable()
    {
        SceneManager.sceneLoaded -= OnSceneLoaded;
    }

    void OnSceneLoaded(Scene scene, LoadSceneMode mode)
    {
        // 进星球 Demo 场景时藏菜单；回主菜单再显示；草地实验室（性能测试）不显示菜单
        _visible = scene.name != "PlanetPreview" && scene.name != "PlanetOrbitCamera"
            && scene.name != "Demo3PlanetGrid" && scene.name != "Demo4PlanetTerrain"
            && scene.name != "GrassLab";
        if (_visible) _screen = MenuScreen.Main;
    }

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

    void DrawCases(float w, float h)
    {
        GUI.Label(new Rect(40, 24, w * 0.6f, 48), "Demo 用例", _titleStyle);
        if (GUI.Button(new Rect(w - 180, 28, 140, 40), "返回", _btnStyle))
            _screen = MenuScreen.Main;

        var cases = new[]
        {
            new Case("星球预览 · 直径 2km", "resource/探索/m0_little_planet_r1000 · 半径 1000m", "打开",
                () => OpenPreview()),
            new Case("星球视角 · 戴森球式缩放倾斜", "滚轮远近联动俯仰；近距右键环视", "打开",
                () => OpenOrbitCamera()),
            new Case("Demo3 · 星球网格建造", "直径 2km · 赤道 512 列 · 细/中/大三级格 · 高纬分区加密", "打开",
                () => OpenPlanetGrid()),
            new Case("Demo4 · 动态星球地形", "Unity 运行时程序化 · 可编辑高度场 · 半透明海湖 · 森林与低山", "打开",
                () => OpenPlanetTerrain()),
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

    void OpenPreview()
    {
        if (Application.CanStreamedLevelBeLoaded("PlanetPreview"))
        {
            _visible = false;
            SceneManager.LoadScene("PlanetPreview");
            return;
        }
        Debug.LogWarning("[DemoMenu] PlanetPreview 未加入 Build Settings。可先执行 StellarEra/Setup Demo Menu + Sync FBX");
    }

    void OpenOrbitCamera()
    {
        if (Application.CanStreamedLevelBeLoaded("PlanetOrbitCamera"))
        {
            _visible = false;
            SceneManager.LoadScene("PlanetOrbitCamera");
            return;
        }
        Debug.LogWarning("[DemoMenu] PlanetOrbitCamera 未加入 Build Settings。可先执行 StellarEra/Setup Planet Orbit Camera Scene");
    }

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

    static void QuitApp()
    {
#if UNITY_EDITOR
        var t = System.Type.GetType("UnityEditor.EditorApplication,UnityEditor");
        var p = t != null ? t.GetProperty("isPlaying") : null;
        if (p != null) { p.SetValue(null, false, null); return; }
#endif
        Application.Quit();
    }

    struct Case
    {
        public string title, subtitle, button;
        public System.Action onClick;
        public Case(string t, string s, string b, System.Action a)
        { title = t; subtitle = s; button = b; onClick = a; }
    }
}
