using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using TopDesign.TechTree.UI;

/// <summary>
/// 主菜单页（UI 层，场景入口 Page）：IMGUI 分类折叠列表（类似 Android RecyclerView）。
/// 一级分类是一行独立的深蓝灰 bar（左橙金三角指示展开），展开后二级卡片排在 bar 下方并缩进。
/// 分类：星球 / 场景 / 人物 / 建筑 / 底层模块 / 未分类。
/// 职责：绘制标题、分类列表、卡片按钮，把点击转发成场景加载；进入 Demo 场景时隐藏自身，回到主菜单时恢复。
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

    /// <summary>一个分类：名称 + 展开状态 + 内部用例列表（空列表 = 壳子，展开显示“待建设”）。</summary>
    sealed class DemoGroup
    {
        public string name;
        public bool expanded;
        public readonly List<DemoCase> cases = new List<DemoCase>();
        public DemoGroup(string n, bool open = false) { name = n; expanded = open; }
    }

    /// <summary>进程内唯一实例（常驻场景）；由 Boot 写入，用于防止重复创建。</summary>
    static DemoMenuPage _instance;
    /// <summary>分类列表。</summary>
    readonly List<DemoGroup> _groups = new List<DemoGroup>();
    /// <summary>菜单是否显示（默认 true）；进入 Demo 场景时置 false。</summary>
    bool _visible = true;
    /// <summary>分类列表滚动位置（五组全展开时超出一屏）。</summary>
    Vector2 _scroll;
    /// <summary>懒加载的 IMGUI 样式。</summary>
    GUIStyle _titleStyle, _subStyle, _groupText, _cardTitle, _cardSub, _btnStyle, _triStyle, _emptyStyle, _warnStyle;
    bool _stylesReady;
    string _statusMsg;
    float _statusUntil;

    const float HeaderH = 52f;
    const float CardH = 118f;
    const float CardGap = 16f;
    const float GroupGap = 14f;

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
        // 顶层设计：科技树等全局文明系统面板
        var topDesign = new DemoGroup("顶层设计", true);
        topDesign.cases.Add(new DemoCase("科技树",
            "自下而上攀升图章式科技树（143 个独一无二专属 Logo（含社会学与五大意识形态研发 · 43 项人类群星闪耀解锁弹窗 · 开发者模式一键解锁））",
            "TechTreePanel", () =>
            {
                _visible = false;
                TechTreePanel.Open(() => { _visible = true; });
            }));
        _groups.Add(topDesign);

        // 星球：Demo4 / Demo6（按新名称展示）
        var planet = new DemoGroup("星球", false);
        planet.cases.Add(new DemoCase("晨昏线4km星球",
            "4km 直径 · 运行时程序化地形 · 大气海洋 · 森林低山 · 晨昏线光照", "Demo4PlanetTerrain"));
        planet.cases.Add(new DemoCase("4大陆6km直径星球",
            "6km 直径 · 四洲分离 · 每洲一城 · 分洲资源 · 蓝图模式", "Demo6PlanetTerrain"));
        _groups.Add(planet);

        // 场景：自然场景（草原暂为占位，树木展示已实现）
        var nature = new DemoGroup("场景", false);
        nature.cases.Add(new DemoCase("草原",
            "自然场景 · 占位：暂时复用草原实验室场景，草原内容待实现", "GrassLab"));
        nature.cases.Add(new DemoCase("树木展示",
            "10 树种单株陈列 · 群落成林势撒树 · 换种子刷新森林", "TreeShowcase"));
        _groups.Add(nature);

        // 人物：城镇方块人 v3.0（53 职业 · 单人 / 阵列 / 城镇漫游）
        var people = new DemoGroup("人物", true);
        people.cases.Add(new DemoCase("城镇方块人 v3.0",
            "53 职业方块人（覆盖 143 科技节点）· 单人预览 / 53 人阵列 / 城镇 53-5000 人漫游 · 待机/行走/奔跑/劳作/挥手/欢呼",
            "TownCharactersDemo"));
        _groups.Add(people);

        // 建筑：小木屋建设 + 16 栋中世纪建筑建设
        var building = new DemoGroup("建筑", false);
        building.cases.Add(new DemoCase("小木屋建设",
            "蓝图 → 六阶段逐步建造 → 开门 → 村民进屋、出屋循环", "CabinBuild"));
        building.cases.Add(new DemoCase("中世纪 16 建筑",
            "16 款石木建筑逐步落成 · 每栋完工即有村民进出 · 可切同步建造", "MedievalBuild"));
        _groups.Add(building);

        // 底层模块：寻路算法 + 挖掘（土地挖掘规划 / C4 爆破 / 挖掘 / 挖山放水）
        var foundation = new DemoGroup("底层模块", false);
        foundation.cases.Add(new DemoCase("寻路算法 v8.0",
            "5000×5000 · 4m 网格 · HPA* 双层 · 100 小人 · 7 分区 · 地形突变重规划 · 跟拍可看步态", "PathfindingV8Bench"));
        foundation.cases.Add(new DemoCase("土地挖掘规划",
            "先选挖掘区域或填埋区域再拉框 → 坡度可通行校验 → 开工后挖机装车 · 卡车爬坡卸土 · 海湾边界 · Esc 退出", "ExcavationPlannerDemo"));
        foundation.cases.Add(new DemoCase("C4 爆破穿山隧道",
            "3D SDF 山体 · 8 段 C4 爆破成洞 · 软土 1.5s 渐进塌方 · 砂石休止角流散 · 挖掘机清运 · 3D 天平称重 · 体积守恒", "C4BlastDemo"));
        foundation.cases.Add(new DemoCase("挖掘",
            "工程全景：山体开挖 / 分层基坑 · 挖掘机装车 · 卡车爬坡卸土 · 堆土长高 · 坡度图层", "ExcavationShowcase"));
        foundation.cases.Add(new DemoCase("挖山放水",
            "山顶投水球注水 → 掏洞挖穿山体 → 水体沿洞底泄出 · 硬岩/软土、皮卡/混合/巨型车队均为页内可选项", "ExcavationV83Demo"));
        foundation.cases.Add(new DemoCase("算法对比（教学）",
            "44×44 小图 · A* / Dijkstra / BFS / 贪心同图对比（不是 v8.0，只用于讲清排序键差异）", "PathfindingShowcase"));
        _groups.Add(foundation);

        // 城镇：3D 道路拓扑 + 多边形分区 + 按需生长 + 木材经济
        var town = new DemoGroup("城镇", false);
        town.cases.Add(new DemoCase("3D 城镇道路与分区规划",
            "800m 世界 · 2.0m 二级路 / 3.5m 土路 / 7.0m 石路 · 禁止横穿与 ≤6 支路圆形路口 · CS2 多边形分区 · 5 种街区风格 · 100 人按需生长",
            "CityBuilderDemo"));
        town.cases.Add(new DemoCase("中世纪城市演化 IDemo（竞争文明 AI）",
            "4KM 平原 · 贴路多边形规划 · 先发散后成环拆迁 · 低密小木屋 / 中密一层 / 高密二层中世纪建筑 · 农田粮仓运粮马车 · 90天/年与23~07夜休 · Esc 退出",
            "CityEvolutionDemo"));
        town.cases.Add(new DemoCase("蒸汽火车与多车道单向光轨",
            "山脉平原湖泊世界 · 4座带仓库站台车站（1号分叉连2/3、4号6车道总站）· 直轨/弯轨现实曲率坡度校验 · 单向光轨分道进站与站台换端折返 · Esc 退出",
            "SteamTrainDemo"));
        town.cases.Add(new DemoCase("isometric-city 一比一复刻（5 城）",
            "斯图加特 / 特拉维夫 / 萨格勒布 / 维利奇卡 / 克拉科夫 · 真实 OSM 街道与建筑脚印 · 等轴测正交相机 · 顶部切换城市 + 进度条",
            "Demo7IsometricCity"));
        town.cases.Add(new DemoCase("张量场城市路网实验室 v9.12",
            "4 大预设（中世纪 / 现代 / 海港城市 / 双时代演进）+ 高速实验室 · C1高速/JCT立交/IC上下口 · 区域视图/玩家修路/灾后重建/A*寻路 · 50× 200年后期 ≈460 FPS · 实时性能面板 · Esc 退出",
            "TensorRoadsDemo"));
        _groups.Add(town);

        // 未分类
        var other = new DemoGroup("未分类", false);
        other.cases.Add(new DemoCase("游戏数据导入与导出",
            "先选「新建世界 / 加载存档」· 左侧面板切换导入导出 · 数据层 JSON", "Demo5Entry"));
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

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (action == "expand-all")
        {
            for (int i = 0; i < _groups.Count; i++) _groups[i].expanded = true;
        }
        else if (action == "expand-scene")
        {
            for (int i = 0; i < _groups.Count; i++) _groups[i].expanded = _groups[i].name == "场景";
        }
        else if (action == "expand-people")
        {
            for (int i = 0; i < _groups.Count; i++) _groups[i].expanded = _groups[i].name == "人物";
        }
        else if (action == "expand-building")
        {
            for (int i = 0; i < _groups.Count; i++) _groups[i].expanded = _groups[i].name == "建筑";
        }
        else if (action == "expand-foundation")
        {
            for (int i = 0; i < _groups.Count; i++) _groups[i].expanded = _groups[i].name == "底层模块";
        }
    }

    void EnsureStyles()
    {
        if (_stylesReady) return;
        // 项目统一 UI 风格：深蓝灰底、白色标题、浅灰说明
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
        _groupText = new GUIStyle(GUI.skin.label)
        {
            fontSize = 21, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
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
        _emptyStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = new Color(0.52f, 0.58f, 0.68f) }
        };
        _warnStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(1f, 0.45f, 0.40f) }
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

        GUI.Label(new Rect(0, h * 0.09f, w, 64), "Stellar Era Works Demo", _titleStyle);
        GUI.Label(new Rect(0, h * 0.09f + 62, w, 28), "PC Demo · 点击分类展开 / 收起", _subStyle);

        float pad = Mathf.Max(40f, w * 0.12f);
        float listW = w - pad * 2f;
        float listTop = h * 0.09f + 108f;
        float listH = h - listTop - 28f;
        float viewW = listW - 18f;

        float contentH = CalcContentHeight();
        _scroll = GUI.BeginScrollView(
            new Rect(pad, listTop, listW, listH), _scroll,
            new Rect(0f, 0f, viewW, Mathf.Max(contentH, listH)));

        float y = 0f;
        for (int g = 0; g < _groups.Count; g++)
        {
            DemoGroup group = _groups[g];

            // 一级分类 bar：独立一行，不包含卡片
            Rect head = new Rect(0f, y, viewW, HeaderH);
            GUI.color = new Color(0.12f, 0.16f, 0.24f, 0.96f);
            GUI.DrawTexture(head, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(head.x + 14, head.y + 13, 24, 26),
                group.expanded ? "▼" : "▶", _triStyle);
            if (GUI.Button(new Rect(head.x + 46, head.y + 6, head.width - 58, 40), group.name, _groupText))
                group.expanded = !group.expanded;
            y += HeaderH + GroupGap;

            if (!group.expanded) continue;

            // 空分类（壳子）：提示待建设
            if (group.cases.Count == 0)
            {
                GUI.Label(new Rect(34f, y + 2f, viewW - 34f, 26f), "（该分类待建设）", _emptyStyle);
                y += 34f;
                continue;
            }

            // 二级卡片：在 bar 下方缩进排列（2 列），不属于 bar
            int n = group.cases.Count;
            int rows = Mathf.CeilToInt(n / 2f);
            const float indent = 34f;
            float cardW = (viewW - indent - CardGap) * 0.5f;
            for (int i = 0; i < n; i++)
            {
                int col = i % 2, row = i / 2;
                Rect r = new Rect(indent + col * (cardW + CardGap),
                    y + 10f + row * (CardH + CardGap), cardW, CardH);
                DrawCard(r, group.cases[i]);
            }
            y += 10f + rows * (CardH + CardGap) + 16f;
        }

        GUI.EndScrollView();

        if (!string.IsNullOrEmpty(_statusMsg) && Time.unscaledTime < _statusUntil)
        {
            Rect bar = new Rect(pad, h - 34f, listW, 28f);
            GUI.color = new Color(0.28f, 0.06f, 0.06f, 0.94f);
            GUI.DrawTexture(bar, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(bar, _statusMsg, _warnStyle);
        }
    }

    /// <summary>预计算滚动内容高度（与 OnGUI 的累加保持一致）。</summary>
    float CalcContentHeight()
    {
        float y = 0f;
        for (int g = 0; g < _groups.Count; g++)
        {
            DemoGroup group = _groups[g];
            y += HeaderH + GroupGap;
            if (!group.expanded) continue;
            if (group.cases.Count == 0) { y += 34f; continue; }
            int rows = Mathf.CeilToInt(group.cases.Count / 2f);
            y += 10f + rows * (CardH + CardGap) + 16f;
        }
        return y;
    }

    void DrawCard(Rect r, DemoCase c)
    {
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
            return;
        }

        // 兜底直启：即使 CityEvolutionDemo.unity 未进 Build Settings（例如编辑器直接 Play），也能直接启动导演进入场景
        if (c.scene == "CityEvolutionDemo")
        {
            LaunchCityEvolutionFallback();
            return;
        }
        if (c.scene == "TensorRoadsDemo")
        {
            LaunchTensorRoadsFallback();
            return;
        }

        _statusMsg = "无法打开「" + c.title + "」：场景 " + c.scene + " 未加入 Build Settings，请先执行 Setup 或重新打包。";
        _statusUntil = Time.unscaledTime + 6f;
        Debug.LogWarning("[DemoMenu] " + c.scene + " 未加入 Build Settings。");
    }

    void LaunchCityEvolutionFallback()
    {
        _visible = false;
        Scene active = SceneManager.GetActiveScene();
        GameObject[] roots = active.GetRootGameObjects();
        for (int i = 0; i < roots.Length; i++)
        {
            if (roots[i] != null && roots[i] != gameObject)
                Destroy(roots[i]);
        }
        var go = new GameObject("CityEvolutionDemo");
        go.AddComponent<CityEvolution.UnityView.CityEvolutionDirector>();
        Debug.Log("[DemoMenu] CityEvolutionDemo 未在 Build Settings 中，已启用运行时直启兜底。");
    }

    void LaunchTensorRoadsFallback()
    {
        _visible = false;
        Scene active = SceneManager.GetActiveScene();
        GameObject[] roots = active.GetRootGameObjects();
        for (int i = 0; i < roots.Length; i++)
        {
            if (roots[i] != null && roots[i] != gameObject)
                Destroy(roots[i]);
        }
        var go = new GameObject("TensorRoadsDemo");
        go.AddComponent<TensorRoads.UnityView.TensorRoadsDirector>();
        Debug.Log("[DemoMenu] TensorRoadsDemo 未在 Build Settings 中，已启用运行时直启兜底。");
    }
}
