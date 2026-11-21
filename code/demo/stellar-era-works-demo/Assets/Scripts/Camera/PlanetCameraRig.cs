using UnityEngine;

/// <summary>
/// 球面兴趣点 + 缩放系数 t 驱动高度/默认俯仰；当地 up 作为 LookAt 上方向。
/// 高度、俯仰、防穿地间隙由 PlanetZoomProfile 按星球半径推导；Focus 与穿地判定使用真实地表高程。
/// </summary>
[DisallowMultipleComponent]
public class PlanetCameraRig : MonoBehaviour
{
    public PlanetCameraConfig config;
    public Transform planetRoot;
    public Camera targetCamera;

    [Tooltip("星球数据源（可选）：用于按真实地表高程做 Focus 与防穿地判定")]
    public CelestialBody body;
    [Tooltip("随星球半径伸缩的缩放方案；RefreshRadius 后自动套用")]
    public PlanetZoomProfile zoomProfile = new PlanetZoomProfile();

    [Header("State")]
    [Range(0f, 1f)] public float zoomT = 0.62f;
    public float focusLonDeg = 25f;
    public float focusLatDeg = 12f;
    public float yawDeg;
    public float pitchUserDeg;

    float _zoomCurrent;
    float _zoomVel;
    float _lonCurrent;
    float _latCurrent;
    float _yawCurrent;
    float _pitchUserCurrent;
    float _lonVel, _latVel, _yawVel, _pitchVel;

    /// <summary>最近一次 ApplyPose 实际使用的倾角（度，相对地平向下为正），供输入层判定当前处于哪种拖拽模式。</summary>
    float _pitchEffective;

    Vector3 _center;
    float _radius = 2000f;

    public float ZoomT => _zoomCurrent;
    public Vector3 PlanetCenter => _center;
    public float PlanetRadius => _radius;
    public PlanetZoomProfile ZoomProfile => zoomProfile;

    /// <summary>当前实际倾角（度，相对当地水平向下为正）：20°=贴地，90°=直视球心。</summary>
    public float EffectivePitchDeg => _pitchEffective;

    /// <summary>
    /// 由缩放导出的基准倾角（度）：20°（贴地）→ 90°（星球视角）。
    /// 模式切换只看它，不受上下拖拽的俯仰偏移影响，保证地表模式的主轴不会因为拖拽丢失。
    /// </summary>
    public float BasePitchDeg => zoomProfile != null ? zoomProfile.DefaultPitch(_zoomCurrent) : 45f;

    /// <summary>「星球全局模式」权重：1=枢轴为球心，0=主轴为地心-P 连线，中间为平滑过渡带。</summary>
    public float PlanetModeWeight => zoomProfile != null ? zoomProfile.PlanetModeWeight(BasePitchDeg) : 0f;

    void Awake()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
        if (zoomProfile == null) zoomProfile = new PlanetZoomProfile();
        ResolvePlanetBounds();
        SnapState();
        ApplyPose(true);
    }

    void LateUpdate()
    {
        if (config == null || targetCamera == null) return;
        float dt = Time.deltaTime;
        float zSmooth = Mathf.Max(0.01f, config.zoomSmoothTime);
        float oSmooth = Mathf.Max(0.01f, config.orbitSmoothTime);

        _zoomCurrent = Mathf.SmoothDamp(_zoomCurrent, Mathf.Clamp01(zoomT), ref _zoomVel, zSmooth, Mathf.Infinity, dt);
        _lonCurrent = Mathf.SmoothDampAngle(_lonCurrent, focusLonDeg, ref _lonVel, oSmooth, Mathf.Infinity, dt);
        _latCurrent = Mathf.SmoothDamp(_latCurrent, Mathf.Clamp(focusLatDeg, -89.5f, 89.5f), ref _latVel, oSmooth, Mathf.Infinity, dt);
        _yawCurrent = Mathf.SmoothDampAngle(_yawCurrent, yawDeg, ref _yawVel, oSmooth, Mathf.Infinity, dt);

        float pitchMax = zoomProfile.PitchUserMax(_zoomCurrent);
        float pitchWanted = Mathf.Clamp(pitchUserDeg, -pitchMax, pitchMax);
        _pitchUserCurrent = Mathf.SmoothDamp(_pitchUserCurrent, pitchWanted, ref _pitchVel, oSmooth, Mathf.Infinity, dt);

        ApplyPose(false);
    }

    public void SetZoomDelta(float deltaT)
    {
        zoomT = Mathf.Clamp01(zoomT + deltaT);
    }

    public void AddOrbitDegrees(float dLon, float dLat, float dYaw, float dPitchUser)
    {
        focusLonDeg += dLon;
        focusLatDeg = Mathf.Clamp(focusLatDeg + dLat, -89.5f, 89.5f);
        yawDeg += dYaw;
        pitchUserDeg += dPitchUser;
        float pitchMax = zoomProfile != null ? zoomProfile.PitchUserMax(zoomT) : 25f;
        pitchUserDeg = Mathf.Clamp(pitchUserDeg, -pitchMax, pitchMax);
    }

    /// <summary>
    /// 中键拖拽：以球心为支点绕屏幕视线轴 / 屏幕水平轴旋转星球本体。
    /// 相机不动、屏幕中心的点基本不动，地面跟着鼠标转——与右键「移动兴趣点」的平移区分开。
    /// </summary>
    public void SpinPlanet(float dYawDeg, float dPitchDeg)
    {
        if (planetRoot == null || targetCamera == null) return;
        Transform cam = targetCamera.transform;
        if (Mathf.Abs(dYawDeg) > 1e-4f)
            planetRoot.RotateAround(_center, cam.forward, dYawDeg);
        if (Mathf.Abs(dPitchDeg) > 1e-4f)
            planetRoot.RotateAround(_center, cam.right, dPitchDeg);
    }

    public void ResolvePlanetBounds()
    {
        _center = planetRoot != null ? planetRoot.position : Vector3.zero;
        if (body == null && planetRoot != null)
            body = planetRoot.GetComponentInChildren<CelestialBody>(true);

        float baseRadius = -1f;

        // 有高度场的天体：基准半径取天体自身配置（地表起伏由采样单独叠加）
        if (body != null && body.radius > 1f)
        {
            baseRadius = body.radius;
        }
        else if (planetRoot != null)
        {
            // 无高度场天体（如 Demo3 网格球）：用渲染包围盒估算
            var rends = planetRoot.GetComponentsInChildren<Renderer>();
            if (rends != null && rends.Length > 0)
            {
                Bounds b = default;
                bool has = false;
                for (int i = 0; i < rends.Length; i++)
                {
                    if (rends[i] == null || !rends[i].enabled) continue;
                    string n = rends[i].gameObject.name.ToLowerInvariant();
                    if (n.Contains("star") || n.Contains("polarglow")) continue;
                    if (!has) { b = rends[i].bounds; has = true; }
                    else b.Encapsulate(rends[i].bounds);
                }
                if (has)
                {
                    _center = b.center;
                    baseRadius = Mathf.Max(b.extents.x, Mathf.Max(b.extents.y, b.extents.z));
                }
            }
        }

        if (baseRadius <= 1f)
            baseRadius = config != null ? config.planetRadius : 2000f;

        _radius = baseRadius;
        if (config != null) config.planetRadius = _radius;
        zoomProfile.RefreshRadius(_radius);
    }

    /// <summary>立刻跳到当前 wanted 状态并写相机（离线录制用）。</summary>
    public void ForceSnapApply()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
        if (zoomProfile == null) zoomProfile = new PlanetZoomProfile();
        ResolvePlanetBounds();
        SnapState();
        ApplyPose(true);
    }

    public void SetPoseImmediate(float t, float lon, float lat, float yaw, float pitchUser)
    {
        zoomT = Mathf.Clamp01(t);
        focusLonDeg = lon;
        focusLatDeg = Mathf.Clamp(lat, -89.5f, 89.5f);
        yawDeg = yaw;
        pitchUserDeg = pitchUser;
        ForceSnapApply();
    }

    void SnapState()
    {
        _zoomCurrent = Mathf.Clamp01(zoomT);
        _lonCurrent = focusLonDeg;
        _latCurrent = focusLatDeg;
        _yawCurrent = yawDeg;
        _pitchUserCurrent = pitchUserDeg;
        _zoomVel = _lonVel = _latVel = _yawVel = _pitchVel = 0f;
    }

    void ApplyPose(bool immediate)
    {
        float t = immediate ? Mathf.Clamp01(zoomT) : _zoomCurrent;
        float lon = immediate ? focusLonDeg : _lonCurrent;
        float lat = immediate ? focusLatDeg : _latCurrent;
        float yaw = immediate ? yawDeg : _yawCurrent;
        float pitchUser = immediate ? pitchUserDeg : _pitchUserCurrent;

        Vector3 up = LonLatToDir(lon, lat);
        // Focus 抬到真实地表：否则基准球面上的点会落在山坡/丘陵内部，相机随之钻进星球
        float focusGround = GroundElevation(up);
        Vector3 surface = _center + up * (_radius + focusGround);

        float blend = config.FocusBlend(t);
        Vector3 focus = Vector3.Lerp(surface, _center, blend);

        float altitude = zoomProfile.LogAltitude(t);
        float dist = altitude + blend * _radius * 0.2f;

        float pitch = Mathf.Clamp(zoomProfile.DefaultPitch(t) + pitchUser, zoomProfile.pitchMin, zoomProfile.pitchMax);
        _pitchEffective = pitch;

        Vector3 east = Vector3.Cross(Vector3.up, up);
        if (east.sqrMagnitude < 1e-6f) east = Vector3.Cross(Vector3.right, up);
        east.Normalize();
        Vector3 north = Vector3.Cross(up, east).normalized;

        Quaternion yawRot = Quaternion.AngleAxis(yaw, up);
        Vector3 fwdHoriz = yawRot * (-north); // 默认从北侧看向焦点
        Vector3 lookDir = (Mathf.Sin(pitch * Mathf.Deg2Rad) * (-up) + Mathf.Cos(pitch * Mathf.Deg2Rad) * fwdHoriz).normalized;

        // 焦点 P 始终在「地心-P」主轴上；相机沿倾角方向后退 dist：
        // 水平偏移 = dist·cos(倾角)、抬升 = dist·sin(倾角)，即水平 = 抬升 / tan(倾角)，
        // 因此 P 到相机的水平距离完全由当前倾角决定，不硬编码固定距离。
        Vector3 camPos = focus - lookDir * dist;

        // 防穿地：按相机所在方向的真实地表高程抬升。
        // 顶出后方向会变，再采样一次，避免相机的落脚点仍在山脊内部。
        for (int i = 0; i < 2; i++)
        {
            Vector3 fromCenter = camPos - _center;
            float len = fromCenter.magnitude;
            if (len < 0.01f) break;
            Vector3 dir = fromCenter / len;
            float minCamR = zoomProfile.MinCameraRadius(GroundElevation(dir));
            if (len >= minCamR) break;
            camPos = _center + dir * minCamR;
        }

        Transform tr = targetCamera.transform;
        tr.position = camPos;
        Vector3 look = focus - camPos;
        if (look.sqrMagnitude < 1e-6f) look = -up;
        tr.rotation = Quaternion.LookRotation(look.normalized, up);

        targetCamera.fieldOfView = config.fieldOfView;
        float focusDist = Vector3.Distance(camPos, focus);
        float near = Mathf.Clamp(focusDist * 0.02f, 0.3f, 20f);
        float far = Mathf.Max(20000f, (_radius + altitude) * 8f);
        targetCamera.nearClipPlane = near;
        targetCamera.farClipPlane = far;
    }

    /// <summary>世界方向 → 星球本地方向，取真实地表高程（米）；未生成时返回 0。</summary>
    float GroundElevation(Vector3 worldDir)
    {
        if (body == null) return 0f;
        Vector3 local = body.transform.InverseTransformDirection(worldDir);
        return body.SampleElevation(local);
    }

    static Vector3 LonLatToDir(float lonDeg, float latDeg)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * Mathf.Cos(lon), Mathf.Sin(lat), cosLat * Mathf.Sin(lon)).normalized;
    }
}
