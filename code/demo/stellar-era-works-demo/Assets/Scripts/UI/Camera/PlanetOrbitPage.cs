using UnityEngine;

/// <summary>
/// 轨道相机 Demo 的操作提示页（UI 层，场景入口 Page，纯 IMGUI 只读展示）。
/// 职责：左上角绘制标题、操作说明与相机实时参数（缩放 t、高度、倾角、拖拽模式）。
/// 不做：不接收相机输入、不改相机状态、不读写文件、不生成星球。
/// 依赖：PlanetCameraManager（只读 ZoomT / ZoomProfile / CurrentDragMode / pitchUserDeg）；由场景挂载调用。
/// 线程：OnGUI 只在主线程绘制且每帧可能被调用多次；样式懒加载后复用，不创建线程。
/// </summary>
public class PlanetOrbitPage : MonoBehaviour
{
    /// <summary>只读引用的相机管理器；未在 Inspector 指定时 Awake 从场景查找，可为 null（为 null 时只显示操作提示）。</summary>
    public PlanetCameraManager rig;
    /// <summary>正文提示文本样式；OnGUI 首次绘制时创建，之后复用。</summary>
    GUIStyle _style;
    /// <summary>标题文本样式；OnGUI 首次绘制时创建，之后复用。</summary>
    GUIStyle _title;

    /// <summary>
    /// 初始化：补齐 rig 引用（未在 Inspector 指定时从场景查找 PlanetCameraManager）。
    /// </summary>
    /// <returns>void；只写 rig 字段，不改变相机状态。</returns>
    void Awake()
    {
        if (rig == null) rig = FindObjectOfType<PlanetCameraManager>();
    }

    /// <summary>
    /// 绘制左上角标题、操作提示与相机实时参数（缩放 t、近似高度、倾角、当前拖拽模式）。
    /// </summary>
    /// <returns>void；副作用：仅在本帧绘制 IMGUI 文本，不修改任何游戏状态。</returns>
    void OnGUI()
    {
        if (_style == null)
        {
            _style = new GUIStyle(GUI.skin.label)
            {
                fontSize = 16,
                normal = { textColor = new Color(0.85f, 0.9f, 1f, 0.95f) }
            };
            _title = new GUIStyle(GUI.skin.label)
            {
                fontSize = 20,
                fontStyle = FontStyle.Bold,
                normal = { textColor = Color.white }
            };
        }

        GUI.Label(new Rect(18, 14, 640, 28), "星球视角 · 戴森球式缩放倾斜", _title);
        GUI.Label(new Rect(18, 46, 900, 24), "滚轮：拉近/拉远（俯仰联动）  右键：远景世界拖拽 / 近景绕轴旋转  中键：绕地心翻滚  Esc：返回", _style);
        if (rig != null)
        {
            string mode = rig.CurrentDragMode == PlanetDragMode.Globe ? "世界拖拽" : "绕轴旋转";
            string s = string.Format("zoom t={0:0.00}  alt≈{1:0}m  pitch≈{2:0}°  模式={3}",
                rig.ZoomT,
                rig.ZoomProfile != null ? rig.ZoomProfile.LogAltitude(rig.ZoomT) : 0f,
                rig.ZoomProfile != null ? rig.ZoomProfile.DefaultPitch(rig.ZoomT) + rig.pitchUserDeg : 0f,
                mode);
            GUI.Label(new Rect(18, 72, 820, 24), s, _style);
        }
    }
}
