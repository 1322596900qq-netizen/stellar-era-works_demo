using UnityEngine;

/// <summary>
/// Demo3 星球网格建造：左上角标题、操作提示与网格参数。
/// </summary>
public class PlanetGridHud : MonoBehaviour
{
    public PlanetCameraRig rig;
    public PlanetGridBuilder grid;

    GUIStyle _style;
    GUIStyle _title;
    GUIStyle _panel;

    void Awake()
    {
        if (rig == null) rig = FindObjectOfType<PlanetCameraRig>();
        if (grid == null) grid = FindObjectOfType<PlanetGridBuilder>();
    }

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 22,
            fontStyle = FontStyle.Bold,
            normal = { textColor = new Color(0.72f, 1f, 0.82f, 1f) }
        };
        _style = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15,
            normal = { textColor = new Color(0.82f, 0.92f, 0.88f, 0.95f) }
        };
        _panel = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13,
            normal = { textColor = new Color(0.6f, 0.72f, 0.68f, 0.95f) }
        };
    }

    void OnGUI()
    {
        EnsureStyles();

        GUI.Label(new Rect(18, 14, 720, 30), "Demo3 · 星球网格建造", _title);
        GUI.Label(new Rect(18, 48, 760, 24), "滚轮：拉近/拉远   右键/中键拖动：环视   Esc：返回主菜单", _style);

        if (grid == null) return;

        GUI.Label(new Rect(18, 76, 760, 22), string.Format(
            "星球直径 {0:0.#} km   纬带 {1} 条   标准格 {2:0} m   经线 {3} 条",
            grid.radius * 2f / 1000f, grid.bandCount, grid.cellSize, grid.totalLongitudeLines), _style);
        GUI.Label(new Rect(18, 100, 760, 22), string.Format(
            "格数约 {0:0.0} 万   环向格数随 cos(纬度) 变化，带边界为断层线", grid.totalCells / 10000f), _style);
        GUI.Label(new Rect(18, 124, 900, 20),
            "远景自动淡出细格线；带边界与 20 条子午线常显（戴森球蓝图式网格）", _panel);
    }
}
