using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 人物展示页面（IMGUI）：十位村民单株陈列 + 头顶名称，可切正面 / 侧面 / 自动环绕。
/// 配色与主菜单、树木展示一致：深蓝灰面板、白色标题、浅灰说明。
/// </summary>
public class VillagerShowcasePage : MonoBehaviour
{
    public VillagerShowcaseDirector director;
    public Camera viewCamera;

    GUIStyle _title, _sub, _btn, _small, _tip, _back, _badge;
    bool _stylesReady;

    void Awake()
    {
        if (director == null) director = FindObjectOfType<VillagerShowcaseDirector>();
        if (viewCamera == null) viewCamera = Camera.main;
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
    }

    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<VillagerShowcaseDirector>();
        if (director == null) return;

        if (action == "front") director.Frame(VillagerShowcaseDirector.ViewPreset.Front);
        else if (action == "side") director.Frame(VillagerShowcaseDirector.ViewPreset.Side);
        else if (action == "back") director.Frame(VillagerShowcaseDirector.ViewPreset.Back);
        else if (action == "orbit") director.autoOrbit = true;
        else if (action == "gallery") director.BuildGallery();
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
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 16, fontStyle = FontStyle.Bold };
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
        _badge = new GUIStyle(GUI.skin.label)
        {
            fontSize = 11, alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.66f, 0.74f, 0.86f) }
        };
        _back = new GUIStyle(GUI.skin.button) { fontSize = 14 };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (director == null) { director = FindObjectOfType<VillagerShowcaseDirector>(); if (director == null) return; }
        if (viewCamera == null) viewCamera = Camera.main;
        EnsureStyles();

        DrawLabels();
        DrawPanel(Screen.width);
        DrawFooter(Screen.width);
    }

    void DrawPanel(float w)
    {
        var panel = new Rect(24f, 22f, 404f, 250f);
        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.94f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(panel.x + 20, panel.y + 14, 300, 34), "人物展示", _title);
        GUI.Label(new Rect(panel.x + 20, panel.y + 48, 364, 20),
            "人物 · 十位程序化村民单株陈列", _sub);

        float bw = (panel.width - 52f) * 0.5f;
        if (GUI.Button(new Rect(panel.x + 20, panel.y + 76, bw, 40), "看正面", _btn))
            director.Frame(VillagerShowcaseDirector.ViewPreset.Front);
        if (GUI.Button(new Rect(panel.x + 32 + bw, panel.y + 76, bw, 40), "斜侧 3/4", _btn))
            director.Frame(VillagerShowcaseDirector.ViewPreset.Side);

        string orbitLabel = director.autoOrbit ? "自动环绕：开" : "自动环绕：关";
        if (GUI.Button(new Rect(panel.x + 20, panel.y + 124, panel.width - 40, 38), orbitLabel, _btn))
            director.autoOrbit = !director.autoOrbit;

        var sb = new System.Text.StringBuilder();
        sb.Append(director.VillagerCount).Append(" 位村民");
        if (director.AverageHeight > 0.01f)
            sb.Append(" · 平均身高 ").Append(director.AverageHeight.ToString("0.00")).Append(" m");
        sb.Append(" · 共 ").Append(director.TotalTriangles.ToString("N0")).Append(" 三角面");
        GUI.Label(new Rect(panel.x + 20, panel.y + 172, panel.width - 40, 20), sb.ToString(), _small);

        GUI.Label(new Rect(panel.x + 20, panel.y + 196, panel.width - 40, 40),
            "每人 9 个材质槽 · Generic 14 骨骼 · 1:1 米制", _small);

        if (GUI.Button(new Rect(w - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    /// <summary>把每个人头顶的世界坐标投到屏幕，画「职业 + 编号」标签。</summary>
    void DrawLabels()
    {
        if (viewCamera == null || director == null) return;
        var entries = director.GalleryEntries;
        for (int i = 0; i < entries.Count; i++)
        {
            Vector3 sp = viewCamera.WorldToScreenPoint(entries[i].tip);
            if (sp.z <= 0f) continue;

            float x = sp.x;
            float y = Screen.height - sp.y;
            var bg = new Rect(x - 50f, y - 14f, 100f, 40f);
            GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.74f);
            GUI.DrawTexture(bg, Texture2D.whiteTexture);
            GUI.color = Color.white;

            GUI.Label(new Rect(bg.x, bg.y + 1f, bg.width, 20f), entries[i].title, _tip);
            GUI.Label(new Rect(bg.x, bg.y + 19f, bg.width, 16f), entries[i].code, _badge);
        }
    }

    void DrawFooter(float w)
    {
        GUI.Label(new Rect(0f, Screen.height - 34f, w, 24f),
            "右键拖拽旋转 · 滚轮缩放 · 中键平移 · Esc 返回主菜单", _sub);
    }
}
