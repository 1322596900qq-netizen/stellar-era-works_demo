using UnityEngine;

/// <summary>
/// 星球相机管理器（Manager 层，原 PlanetCameraRig）。
/// 职责：维护星球相机的目标状态（缩放 t、焦点经纬度、环绕 yaw、用户俯仰偏移），
/// 在 LateUpdate 中平滑后求解并写入 targetCamera 的位置、朝向、FOV 与近远裁剪面；
/// 同时对外提供星球本体旋转、球心/半径解析与防穿地能力。
/// 不做：不读取输入（由 PlanetCameraInputController 驱动）、不定义缩放方案（由 ZoomProfileCore 提供）、
/// 不负责存档序列化（SaveCore 读取本类公开状态，并通过 SetPoseImmediate 写回）。
/// 依赖：PlanetCameraConfig（构图与平滑参数）、ZoomProfileCore（高度/俯仰/防穿地间隙）、
/// CelestialBody（真实地表高程）、PlanetCameraConstants（公共常量）。
/// 线程与生命周期：所有公开方法与 Unity 回调必须在主线程执行；Awake 初始化并首帧对齐位姿，
/// LateUpdate 每帧平滑求解；存档导出读取相机状态、导入写回位姿同样只在主线程进行，
/// 禁止在后台线程访问 Transform/Camera。
/// </summary>
[DisallowMultipleComponent]
public class PlanetCameraManager : MonoBehaviour
{
    /// <summary>构图与平滑参数资源：可为空，为空时 Awake 用 PlanetCameraConfig.CreateRuntimeDefaults() 生成运行时默认值。</summary>
    public PlanetCameraConfig config;
    /// <summary>星球根节点 Transform：本体旋转与地表高程采样的参照；可为空，为空时球心退化为世界原点且不旋转本体。</summary>
    public Transform planetRoot;
    /// <summary>被驱动的相机：可为空，为空时 Awake 回退到 Camera.main；ApplyPose 每帧写入其位姿与裁剪参数。</summary>
    public Camera targetCamera;

    /// <summary>星球数据源（可选）：提供真实地表高程；为空时 ResolvePlanetBounds 会尝试从 planetRoot 子节点查找，仍为空则高程按 0 处理。</summary>
    [Tooltip("星球数据源（可选）：用于按真实地表高程做 Focus 与防穿地判定")]
    public CelestialBody body;
    /// <summary>随星球半径伸缩的缩放方案；为 null 时 Awake 新建，ResolvePlanetBounds 会调用 RefreshRadius 同步半径。</summary>
    [Tooltip("随星球半径伸缩的缩放方案；RefreshRadius 后自动套用")]
    public ZoomProfileCore zoomProfile = new ZoomProfileCore();

    /// <summary>目标缩放 t（0~1，0=最近贴地、1=最远整星）：由滚轮输入 SetZoomDelta、存档导入 SetPoseImmediate 或 Inspector 写入，LateUpdate 平滑为 _zoomCurrent。</summary>
    [Header("State")]
    [Range(0f, 1f)] public float zoomT = PlanetCameraConstants.AxisPlanetViewZoomT;
    /// <summary>目标焦点经度（度，世界 Y 轴起算的方位角，可为任意值）：由 Inspector 或存档导入 SetPoseImmediate 写入，LateUpdate 按角度平滑为 _lonCurrent。</summary>
    public float focusLonDeg;
    /// <summary>目标焦点纬度（度，范围 ±PlanetCameraConstants.LatitudeLimitDeg）：由 Inspector 或存档导入 SetPoseImmediate 写入，超限值在 LateUpdate 中夹取。</summary>
    public float focusLatDeg;
    /// <summary>目标环绕 yaw（度，绕当地 up 旋转，0=从北侧看向焦点）：由右键地表拖拽 AddSurfaceDrag、存档导入 SetPoseImmediate 写入。</summary>
    public float yawDeg;
    /// <summary>目标用户俯仰偏移（度，正=更接近正视球心、负=更贴近地面）：由右键地表拖拽 AddSurfaceDrag、存档导入 SetPoseImmediate 写入，上限由 ZoomProfileCore.PitchUserMax 决定。</summary>
    public float pitchUserDeg;

    /// <summary>
    /// 太阳系视角旋转：右键/中键拖拽左乘；跟随自转时也会被 Body 增量补偿。
    /// sunWorld = View × 黄道太阳；planetRoot = View × Body。
    /// </summary>
    public Quaternion SolarSystemViewRotation { get; private set; } = Quaternion.identity;

    /// <summary>由 EarthOrientation 在跟随模式下反推写入。</summary>
    public void SetSolarSystemViewRotation(Quaternion view)
    {
        SolarSystemViewRotation = view;
    }

    /// <summary>
    /// true=默认建设：钉住 planetRoot 世界朝向，自转只改 View/太阳，地表不转；
    /// false=观测星球自转：View 不动，Body 转，大陆相对镜头滑动。
    /// </summary>
    public bool FollowPlanetSpin { get; private set; } = true;

    /// <summary>正在观测星球自转（= 不跟随）。</summary>
    public bool ObservingPlanetSpin => !FollowPlanetSpin;

    /// <summary>跟随模式下钉死的地表世界朝向（View×Body 的目标）。</summary>
    Quaternion _followLockRotation = Quaternion.identity;
    bool _hasFollowLock;

    /// <summary>进入/退出「观测星球自转」。</summary>
    public void SetObservingPlanetSpin(bool observing)
    {
        if (observing)
        {
            FollowPlanetSpin = false;
            return;
        }
        CancelObservingPlanetSpin();
    }

    /// <summary>快捷键切换：观测 ↔ 跟随建设。</summary>
    public void ToggleObservingPlanetSpin()
    {
        if (ObservingPlanetSpin) CancelObservingPlanetSpin();
        else SetObservingPlanetSpin(true);
    }

    /// <summary>取消观测并立刻按当前画面重新锁定地表朝向（建设默认）。</summary>
    public void CancelObservingPlanetSpin()
    {
        FollowPlanetSpin = true;
        var orient = FindObjectOfType<EarthOrientationManager>();
        // 用当前「看见的」朝向钉锁：优先 View×Body，避免 root 与 View 短暂不同步
        if (planetRoot != null)
        {
            if (orient != null)
                planetRoot.rotation = SolarSystemViewRotation * orient.BodyRotation;
            CaptureFollowLockFromPlanetRoot();
        }
        if (orient != null) orient.ApplyRoot();
    }

    /// <summary>把当前 planetRoot 朝向记成跟随锁（拖拽后/取消观测后调用）。</summary>
    public void CaptureFollowLockFromPlanetRoot()
    {
        if (planetRoot == null) return;
        _followLockRotation = planetRoot.rotation;
        _hasFollowLock = true;
    }

    /// <summary>跟随锁；无锁时用当前 root 或 identity。</summary>
    public Quaternion FollowLockRotation
    {
        get
        {
            if (_hasFollowLock) return _followLockRotation;
            if (planetRoot != null) return planetRoot.rotation;
            return Quaternion.identity;
        }
    }

    /// <summary>平滑后的实际缩放 t（0~1），由 LateUpdate 用 SmoothDamp 从 zoomT 逼近，只在主线程读写。</summary>
    float _zoomCurrent;
    /// <summary>缩放平滑的速度缓存（SmoothDamp 内部使用，单位 1/秒），由 LateUpdate 维护。</summary>
    float _zoomVel;
    /// <summary>平滑后的实际焦点经度（度），由 LateUpdate 用 SmoothDampAngle 从 focusLonDeg 逼近。</summary>
    float _lonCurrent;
    /// <summary>平滑后的实际焦点纬度（度），由 LateUpdate 用 SmoothDampAngle 从 focusLatDeg 逼近。</summary>
    float _latCurrent;
    /// <summary>平滑后的实际环绕 yaw（度），由 LateUpdate 用 SmoothDampAngle 从 yawDeg 逼近。</summary>
    float _yawCurrent;
    /// <summary>平滑后的实际用户俯仰偏移（度），由 LateUpdate 用 SmoothDamp 从 pitchUserDeg 逼近。</summary>
    float _pitchUserCurrent;
    /// <summary>经度/纬度/环绕 yaw/俯仰偏移四路平滑的速度缓存（单位 1/秒），由 LateUpdate 维护。</summary>
    float _lonVel, _latVel, _yawVel, _pitchVel;

    /// <summary>最近一次 ApplyPose 实际使用的倾角（度，相对地平向下为正），供输入层判定当前处于哪种拖拽模式。</summary>
    float _pitchEffective;

    /// <summary>最近一次 ApplyPose 算出的「相机到焦点地表点」距离（米），供像素级世界拖拽换算角度。</summary>
    float _focusDistance;

    /// <summary>最近一次 ApplyPose 算出的相机离地高度（米）：相机球心距减去该方向的基准半径与地表高程。</summary>
    float _eyeAltitude;

    /// <summary>缩放点锁是否有效：按住锁定键且按下瞬间命中地表时置 true，松开或清空时置 false。</summary>
    bool _zoomFocusLocked;
    /// <summary>锁存的缩放方向（世界单位向量，从球心指向地表点）；仅在 _zoomFocusLocked 为 true 时有效。</summary>
    Vector3 _zoomFocusDir;

    /// <summary>星球球心世界坐标（米），由 ResolvePlanetBounds 写入；无 planetRoot 时退化为 Vector3.zero。</summary>
    Vector3 _center;
    /// <summary>星球基准半径（米，不含地表起伏），由 ResolvePlanetBounds 依次按 CelestialBody.radius / 渲染包围盒 / config 推导，默认 2000。</summary>
    float _radius = 2000f;

    /// <summary>平滑后的实际缩放 t（0~1），供输入层与 HUD 读取，每帧由 LateUpdate 更新。</summary>
    public float ZoomT => _zoomCurrent;
    /// <summary>星球球心世界坐标（米），由 ResolvePlanetBounds 更新，供其他系统读取。</summary>
    public Vector3 PlanetCenter => _center;
    /// <summary>星球基准半径（米），由 ResolvePlanetBounds 更新。</summary>
    public float PlanetRadius => _radius;
    /// <summary>缩放方案实例（高度/俯仰/防穿地间隙的来源），由 Awake 保证非空。</summary>
    public ZoomProfileCore ZoomProfile => zoomProfile;

    /// <summary>当前实际倾角（度，相对当地水平向下为正）：5°=贴地默认，90°=直视球心。</summary>
    public float EffectivePitchDeg => _pitchEffective;

    /// <summary>相机到焦点地表点的距离（米）：像素级世界拖拽用它折算「每像素转多少度」，近景/远景自动适配。</summary>
    public float FocusDistance => _focusDistance;

    /// <summary>相机距正下方地表的径向高度（米，防穿地之后的值）：供 HUD 显示当前镜头高度。</summary>
    public float EyeAltitude => _eyeAltitude;

    /// <summary>
    /// 由缩放导出的基准倾角（度）：5°（贴地）→ 90°（星球视角），仅用于 HUD 展示与存档恢复。
    /// </summary>
    public float BasePitchDeg => zoomProfile != null ? zoomProfile.DefaultPitch(_zoomCurrent) : PlanetCameraConstants.MaxPitchDeg;

    /// <summary>星球本体当前朝向（欧拉角，度）：世界拖拽 / 中键自转会改变它，导出存档时写入 player 段。</summary>
    public Vector3 PlanetEuler => planetRoot != null ? planetRoot.eulerAngles : Vector3.zero;

    /// <summary>
    /// 初始化：补全 config/targetCamera/zoomProfile，解析星球球心与半径，把平滑状态对齐到目标值并立即写一次相机位姿。
    /// </summary>
    /// <returns>void；会修改本类字段，并写入 targetCamera 的 Transform、FOV 与近远裁剪面。</returns>
    void Awake()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
        if (zoomProfile == null) zoomProfile = new ZoomProfileCore();
        ResolvePlanetBounds();
        SnapState();
        ApplyPose(true);
    }

    /// <summary>
    /// 每帧平滑推进缩放 t、焦点经纬度、环绕 yaw 与用户俯仰偏移，再按平滑后的状态求解并写入相机位姿。
    /// </summary>
    /// <returns>void；会更新 _zoomCurrent 等平滑状态，并修改 targetCamera 的位置/朝向/FOV/近远裁剪面。</returns>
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

    /// <summary>叠加缩放增量并把目标缩放 t 夹到 0~1；锁定缩放点期间先把焦点拉回锁存方向，下一帧 LateUpdate 平滑生效。</summary>
    /// <param name="deltaT">缩放增量（归一化，正=拉远、负=拉近），不能为空。</param>
    /// <returns>void；只改 zoomT（锁定期间同时改写焦点目标），不直接写相机。</returns>
    public void SetZoomDelta(float deltaT)
    {
        // 锁定期间每次滚轮都把焦点重新对准锁存方向：鼠标漂移不会改变落点，相机平滑飞过去后继续围绕该点缩放
        if (_zoomFocusLocked) ApplyZoomFocusTarget();
        zoomT = Mathf.Clamp01(zoomT + deltaT);
    }

    /// <summary>当前是否锁定了缩放点（按住锁定键且按下瞬间命中地表时为 true）。</summary>
    public bool ZoomFocusLocked => _zoomFocusLocked;

    /// <summary>
    /// 记录缩放点（按下锁定键时调用一次）：把该屏幕点对应的地表方向锁存下来，
    /// 之后每次滚轮缩放都只朝这个方向推进，鼠标再移动也不会改变落点；
    /// 射线没打到星球（指向天空）或相机未就绪时清除锁定并返回 false。
    /// </summary>
    /// <param name="screenPos">鼠标屏幕坐标（像素，左下角原点），通常为 Input.mousePosition。</param>
    /// <returns>true = 已记录锁定方向；false = 未命中星球，锁定已清空。</returns>
    public bool RecordZoomFocus(Vector2 screenPos)
    {
        if (targetCamera == null) { ClearZoomFocus(); return false; }
        Ray ray = targetCamera.ScreenPointToRay(screenPos);
        if (!TryRaySphere(ray, _center, _radius, out Vector3 hit)) { ClearZoomFocus(); return false; }

        Vector3 dir = (hit - _center).normalized;
        // 基准球与真实地表差一个高程：按首次命中的方向采样高程后再求交一次，让落点落在山坡/岛屿表面
        float ground = GroundElevation(dir);
        if (Mathf.Abs(ground) > 0.01f && TryRaySphere(ray, _center, _radius + ground, out Vector3 hit2))
            dir = (hit2 - _center).normalized;

        _zoomFocusDir = dir;
        _zoomFocusLocked = true;
        // 只锁存方向，不改焦点：按下锁定键不得把落点拉到画面中心。
        // 焦点改写只发生在随后的 SetZoomDelta（滚轮），与缩放同一帧推进。
        return true;
    }

    /// <summary>
    /// 清空缩放点：松开锁定键、打开设置面板、切换星球/重新生成、存档导入时都必须调用，
    /// 否则滚轮会继续朝上一颗星球或旧地形的锁定方向推进。
    /// </summary>
    /// <returns>void；只清锁定状态，不改焦点与缩放。</returns>
    public void ClearZoomFocus()
    {
        _zoomFocusLocked = false;
    }

    /// <summary>把锁存的缩放方向写回焦点目标（只由 SetZoomDelta 在锁定期间调用）。</summary>
    /// <returns>void；改写 focusLonDeg / focusLatDeg，坐标用世界方向反算，与 LonLatToDir 互逆。</returns>
    void ApplyZoomFocusTarget()
    {
        focusLonDeg = Mathf.Atan2(_zoomFocusDir.z, _zoomFocusDir.x) * Mathf.Rad2Deg;
        focusLatDeg = Mathf.Clamp(Mathf.Asin(Mathf.Clamp(_zoomFocusDir.y, -1f, 1f)) * Mathf.Rad2Deg,
            -PlanetCameraConstants.LatitudeLimitDeg, PlanetCameraConstants.LatitudeLimitDeg);
    }

    /// <summary>
    /// 星球全局模式：屏幕拖拽绕地心旋转——交互上等于转整个太阳系（地球+太阳方向刚体同转），
    /// 不是单独拧地球相对太阳；晨昏线相对地表在拖拽中应保持不动。
    /// 旋转轴取相机自身的屏幕轴，可无限旋转；拖右 → 中心地表点向屏幕右侧跟手。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右）。</param>
    /// <param name="dyDeg">竖直拖拽量（度，正 = 鼠标向上）。</param>
    /// <returns>void；会旋转 planetRoot，不改变焦点与缩放状态。</returns>
    public void DragGlobe(float dxDeg, float dyDeg)
    {
        RotatePlanetByScreenDrag(dxDeg, dyDeg);
    }

    /// <summary>
    /// 星球全局模式（Google Earth 世界拖拽）：把屏幕上的点锁在鼠标下，绕地心旋转星球本体。
    /// 角度由屏幕像素位移换算，位移量与当前缩放级别相关（近景转一点、远景转得多），保证「拖 100px 画面也走 100px」。
    /// </summary>
    /// <param name="dxPx">鼠标水平位移（像素，正 = 向右）。</param>
    /// <param name="dyPx">鼠标竖直位移（像素，正 = 向上）。</param>
    /// <returns>void；会旋转 planetRoot，不改变焦点与缩放状态。</returns>
    public void DragGlobeByPixels(float dxPx, float dyPx)
    {
        if (targetCamera == null) return;
        float degPerPx = CameraDragCore.DegreesPerPixel(_focusDistance, _radius, targetCamera.fieldOfView, Screen.height);
        RotatePlanetByScreenDrag(dxPx * degPerPx, dyPx * degPerPx);
    }

    /// <summary>
    /// 中键拖拽：绕**地心**旋转星球本体（任意方向跟手，只转不平移）。
    /// 与远景右键同一套屏幕轴旋转，但不受缩放模式限制，远近都能用。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右）。</param>
    /// <param name="dyDeg">竖直拖拽量（度，正 = 鼠标向上）。</param>
    /// <returns>void；会旋转 planetRoot，不改变焦点与缩放状态。</returns>
    public void SpinPlanet(float dxDeg, float dyDeg)
    {
        RotatePlanetByScreenDrag(dxDeg, dyDeg);
    }

    /// <summary>
    /// 只改太阳系视角旋转（等价于转相机看球）。不改 Body（倾角+自旋），不改游戏时。
    /// planetRoot = View × Body 由 EarthOrientationManager 每帧写回；这里立即 Apply 以免拖拽顿一帧。
    /// </summary>
    private void RotatePlanetByScreenDrag(float dxDeg, float dyDeg)
    {
        if (targetCamera == null) return;
        // 只改 View；跟随模式下 ApplyViewBodyNow 重抓锁。观测模式不因此取消。
        Transform cam = targetCamera.transform;

        if (Mathf.Abs(dxDeg) > 1e-4f)
            SolarSystemViewRotation = Quaternion.AngleAxis(-dxDeg, cam.up) * SolarSystemViewRotation;
        if (Mathf.Abs(dyDeg) > 1e-4f)
            SolarSystemViewRotation = Quaternion.AngleAxis(dyDeg, cam.right) * SolarSystemViewRotation;

        ApplyViewBodyNow();
    }

    /// <summary>立刻把 View×Body 写到 planetRoot；若在跟随则重抓锁；并刷新伪太阳。</summary>
    void ApplyViewBodyNow()
    {
        var orient = FindObjectOfType<EarthOrientationManager>();
        if (orient != null)
        {
            // 拖拽改的是 View：先按 View×Body 落地，再若跟随则把该朝向钉成新锁
            if (planetRoot != null)
                planetRoot.rotation = SolarSystemViewRotation * orient.BodyRotation;
            if (FollowPlanetSpin)
                CaptureFollowLockFromPlanetRoot();
            orient.ApplyRoot();
        }
        else if (planetRoot != null)
        {
            planetRoot.rotation = SolarSystemViewRotation;
            if (FollowPlanetSpin) CaptureFollowLockFromPlanetRoot();
        }

        var sun = FindObjectOfType<PseudoSunLightManager>();
        if (sun != null) sun.ForceApply();
    }

    /// <summary>自测/脚本：直接累加视角旋转（度），不改 Body/时间。</summary>
    public void DebugOrbitViewDegrees(float yawDegAroundCamUp, float pitchDegAroundCamRight)
    {
        RotatePlanetByScreenDrag(yawDegAroundCamUp, pitchDegAroundCamRight);
    }

    /// <summary>
    /// 地表旋转模式：左右绕主轴旋转、上下只改相机俯仰偏移（主轴与焦点 P 不变）。
    /// </summary>
    /// <param name="dYawDeg">绕主轴的方位增量（度，正 = 逆时针）。</param>
    /// <param name="dPitchUserDeg">俯仰偏移增量（度，负值让视线更贴近地面）。</param>
    /// <returns>void；累加 yawDeg/pitchUserDeg，并把俯仰夹到当前缩放档位的上限内。</returns>
    public void AddSurfaceDrag(float dYawDeg, float dPitchUserDeg)
    {
        yawDeg += dYawDeg;
        pitchUserDeg += dPitchUserDeg;
        float pitchMax = zoomProfile != null ? zoomProfile.PitchUserMax(zoomT) : 25f;
        pitchUserDeg = Mathf.Clamp(pitchUserDeg, -pitchMax, pitchMax);
    }

    /// <summary>滚轮缩放通知（不再取消观测；观测仅由 P / 取消按钮控制）。</summary>
    public void NotifyPlayerZoomInput()
    {
    }

    /// <summary>
    /// 中键拖拽：星球绕自身轴心自转（轴心与球心不动，不参与任何平移）。
    /// 只消费水平拖拽量，竖直拖拽不改变任何状态。
    /// </summary>
    /// <param name="dxDeg">水平拖拽量（度，正 = 鼠标向右，星球内容向屏幕右侧转动）。</param>
    /// <returns>void；只绕星球自身轴旋转 planetRoot，不改变焦点与缩放状态。</returns>
    public void SpinPlanet(float dxDeg)
    {
        if (Mathf.Abs(dxDeg) < 1e-4f) return;
        Vector3 axis = planetRoot != null ? planetRoot.up : Vector3.up;
        SolarSystemViewRotation = Quaternion.AngleAxis(-dxDeg, axis) * SolarSystemViewRotation;
        ApplyViewBodyNow();
    }

    /// <summary>
    /// 恢复星球本体朝向（世界欧拉角，度）；存档导入时直接赋值，不做平滑。
    /// </summary>
    /// <param name="euler">目标欧拉角（x/y/z，度），对应导出时 PlanetEuler；planetRoot 为空时忽略。</param>
    /// <returns>void；直接改写 planetRoot.rotation，不做平滑。</returns>
    public void SetPlanetEuler(Vector3 euler)
    {
        if (planetRoot != null) planetRoot.rotation = Quaternion.Euler(euler);
    }

    /// <summary>
    /// 解析星球球心与基准半径：优先取 CelestialBody.radius，其次用排除恒星/极光后的渲染包围盒估算，最后回退 config.planetRadius；
    /// 结果同步写入 config.planetRadius 并调用 zoomProfile.RefreshRadius。
    /// </summary>
    /// <returns>void；会更新 _center/_radius/config.planetRadius，并刷新缩放方案的派生参数。</returns>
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

    /// <summary>立刻跳到当前目标状态并写一次相机（离线录制用）。</summary>
    /// <returns>void；会补全引用、重新解析球心/半径，并写入 targetCamera 的位姿与裁剪参数。</returns>
    public void ForceSnapApply()
    {
        if (config == null) config = PlanetCameraConfig.CreateRuntimeDefaults();
        if (targetCamera == null) targetCamera = Camera.main;
        if (zoomProfile == null) zoomProfile = new ZoomProfileCore();
        ResolvePlanetBounds();
        SnapState();
        ApplyPose(true);
    }

    /// <summary>一次性写入全部目标状态并立即跳到位姿（不做平滑，供存档导入使用）。</summary>
    /// <param name="t">目标缩放 t，写入时夹到 0~1。</param>
    /// <param name="lon">焦点经度（度），可为任意值。</param>
    /// <param name="lat">焦点纬度（度），会夹到 ±PlanetCameraConstants.LatitudeLimitDeg。</param>
    /// <param name="yaw">环绕 yaw（度）。</param>
    /// <param name="pitchUser">用户俯仰偏移（度），最终在 ApplyPose 中按当前档位上限夹取。</param>
    /// <returns>void；改写目标状态并调用 ForceSnapApply 立即写相机；同时清空缩放点锁定。</returns>
    public void SetPoseImmediate(float t, float lon, float lat, float yaw, float pitchUser)
    {
        ClearZoomFocus();
        zoomT = Mathf.Clamp01(t);
        focusLonDeg = lon;
        focusLatDeg = Mathf.Clamp(lat, -PlanetCameraConstants.LatitudeLimitDeg, PlanetCameraConstants.LatitudeLimitDeg);
        yawDeg = yaw;
        pitchUserDeg = pitchUser;
        ForceSnapApply();
    }

    /// <summary>
    /// N 键：相机焦点定位到地理经度 0（赤道），拉到整星视角。
    /// 不改 View（不追迎光面）、不改时间/晨昏、不改观测/跟随。
    /// 开局若还需 View=I，由调用方另调 <see cref="EarthOrientationManager.AlignViewToCompassNorth"/>。
    /// </summary>
    /// <returns>void；改焦点/缩放/yaw 并 ForceSnapApply；清空缩放点锁定。</returns>
    public void AlignNorthUp()
    {
        ClearZoomFocus();
        ResolvePlanetBounds();
        SnapFocusToPlanetLonLat(0f, 0f);
        zoomT = PlanetCameraConstants.AxisPlanetViewZoomT;
        // yaw=0 从北侧看赤道 → 远景画面上方会落到南极；180 从南侧看，北极才在画面上方
        yawDeg = PlanetCameraConstants.AxisPlanetViewYawDeg;
        pitchUserDeg = 0f;
        ForceSnapApply();
    }

    /// <summary>
    /// 把相机焦点对准星球网格上的地理经纬度（本地 Y 北极、经度东正）。
    /// 内部换算到当前相机用的「世界径向 lon/lat」，不改 View。
    /// </summary>
    /// <param name="planetLonDeg">地理经度（度）。</param>
    /// <param name="planetLatDeg">地理纬度（度）。</param>
    /// <returns>void；写入 focusLonDeg / focusLatDeg。</returns>
    public void SnapFocusToPlanetLonLat(float planetLonDeg, float planetLatDeg)
    {
        ResolvePlanetBounds();
        Vector3 local = LonLatToDir(planetLonDeg, planetLatDeg);
        Vector3 world = planetRoot != null ? (planetRoot.rotation * local).normalized : local;
        focusLonDeg = Mathf.Atan2(world.z, world.x) * Mathf.Rad2Deg;
        focusLatDeg = Mathf.Clamp(
            Mathf.Asin(Mathf.Clamp(world.y, -1f, 1f)) * Mathf.Rad2Deg,
            -PlanetCameraConstants.LatitudeLimitDeg, PlanetCameraConstants.LatitudeLimitDeg);
    }

    /// <summary>
    /// 屏幕点射线打星球，得到地理经纬度（网格本地，东经/北纬为正）。
    /// </summary>
    /// <param name="screenPos">屏幕坐标（像素，左下角原点，通常 Input.mousePosition）。</param>
    /// <param name="lonDeg">命中点地理经度（度）。</param>
    /// <param name="latDeg">命中点地理纬度（度）。</param>
    /// <returns>true = 命中星球；false = 未命中或相机未就绪。</returns>
    public bool TryPickPlanetLonLat(Vector2 screenPos, out float lonDeg, out float latDeg)
    {
        lonDeg = 0f;
        latDeg = 0f;
        if (targetCamera == null) return false;
        ResolvePlanetBounds();
        Ray ray = targetCamera.ScreenPointToRay(screenPos);
        if (!TryRaySphere(ray, _center, _radius, out Vector3 hit)) return false;
        Vector3 worldDir = (hit - _center).normalized;
        float ground = GroundElevation(worldDir);
        if (Mathf.Abs(ground) > 0.01f && TryRaySphere(ray, _center, _radius + ground, out Vector3 hit2))
            worldDir = (hit2 - _center).normalized;
        Vector3 local = planetRoot != null
            ? (Quaternion.Inverse(planetRoot.rotation) * worldDir).normalized
            : worldDir;
        lonDeg = Mathf.Atan2(local.z, local.x) * Mathf.Rad2Deg;
        latDeg = Mathf.Asin(Mathf.Clamp(local.y, -1f, 1f)) * Mathf.Rad2Deg;
        return true;
    }

    /// <summary>把平滑状态与速度缓存直接对齐到当前目标值，实现无过渡瞬移。</summary>
    /// <returns>void；改写 _zoomCurrent/_lonCurrent/_latCurrent/_yawCurrent/_pitchUserCurrent，并把四路速度清零。</returns>
    void SnapState()
    {
        _zoomCurrent = Mathf.Clamp01(zoomT);
        _lonCurrent = focusLonDeg;
        _latCurrent = focusLatDeg;
        _yawCurrent = yawDeg;
        _pitchUserCurrent = pitchUserDeg;
        _zoomVel = _lonVel = _latVel = _yawVel = _pitchVel = 0f;
    }

    /// <summary>
    /// 按给定状态求解相机位姿并写回 targetCamera：焦点抬到真实地表、按缩放方案计算高度与倾角、
    /// 两次防穿地抬升，最后写位置、朝向、FOV 与近远裁剪面。
    /// </summary>
    /// <param name="immediate">true=直接使用目标状态（瞬移）；false=使用 LateUpdate 平滑后的状态。</param>
    /// <returns>void；会写入 _pitchEffective，并修改 targetCamera 的 Transform、FOV 与裁剪面。</returns>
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

        // LogAltitude 语义是「离地眼高」h，不是到焦点的斜距。
        // 旧式 dist=h 时抬升只有 h·sin(θ)：θ=5° → 眼高≈0.14·h，被 Clearance 顶到 ~1m 后
        // 真实俯角远大于 HUD 里写的设计角（图一 9.2° 尚能看见地平线，图二标 5° 却钻进草里）。
        float eyeHeight = zoomProfile.LogAltitude(t);
        // 焦点被 FocusBlend 拉向球心时，注视点会下沉 blend × (R + 地表高程)；
        // 相机必须沿同一方向后退相同的下沉量，否则相机会跟着焦点一起沉进星球。
        float focusSink = blend * (_radius + focusGround);

        float pitchWanted = Mathf.Clamp(zoomProfile.DefaultPitch(t) + pitchUser, zoomProfile.pitchMin, zoomProfile.pitchMax);
        float sinP = Mathf.Sin(pitchWanted * Mathf.Deg2Rad);
        // 斜距 = 眼高 / sin(俯角) → 抬升 = 眼高；θ→90° 时斜距→眼高
        float slant = (sinP > 1e-4f) ? (eyeHeight / sinP) : eyeHeight;
        float dist = slant + focusSink;
        _focusDistance = dist;

        Vector3 east = Vector3.Cross(Vector3.up, up);
        if (east.sqrMagnitude < 1e-6f) east = Vector3.Cross(Vector3.right, up);
        east.Normalize();
        Vector3 north = Vector3.Cross(up, east).normalized;

        Quaternion yawRot = Quaternion.AngleAxis(yaw, up);
        Vector3 fwdHoriz = yawRot * (-north); // 默认从北侧看向焦点
        Vector3 lookDir = (Mathf.Sin(pitchWanted * Mathf.Deg2Rad) * (-up) + Mathf.Cos(pitchWanted * Mathf.Deg2Rad) * fwdHoriz).normalized;

        // 焦点 P 在主轴上；沿 lookDir 后退 dist，使相对焦点的抬升 = eyeHeight（未计防穿地）。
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

        // HUD「离地高度」：球心距 − (R + 正下方地表高程)
        Vector3 camFromCenter = camPos - _center;
        float camRadius = camFromCenter.magnitude;
        if (camRadius > 0.01f)
            _eyeAltitude = Mathf.Max(0f, camRadius - (_radius + GroundElevation(camFromCenter / camRadius)));

        Transform tr = targetCamera.transform;
        tr.position = camPos;
        Vector3 look = focus - camPos;
        if (look.sqrMagnitude < 1e-6f) look = -up;
        Vector3 lookN = look.normalized;
        // 上方向始终用焦点当地径向：缩放时只随倾角从空中往下倾斜
        tr.rotation = Quaternion.LookRotation(lookN, up);

        // HUD「俯角」必须是位姿落定后的实测角，不能写设计角 pitchWanted
        // （防穿地顶出后 look 会变；旧 HUD 在 θ 很小时会严重撒谎）
        _pitchEffective = Mathf.Asin(Mathf.Clamp(-Vector3.Dot(lookN, up), -1f, 1f)) * Mathf.Rad2Deg;

        targetCamera.fieldOfView = config.fieldOfView;
        float focusDist = Vector3.Distance(camPos, focus);
        float near = Mathf.Clamp(focusDist * 0.02f, 0.3f, 20f);
        float far = Mathf.Max(20000f, (_radius + eyeHeight) * 8f);
        targetCamera.nearClipPlane = near;
        targetCamera.farClipPlane = far;
    }

    /// <summary>世界方向 → 星球本地方向，取真实地表高程（米）。</summary>
    /// <param name="worldDir">世界空间的单位方向（从球心指向地表点），不能为零向量。</param>
    /// <returns>真实地表高程（米）；body 为空时返回 0。</returns>
    float GroundElevation(Vector3 worldDir)
    {
        if (body == null) return 0f;
        Vector3 local = body.transform.InverseTransformDirection(worldDir);
        return body.SampleElevation(local);
    }

    /// <summary>射线与球面求交，返回最近的正向交点。</summary>
    /// <param name="ray">世界空间射线（direction 需归一化）。</param>
    /// <param name="center">球心世界坐标。</param>
    /// <param name="radius">球半径（米）。</param>
    /// <param name="hit">命中点世界坐标；未命中时为 default。</param>
    /// <returns>true = 相交且交点在射线正方向；false = 未命中或整球在相机背后。</returns>
    static bool TryRaySphere(Ray ray, Vector3 center, float radius, out Vector3 hit)
    {
        Vector3 oc = ray.origin - center;
        float b = Vector3.Dot(oc, ray.direction);
        float c = Vector3.Dot(oc, oc) - radius * radius;
        float disc = b * b - c;
        if (disc < 0f) { hit = default; return false; }
        float sq = Mathf.Sqrt(disc);
        float t = -b - sq;
        if (t < 0f) t = -b + sq;
        if (t < 0f) { hit = default; return false; }
        hit = ray.origin + ray.direction * t;
        return true;
    }

    /// <summary>经纬度（度）转星球本地单位方向：经度绕 Y 轴、纬度决定 Y 分量。</summary>
    /// <param name="lonDeg">经度（度，任意值）。</param>
    /// <param name="latDeg">纬度（度，建议在 ±90 内）。</param>
    /// <returns>归一化的星球本地方向向量。</returns>
    static Vector3 LonLatToDir(float lonDeg, float latDeg)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * Mathf.Cos(lon), Mathf.Sin(lat), cosLat * Mathf.Sin(lon)).normalized;
    }
}
