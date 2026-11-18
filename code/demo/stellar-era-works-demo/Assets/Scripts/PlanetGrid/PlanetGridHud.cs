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

        GUI.Label(new Rect(18, 76, 800, 22), string.Format(
            "星球直径 {0:0.#} km   赤道 {1} 列（列数 N/2^k 逐带减半）   细格 {2:0.#} m   极区 {3} 扇形",
            grid.radius * 2f / 1000f, grid.equatorLongitudeCount, grid.fineCellSize, grid.minLongitudeCount), _style);
        GUI.Label(new Rect(18, 100, 800, 22), string.Format(
            "中格 {0}×{0} = {1:0} m   大格 {2}×{2} = {3:0} m   纬带 {4} 条   行数 {5}（行高一致）",
            grid.blockSize, grid.fineCellSize * grid.blockSize,
            grid.superBlockSize, grid.fineCellSize * grid.superBlockSize,
            grid.bandCount, grid.totalLatitudeRows), _style);
        GUI.Label(new Rect(18, 124, 900, 22), string.Format(
            "全球细格约 {0:0.#} 千   分带：{1}", grid.totalCells / 1000f, grid.bandSummary), _panel);
        GUI.Label(new Rect(18, 146, 900, 20), string.Format(
            "相机离地 {0:0} m（细格 ≤{1:0}，中格 ≤{2:0}）   zoomT {3:0.00}",
            CameraAltitude(), grid.fineVisibleAltitude, grid.midVisibleAltitude,
            rig != null ? rig.ZoomT : 0f), _panel);
    }

    float CameraAltitude()
    {
        Camera cam = Camera.main;
        if (cam == null || grid == null) return 0f;
        return Vector3.Distance(cam.transform.position, grid.transform.position) - grid.radius;
    }
}
