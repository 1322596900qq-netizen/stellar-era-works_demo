using UnityEngine;

/// <summary>
/// 伪太阳管理器（Manager 层，v4.1）。
/// 职责：按年相×View 写平行光方向；从 CelestialLightingConfig 读色温/晨昏/阴影预算并推 Shader 全局量；绘制角径太阳球。
/// 不做：不改 Body/游戏时、不处理输入、不持有晨昏魔法数（一律在 Config / Common）。
/// 依赖：CelestialLightingConfig、GameTimeManager、PlanetCameraManager、GrassManager、AtmosphereManager、CelestialScaleConstants。
/// 线程：仅主线程；executionOrder=250 保证覆盖其它脚本写的 _SunDir。
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(250)]
public class PseudoSunLightManager : MonoBehaviour
{
    /// <summary>可调光照配置；为空时 Awake 用 CreateRuntimeDefaults 兜底。</summary>
    public CelestialLightingConfig lightingConfig;

    /// <summary>场景平行光；为空时自动找或创建。</summary>
    public Light directionalSun;

    /// <summary>游戏时间；为空时 Find。</summary>
    public GameTimeManager gameTime;

    /// <summary>相机/View；为空时 Find。</summary>
    public PlanetCameraManager cameraManager;

    /// <summary>草地；可空。</summary>
    public GrassManager grass;

    /// <summary>大气；可空。</summary>
    public AtmosphereManager atmosphere;

    /// <summary>当前世界空间「指向太阳」单位向量；由 Apply 写入。</summary>
    public Vector3 SunDirection { get; private set; } = Vector3.forward;

    /// <summary>调试：主平行光（伪太阳 Directional）是否启用；由 PlanetLightDebugOverlay 切换。</summary>
    public static bool DebugMainDirectionalOn = true;

    /// <summary>调试：RenderSettings / 草地环境光是否写入；由 PlanetLightDebugOverlay 切换。</summary>
    public static bool DebugAmbientOn = true;

    Transform _sunDisk;
    Material _sunMat;
    bool _shadowBudgetApplied;

    /// <summary>条纹诊断：false 时不再强制 Soft 阴影（Quality + 平行光均关）。</summary>
    [System.NonSerialized] public bool debugShadowsEnabled = true;
    /// <summary>条纹诊断：&gt;0 时强制 cascade 数（1 或 2）；≤0 用 Config。</summary>
    [System.NonSerialized] public int debugCascadeOverride;

    static readonly int SunDirId = Shader.PropertyToID("_SunDir");
    static readonly int SunColorId = Shader.PropertyToID("_SunColor");
    static readonly int AmbientId = Shader.PropertyToID("_Ambient");

    void Awake()
    {
        if (lightingConfig == null)
            lightingConfig = CelestialLightingConfig.CreateRuntimeDefaults();
        ResolveRefs();
        EnsureLight();
        ApplyShadowBudget();
        ForceApply();
    }

    void LateUpdate()
    {
        ResolveRefs();
        // 每帧重算：贴地短距 / 高空长距随高度变，且诊断开关可随时改
        ApplyShadowBudget();
        ForceApply();
        CelestialLightingConfig cfg = Cfg();
        if (cfg.drawSunDisk) UpdateSunDisk();
        else if (_sunDisk != null) _sunDisk.gameObject.SetActive(false);
    }

    /// <summary>补齐引用（场景入口理想情况应注入；此处兜底 Find）。</summary>
    void ResolveRefs()
    {
        if (lightingConfig == null)
            lightingConfig = CelestialLightingConfig.CreateRuntimeDefaults();
        if (gameTime == null) gameTime = FindObjectOfType<GameTimeManager>();
        if (cameraManager == null) cameraManager = FindObjectOfType<PlanetCameraManager>();
        if (grass == null) grass = FindObjectOfType<GrassManager>();
        if (atmosphere == null) atmosphere = FindObjectOfType<AtmosphereManager>();
    }

    CelestialLightingConfig Cfg()
    {
        if (lightingConfig == null)
            lightingConfig = CelestialLightingConfig.CreateRuntimeDefaults();
        return lightingConfig;
    }

    /// <summary>
    /// 按 Config 应用阴影质量预算（Soft + 级联 + 有限 shadowDistance）。
    /// 条纹诊断关掉阴影时写 Disable，避免 LateUpdate/ForceApply 又把 Soft 拉回来。
    /// </summary>
    /// <returns>void；改 QualitySettings 与灯光阴影开关。</returns>
    public void ApplyShadowBudget()
    {
        CelestialLightingConfig c = Cfg();
        if (!debugShadowsEnabled)
        {
            QualitySettings.shadows = ShadowQuality.Disable;
            if (directionalSun != null) directionalSun.shadows = LightShadows.None;
            _shadowBudgetApplied = true;
            return;
        }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowResolution = (ShadowResolution)(int)c.shadowMapQuality;
        int cascades = debugCascadeOverride > 0 ? debugCascadeOverride : (int)c.shadowCascades;
        QualitySettings.shadowCascades = Mathf.Clamp(cascades, 1, 4);

        // 贴地：缩短 shadowDistance → 同样分辨率下 texel 更密，Soft 不再画成「世界栅格」。
        float alt = EstimateCameraAltitude();
        float t = Mathf.SmoothStep(c.shadowDistAltFullMeters, c.shadowDistAltNoneMeters, alt);
        float dist = Mathf.Lerp(c.shadowDistanceNearMeters, c.shadowDistanceMeters, t);
        QualitySettings.shadowDistance = Mathf.Clamp(
            dist, c.shadowDistanceMinMeters, c.shadowDistanceMaxMeters);
        QualitySettings.shadowProjection = ShadowProjection.StableFit;
        _shadowBudgetApplied = true;
    }

    /// <summary>相机离地高度（米）；无相机时回退大高度（用远距阴影预算）。</summary>
    float EstimateCameraAltitude()
    {
        Camera cam = cameraManager != null && cameraManager.targetCamera != null
            ? cameraManager.targetCamera : Camera.main;
        if (cam == null || cameraManager == null) return 1000f;
        float radius = Mathf.Max(1f, cameraManager.PlanetRadius);
        return Vector3.Distance(cam.transform.position, cameraManager.PlanetCenter) - radius;
    }

    /// <summary>条纹诊断改阴影/级联后立刻重写预算（并允许再次被 LateUpdate 兜底）。</summary>
    public void RefreshShadowBudgetNow()
    {
        _shadowBudgetApplied = false;
        ApplyShadowBudget();
        ForceApply();
    }

    /// <summary>按当前年相与 View 立刻写入灯光/全局。</summary>
    public void ForceApply()
    {
        float year = gameTime != null ? gameTime.YearPhase01 : 0f;
        Vector3 ecliptic = EarthOrbitCore.SunDirectionEcliptic(year);
        Quaternion view = cameraManager != null ? cameraManager.SolarSystemViewRotation : Quaternion.identity;
        Apply(view * ecliptic);
    }

    /// <summary>
    /// 写入太阳方向、白昼平行光、贴地环境、Shader 晨昏全局量。
    /// </summary>
    /// <param name="sunDirWorld">世界空间指向太阳；零向量时回退 forward。</param>
    public void Apply(Vector3 sunDirWorld)
    {
        if (sunDirWorld.sqrMagnitude < 1e-8f) sunDirWorld = Vector3.forward;
        sunDirWorld.Normalize();
        SunDirection = sunDirWorld;

        CelestialLightingConfig c = Cfg();
        c.PushShaderGlobals();

        // 平行光始终白昼色温；晨昏橙只在 Shader 按 N·L 做
        Color sunCol = c.sunColorDay;
        Color ambCol = c.ambientDay;
        float inten = c.sunIntensity;

        float elev = EstimateSunElevation(sunDirWorld);
        float nearGround = 0f;
        Camera cam = cameraManager != null && cameraManager.targetCamera != null
            ? cameraManager.targetCamera : Camera.main;
        if (cam != null && cameraManager != null)
        {
            float alt = Vector3.Distance(cam.transform.position, cameraManager.PlanetCenter)
                        - Mathf.Max(1f, cameraManager.PlanetRadius);
            nearGround = 1f - Mathf.SmoothStep(c.nearGroundAltFullMeters, c.nearGroundAltNoneMeters, alt);
        }
        float groundDusk = (1f - Mathf.SmoothStep(c.sunElevDuskFull, c.sunElevDuskNone, elev)) * nearGround;
        ambCol = Color.Lerp(c.ambientDay, c.ambientDusk, groundDusk * c.groundDuskAmbientBlend);

        EnsureLight();
        if (directionalSun != null)
        {
            directionalSun.transform.rotation = Quaternion.LookRotation(-sunDirWorld, Vector3.up);
            directionalSun.color = sunCol;
            directionalSun.type = LightType.Directional;
            directionalSun.shadows = debugShadowsEnabled ? LightShadows.Soft : LightShadows.None;
            directionalSun.shadowStrength = c.shadowStrength;
            directionalSun.shadowBias = c.shadowBias;
            directionalSun.shadowNormalBias = c.shadowNormalBias;
            // 调试开关：关主光时 enabled=false，避免 LateUpdate 每帧又把强度写回去仍发光
            directionalSun.enabled = DebugMainDirectionalOn;
            directionalSun.intensity = DebugMainDirectionalOn ? inten : 0f;
            if (DebugMainDirectionalOn)
                RenderSettings.sun = directionalSun;
        }

        Shader.SetGlobalVector(SunDirId, new Vector4(sunDirWorld.x, sunDirWorld.y, sunDirWorld.z, 0f));
        Shader.SetGlobalColor(SunColorId, sunCol);

        Color ambWrite = DebugAmbientOn ? ambCol : Color.black;
        Shader.SetGlobalColor(AmbientId, ambWrite);

        if (grass != null)
        {
            grass.sunDirection = sunDirWorld;
            grass.sunColor = DebugMainDirectionalOn ? sunCol : Color.black;
            grass.ambientColor = ambWrite;
        }

        if (c.applyAmbient)
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = ambWrite;
            RenderSettings.ambientIntensity = DebugAmbientOn ? 1f : 0f;
        }

        if (atmosphere != null)
        {
            atmosphere.sunsetColor = Color.Lerp(c.skySunsetBase, c.sunColorDusk, groundDusk * c.groundDuskSkyBlend);
            atmosphere.UpdateView(cam, directionalSun);
        }
    }

    /// <summary>估当地太阳高度：相机径向 · 太阳（仅贴地 ambient，不染平行光）。</summary>
    float EstimateSunElevation(Vector3 sunDir)
    {
        Vector3 up = Vector3.up;
        if (cameraManager != null)
        {
            Camera cam = cameraManager.targetCamera != null ? cameraManager.targetCamera : Camera.main;
            if (cam != null)
            {
                Vector3 fromCenter = cam.transform.position - cameraManager.PlanetCenter;
                if (fromCenter.sqrMagnitude > 1e-4f) up = fromCenter.normalized;
            }
        }
        return Vector3.Dot(sunDir.normalized, up);
    }

    void UpdateSunDisk()
    {
        Camera cam = cameraManager != null ? cameraManager.targetCamera : Camera.main;
        if (cam == null) return;
        CelestialLightingConfig c = Cfg();
        EnsureSunDisk();

        Vector3 center = cameraManager != null ? cameraManager.PlanetCenter : Vector3.zero;
        float place = Mathf.Min(cam.farClipPlane * c.sunDiskFarClipFrac, c.sunDiskPlaceMaxMeters);
        Vector3 sunPos = center + SunDirection * place;
        float distCam = Mathf.Max(1f, Vector3.Distance(cam.transform.position, sunPos));
        float ang = (float)CelestialScaleConstants.SunAngularDiameterRadians;
        float diameter = 2f * distCam * Mathf.Tan(ang * 0.5f);

        _sunDisk.position = sunPos;
        _sunDisk.rotation = Quaternion.identity;
        _sunDisk.localScale = Vector3.one * diameter;
        if (_sunMat != null) _sunMat.color = c.sunDiskColor;
        _sunDisk.gameObject.SetActive(true);
    }

    void EnsureSunDisk()
    {
        if (_sunDisk != null) return;
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = "PseudoSun_Sphere";
        Object.Destroy(go.GetComponent<Collider>());
        _sunDisk = go.transform;
        var r = go.GetComponent<MeshRenderer>();
        var sh = Shader.Find("Unlit/Color");
        if (sh == null) sh = Shader.Find("Sprites/Default");
        _sunMat = new Material(sh != null ? sh : Shader.Find("Standard"));
        _sunMat.color = Cfg().sunDiskColor;
        r.sharedMaterial = _sunMat;
        r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        r.receiveShadows = false;
    }

    void EnsureLight()
    {
        if (directionalSun != null)
        {
            directionalSun.shadows = LightShadows.Soft;
            return;
        }
        if (RenderSettings.sun != null && RenderSettings.sun.type == LightType.Directional)
        {
            directionalSun = RenderSettings.sun;
            directionalSun.shadows = LightShadows.Soft;
            return;
        }
        // 场景里有两盏平行光：Sun（主光，0.85，有阴影）与 Fill（补光，0.32，无阴影）。
        // FindObjectsOfType 的返回顺序不保证，旧逻辑可能把 Fill 当成主太阳 → 主光强度被写到
        // 补光上，原 Sun 仍按自己的方向发 0.85，形成「双太阳叠加」，画面整体发白。
        // 这里显式优先：名字 Sun > 有阴影的方向光 > 强度最大的方向光。
        Light best = null;
        foreach (var l in FindObjectsOfType<Light>())
        {
            if (l == null || l.type != LightType.Directional) continue;
            if (l.gameObject.name == "Sun") { best = l; break; }
            if (best == null) best = l;
            else if (l.shadows != LightShadows.None && best.shadows == LightShadows.None) best = l;
            else if (l.intensity > best.intensity) best = l;
        }
        if (best != null)
        {
            directionalSun = best;
            directionalSun.shadows = LightShadows.Soft;
            return;
        }        var go = new GameObject("PseudoSun_Directional");
        directionalSun = go.AddComponent<Light>();
        directionalSun.type = LightType.Directional;
        directionalSun.shadows = LightShadows.Soft;
    }
}
