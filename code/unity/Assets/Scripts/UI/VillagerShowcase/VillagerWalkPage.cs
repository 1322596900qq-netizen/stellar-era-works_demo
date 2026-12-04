using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 人物行走页面（IMGUI）：切换队形（圆环 / 横队）、调速、暂停，
/// 并实时显示步幅与步频——这两个数直接来自步态几何，调速时能看出「只改频率不改步幅」。
/// </summary>
public class VillagerWalkPage : MonoBehaviour
{
    public VillagerWalkDirector director;
    public Camera viewCamera;

    GUIStyle _title, _sub, _btn, _small, _back, _value;
    bool _stylesReady;

    void Awake()
    {
        if (director == null) director = FindObjectOfType<VillagerWalkDirector>();
        if (viewCamera == null) viewCamera = Camera.main;
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
        if (Input.GetKeyDown(KeyCode.Space) && director != null) director.TogglePause();
        if (Input.GetKeyDown(KeyCode.Alpha1) && director != null) director.SetFormation(VillagerWalkFormation.Circle);
        if (Input.GetKeyDown(KeyCode.Alpha2) && director != null) director.SetFormation(VillagerWalkFormation.Line);
    }

    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<VillagerWalkDirector>();
        if (director == null) return;

        if (action == "circle") director.SetFormation(VillagerWalkFormation.Circle);
        else if (action == "line") director.SetFormation(VillagerWalkFormation.Line);
        else if (action == "pause") director.paused = true;
        else if (action == "run") director.paused = false;
        else if (action == "fast") director.SetSpeed(1.60f);
        else if (action == "slow") director.SetSpeed(0.50f);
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
        _value = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleRight,
            normal = { textColor = new Color(0.98f, 0.84f, 0.52f) }
        };
        _back = new GUIStyle(GUI.skin.button) { fontSize = 14 };
        _stylesReady = true;
    }

    void OnGUI()
    {
        if (director == null) { director = FindObjectOfType<VillagerWalkDirector>(); if (director == null) return; }
        if (viewCamera == null) viewCamera = Camera.main;
        EnsureStyles();

        DrawPanel(Screen.width);
        DrawFooter(Screen.width);
    }

    void DrawPanel(float w)
    {
        var panel = new Rect(24f, 22f, 420f, 300f);
        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.94f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(panel.x + 20, panel.y + 14, 320, 34), "人物行走", _title);
        GUI.Label(new Rect(panel.x + 20, panel.y + 48, 380, 20),
            "人物 · 程序化步态（相位由位移推进，不滑步）", _sub);

        // 队形
        float bw = (panel.width - 52f) * 0.5f;
        bool circle = director.formation == VillagerWalkFormation.Circle;
        if (GUI.Button(new Rect(panel.x + 20, panel.y + 76, bw, 40),
                (circle ? "● " : "") + "圆环行进", _btn))
            director.SetFormation(VillagerWalkFormation.Circle);
        if (GUI.Button(new Rect(panel.x + 32 + bw, panel.y + 76, bw, 40),
                (!circle ? "● " : "") + "横队往返", _btn))
            director.SetFormation(VillagerWalkFormation.Line);

        // 速度
        GUI.Label(new Rect(panel.x + 20, panel.y + 126, 120, 22), "地面速度", _small);
        GUI.Label(new Rect(panel.x + panel.width - 120, panel.y + 122, 100, 24),
            director.speedMps.ToString("0.00") + " m/s", _value);

        float sliderW = panel.width - 40f;
        float v = GUI.HorizontalSlider(new Rect(panel.x + 20, panel.y + 152, sliderW, 20),
            director.speedMps, 0.30f, 1.80f);
        if (Mathf.Abs(v - director.speedMps) > 1e-4f) director.SetSpeed(v);

        GUI.Label(new Rect(panel.x + 20, panel.y + 172, 60, 18), "0.30", _small);
        GUI.Label(new Rect(panel.x + panel.width - 80, panel.y + 172, 60, 18), "1.80", _small);

        // 暂停
        if (GUI.Button(new Rect(panel.x + 20, panel.y + 200, panel.width - 40, 38),
                director.paused ? "▶ 继续行走" : "❚❚ 暂停", _btn))
            director.TogglePause();

        // 统计
        var sb = new System.Text.StringBuilder();
        sb.Append(director.VillagerCount).Append(" 人")
          .Append(" · 步幅 ").Append(director.StridePerCycle.ToString("0.00")).Append(" m/周期")
          .Append(" · 步频 ").Append((director.paused ? 0f : director.CadenceHz).ToString("0.00")).Append(" Hz");
        GUI.Label(new Rect(panel.x + 20, panel.y + 246, panel.width - 40, 20), sb.ToString(), _small);

        GUI.Label(new Rect(panel.x + 20, panel.y + 268, panel.width - 40, 20),
            "步频 = 速度 / 步幅；改速度只改频率，脚不滑地", _sub);

        if (GUI.Button(new Rect(w - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    void DrawFooter(float w)
    {
        GUI.Label(new Rect(0f, Screen.height - 34f, w, 24f),
            "右键拖拽环绕 · 滚轮缩放 · 数字 1/2 切队形 · 空格暂停 · Esc 返回主菜单", _sub);
    }
}
