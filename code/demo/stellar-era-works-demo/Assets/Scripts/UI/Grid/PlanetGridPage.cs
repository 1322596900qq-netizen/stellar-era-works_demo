using UnityEngine;

/// <summary>
/// Demo3 星球网格页（UI 层，纯 IMGUI 只读展示）。
/// 职责：左上角标题与操作提示、网格规模三行、左下角各纬度带明细（行/列/Chunk）。
/// 不做：不建网格、不接收输入、不改状态；数据全部来自 <see cref="PlanetGridDemoController"/> 的只读接口。
/// </summary>
public class PlanetGridPage : MonoBehaviour
{
    /// <summary>相机管理器（只读；用于以后显示高度/俯角），可为 null。</summary>
    public PlanetCameraManager rig;

    /// <summary>网格 Demo 主控（只读数据源）；未指定时 Awake 自动查找。</summary>
    public PlanetGridDemoController controller;

    GUIStyle _title, _style, _panel;
    bool _showBands = true;

    void Awake()
    {
        if (rig == null) rig = FindObjectOfType<PlanetCameraManager>();
        if (controller == null) controller = FindObjectOfType<PlanetGridDemoController>();
    }

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 22,
            fontStyle = FontStyle.Bold,
            normal = { textColor = new Color(0.72f, 1f, 0.90f, 1f) }
        };
        _style = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14,
            normal = { textColor = new Color(0.82f, 0.93f, 0.92f, 0.96f) }
        };
        _panel = new GUIStyle(GUI.skin.label)
        {
            fontSize = 12,
            normal = { textColor = new Color(0.58f, 0.76f, 0.80f, 0.92f) }
        };
    }

    void OnGUI()
    {
        EnsureStyles();

        GUI.Label(new Rect(18, 12, 760, 30), "Demo3 · 星球分段经纬网格（Chunk / 上下可建造空间）", _title);
        GUI.Label(new Rect(18, 44, 900, 24),
            "滚轮：拉近/拉远   右键拖动：绕地心旋转   中键拖动：绕视角轴   U / L：上空间 / 下空间   V：立体细节   Esc：返回主菜单", _style);

        if (controller == null) return;

        GUI.Label(new Rect(18, 72, 1100, 22), controller.StatsLine1(), _style);
        GUI.Label(new Rect(18, 96, 1100, 22), controller.StatsLine2(), _style);
        GUI.Label(new Rect(18, 120, 1100, 22), controller.StatsLine3(), _style);

        if (_showBands)
        {
            float h = 18f * controller.Layout.Bands.Length + 8f;
            var r = new Rect(18, Screen.height - h - 16f, 430f, h + 4f);
            GUI.color = new Color(0.02f, 0.05f, 0.08f, 0.55f);
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(r.x + 8f, r.y + 2f, r.width - 8f, h), controller.Layout.BandSummary(), _panel);
        }
    }
}
