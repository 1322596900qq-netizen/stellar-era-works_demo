using UnityEngine;

/// <summary>
/// Demo3 星球网格建造页（UI 层，场景入口 Page，纯 IMGUI 只读展示）。
/// 职责：左上角绘制标题、操作提示与 PlanetGridCore 的网格参数（直径、列数、格宽、纬带等）。
/// 不做：不生成网格、不接收输入、不改星球状态、不读写文件。
/// 依赖：PlanetCameraManager 与 PlanetGridCore（只读字段）；未在 Inspector 指定时 Awake 从场景查找。
/// 线程：OnGUI 只在主线程执行；样式在 EnsureStyles 中懒加载一次后复用。
/// </summary>
public class PlanetGridPage : MonoBehaviour
{
    /// <summary>只读引用的相机管理器；未在 Inspector 指定时 Awake 从场景查找，可为 null（本页当前只用于占位）。</summary>
    public PlanetCameraManager rig;
    /// <summary>网格参数数据源（只读）；未在 Inspector 指定时 Awake 从场景查找，为 null 时只显示标题与操作提示。</summary>
    public PlanetGridCore grid;

    /// <summary>正文提示文本样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _style;
    /// <summary>标题文本样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _title;
    /// <summary>网格参数小字样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _panel;

    /// <summary>
    /// 初始化：补齐 rig 与 grid 引用（未在 Inspector 指定时从场景查找）。
    /// </summary>
    /// <returns>void；只写两个引用字段，不改变网格或相机状态。</returns>
    void Awake()
    {
        if (rig == null) rig = FindObjectOfType<PlanetCameraManager>();
        if (grid == null) grid = FindObjectOfType<PlanetGridCore>();
    }

    /// <summary>
    /// 懒加载 IMGUI 样式：只在首次调用（_title 为空）时创建，之后直接返回。
    /// </summary>
    /// <returns>void；副作用：写入 _title / _style / _panel 三个样式字段。</returns>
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

    /// <summary>
    /// 绘制标题、操作提示与网格参数三行信息；grid 为空时只画标题与提示。
    /// </summary>
    /// <returns>void；副作用：仅在本帧绘制 IMGUI 文本，不修改任何游戏状态。</returns>
    void OnGUI()
    {
        EnsureStyles();

        GUI.Label(new Rect(18, 14, 720, 30), "Demo3 · 星球网格建造", _title);
        GUI.Label(new Rect(18, 48, 800, 24), "滚轮：拉近/拉远   右键拖动：平移地面   中键拖动：旋转星球   Esc：返回主菜单", _style);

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
            "细格 ≤{0:0}m、中格 ≤{1:0}m 离地高度时显示，拉远只剩大格 + tropic",
            grid.fineVisibleAltitude, grid.midVisibleAltitude), _panel);
    }
}
