using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 寻路算法展示页（IMGUI，沿用项目深蓝灰面板）：
/// 算法切换、重搜/暂停、四算法对比、设终点/刷障碍/擦除，以及访问格数/路径长度/耗时统计。
/// </summary>
public class PathfindingShowcasePage : MonoBehaviour
{
    public PathfindingShowcaseDirector director;
    public Camera viewCamera;

    enum ClickMode { Goal, Paint, Erase }

    ClickMode _mode = ClickMode.Goal;
    int _lastPaintCell = -1;
    bool _stylesReady;
    GUIStyle _title, _sub, _btn, _small, _value, _tip, _back, _notice, _tableHead, _tableCell, _tableName;

    const float PanelX = 24f;
    const float PanelY = 22f;
    const float PanelW = 500f;

    void Awake()
    {
        if (director == null) director = FindObjectOfType<PathfindingShowcaseDirector>();
    }

    void Update()
    {
        if (director == null) director = FindObjectOfType<PathfindingShowcaseDirector>();
        if (director == null) return;

        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
        if (Input.GetKeyDown(KeyCode.R)) director.Regenerate();
        if (Input.GetKeyDown(KeyCode.C)) director.ToggleCompare();
        if (Input.GetKeyDown(KeyCode.O)) director.autoOrbit = !director.autoOrbit;
        if (Input.GetKeyDown(KeyCode.Space)) director.Paused = !director.Paused;
        if (Input.GetKeyDown(KeyCode.Alpha1)) SelectAlgo(SearchAlgorithm.AStar);
        if (Input.GetKeyDown(KeyCode.Alpha2)) SelectAlgo(SearchAlgorithm.Dijkstra);
        if (Input.GetKeyDown(KeyCode.Alpha3)) SelectAlgo(SearchAlgorithm.Bfs);
        if (Input.GetKeyDown(KeyCode.Alpha4)) SelectAlgo(SearchAlgorithm.Greedy);

        Vector2 guiPos = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
        bool overUi = PanelRect.Contains(guiPos) || new Rect(Screen.width - 154f, 24f, 130f, 34f).Contains(guiPos);

        if (overUi)
        {
            director.SetHover(-1);
            _lastPaintCell = -1;
            return;
        }

        int cell = director.PickCell(Input.mousePosition);
        director.SetHover(cell);

        if (Input.GetMouseButtonDown(0))
        {
            if (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift))
            {
                director.SetStartCell(cell);
            }
            else
            {
                switch (_mode)
                {
                    case ClickMode.Goal: director.SetGoalCell(cell); break;
                    case ClickMode.Paint: director.PaintCell(cell, true); break;
                    case ClickMode.Erase: director.PaintCell(cell, false); break;
                }
            }
            _lastPaintCell = cell;
        }
        else if (Input.GetMouseButton(0) && (_mode == ClickMode.Paint || _mode == ClickMode.Erase) &&
                 cell >= 0 && cell != _lastPaintCell)
        {
            director.PaintCell(cell, _mode == ClickMode.Paint);
            _lastPaintCell = cell;
        }
        if (Input.GetMouseButtonUp(0)) _lastPaintCell = -1;
    }

    void SelectAlgo(SearchAlgorithm algo)
    {
        _mode = ClickMode.Goal;
        director.SetAlgorithm(algo);
    }

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<PathfindingShowcaseDirector>();
        if (director == null) return;

        if (action == "astar" || action == "dijkstra" || action == "bfs" || action == "greedy")
        {
            SearchAlgorithm algo = action == "dijkstra" ? SearchAlgorithm.Dijkstra
                : action == "bfs" ? SearchAlgorithm.Bfs
                : action == "greedy" ? SearchAlgorithm.Greedy
                : SearchAlgorithm.AStar;
            _mode = ClickMode.Goal;
            director.SetAlgorithm(algo);
            director.SkipToResult();
        }
        else if (action == "compare")
        {
            if (!director.CompareMode) director.ToggleCompare();
        }
        else if (action == "regen")
        {
            director.Regenerate();
            director.SkipToResult();
        }
        else if (action == "walk" || action == "done")
        {
            director.SkipToResult();
        }
        else if (action == "paint")
        {
            _mode = ClickMode.Paint;
        }
    }

    Rect PanelRect
    {
        get { return new Rect(PanelX, PanelY, PanelW, director != null && director.CompareMode ? 520f : 400f); }
    }

    void EnsureStyles()
    {
        if (_stylesReady) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 26, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = new Color(0.94f, 0.96f, 1f) }
        };
        _sub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = new Color(0.62f, 0.70f, 0.82f) }
        };
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 14, fontStyle = FontStyle.Bold };
        _small = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleLeft, wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.79f, 0.88f) }
        };
        _value = new GUIStyle(GUI.skin.label)
        {
            fontSize = 17, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = new Color(0.98f, 0.84f, 0.52f) }
        };
        _tip = new GUIStyle(GUI.skin.label)
        {
            fontSize = 12, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.95f, 1f) }
        };
        _back = new GUIStyle(GUI.skin.button) { fontSize = 14 };
        _notice = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleLeft,
            normal = { textColor = new Color(1f, 0.78f, 0.36f) }
        };
        _tableHead = new GUIStyle(GUI.skin.label)
        {
            fontSize = 12, alignment = TextAnchor.MiddleRight,
            normal = { textColor = new Color(0.55f, 0.62f, 0.72f) }
        };
        _tableCell = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleRight,
            normal = { textColor = new Color(0.86f, 0.90f, 0.96f) }
        };
        _tableName = new GUIStyle(_tableCell) { alignment = TextAnchor.MiddleLeft };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (director == null)
        {
            director = FindObjectOfType<PathfindingShowcaseDirector>();
            if (director == null) return;
        }
        EnsureStyles();
        if (viewCamera == null) viewCamera = director.Cam;

        DrawWorldLabels();
        DrawPanel();
        DrawFooter();
    }

    void DrawWorldLabels()
    {
        if (viewCamera == null) return;
        DrawWorldLabel(director.Map.CellCenter(director.Map.StartCell, 2.95f), "起点", new Color(0.35f, 0.95f, 0.55f));
        DrawWorldLabel(director.Map.CellCenter(director.Map.GoalCell, 2.95f), "终点", new Color(1f, 0.70f, 0.25f));
    }

    void DrawWorldLabel(Vector3 world, string text, Color color)
    {
        Vector3 sp = viewCamera.WorldToScreenPoint(world);
        if (sp.z <= 0f) return;
        float x = sp.x, y = Screen.height - sp.y;
        var r = new Rect(x - 34f, y - 12f, 68f, 24f);
        GUI.color = new Color(0.06f, 0.09f, 0.13f, 0.82f);
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = color;
        GUI.DrawTexture(new Rect(r.x, r.y, 3f, r.height), Texture2D.whiteTexture);
        GUI.color = Color.white;
        GUI.Label(r, text, _tip);
    }

    void DrawPanel()
    {
        bool compare = director.CompareMode;
        float ph = compare ? 520f : 400f;
        var panel = new Rect(PanelX, PanelY, PanelW, ph);
        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.95f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        float x = panel.x + 20f;
        float w = PanelW - 40f;

        GUI.Label(new Rect(x, panel.y + 12, w - 90, 34), "寻路算法", _title);
        GUI.Label(new Rect(x, panel.y + 46, w, 20), "底层模块 · 网格代价 · 四种搜索同图对比", _sub);

        // 算法切换
        GUI.Label(new Rect(x, panel.y + 72, w, 18), "算法（1~4 键切换）", _sub);
        float bw = (w - 3f * 8f) / 4f;
        string[] names = { "A*", "Dijkstra", "BFS", "贪心" };
        for (int i = 0; i < 4; i++)
        {
            float bx = x + i * (bw + 8f);
            if (GUI.Button(new Rect(bx, panel.y + 92, bw, 34), names[i], _btn))
                SelectAlgo((SearchAlgorithm)i);
            if (!compare && (int)director.Algorithm == i)
            {
                GUI.color = AlgoColor(i);
                GUI.DrawTexture(new Rect(bx + 6f, panel.y + 121f, bw - 12f, 3f), Texture2D.whiteTexture);
                GUI.color = Color.white;
            }
        }

        // 重搜 / 暂停
        float half = (w - 10f) * 0.5f;
        if (GUI.Button(new Rect(x, panel.y + 134, half, 38), "↻ 重新搜索", _btn))
        {
            director.ReplaySearch();
        }
        if (GUI.Button(new Rect(x + half + 10f, panel.y + 134, half, 38),
                director.Paused ? "▶ 继续" : "❚❚ 暂停", _btn))
            director.Paused = !director.Paused;

        // 对比
        if (GUI.Button(new Rect(x, panel.y + 180, w, 34),
                compare ? "◀ 返回单算法" : "同图对比 4 算法", _btn))
            director.ToggleCompare();

        // 点击模式
        GUI.Label(new Rect(x, panel.y + 220, w, 18), "左键行为（Shift+左键始终设起点）", _sub);
        float mw = (w - 2f * 8f) / 3f;
        string[] modes = { "设终点", "刷障碍", "擦除" };
        for (int i = 0; i < 3; i++)
        {
            float bx = x + i * (mw + 8f);
            if (GUI.Button(new Rect(bx, panel.y + 240, mw, 32), modes[i], _btn))
            {
                _mode = (ClickMode)i;
                director.SetHover(-1);
            }
            if ((int)_mode == i)
            {
                GUI.color = new Color(0.98f, 0.78f, 0.32f);
                GUI.DrawTexture(new Rect(bx + 6f, panel.y + 267f, mw - 12f, 3f), Texture2D.whiteTexture);
                GUI.color = Color.white;
            }
        }

        // 统计
        GUI.Label(new Rect(x, panel.y + 282, w, 22),
            string.Format("访问 {0} 格 · 路径 {1:0.0} m · 耗时 {2:0.00} ms",
                director.VisitCount, director.PathCost, director.SearchMs), _value);
        GUI.Label(new Rect(x, panel.y + 306, w, 20),
            string.Format("{0} · 起点 ({1},{2}) → 终点 ({3},{4}) · seed {5} · {6}",
                director.AlgorithmName,
                director.Map.StartCell % SearchGrid.N, director.Map.StartCell / SearchGrid.N,
                director.Map.GoalCell % SearchGrid.N, director.Map.GoalCell / SearchGrid.N,
                director.Map.Seed, director.PhaseName), _small);

        if (!string.IsNullOrEmpty(director.Notice))
            GUI.Label(new Rect(x, panel.y + 328, w, 20), director.Notice, _notice);
        else
            DrawLegend(x, panel.y + 328, w);

        if (compare) DrawCompareTable(x, panel.y + 352, w);

        if (GUI.Button(new Rect(Screen.width - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    void DrawLegend(float x, float y, float w)
    {
        string[] labels = { "草地 ×1.0", "道路 ×0.65", "森林 ×2.1", "泥地 ×3.2", "水/岩 不可走" };
        Color[] colors =
        {
            new Color(0.34f, 0.47f, 0.27f), new Color(0.64f, 0.56f, 0.41f),
            new Color(0.19f, 0.33f, 0.22f), new Color(0.43f, 0.34f, 0.22f),
            new Color(0.15f, 0.35f, 0.50f)
        };
        float cx = x;
        for (int i = 0; i < labels.Length; i++)
        {
            GUI.color = colors[i];
            GUI.DrawTexture(new Rect(cx, y + 5f, 10f, 10f), Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(cx + 14f, y, 86f, 20f), labels[i], _sub);
            cx += 14f + 82f;
            if (i == 2) { cx = x; y += 20f; }
        }
        GUI.color = Color.white;
    }

    void DrawCompareTable(float x, float y, float w)
    {
        GUI.Label(new Rect(x + 16f, y, 100f, 20), "算法", _small);
        GUI.Label(new Rect(x + w - 190f, y, 58f, 20), "访问格", _tableHead);
        GUI.Label(new Rect(x + w - 128f, y, 64f, 20), "路径 m", _tableHead);
        GUI.Label(new Rect(x + w - 58f, y, 58f, 20), "耗时 ms", _tableHead);

        string[] names = { "A*", "Dijkstra", "BFS", "贪心" };
        for (int i = 0; i < 4; i++)
        {
            float ry = y + 22f + i * 27f;
            var r = director.GetComparison(i);
            GUI.color = AlgoColor(i);
            GUI.DrawTexture(new Rect(x, ry + 7f, 9f, 9f), Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(x + 16f, ry, 100f, 24f), names[i], _tableName);
            if (r == null) continue;
            GUI.Label(new Rect(x + w - 190f, ry, 58f, 24f), r.Found ? r.VisitOrder.Count.ToString() : "—", _tableCell);
            GUI.Label(new Rect(x + w - 128f, ry, 64f, 24f), r.Found ? r.Cost.ToString("0.0") : "—", _tableCell);
            GUI.Label(new Rect(x + w - 58f, ry, 58f, 24f), r.Ms.ToString("0.00"), _tableCell);
        }
    }

    static Color AlgoColor(int index)
    {
        switch (index)
        {
            case 1: return new Color(0.30f, 0.86f, 1.00f);
            case 2: return new Color(0.92f, 0.48f, 0.86f);
            case 3: return new Color(0.55f, 0.92f, 0.48f);
            default: return new Color(1.00f, 0.72f, 0.26f);
        }
    }

    void DrawFooter()
    {
        GUI.Label(new Rect(0f, Screen.height - 34f, Screen.width, 24f),
            "左键设终点 · Shift+左键设起点 · 拖拽刷障碍/擦除 · 右键环绕 · 滚轮缩放 · R 换图 · C 对比 · 空格暂停 · Esc 返回",
            _sub);
    }
}
