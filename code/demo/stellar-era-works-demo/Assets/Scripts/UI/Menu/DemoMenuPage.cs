using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 主菜单页（UI 层，场景入口 Page）：IMGUI 分类折叠列表（类似 Android RecyclerView）。
/// 每个「分类」是一行黄色长条 + 左侧红色三角指示展开状态；展开后内部以 2 列蓝色卡片展示该分类的 Demo。
/// 分类：星球（晨昏线4km星球 / 4大陆6km直径星球）、未分类（其余 Demo）。
/// 职责：绘制标题、分类列表、卡片按钮，把点击转发成场景加载；进入 Demo 场景时隐藏自身，回到主菜单时恢复。
/// 依赖：仅 Unity 的 SceneManager 与 IMGUI；通过 RuntimeInitializeOnLoadMethod 自举挂载并 DontDestroyOnLoad 常驻。
/// </summary>
public class DemoMenuPage : MonoBehaviour
{
    /// <summary>一条 Demo 用例：标题、说明、场景名（空 = 非场景动作）。</summary>
    sealed class DemoCase
    {
        public string title, subtitle, scene;
        public System.Action action;
        public DemoCase(string t, string s, string sc, System.Action a = null)
        { title = t; subtitle = s; scene = sc; action = a; }
    }

    /// <summary>一个分类：名称 + 展开状态 + 内部用例列表。</summary>
    sealed class DemoGroup
    {
        public string name;
        public bool expanded;
        public readonly List<DemoCase> cases = new List<DemoCase>();
        public DemoGroup(string n, bool open = false) { name = n; expanded = open; }
    }

    /// <summary>进程内唯一实例（常驻场景）；由 Boot 写入，用于防止重复创建。</summary>
    static DemoMenuPage _instance;
    /// <summary>分类列表（首页只展示两行分类长条）。</summary>
    readonly List<DemoGroup> _groups = new List<DemoGroup>();
    /// <summary>菜单是否显示（默认 true）；进入 Demo 场景时置 false。</summary>
    bool _visible = true;
    /// <summary>懒加载的 IMGUI 样式。</summary>
    GUIStyle _titleStyle, _subStyle, _groupStyle, _groupText, _cardStyle, _cardTitle, _cardSub, _btnStyle, _triStyle;
    bool _stylesReady;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_instance != null) return;
        var go = new GameObject("DemoMenuPage");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<DemoMenuPage>();
    }

    void Awake()
    {
        // 星球（用户指定：Demo4 / Demo6，并按新名称展示）
        var planet = new DemoGroup("星球", true);
        planet.cases.Add(new DemoCase("晨昏线4km星球",
            "4km 直径 · 运行时程序化地形 · 大气海洋 · 森林低山 · 晨昏线光照", "Demo4PlanetTerrain"));
        planet.cases.Add(new DemoCase("4大陆6km直径星球",
            "6km 直径 · 四洲分离 · 每洲一城 · 分洲资源 · 蓝图模式", "Demo6PlanetTerrain"));
        _groups.Add(planet);

        // 未分类（其余 Demo）
        var other = new DemoGroup("未分类", false);
        other.cases.Add(new DemoCase("游戏数据导入与导出",
            "先选「新建世界 / 加载存档」· 左侧面板切换导入导出 · 数据层 JSON", "Demo5Entry"));
        other.cases.Add(new DemoCase("建筑 v7.0",
            "程序化木屋与建造阶段演示（脚本自举场景）", "BuildV7Demo"));
        other.cases.Add(new DemoCase("中世纪建筑包 16",
            "16 款已验收中世纪建筑资产展示", "Pack16Demo"));
        other.cases.Add(new DemoCase("寻路 v8.0 压测台",
            "HPA* + 版本 LRU + 限流调度 · 双视角录制 · seed=20261126", "PathfindingV8Bench"));
        other.cases.Add(new DemoCase("草原实验室",
            "草地性能基准 + 挖掘坑洞实验场", "GrassLab"));
        other.cases.Add(new DemoCase("地图脚本",
            "地形生成 Python：code/demo/script/map/build_m0_planet.py", "", () => { }));
        _groups.Add(other);
    }

    void OnEnable() { SceneManager.sceneLoaded += OnSceneLoaded; }
    void OnDisable() { SceneManager.sceneLoaded -= OnSceneLoaded; }

    void Start()
    {
        OnSceneLoaded(SceneManager.GetActiveScene(), LoadSceneMode.Single);
    }

    void OnSceneLoaded(Scene scene, LoadSceneMode mode)
    {
        // 只在主菜单显示；进入任何 Demo 场景时隐藏
        _visible = scene.name == "MainMenu";
    }

    void EnsureStyles()
    {
        if (_stylesReady) return;
        // 沿用项目统一 UI 风格：深蓝灰底、白色标题、浅灰说明（与原 DemoMenu / 各 Demo 页一致）
        _titleStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 42, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.95f, 1f) }
        };
        _subStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 18, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.65f, 0.72f, 0.82f) }
        };
        _groupStyle = new GUIStyle(GUI.skin.box)
        {
            fontSize = 21, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = Color.white }
        };
        _groupText = new GUIStyle(GUI.skin.label)
        {
            fontSize = 21, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = Color.white }
        };
        _cardStyle = new GUIStyle(GUI.skin.box)
        {
            normal = { textColor = Color.white }
        };
        _cardTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 20, fontStyle = FontStyle.Bold, wordWrap = true,
            normal = { textColor = Color.white }
        };
        _cardSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14, wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.78f, 0.88f) }
        };
        _btnStyle = new GUIStyle(GUI.skin.button) { fontSize = 18 };
        _triStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 16, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.65f, 0.30f) }
        };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (!_visible) return;
        EnsureStyles();
        float w = Screen.width, h = Screen.height;

        // 背景沿用原主菜单配色
        GUI.color = new Color(0.03f, 0.05f, 0.09f, 0.92f);
        GUI.DrawTexture(new Rect(0, 0, w, h), Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(0, h * 0.16f, w, 70), "Stellar Era Works Demo", _titleStyle);
        GUI.Label(new Rect(0, h * 0.16f + 68, w, 30), "PC Demo · 点击分类展开 / 收起", _subStyle);

        float pad = Mathf.Max(40f, w * 0.12f);
        float y = h * 0.30f;
        float listW = w - pad * 2f;

        for (int g = 0; g < _groups.Count; g++)
        {
            var group = _groups[g];
            // 一级分类 bar：独立一行（深蓝灰底 + 白色文字 + 状态三角），不包含卡片
            Rect head = new Rect(pad, y, listW, 52f);
            GUI.color = new Color(0.12f, 0.16f, 0.24f, 0.96f);
            GUI.DrawTexture(head, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(head.x + 14, head.y + 13, 24, 26),
                group.expanded ? "▼" : "▶", _triStyle);
            if (GUI.Button(new Rect(head.x + 46, head.y + 6, head.width - 58, 40), group.name, _groupText))
                group.expanded = !group.expanded;
            y += 52f;

            if (!group.expanded)
            {
                y += 16f;
                continue;
            }

            // 二级卡片：在 bar 下方缩进排列（2 列），不属于 bar
            int n = group.cases.Count;
            int rows = Mathf.CeilToInt(n / 2f);
            float cardH = 118f, gap = 16f;
            float indent = 34f;
            float cardW = (listW - indent - gap) * 0.5f;
            float innerX = pad + indent;
            for (int i = 0; i < n; i++)
            {
                int col = i % 2, row = i / 2;
                Rect r = new Rect(innerX + col * (cardW + gap), y + 10f + row * (cardH + gap), cardW, cardH);
                DrawCard(r, group.cases[i]);
            }
            y += 10f + rows * (cardH + gap) + 22f;
        }
    }

    void DrawCard(Rect r, DemoCase c)
    {
        // 卡片底色沿用原 DemoMenu 的深蓝灰统一风格
        GUI.color = new Color(0.12f, 0.16f, 0.24f, 0.96f);
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = Color.white;
        GUI.Label(new Rect(r.x + 16, r.y + 12, r.width - 32, 38), c.title, _cardTitle);
        GUI.Label(new Rect(r.x + 16, r.y + 52, r.width - 32, 44), c.subtitle, _cardSub);
        string label = string.IsNullOrEmpty(c.scene) ? "说明" : "打开";
        if (GUI.Button(new Rect(r.xMax - 112, r.yMax - 36, 96, 28), label, _btnStyle))
            Open(c);
    }

    void Open(DemoCase c)
    {
        if (c.action != null) { c.action(); return; }
        if (string.IsNullOrEmpty(c.scene)) return;
        if (Application.CanStreamedLevelBeLoaded(c.scene))
        {
            _visible = false;
            SceneManager.LoadScene(c.scene);
        }
        else
        {
            Debug.LogWarning("[DemoMenu] " + c.scene + " 未加入 Build Settings。");
        }
    }
}
