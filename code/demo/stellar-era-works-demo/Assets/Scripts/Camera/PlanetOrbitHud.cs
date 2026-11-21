using UnityEngine;

/// <summary>
/// 轨道相机 Demo 操作提示。
/// </summary>
public class PlanetOrbitHud : MonoBehaviour
{
    public PlanetCameraRig rig;
    GUIStyle _style;
    GUIStyle _title;

    void Awake()
    {
        if (rig == null) rig = FindObjectOfType<PlanetCameraRig>();
    }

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
        GUI.Label(new Rect(18, 46, 900, 24), "滚轮：拉近/拉远（俯仰联动）  右键：远景世界拖拽 / 近景绕轴旋转  中键：绕星球轴自转  Esc：返回", _style);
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
