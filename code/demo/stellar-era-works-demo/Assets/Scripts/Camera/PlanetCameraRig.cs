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
    public float BasePitchDeg => zoomProfile != null ? zoomProfile.DefaultPitch(_zoomCurrent) : PlanetCameraConstants.MaxPitchDeg;

    /// <summary>「星球全局模式」权重：1=世界拖拽（枢轴为球心），0=绕主轴旋转，中间为平滑过渡带。</summary>
    public float PlanetModeWeight => zoomProfile != null ? zoomProfile.PlanetModeWeight(BasePitchDeg) : 0f;

    /// <summary>当前右键拖拽模式枚举：只由缩放导出的基准倾角判定，供输入层与 HUD 分支使用。</summary>
    public PlanetDragMode CurrentDragMode =>
        BasePitchDeg > PlanetCameraConstants.ModeSwitchPitchDeg ? PlanetDragMode.Globe : PlanetDragMode.SurfaceAxis;

    /// <summary>星球本体当前朝向（欧拉角，度）：世界拖拽 / 中键自转会改变它，导出存档时写入 player 段。</summary>
    public Vector3 PlanetEuler => planetRoot != null ? planetRoot.eulerAngles : Vector3.zero;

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
        _latCurrent = Mathf.SmoothDampAngle(_latCurrent, Mathf.Clamp(focusLatDeg, -PlanetCameraConstants.LatitudeLimitDeg, PlanetCameraConstants.LatitudeLimitDeg), ref _latVel, oSmooth, Mathf.Infinity, dt);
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

    /// <summary>
    /// 星球全局模式（Google Earth 世界拖拽）：把屏幕上的点锁在鼠标下，绕地心旋转星球本体。
    /// 旋转轴取相机自身的屏幕轴，因此不受星球此前朝向影响、也不存在纬度夹取，可无限旋转；
    /// 拖右 → 中心地表点向屏幕右侧跟手，拖下 → 向下跟手。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右）。</param>
    /// <param name="dyDeg">竖直拖拽量（度，正 = 鼠标向上）。</param>
    public void DragGlobe(float dxDeg, float dyDeg)
    {
        RotatePlanetByScreenDrag(dxDeg, dyDeg);
    }

    /// <summary>
    /// 中键拖拽：绕**地心**旋转星球本体（任意方向跟手，只转不平移）。
    /// 与远景右键同一套屏幕轴旋转，但不受缩放模式限制，远近都能用。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右）。</param>
    /// <param name="dyDeg">竖直拖拽量（度，正 = 鼠标向上）。</param>
    public void SpinPlanet(float dxDeg, float dyDeg)
    {
        RotatePlanetByScreenDrag(dxDeg, dyDeg);
    }

    /// <summary>
    /// 绕地心旋转星球本体：水平绕相机 up、竖直绕相机 right，两轴叠加即任意方向跟手。
    /// 枢轴固定为球心，星球只转不平移；旋转量为四元数累乘，无角度上限。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右）。</param>
    /// <param name="dyDeg">竖直拖拽量（度，正 = 鼠标向上）。</param>
    private void RotatePlanetByScreenDrag(float dxDeg, float dyDeg)
    {
        if (planetRoot == null || targetCamera == null) return;
        Transform cam = targetCamera.transform;

        // 水平：绕屏幕竖直轴旋转（轴 = 相机 up，角度取反 = 内容向屏幕右侧移动）
        if (Mathf.Abs(dxDeg) > 1e-4f)
            planetRoot.RotateAround(_center, cam.up, -dxDeg);

        // 竖直：绕屏幕水平轴旋转（轴 = 相机 right，正值 = 内容向屏幕上方移动）
        if (Mathf.Abs(dyDeg) > 1e-4f)
            planetRoot.RotateAround(_center, cam.right, dyDeg);
    }

    /// <summary>
    /// 地表旋转模式：左右绕主轴旋转、上下只改相机俯仰偏移（主轴与焦点 P 不变）。
    /// </summary>
    /// <param name="dYawDeg">绕主轴的方位增量（度，正 = 逆时针）。</param>
    /// <param name="dPitchUserDeg">俯仰偏移增量（度，负值让视线更贴近地面）。</param>
    public void AddSurfaceDrag(float dYawDeg, float dPitchUserDeg)
    {
        yawDeg += dYawDeg;
        pitchUserDeg += dPitchUserDeg;
        float pitchMax = zoomProfile != null ? zoomProfile.PitchUserMax(zoomT) : 25f;
        pitchUserDeg = Mathf.Clamp(pitchUserDeg, -pitchMax, pitchMax);
    }

    /// <summary>
    /// 中键拖拽：星球绕自身轴心自转（轴心与球心不动，不参与任何平移）。
    /// 只消费水平拖拽量，竖直拖拽不改变任何状态。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右，星球内容向屏幕右侧转动）。</param>
    public void SpinPlanet(float dxDeg)
    {
        if (planetRoot == null || Mathf.Abs(dxDeg) < 1e-4f) return;
        Vector3 axis = planetRoot.rotation * Vector3.up;
        planetRoot.RotateAround(_center, axis, -dxDeg);
    }

    /// <summary>
    /// 恢复星球本体朝向（世界欧拉角，度）；存档导入时直接赋值，不做平滑。
    /// </summary>
    /// <param name="euler">目标欧拉角（x/y/z，度），对应导出时 PlanetEuler。</param>
    public void SetPlanetEuler(Vector3 euler)
    {
        if (planetRoot != null) planetRoot.rotation = Quaternion.Euler(euler);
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
        focusLatDeg = Mathf.Clamp(lat, -PlanetCameraConstants.LatitudeLimitDeg, PlanetCameraConstants.LatitudeLimitDeg);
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
