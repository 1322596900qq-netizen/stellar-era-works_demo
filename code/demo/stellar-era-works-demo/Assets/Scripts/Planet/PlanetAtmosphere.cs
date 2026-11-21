using UnityEngine;

/// <summary>
/// 大气层表现组件：与星球本体解耦，按需挂载。
/// - 太空视角：一层略大的壳，菲涅尔边缘辉光（大气轮廓）
/// - 地面视角：跟随相机的天空穹顶，天顶深蓝 → 地平线浅青，随高度上升淡出为黑色太空
/// 没有大气的星球（月球等）不挂这个组件即可。
/// </summary>
[DisallowMultipleComponent]
public class PlanetAtmosphere : MonoBehaviour
{
    [Header("太空视角（轮廓辉光）")]
    // v3.0：对齐戴森球——贴边亮青色窄芯 + 向外铺开的饱和蓝宽尾。
    // glowWidth = 大气厚度 / 行星半径，星球半径变大时大气自动同比例变厚。
    public Color dayColor = new Color(0.10f, 0.42f, 1.0f);
    public Color rimColor = new Color(0.60f, 0.86f, 1.0f);
    public Color nightColor = new Color(0.03f, 0.10f, 0.34f);
    public Color sunsetColor = new Color(1.0f, 0.70f, 0.42f);
    public float shellIntensity = 1.18f;
    [Tooltip("大气厚度 / 行星半径（0.38 = 大气向外延伸到 0.38R）")]
    [Range(0.05f, 1.5f)] public float glowWidth = 0.38f;
    [Range(0.5f, 6f)] public float glowPower = 1.55f;

    [Header("地面视角（天空穹顶）")]
    public Color zenithColor = new Color(0.13f, 0.40f, 0.88f);
    public Color horizonColor = new Color(0.68f, 0.87f, 1.0f);
    public Color hazeColor = new Color(0.80f, 0.90f, 0.97f);
    public Color sunGlowColor = new Color(1.0f, 0.94f, 0.78f);
    [Tooltip("天空完全消失的高度（米），超过即纯黑太空")]
    public float skyHeight = 600f;
    [Range(0.3f, 3f)] public float skyExponent = 0.7f;
    [Range(0f, 3f)] public float sunHalo = 0.55f;

    [Header("引用")]
    public CelestialBody body;
    public Camera targetCamera;

    Transform _shell;
    Transform _sky;
    Material _shellMat;
    Material _skyMat;

    void Awake()
    {
        if (body == null) body = GetComponent<CelestialBody>();
    }

    /// <summary>构建壳层与穹顶（幂等，可在编辑器非运行态调用）。</summary>
    public void Build()
    {
        if (body == null) body = GetComponent<CelestialBody>();
        if (body == null || body.radius <= 0f) return;

        float R = body.radius;

        // 清理 v2.1 第一版遗留的球形壳层，并复用已存在的子物体
        var legacy = transform.Find("AtmosphereShell");
        if (legacy != null)
        {
            if (Application.isPlaying) Destroy(legacy.gameObject);
            else DestroyImmediate(legacy.gameObject);
        }
        if (_shell == null) _shell = transform.Find("AtmosphereGlow");
        if (_sky == null) _sky = transform.Find("SkyDome");

        if (_shell == null)
        {
            _shell = MakePrimitive("AtmosphereGlow", PrimitiveType.Quad);
            var mr = _shell.GetComponent<MeshRenderer>();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            _shellMat = new Material(Shader.Find("LittlePlanet/AtmosphereShell"));
            mr.sharedMaterial = _shellMat;
        }
        else if (_shellMat == null)
        {
            _shellMat = new Material(Shader.Find("LittlePlanet/AtmosphereShell"));
            _shell.GetComponent<MeshRenderer>().sharedMaterial = _shellMat;
        }

        if (_sky == null)
        {
            _sky = MakePrimitive("SkyDome", PrimitiveType.Sphere);
            var mr = _sky.GetComponent<MeshRenderer>();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            _skyMat = new Material(Shader.Find("LittlePlanet/SkyDome"));
            mr.sharedMaterial = _skyMat;
        }
        else if (_skyMat == null)
        {
            _skyMat = new Material(Shader.Find("LittlePlanet/SkyDome"));
            _sky.GetComponent<MeshRenderer>().sharedMaterial = _skyMat;
        }
        _sky.localScale = Vector3.one * (R * 1.8f);

        ApplyTuning();
    }

    void ApplyTuning()
    {
        if (_shellMat != null)
        {
            _shellMat.SetColor("_DayColor", dayColor);
            _shellMat.SetColor("_RimColor", rimColor);
            _shellMat.SetColor("_NightColor", nightColor);
            _shellMat.SetColor("_SunsetColor", sunsetColor);
            _shellMat.SetFloat("_Intensity", shellIntensity);
            _shellMat.SetFloat("_Width", glowWidth);
            _shellMat.SetFloat("_Power", glowPower);
        }
        if (_skyMat != null)
        {
            _skyMat.SetColor("_ZenithColor", zenithColor);
            _skyMat.SetColor("_HorizonColor", horizonColor);
            _skyMat.SetColor("_HazeColor", hazeColor);
            _skyMat.SetColor("_SunColor", sunGlowColor);
            _skyMat.SetFloat("_Exponent", skyExponent);
            _skyMat.SetFloat("_SunHalo", sunHalo);
        }
    }

    /// <summary>按当前相机更新天空（位置、太阳方向、按高度淡出）。</summary>
    public void UpdateView(Camera cam, Light sun)
    {
        if (cam == null) cam = targetCamera != null ? targetCamera : Camera.main;
        if (cam == null) return;
        if (_sky == null || _skyMat == null) Build();
        if (_sky == null || _skyMat == null) return;

        Vector3 center = transform.position;
        Vector3 camPos = cam.transform.position;
        Vector3 up = (camPos - center).sqrMagnitude > 1e-6f ? (camPos - center).normalized : Vector3.up;
        float distance = Vector3.Distance(camPos, center);
        float altitude = distance - body.radius;
        float fade = Mathf.Clamp01(1f - altitude / Mathf.Max(1f, skyHeight));

        Vector3 sunDir = sun != null ? -sun.transform.forward : up;

        // ---- 太空辉光：面向相机的公告板，从行星边缘向外平滑衰减 ----
        if (_shell != null)
        {
            var mr = _shell.GetComponent<MeshRenderer>();
            bool outside = distance > body.radius * 1.6f;
            if (mr != null) mr.enabled = outside;
            if (outside)
            {
                float theta = Mathf.Asin(Mathf.Clamp(body.radius / distance, 0f, 1f));
                float half = distance * Mathf.Tan(theta * (1f + glowWidth));
                half = Mathf.Max(half, body.radius * 1.01f);
                _shell.position = center;
                _shell.rotation = Quaternion.LookRotation(camPos - center);
                _shell.localScale = new Vector3(half * 2f, half * 2f, 1f);

                if (_shellMat != null)
                {
                    _shellMat.SetVector("_PlanetCenter", center);
                    _shellMat.SetFloat("_PlanetRadius", body.radius);
                    _shellMat.SetVector("_SunDir", sunDir);
                    _shellMat.SetColor("_DayColor", dayColor);
                    _shellMat.SetColor("_RimColor", rimColor);
                    _shellMat.SetColor("_NightColor", nightColor);
                    _shellMat.SetColor("_SunsetColor", sunsetColor);
                    _shellMat.SetFloat("_Intensity", shellIntensity);
                    _shellMat.SetFloat("_Width", glowWidth);
                    _shellMat.SetFloat("_Power", glowPower);
                }
            }
        }

        // 穹顶始终包住相机
        _sky.position = camPos;
        _sky.rotation = Quaternion.identity;

        _skyMat.SetVector("_UpDir", up);
        _skyMat.SetVector("_SunDir", sunDir);
        _skyMat.SetFloat("_Fade", fade);
    }

    void LateUpdate()
    {
        if (targetCamera == null) targetCamera = Camera.main;
        if (targetCamera == null) return;
        UpdateView(targetCamera, RenderSettings.sun);
    }

    Transform MakePrimitive(string name, PrimitiveType type)
    {
        var go = GameObject.CreatePrimitive(type);
        go.name = name;
        go.transform.SetParent(transform, false);
        go.transform.localPosition = Vector3.zero;
        go.transform.localRotation = Quaternion.identity;
        go.transform.localScale = Vector3.one;
        var col = go.GetComponent<Collider>();
        if (col != null)
        {
            if (Application.isPlaying) Destroy(col);
            else DestroyImmediate(col);
        }
        return go.transform;
    }
}
