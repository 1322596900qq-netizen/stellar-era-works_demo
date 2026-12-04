using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo4 光源调试（UI 层）：主平行光 / Fill / 环境光。
/// 地表夜暗已改由平行光渲染，不再提供「半球Shade」改色开关。
/// </summary>
[DefaultExecutionOrder(300)]
public class PlanetLightDebugOverlay : MonoBehaviour
{
    const float Margin = 20f;
    const float BtnW = 118f;
    const float BtnH = 36f;
    const float Gap = 8f;

    static PlanetLightDebugOverlay _instance;
    public static bool PointerOverUi { get; private set; }

    public static bool MainDirectionalOn { get; private set; } = true;
    public static bool FillLightOn { get; private set; } = true;
    public static bool AmbientOn { get; private set; } = true;

    PlanetCameraManager _rig;
    PlanetManager _planet;
    PseudoSunLightManager _sun;
    Light _fillLight;
    Light _sceneSunLight;
    Rect _hitRect;
    GUIStyle _btnOn, _btnOff, _titleStyle, _hudStyle;
    float _centerNdl;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("PlanetLightDebugOverlay");
        DontDestroyOnLoad(go);
        _instance = go.AddComponent<PlanetLightDebugOverlay>();
        SceneManager.sceneLoaded += (s, m) => _instance.OnSceneLoaded();
    }

    void OnSceneLoaded()
    {
        _rig = null;
        _planet = null;
        _sun = null;
        _fillLight = null;
        _sceneSunLight = null;
        PointerOverUi = false;
        PushToManagers();
    }

    void Update()
    {
        if (_rig == null) _rig = FindObjectOfType<PlanetCameraManager>();
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_sun == null) _sun = FindObjectOfType<PseudoSunLightManager>();
        if (_rig == null || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        ResolveLights();
        ApplyFillAndSceneSun();
        PushToManagers();
        SampleCenterNdl();
    }

    void ResolveLights()
    {
        if (_fillLight != null && _sceneSunLight != null) return;
        var lights = FindObjectsOfType<Light>();
        for (int i = 0; i < lights.Length; i++)
        {
            var L = lights[i];
            if (L == null || L.type != LightType.Directional) continue;
            string n = L.gameObject.name;
            if (_fillLight == null && n == "Fill") _fillLight = L;
            if (_sceneSunLight == null && n == "Sun") _sceneSunLight = L;
        }
    }

    void ApplyFillAndSceneSun()
    {
        if (_fillLight != null)
            _fillLight.enabled = FillLightOn;

        if (_sceneSunLight != null)
        {
            bool sameAsPseudo = _sun != null && _sun.directionalSun == _sceneSunLight;
            if (!sameAsPseudo)
                _sceneSunLight.enabled = MainDirectionalOn;
        }
    }

    static void PushToManagers()
    {
        PseudoSunLightManager.DebugMainDirectionalOn = MainDirectionalOn;
        PseudoSunLightManager.DebugAmbientOn = AmbientOn;
    }

    void SampleCenterNdl()
    {
        Camera cam = _rig != null && _rig.targetCamera != null ? _rig.targetCamera : Camera.main;
        if (cam == null || _planet == null) return;

        Vector3 center = _rig != null ? _rig.PlanetCenter : _planet.transform.position;
        float R = _rig != null ? _rig.PlanetRadius : _planet.radius;
        Ray ray = cam.ViewportPointToRay(new Vector3(0.5f, 0.5f, 0f));
        Vector3 oc = ray.origin - center;
        float b = Vector3.Dot(oc, ray.direction);
        float c = oc.sqrMagnitude - R * R;
        float disc = b * b - c;
        if (disc < 0f) { _centerNdl = -2f; return; }
        float t = -b - Mathf.Sqrt(disc);
        if (t < 0f) t = -b + Mathf.Sqrt(disc);
        Vector3 n = (ray.origin + ray.direction * t - center).normalized;
        Vector3 sun = _sun != null ? _sun.SunDirection : Vector3.forward;
        if (sun.sqrMagnitude < 1e-8f) sun = Vector3.forward;
        _centerNdl = Vector3.Dot(n, sun.normalized);
    }

    void OnGUI()
    {
        if (_rig == null || PlanetCameraInputController.SettingsOpen || (_planet != null && !_planet.IsBuilt))
        {
            PointerOverUi = false;
            return;
        }
        EnsureStyles();

        float totalW = BtnW * 3f + Gap * 2f;
        float x0 = Screen.width - Margin - totalW;
        float y0 = Screen.height - Margin - BtnH - 40f;
        _hitRect = new Rect(x0 - 4f, y0 - 22f, totalW + 8f, BtnH + 48f);

        GUI.Label(new Rect(x0, y0 - 20f, totalW, 18f), "光源调试", _titleStyle);

        float x = x0;
        if (ToggleBtn(new Rect(x, y0, BtnW, BtnH), "主平行光", MainDirectionalOn))
        {
            MainDirectionalOn = !MainDirectionalOn;
            PushToManagers();
            ApplyFillAndSceneSun();
            if (_sun != null) _sun.ForceApply();
        }
        x += BtnW + Gap;
        if (ToggleBtn(new Rect(x, y0, BtnW, BtnH), "Fill补光", FillLightOn))
        {
            FillLightOn = !FillLightOn;
            ApplyFillAndSceneSun();
        }
        x += BtnW + Gap;
        if (ToggleBtn(new Rect(x, y0, BtnW, BtnH), "环境光", AmbientOn))
        {
            AmbientOn = !AmbientOn;
            PushToManagers();
            if (_sun != null) _sun.ForceApply();
        }

        string hud = _centerNdl < -1.5f
            ? "镜头未打到星球"
            : string.Format("对地点 N·L={0:F2}（仅参考；地表色不再按此改写）", _centerNdl);
        GUI.Label(new Rect(x0, y0 + BtnH + 4f, totalW, 18f), hud, _hudStyle);

        PointerOverUi = _hitRect.Contains(Event.current.mousePosition);
    }

    bool ToggleBtn(Rect r, string label, bool on)
    {
        return GUI.Button(r, on ? (label + " ●") : (label + " ○"), on ? _btnOn : _btnOff);
    }

    void EnsureStyles()
    {
        if (_btnOn != null) return;
        _btnOn = Mk(new Color(0.18f, 0.42f, 0.28f), Color.white);
        _btnOff = Mk(new Color(0.12f, 0.13f, 0.16f), new Color(0.75f, 0.78f, 0.82f));
        _titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 12, alignment = TextAnchor.MiddleRight };
        _titleStyle.normal.textColor = new Color(0.7f, 0.74f, 0.8f);
        _hudStyle = new GUIStyle(GUI.skin.label) { fontSize = 12, alignment = TextAnchor.MiddleRight };
        _hudStyle.normal.textColor = new Color(0.95f, 0.85f, 0.45f);
    }

    static GUIStyle Mk(Color bg, Color fg)
    {
        var tex = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        tex.SetPixel(0, 0, bg);
        tex.Apply();
        return new GUIStyle(GUI.skin.button)
        {
            fontSize = 13,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { background = tex, textColor = fg },
            hover = { background = tex, textColor = fg },
            active = { background = tex, textColor = fg },
        };
    }

    void OnDestroy()
    {
        if (_instance == this) _instance = null;
    }
}
