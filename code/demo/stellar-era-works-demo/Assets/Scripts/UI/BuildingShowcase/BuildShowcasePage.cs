using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 建筑大类共用页面（IMGUI）：进度条、重播、暂停、蓝图开关、自动环绕、时间倍率。
/// 两个 Demo 只是导演不同，页面按 BuildShowcaseBase 的统一接口绘制。
/// </summary>
public class BuildShowcasePage : MonoBehaviour
{
    public BuildShowcaseBase director;
    public Camera viewCamera;

    GUIStyle _title, _sub, _btn, _small, _value, _back, _percent;
    bool _stylesReady;

    void Awake()
    {
        if (director == null) director = FindObjectOfType<BuildShowcaseBase>();
        if (viewCamera == null) viewCamera = Camera.main;
    }

    void Update()
    {
        if (director == null) director = FindObjectOfType<BuildShowcaseBase>();
        if (director == null) return;

        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
        if (Input.GetKeyDown(KeyCode.Space)) director.paused = !director.paused;
        if (Input.GetKeyDown(KeyCode.R)) director.Replay();
        if (Input.GetKeyDown(KeyCode.B)) director.ToggleBlueprint();
        if (Input.GetKeyDown(KeyCode.O)) director.autoOrbit = !director.autoOrbit;
        if (Input.GetKeyDown(KeyCode.M)) director.ToggleMode();
    }

    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<BuildShowcaseBase>();
        if (director == null) return;

        if (action == "pause") director.paused = true;
        else if (action == "resume") director.paused = false;
        else if (action == "replay") director.Replay();
        else if (action == "done") director.FastForward();
        else if (action == "blueprint") director.ToggleBlueprint();
        else if (action == "orbit") director.autoOrbit = !director.autoOrbit;
        else if (action == "mode") director.ToggleMode();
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
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 15, fontStyle = FontStyle.Bold };
        _small = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13, alignment = TextAnchor.MiddleLeft, wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.79f, 0.88f) }
        };
        _value = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleRight,
            normal = { textColor = new Color(0.98f, 0.84f, 0.52f) }
        };
        _percent = new GUIStyle(GUI.skin.label)
        {
            fontSize = 30, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleRight,
            normal = { textColor = new Color(0.52f, 0.88f, 1f) }
        };
        _back = new GUIStyle(GUI.skin.button) { fontSize = 14 };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (director == null) { director = FindObjectOfType<BuildShowcaseBase>(); if (director == null) return; }
        EnsureStyles();
        DrawPanel(Screen.width);
        DrawFooter(Screen.width);
    }

    void DrawPanel(float screenW)
    {
        const float pw = 468f, ph = 386f;
        var panel = new Rect(24f, 22f, pw, ph);
        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.94f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        float x = panel.x + 20f;
        float w = pw - 40f;

        GUI.Label(new Rect(x, panel.y + 14, w - 90, 34), director.Title, _title);
        GUI.Label(new Rect(x, panel.y + 50, w, 20), director.Subtitle, _sub);

        // 进度条
        float pct = Mathf.Clamp01(director.BuildProgress / 100f);
        GUI.Label(new Rect(x, panel.y + 78, 180, 20), "建造进度", _small);
        GUI.Label(new Rect(panel.x + pw - 118, panel.y + 68, 96, 34),
            Mathf.RoundToInt(director.BuildProgress) + "%", _percent);

        var bar = new Rect(x, panel.y + 104, w, 11f);
        GUI.color = new Color(0.05f, 0.08f, 0.12f, 0.92f);
        GUI.DrawTexture(bar, Texture2D.whiteTexture);
        if (pct > 0.001f)
        {
            GUI.color = new Color(0.24f, 0.78f, 1f, 0.95f);
            GUI.DrawTexture(new Rect(bar.x, bar.y, bar.width * pct, bar.height), Texture2D.whiteTexture);
        }
        GUI.color = Color.white;

        GUI.Label(new Rect(x, panel.y + 124, w, 20), director.StageLine, _small);
        GUI.Label(new Rect(x, panel.y + 148, w, 20), director.StatsLine, _small);

        // 第一排：重播 / 暂停
        float bw = (w - 12f) * 0.5f;
        if (GUI.Button(new Rect(x, panel.y + 178, bw, 38), "↻ 重新建造", _btn))
            director.Replay();
        if (GUI.Button(new Rect(x + bw + 12f, panel.y + 178, bw, 38),
                director.paused ? "▶ 继续" : "❚❚ 暂停", _btn))
            director.paused = !director.paused;

        // 第二排：蓝图 / 环绕
        GUI.enabled = !director.BuildComplete;
        if (GUI.Button(new Rect(x, panel.y + 224, bw, 34),
                director.BlueprintOn ? "蓝图：开" : "蓝图：关", _btn))
            director.ToggleBlueprint();
        GUI.enabled = true;
        if (GUI.Button(new Rect(x + bw + 12f, panel.y + 224, bw, 34),
                director.autoOrbit ? "环绕：开" : "环绕：关", _btn))
            director.autoOrbit = !director.autoOrbit;

        // 第三排：建造模式（只有 16 建筑有）
        string mode = director.ModeButtonLabel;
        if (!string.IsNullOrEmpty(mode))
        {
            if (GUI.Button(new Rect(x, panel.y + 266, w, 32), mode, _btn))
                director.ToggleMode();
        }

        // 时间倍率
        GUI.Label(new Rect(x, panel.y + 310, 120, 20), "时间倍率", _small);
        GUI.Label(new Rect(panel.x + pw - 118, panel.y + 306, 96, 24),
            director.speed.ToString("0.00") + "×", _value);
        float s = GUI.HorizontalSlider(new Rect(x, panel.y + 336, w, 20),
            director.speed, 0.25f, 3f);
        if (Mathf.Abs(s - director.speed) > 1e-4f) director.speed = s;

        GUI.Label(new Rect(x, panel.y + 358, w, 20),
            "空格暂停 · R 重播 · B 蓝图 · O 环绕 · M 模式 · Esc 返回", _sub);

        if (GUI.Button(new Rect(screenW - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    void DrawFooter(float w)
    {
        GUI.Label(new Rect(0f, Screen.height - 32f, w, 22f),
            "右键拖拽环绕 · 滚轮缩放 · 中键平移", _sub);
    }
}
