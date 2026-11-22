using UnityEngine;

/// <summary>
/// 伪太阳：sunWorld = View × 黄道系太阳方向。拖拽改 View；自转改 Body（地球），不改游戏时。
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(250)]
public class PseudoSunLightManager : MonoBehaviour
{
    public Light directionalSun;
    public GameTimeManager gameTime;
    public PlanetCameraManager cameraManager;
    public GrassManager grass;
    public AtmosphereManager atmosphere;

    public Color sunColor = new Color(1f, 0.95f, 0.84f, 1f);
    public Color ambientColor = new Color(0.05f, 0.055f, 0.08f, 1f);
    public bool applyAmbient = true;
    public float sunIntensity = 1.25f;
    public bool drawSunDisk = true;

    public Vector3 SunDirection { get; private set; } = Vector3.forward;

    Transform _sunDisk;
    Material _sunMat;

    static readonly int SunDirId = Shader.PropertyToID("_SunDir");
    static readonly int SunColorId = Shader.PropertyToID("_SunColor");
    static readonly int AmbientId = Shader.PropertyToID("_Ambient");

    void Awake()
    {
        ResolveRefs();
        EnsureLight();
        ForceApply();
    }

    void LateUpdate()
    {
        ResolveRefs();
        ForceApply();
        if (drawSunDisk) UpdateSunDisk();
        else if (_sunDisk != null) _sunDisk.gameObject.SetActive(false);
    }

    void ResolveRefs()
    {
        if (gameTime == null) gameTime = FindObjectOfType<GameTimeManager>();
        if (cameraManager == null) cameraManager = FindObjectOfType<PlanetCameraManager>();
        if (grass == null) grass = FindObjectOfType<GrassManager>();
        if (atmosphere == null) atmosphere = FindObjectOfType<AtmosphereManager>();
    }

    /// <summary>按当前年相与 View 立刻写入灯光/全局（拖拽当帧可调用）。</summary>
    public void ForceApply()
    {
        float year = gameTime != null ? gameTime.YearPhase01 : 0f;
        Vector3 ecliptic = EarthOrbitCore.SunDirectionEcliptic(year);
        Quaternion view = cameraManager != null ? cameraManager.SolarSystemViewRotation : Quaternion.identity;
        Apply(view * ecliptic);
    }

    public void Apply(Vector3 sunDirWorld)
    {
        if (sunDirWorld.sqrMagnitude < 1e-8f) sunDirWorld = Vector3.forward;
        sunDirWorld.Normalize();
        SunDirection = sunDirWorld;

        EnsureLight();
        if (directionalSun != null)
        {
            directionalSun.transform.rotation = Quaternion.LookRotation(-sunDirWorld, Vector3.up);
            directionalSun.color = sunColor;
            directionalSun.intensity = sunIntensity;
            directionalSun.type = LightType.Directional;
            // 软阴影：掠射角下地形/树影自然拉长（见探索可行性）
            directionalSun.shadows = LightShadows.Soft;
            directionalSun.shadowStrength = 0.85f;
            directionalSun.shadowBias = 0.05f;
            directionalSun.shadowNormalBias = 0.4f;
            RenderSettings.sun = directionalSun;
        }

        Shader.SetGlobalVector(SunDirId, new Vector4(sunDirWorld.x, sunDirWorld.y, sunDirWorld.z, 0f));
        Shader.SetGlobalColor(SunColorId, sunColor);
        Shader.SetGlobalColor(AmbientId, ambientColor);

        if (grass != null)
        {
            grass.sunDirection = sunDirWorld;
            grass.sunColor = sunColor;
            grass.ambientColor = ambientColor;
        }

        if (applyAmbient)
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = ambientColor;
            RenderSettings.ambientIntensity = 1f;
        }

        if (atmosphere != null)
            atmosphere.UpdateView(Camera.main, directionalSun);
    }

    void UpdateSunDisk()
    {
        Camera cam = cameraManager != null ? cameraManager.targetCamera : Camera.main;
        if (cam == null) return;
        EnsureSunDisk();

        Vector3 center = cameraManager != null ? cameraManager.PlanetCenter : Vector3.zero;
        float place = Mathf.Min(cam.farClipPlane * 0.92f, 90000f);
        Vector3 sunPos = center + SunDirection * place;
        float distCam = Mathf.Max(1f, Vector3.Distance(cam.transform.position, sunPos));
        // 角径与真实地日几何一致（缩放后太阳直径 ≈ 437 km，AU 同乘 k）
        float ang = (float)CelestialScaleConstants.SunAngularDiameterRadians;
        float diameter = 2f * distCam * Mathf.Tan(ang * 0.5f);

        _sunDisk.position = sunPos;
        _sunDisk.rotation = Quaternion.identity;
        _sunDisk.localScale = Vector3.one * diameter;
        _sunDisk.gameObject.SetActive(true);
    }

    void EnsureSunDisk()
    {
        if (_sunDisk != null) return;
        // 球体太阳（非方块 Quad）；极亮 Unlit
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = "PseudoSun_Sphere";
        Object.Destroy(go.GetComponent<Collider>());
        _sunDisk = go.transform;
        var r = go.GetComponent<MeshRenderer>();
        var sh = Shader.Find("Unlit/Color");
        if (sh == null) sh = Shader.Find("Sprites/Default");
        _sunMat = new Material(sh != null ? sh : Shader.Find("Standard"));
        // 非常亮的暖白（无 HDR Bloom 时仍压过地表）
        _sunMat.color = new Color(1.5f, 1.35f, 0.95f, 1f);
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
        foreach (var l in FindObjectsOfType<Light>())
        {
            if (l != null && l.type == LightType.Directional)
            {
                directionalSun = l;
                directionalSun.shadows = LightShadows.Soft;
                return;
            }
        }
        var go = new GameObject("PseudoSun_Directional");
        directionalSun = go.AddComponent<Light>();
        directionalSun.type = LightType.Directional;
        directionalSun.shadows = LightShadows.Soft;
    }
}
