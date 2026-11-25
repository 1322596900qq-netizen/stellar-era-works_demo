using UnityEngine;

/// <summary>
/// 大气层组件（Manager 层，MonoBehaviour）：唯一的一套连续模型，没有“太空 / 地面”两套表现，也没有任何高度上的开关。
/// 职责：维护一个跟随相机的背景穹顶，逐像素对行星与大气外球求交，沿视线按指数密度积分得到光学厚度，
/// 再按瑞利式分通道消光算出颜色：
/// - 从太空看：行星边缘向外连续衰减的蓝色辉光；
/// - 一路下降到地面：同一套公式自然变成头顶的蓝天、地平线的亮青色。
/// 不做：不生成行星地形 / 网格（由 PlanetManager 负责）、不拥有相机与太阳（只读取其 Transform）。
/// 依赖：同物体上的 CelestialBody 提供行星半径，Camera 提供视点，Light（太阳）提供光照方向；
/// 由场景入口 / 页面在构建星球后调用 Build 与 UpdateView。
/// 线程与生命周期：全部在主线程执行（Awake / LateUpdate 及 MeshRenderer、Material 访问都只能在主线程）；
/// Build 幂等，可在编辑器非运行态调用。
/// 没有大气的星球（月球等）不挂这个组件即可。
/// </summary>
[DisallowMultipleComponent]
public class AtmosphereManager : MonoBehaviour
{
    [Header("颜色（由光学厚度自动过渡）")]
    /// <summary>薄路径颜色（天顶 / 太空里远离行星边缘的深蓝），RGB 0~1；Inspector 写入，Build/UpdateView 上传到着色器。</summary>
    [Tooltip("薄路径：天顶 / 太空里远离行星边缘的深蓝")]
    public Color zenithColor = new Color(0.13f, 0.40f, 0.88f);
    /// <summary>厚路径颜色（地平线 / 贴着行星边缘的亮青），RGB 0~1；Inspector 写入，Build 时上传到着色器。</summary>
    [Tooltip("厚路径：地平线 / 贴着行星边缘的亮青")]
    public Color horizonColor = new Color(0.68f, 0.87f, 1.0f);
    /// <summary>夜面颜色，RGB 0~1；Inspector 写入，Build 时上传到着色器。</summary>
    public Color nightColor = new Color(0.03f, 0.10f, 0.34f);
    /// <summary>晨昏 / 日落颜色，RGB 0~1；Inspector 写入，Build 时上传到着色器。</summary>
    public Color sunsetColor = new Color(1.0f, 0.70f, 0.42f);

    [Header("厚度")]
    /// <summary>大气厚度与行星半径的比值，取值 0.01~0.5，默认 0.09；Inspector 写入，UpdateView 乘 radius 得到大气外球半径。</summary>
    [Tooltip("大气厚度 / 行星半径：亮芯约 0.03，外晕到 0.09 连续渐隐进太空")]
    [Range(0.01f, 0.5f)] public float glowWidth = 0.09f;
    /// <summary>密度标高占大气厚度的比例，取值 0.05~1，默认 0.20；越小大气越贴地、外晕越薄，Inspector 写入。</summary>
    [Tooltip("密度标高占大气厚度的比例，越小大气越贴着地面、外晕越薄")]
    [Range(0.05f, 1f)] public float densityScaleHeight = 0.20f;
    /// <summary>整体亮度倍率，取值 0~3，默认 1；Inspector 写入，Build/UpdateView 传给着色器。</summary>
    [Range(0f, 3f)] public float intensity = 1.0f;

    [Header("引用")]
    /// <summary>行星引用，用于读取半径；Inspector 可指定，为空时 Awake/Build 自动 GetComponent 补全。</summary>
    public CelestialBody body;
    /// <summary>目标相机，可为空；为空时 LateUpdate 回退到 Camera.main，Inspector 写入。</summary>
    public Camera targetCamera;

    /// <summary>跟随相机的天空穹顶 Transform；由 Build 创建 / 查找并写入，仅主线程访问。</summary>
    Transform _sky;
    /// <summary>天空穹顶的运行时材质（LittlePlanet/SkyDome）；由 Build 创建并写入，仅主线程访问。</summary>
    Material _skyMat;

    /// <summary>Unity 生命周期回调（主线程）：若未在 Inspector 指定则自动取同物体上的 CelestialBody。</summary>
    /// <returns>void；只缓存引用，不创建任何对象。</returns>
    void Awake()
    {
        if (body == null) body = GetComponent<CelestialBody>();
    }

    /// <summary>构建大气穹顶（幂等，可在编辑器非运行态调用）。</summary>
    /// <returns>void；会清理旧版球壳 / 公告板子物体，创建 SkyDome 与材质并上传调参，必须在主线程调用。</returns>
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

    /// <summary>把 Inspector 上的颜色与厚度参数上传到天空穹顶材质。</summary>
    /// <returns>void；只写 Material 属性，材质未创建时直接返回；必须在主线程调用。</returns>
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
    /// <param name="cam">当前观察相机，可为空；为空时回退到 targetCamera 或 Camera.main。</param>
    /// <param name="sun">太阳光源，可为空；为空时以「天顶方向」代替太阳方向。</param>
    /// <returns>void；会移动 SkyDome 并写入材质参数，未构建时先调用 Build；必须在主线程调用。</returns>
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

    /// <summary>
    /// 显示/隐藏大气穹顶（SkyDome）。隐藏星球时必须关掉，否则中心会出现黑色行星圆盘遮挡。
    /// </summary>
    public void SetVisible(bool visible)
    {
        if (_sky == null) _sky = transform.Find("SkyDome");
        if (_sky != null && _sky.gameObject.activeSelf != visible)
            _sky.gameObject.SetActive(visible);
    }

    /// <summary>当前大气穹顶是否可见。</summary>
    public bool IsVisible => _sky != null && _sky.gameObject.activeSelf;

    /// <summary>Unity 生命周期回调（主线程，每帧）：解析相机后跟随相机刷新穹顶位置与光照参数。</summary>
    /// <returns>void；无相机时直接返回，不产生副作用。</returns>
    void LateUpdate()
    {
        if (_sky != null && !_sky.gameObject.activeSelf) return;
        if (targetCamera == null) targetCamera = Camera.main;
        if (targetCamera == null) return;
        UpdateView(targetCamera, RenderSettings.sun);
    }

    /// <summary>删除指定名字的子物体（兼容运行态与编辑态）。</summary>
    /// <param name="childName">子物体名，不能为空；找不到时静默返回。</param>
    /// <returns>void；运行态走 Destroy、编辑态走 DestroyImmediate，必须在主线程调用。</returns>
    void RemoveChild(string childName)
    {
        var t = transform.Find(childName);
        if (t == null) return;
        if (Application.isPlaying) Destroy(t.gameObject);
        else DestroyImmediate(t.gameObject);
    }

    /// <summary>创建指定类型的 Unity 原型物体并作为子物体挂到本对象下，同时移除其碰撞体。</summary>
    /// <param name="name">新物体名，不能为空。</param>
    /// <param name="type">原型类型（如 Sphere），决定初始网格。</param>
    /// <returns>新建子物体的 Transform；会创建 GameObject 并销毁 Collider，必须在主线程调用。</returns>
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
