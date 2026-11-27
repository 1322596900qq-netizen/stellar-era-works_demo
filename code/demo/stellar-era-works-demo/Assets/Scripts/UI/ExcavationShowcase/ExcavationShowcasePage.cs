using ExcavationV82.Core;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 挖掘展示页（IMGUI）：进度、挖/堆方量、车次与重规划统计，
/// 以及重播、暂停、切坡/基坑、车队、坡度图层、倍速与自动环绕控制。
/// </summary>
public class ExcavationShowcasePage : MonoBehaviour
{
    public ExcavationShowcaseDirector director;

    GUIStyle _title, _sub, _btn, _small, _value, _percent, _back;
    bool _stylesReady;

    void Awake()
    {
        if (director == null) director = FindObjectOfType<ExcavationShowcaseDirector>();
    }

    void Update()
    {
        if (director == null) director = FindObjectOfType<ExcavationShowcaseDirector>();
        if (director == null) return;

        if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
        if (Input.GetKeyDown(KeyCode.Space)) director.paused = !director.paused;
        if (Input.GetKeyDown(KeyCode.R)) director.Replay();
        if (Input.GetKeyDown(KeyCode.M)) director.ToggleMode();
        if (Input.GetKeyDown(KeyCode.F)) director.CycleFleet();
        if (Input.GetKeyDown(KeyCode.G)) director.SetOverlay(!director.showOverlay);
        if (Input.GetKeyDown(KeyCode.O)) director.autoOrbit = !director.autoOrbit;
    }

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (director == null) director = FindObjectOfType<ExcavationShowcaseDirector>();
        if (director == null) return;

        // 验收截图统一关掉自动环绕，保证复现的是设计机位（正常游玩默认开启）
        if (action != "orbit") director.autoOrbit = false;

        if (action == "replay" || action == "cut")
        {
            director.SetMode(DigMode.Cut);
            director.FastForwardTo(0.35f);
        }
        else if (action == "pit") { director.SetMode(DigMode.Pit); director.FastForwardTo(0.90f); }
        else if (action == "orbit") director.autoOrbit = true;
        else if (action == "pause") director.paused = true;
        else if (action == "resume") director.paused = false;
        else if (action == "mode") director.ToggleMode();
        else if (action == "fleet") director.CycleFleet();
        else if (action == "overlay") director.SetOverlay(!director.showOverlay);
        else if (action == "finish") director.FastForward();
        else if (action == "speed20") director.SetSpeed(20f);
        else if (action == "speed4") director.SetSpeed(4f);
        // 连拍录视频用：从 0 开始按 20 倍速实跑，不再用快进静帧掩盖过程
        else if (action == "timelapse-cut") { director.SetMode(DigMode.Cut); director.SetSpeed(20f); }
        else if (action == "timelapse-pit") { director.SetMode(DigMode.Pit); director.SetSpeed(20f); }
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
            fontSize = 13, alignment = TextAnchor.MiddleLeft, wordWrap = true,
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
        if (director == null)
        {
            director = FindObjectOfType<ExcavationShowcaseDirector>();
            if (director == null) return;
        }
        EnsureStyles();
        DrawPanel();
        DrawFooter();
    }

    void DrawPanel()
    {
        const float pw = 500f, ph = 500f;
        var panel = new Rect(24f, 22f, pw, ph);
        GUI.color = new Color(0.10f, 0.14f, 0.21f, 0.95f);
        GUI.DrawTexture(panel, Texture2D.whiteTexture);
        GUI.color = Color.white;

        float x = panel.x + 20f;
        float w = pw - 40f;

        GUI.Label(new Rect(x, panel.y + 12, w - 90, 34), "挖掘", _title);
        GUI.Label(new Rect(x, panel.y + 47, w, 20), "底层模块 · 高度场挖方 · 装车 · 堆土整形", _sub);

        float pct = Mathf.Clamp01(director.Progress01);
        GUI.Label(new Rect(x, panel.y + 74, 180, 20), "开挖进度", _small);
        GUI.Label(new Rect(panel.x + pw - 130, panel.y + 62, 108, 34),
            Mathf.RoundToInt(pct * 100f) + "%", _percent);

        var bar = new Rect(x, panel.y + 100, w, 11f);
        GUI.color = new Color(0.05f, 0.08f, 0.12f, 0.92f);
        GUI.DrawTexture(bar, Texture2D.whiteTexture);
        if (pct > 0.001f)
        {
            GUI.color = new Color(0.24f, 0.78f, 1f, 0.95f);
            GUI.DrawTexture(new Rect(bar.x, bar.y, bar.width * pct, bar.height), Texture2D.whiteTexture);
        }
        GUI.color = Color.white;

        GUI.Label(new Rect(x, panel.y + 120, w, 20), director.StageLine, _small);
        GUI.Label(new Rect(x, panel.y + 144, w, 20),
            string.Format("已挖 {0:0} m³ · 已堆 {1:0} m³ · 运土 {2} 车",
                director.DugVolume, director.DumpedVolume, director.Trips), _small);
        GUI.Label(new Rect(x, panel.y + 166, w, 20),
            string.Format("导航重规划 {0} 次 · 最大车身俯仰 {1:0.0}° · {2}",
                director.ReplanCount, director.MaxObservedTruckPitchDeg, director.FleetName), _small);

        // 重播 / 暂停
        float half = (w - 10f) * 0.5f;
        if (GUI.Button(new Rect(x, panel.y + 196, half, 40), "↻ 重新开挖", _btn))
            director.Replay();
        if (GUI.Button(new Rect(x + half + 10f, panel.y + 196, half, 40),
                director.paused ? "▶ 继续" : "❚❚ 暂停", _btn))
            director.paused = !director.paused;

        // 挖掘模式
        GUI.Label(new Rect(x, panel.y + 246, w, 18), "挖掘模式（M 键切换）", _sub);
        float mw = (w - 10f) * 0.5f;
        string[] modeNames = { "切坡开挖", "分层基坑" };
        for (int i = 0; i < 2; i++)
        {
            float bx = x + i * (mw + 10f);
            if (GUI.Button(new Rect(bx, panel.y + 264, mw, 34), modeNames[i], _btn))
                director.SetMode(i == 0 ? DigMode.Cut : DigMode.Pit);
            if ((director.mode == DigMode.Cut ? 0 : 1) == i)
            {
                GUI.color = new Color(0.98f, 0.78f, 0.32f);
                GUI.DrawTexture(new Rect(bx + 6f, panel.y + 293f, mw - 12f, 3f), Texture2D.whiteTexture);
                GUI.color = Color.white;
            }
        }

        // 车队
        GUI.Label(new Rect(x, panel.y + 308, w, 18), "车队（F 键循环）", _sub);
        float fw = (w - 2f * 8f) / 3f;
        string[] fleetNames = { "混合", "小自卸", "巨型 797F" };
        for (int i = 0; i < 3; i++)
        {
            float bx = x + i * (fw + 8f);
            if (GUI.Button(new Rect(bx, panel.y + 326, fw, 34), fleetNames[i], _btn))
                director.SetFleet((FleetMode)i);
            if ((int)director.fleet == i)
            {
                GUI.color = new Color(0.98f, 0.78f, 0.32f);
                GUI.DrawTexture(new Rect(bx + 6f, panel.y + 355f, fw - 12f, 3f), Texture2D.whiteTexture);
                GUI.color = Color.white;
            }
        }

        // 图层 / 环绕
        if (GUI.Button(new Rect(x, panel.y + 374, half, 32),
                director.showOverlay ? "坡度图层：开" : "坡度图层：关", _btn))
            director.SetOverlay(!director.showOverlay);
        if (GUI.Button(new Rect(x + half + 10f, panel.y + 374, half, 32),
                director.autoOrbit ? "环绕：开" : "环绕：关", _btn))
            director.autoOrbit = !director.autoOrbit;

        GUI.Label(new Rect(x, panel.y + 410, w, 18),
            "坡度图层：<15° 透明 · 15°~45° 黄 · >45° 红（越陡越先塌）", _sub);

        // 倍速
        GUI.Label(new Rect(x, panel.y + 434, 120, 20), "时间倍率", _small);
        GUI.Label(new Rect(panel.x + pw - 130, panel.y + 430, 108, 24),
            director.speed.ToString("0") + "×", _value);
        float s = GUI.HorizontalSlider(new Rect(x, panel.y + 458, w, 20), director.speed, 1f, 20f);
        if (Mathf.Abs(s - director.speed) > 1e-3f) director.SetSpeed(s);

        if (GUI.Button(new Rect(Screen.width - 154f, 24f, 130f, 34f), "返回主菜单", _back))
            SceneManager.LoadScene("MainMenu");
    }

    void DrawFooter()
    {
        GUI.Label(new Rect(0f, Screen.height - 34f, Screen.width, 24f),
            "右键环绕 · 滚轮缩放 · 中键平移 · 空格暂停 · R 重播 · M 模式 · F 车队 · G 图层 · Esc 返回",
            _sub);
    }
}
