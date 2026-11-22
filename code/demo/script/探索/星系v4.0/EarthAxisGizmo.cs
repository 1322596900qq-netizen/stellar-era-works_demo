using UnityEngine;

/// <summary>
/// 地球自转轴可视化（Manager/调试可视化）：沿 planetRoot.up 画北极—南极线。
/// 昼夜图打开时显示；关闭时隐藏。
/// </summary>
[DisallowMultipleComponent]
public class EarthAxisGizmo : MonoBehaviour
{
    public Transform planetRoot;
    public float radius = 2000f;
    public Color northColor = new Color(1f, 0.25f, 0.2f, 1f);
    public Color southColor = new Color(0.3f, 0.55f, 1f, 1f);

    LineRenderer _line;
    bool _visible;

    void Awake()
    {
        if (planetRoot == null)
        {
            var rig = FindObjectOfType<PlanetCameraManager>();
            if (rig != null) planetRoot = rig.planetRoot;
        }
        var pm = FindObjectOfType<PlanetManager>();
        if (pm != null) radius = pm.radius;

        _line = gameObject.GetComponent<LineRenderer>();
        if (_line == null) _line = gameObject.AddComponent<LineRenderer>();
        _line.positionCount = 2;
        _line.widthMultiplier = Mathf.Max(8f, radius * 0.004f);
        _line.useWorldSpace = true;
        _line.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        _line.receiveShadows = false;
        var sh = Shader.Find("Sprites/Default");
        if (sh != null) _line.material = new Material(sh);
        _line.startColor = northColor;
        _line.endColor = southColor;
        SetVisible(false);
    }

    void LateUpdate()
    {
        if (!_visible || planetRoot == null) return;
        Vector3 c = planetRoot.position;
        Vector3 n = planetRoot.up;
        float len = radius * 1.25f;
        _line.SetPosition(0, c - n * len);
        _line.SetPosition(1, c + n * len);
    }

    public void SetVisible(bool on)
    {
        _visible = on;
        if (_line != null) _line.enabled = on;
    }
}
