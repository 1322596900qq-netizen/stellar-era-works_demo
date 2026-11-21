using UnityEngine;

/// <summary>
/// 球面兴趣点 + 缩放系数 t 驱动高度/默认俯仰；当地 up 作为 LookAt 上方向。
/// </summary>
[DisallowMultipleComponent]
public class PlanetCameraRig : MonoBehaviour
{
    public PlanetCameraConfig config;
    public Transform planetRoot;
    public Camera targetCamera;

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

    Vector3 _center;
    float _radius = 1000f;

    public float ZoomT => _zoomCurrent;
    public Vector3 PlanetCenter => _center;
    public float PlanetRadius => _radius;

    void Awake()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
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

        float pitchMax = config.PitchUserMax(_zoomCurrent);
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
        float pitchMax = config != null ? config.PitchUserMax(zoomT) : 25f;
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
        _radius = config != null ? config.planetRadius : 1000f;

        if (planetRoot == null) return;
        var rends = planetRoot.GetComponentsInChildren<Renderer>();
        if (rends == null || rends.Length == 0) return;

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
        if (!has) return;
        _center = b.center;
        _radius = Mathf.Max(b.extents.x, Mathf.Max(b.extents.y, b.extents.z));
        if (config != null) config.planetRadius = _radius;
    }

    /// <summary>立刻跳到当前 wanted 状态并写相机（离线录制用）。</summary>
    public void ForceSnapApply()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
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
        Vector3 surface = _center + up * _radius;

        float blend = config.FocusBlend(t);
        Vector3 focus = Vector3.Lerp(surface, _center, blend);

        float altitude = config.LogAltitude(t);
        float dist = altitude + blend * _radius * 0.2f;

        float pitch = Mathf.Clamp(config.DefaultPitch(t) + pitchUser, 5f, 89.5f);

        Vector3 east = Vector3.Cross(Vector3.up, up);
        if (east.sqrMagnitude < 1e-6f) east = Vector3.Cross(Vector3.right, up);
        east.Normalize();
        Vector3 north = Vector3.Cross(up, east).normalized;

        Quaternion yawRot = Quaternion.AngleAxis(yaw, up);
        Vector3 fwdHoriz = yawRot * (-north); // 默认从北侧看向焦点
        Vector3 lookDir = (Mathf.Sin(pitch * Mathf.Deg2Rad) * (-up) + Mathf.Cos(pitch * Mathf.Deg2Rad) * fwdHoriz).normalized;

        Vector3 camPos = focus - lookDir * dist;
        // 避免穿地：保证在地表之上一点
        Vector3 fromCenter = camPos - _center;
        float minCamR = _radius + Mathf.Max(8f, altitude * 0.15f);
        if (fromCenter.magnitude < minCamR)
            camPos = _center + fromCenter.normalized * minCamR;

        Transform tr = targetCamera.transform;
        tr.position = camPos;
        tr.rotation = Quaternion.LookRotation((focus - camPos).normalized, up);

        targetCamera.fieldOfView = config.fieldOfView;
        float near = Mathf.Clamp(altitude * 0.02f, 0.5f, 20f);
        float far = Mathf.Max(20000f, (_radius + altitude) * 8f);
        targetCamera.nearClipPlane = near;
        targetCamera.farClipPlane = far;
    }

    static Vector3 LonLatToDir(float lonDeg, float latDeg)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * Mathf.Cos(lon), Mathf.Sin(lat), cosLat * Mathf.Sin(lon)).normalized;
    }
}
