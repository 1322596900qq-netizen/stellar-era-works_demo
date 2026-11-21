using UnityEngine;

/// <summary>
/// 大气层：唯一的一套连续模型，没有“太空 / 地面”两套表现，也没有任何高度上的开关。
/// 一个跟随相机的背景穹顶，逐像素对行星与大气外球求交，沿视线按指数密度积分得到光学厚度，
/// 再按瑞利式分通道消光算出颜色：
/// - 从太空看：行星边缘向外连续衰减的蓝色辉光；
/// - 一路下降到地面：同一套公式自然变成头顶的蓝天、地平线的亮青色。
/// 没有大气的星球（月球等）不挂这个组件即可。
/// </summary>
[DisallowMultipleComponent]
public class PlanetAtmosphere : MonoBehaviour
{
    [Header("颜色（由光学厚度自动过渡）")]
    [Tooltip("薄路径：天顶 / 太空里远离行星边缘的深蓝")]
    public Color zenithColor = new Color(0.13f, 0.40f, 0.88f);
    [Tooltip("厚路径：地平线 / 贴着行星边缘的亮青")]
    public Color horizonColor = new Color(0.68f, 0.87f, 1.0f);
    public Color nightColor = new Color(0.03f, 0.10f, 0.34f);
    public Color sunsetColor = new Color(1.0f, 0.70f, 0.42f);

    [Header("厚度")]
    [Tooltip("大气厚度 / 行星半径：戴森球约 0.02 亮芯 ~ 0.06 外晕，地球约 0.016")]
    [Range(0.01f, 0.5f)] public float glowWidth = 0.06f;
    [Tooltip("密度标高占大气厚度的比例，越小大气越贴着地面、外晕越薄")]
    [Range(0.05f, 1f)] public float densityScaleHeight = 0.30f;
    [Range(0f, 3f)] public float intensity = 1.0f;

    [Header("引用")]
    public CelestialBody body;
    public Camera targetCamera;

    Transform _sky;
    Material _skyMat;

    void Awake()
    {
        if (body == null) body = GetComponent<CelestialBody>();
    }

    /// <summary>构建大气穹顶（幂等，可在编辑器非运行态调用）。</summary>
    public void Build()
    {
        if (body == null) body = GetComponent<CelestialBody>();
        if (body == null || body.radius <= 0f) return;

        float R = body.radius;

        // v3.0.1：球壳 / 公告板两套旧实现全部清掉，只保留唯一的连续大气穹顶
        RemoveChild("AtmosphereShell");
        RemoveChild("AtmosphereGlow");

        if (_sky == null) _sky = transform.Find("SkyDome");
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

        // Sphere 原型直径 1，缩放 3.6R → 半径 1.8R
        _sky.localScale = Vector3.one * (R * 3.6f);
        ApplyTuning();
    }

    void ApplyTuning()
    {
        if (_skyMat == null) return;
        _skyMat.SetColor("_SkyColor", zenithColor);
        _skyMat.SetColor("_ThickColor", horizonColor);
        _skyMat.SetColor("_NightColor", nightColor);
        _skyMat.SetColor("_SunsetColor", sunsetColor);
        _skyMat.SetFloat("_DensityScale", densityScaleHeight);
        _skyMat.SetFloat("_Intensity", intensity);
    }

    /// <summary>按当前相机更新大气（位置、行星参数、太阳方向）。</summary>
    public void UpdateView(Camera cam, Light sun)
    {
        if (body == null) body = GetComponent<CelestialBody>();
        if (cam == null) cam = targetCamera != null ? targetCamera : Camera.main;
        if (cam == null || body == null) return;
        if (_sky == null || _skyMat == null) Build();
        if (_sky == null || _skyMat == null) return;

        Vector3 center = transform.position;
        Vector3 camPos = cam.transform.position;
        Vector3 up = (camPos - center).sqrMagnitude > 1e-6f ? (camPos - center).normalized : Vector3.up;
        Vector3 sunDir = sun != null ? -sun.transform.forward : up;

        _sky.position = camPos;
        _sky.rotation = Quaternion.identity;

        _skyMat.SetVector("_PlanetCenter", center);
        _skyMat.SetFloat("_PlanetRadius", body.radius);
        _skyMat.SetFloat("_AtmosphereHeight", body.radius * glowWidth);
        _skyMat.SetFloat("_DensityScale", densityScaleHeight);
        _skyMat.SetFloat("_Intensity", intensity);
        _skyMat.SetVector("_SunDir", sunDir);
    }

    void LateUpdate()
    {
        if (targetCamera == null) targetCamera = Camera.main;
        if (targetCamera == null) return;
        UpdateView(targetCamera, RenderSettings.sun);
    }

    void RemoveChild(string childName)
    {
        var t = transform.Find(childName);
        if (t == null) return;
        if (Application.isPlaying) Destroy(t.gameObject);
        else DestroyImmediate(t.gameObject);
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
