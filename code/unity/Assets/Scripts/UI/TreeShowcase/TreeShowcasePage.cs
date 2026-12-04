using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 树木展示页面（IMGUI）：
/// ① 「展示每棵树」——10 个树种单株陈列，并在树顶标注品种名；
/// ② 「刷新森林」——换种子重撒一片森林，统计群落构成与树量。
/// 风格与主菜单一致：深蓝灰面板、白色标题、浅灰说明。
/// </summary>
public class TreeShowcasePage : MonoBehaviour
{
    /// <summary>场景导演；未赋值时自动查找。</summary>
    public TreeShowcaseDirector director;
    /// <summary>用于把树顶世界坐标投影到屏幕的相机。</summary>
    public Camera viewCamera;

    GUIStyle _title, _sub, _btn, _small, _tip, _back;
    bool _stylesReady;
    int _cachedSeed = int.MinValue;
    readonly List<string> _breakdown = new List<string>();

    void Awake()
    {
        if (director == null) director = FindObjectOfType<TreeShowcaseDirector>();
        if (viewCamera == null) viewCamera = Camera.main;
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
    }

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<TreeShowcaseDirector>();
        if (director == null) return;

        if (action == "gallery") director.ShowGallery();
        else if (action == "forest") director.RefreshForest();
        else if (action == "forest-seed") director.BuildForest(20261226);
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
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 17, fontStyle = FontStyle.Bold };
        _small = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleLeft, wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.79f, 0.88f) }
        };
        _tip = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.94f, 1f) }
        };
        _back = new GUIStyle(GUI.skin.button) { fontSize = 14 };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (director == null) { director = FindObjectOfType<TreeShowcaseDirector>(); if (director == null) return; }
        if (viewCamera == null) viewCamera = Camera.main;
        EnsureStyles();

        float w = Screen.width;
        if (director.Mode == TreeShowcaseDirector.ShowcaseMode.Gallery) DrawGalleryLabels();
        DrawPanel(w);
        DrawFooter(w);
    }

    void DrawPanel(float w)
    {
        bool forest = director.Mode == TreeShowcaseDirector.ShowcaseMode.Forest;
        var panel = new Rect(24f, 22f, 404f, forest ? 252f : 196f);

        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.94f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(panel.x + 20, panel.y + 14, 280, 34), "树木展示", _title);
        GUI.Label(new Rect(panel.x + 20, panel.y + 48, 360, 20),
            "场景 · 自然 / 程序化树木与森林分布", _sub);

        if (GUI.Button(new Rect(panel.x + 20, panel.y + 76, panel.width - 40, 42),
                "① 展示每棵树", _btn))
        {
            director.ShowGallery();
        }

        if (GUI.Button(new Rect(panel.x + 20, panel.y + 126, panel.width - 40, 42),
                "② 刷新森林（换种子重撒）", _btn))
        {
            director.RefreshForest();
        }

        if (forest)
        {
            RefreshBreakdownCache();
            var sb = new System.Text.StringBuilder();
            sb.Append("seed ").Append(director.ForestSeed)
              .Append(" · 树 ").Append(director.ForestTreeCount)
              .Append(" 棵 · 林斑 ").Append(director.ForestSiteCount).Append(" 个");
            GUI.Label(new Rect(panel.x + 20, panel.y + 174, panel.width - 40, 20), sb.ToString(), _small);

            var line = new System.Text.StringBuilder();
            for (int i = 0; i < _breakdown.Count && i < 4; i++)
            {
                if (i > 0) line.Append(" · ");
                line.Append(_breakdown[i]);
            }
            GUI.Label(new Rect(panel.x + 20, panel.y + 196, panel.width - 40, 46), line.ToString(), _small);
        }
        else
        {
            GUI.Label(new Rect(panel.x + 20, panel.y + 174, panel.width - 40, 20),
                string.Format("{0} 个树种 · 每棵独立陈列", TreeSpeciesCatalog.Count), _small);
        }

        if (GUI.Button(new Rect(w - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    /// <summary>单株陈列：把每棵树顶投影到屏幕，画品种名。</summary>
    void DrawGalleryLabels()
    {
        if (viewCamera == null) return;
        var entries = director.GalleryEntries;
        for (int i = 0; i < entries.Count; i++)
        {
            Vector3 sp = viewCamera.WorldToScreenPoint(entries[i].tip);
            if (sp.z <= 0f) continue;

            float x = sp.x;
            float y = Screen.height - sp.y;
            var bg = new Rect(x - 46f, y - 12f, 92f, 24f);
            GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.72f);
            GUI.DrawTexture(bg, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(bg, entries[i].name, _tip);
        }
    }

    void DrawFooter(float w)
    {
        GUI.Label(new Rect(0f, Screen.height - 34f, w, 24f),
            "右键拖拽旋转 · 滚轮缩放 · 中键平移 · Esc 返回主菜单", _sub);
    }

    void RefreshBreakdownCache()
    {
        if (_cachedSeed == director.ForestSeed) return;
        _cachedSeed = director.ForestSeed;
        _breakdown.Clear();
        _breakdown.AddRange(director.CommunityBreakdown());
    }
}
