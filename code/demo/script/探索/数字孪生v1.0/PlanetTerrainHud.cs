using UnityEngine;

/// <summary>
/// Demo4 动态星球地形 HUD：标题、操作提示、R 重新生成。
/// </summary>
public class PlanetTerrainHud : MonoBehaviour
{
    public ProceduralPlanet planet;
    public PlanetCameraRig rig;

    GUIStyle _title, _tip;

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label) { fontSize = 20, fontStyle = FontStyle.Bold };
        _title.normal.textColor = new Color(0.85f, 0.95f, 1f);
        _tip = new GUIStyle(GUI.skin.label) { fontSize = 13 };
        _tip.normal.textColor = new Color(0.75f, 0.85f, 0.92f);
    }

    void Update()
    {
        if (planet == null) return;
        if (Input.GetKeyDown(KeyCode.R))
        {
            planet.seed = Random.Range(1, 999999);
            planet.Rebuild();
            if (rig != null) rig.ForceSnapApply();
        }
    }

    void OnGUI()
    {
        EnsureStyles();
        GUI.Label(new Rect(24, 18, 520, 32), "Demo4 · 动态星球地形（程序化 · 可编辑高度场）", _title);
        string info = planet != null && planet.IsBuilt
            ? $"种子 {planet.seed} · 半径 {planet.radius:0}m · 顶点 {planet.Directions.Length:N0} · 水面 {planet.waterFraction:P0}"
            : "生成中…";
        GUI.Label(new Rect(24, 54, 760, 24), info, _tip);
        GUI.Label(new Rect(24, 78, 900, 24),
            "滚轮缩放 · 右键/中键环视 · R 换种子重新生成 · Esc 返回主菜单", _tip);
    }
}
