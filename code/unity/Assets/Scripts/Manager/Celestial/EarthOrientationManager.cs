using UnityEngine;

/// <summary>
/// 地球本体姿态：Body = 倾角 × 恒星日自旋（只跟游戏时）。
/// 跟随建设：planetRoot 钉在 FollowLock，View = Lock × Inv(Body) → 地表不转、太阳走。
/// 观测自转：planetRoot = View × Body → 大陆相对镜头转。
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(100)]
public class EarthOrientationManager : MonoBehaviour
{
    public Transform planetRoot;
    public GameTimeManager gameTime;
    public PlanetCameraManager cameraManager;
    public bool applySpin = true;

    public Quaternion BodyRotation { get; private set; } = Quaternion.identity;

    void Awake()
    {
        ResolveRefs();
        RebuildBodyFromTime();
        if (planetRoot != null) planetRoot.rotation = BodyRotation;
        if (cameraManager != null)
        {
            cameraManager.SetSolarSystemViewRotation(Quaternion.identity);
            cameraManager.CancelObservingPlanetSpin(); // 默认跟随，锁=当前倾角朝向
        }
        ApplyRoot();
    }

    void LateUpdate()
    {
        ResolveRefs();
        if (planetRoot == null) return;
        RebuildBodyFromTime();
        ApplyRoot();
    }

    void ResolveRefs()
    {
        if (cameraManager == null) cameraManager = FindObjectOfType<PlanetCameraManager>();
        if (gameTime == null) gameTime = FindObjectOfType<GameTimeManager>();
        if (planetRoot == null && cameraManager != null) planetRoot = cameraManager.planetRoot;
        if (planetRoot == null)
        {
            var pm = FindObjectOfType<PlanetManager>();
            if (pm != null) planetRoot = pm.transform;
        }
    }

    void RebuildBodyFromTime()
    {
        float spinDeg = 0f;
        if (applySpin && gameTime != null)
            spinDeg = gameTime.SiderealDayPhase01 * 360f;
        BodyRotation = ObliquityRotation() * Quaternion.AngleAxis(spinDeg, Vector3.up);
    }

    /// <summary>
    /// 跟随：锁住 root 朝向，反推 View；观测：root = View × Body。
    /// </summary>
    public void ApplyRoot()
    {
        if (planetRoot == null) return;
        if (cameraManager == null)
        {
            planetRoot.rotation = BodyRotation;
            return;
        }

        if (cameraManager.FollowPlanetSpin)
        {
            Quaternion lockRot = cameraManager.FollowLockRotation;
            // View × Body = Lock  ⇒  View = Lock × Inv(Body)
            Quaternion view = lockRot * Quaternion.Inverse(BodyRotation);
            cameraManager.SetSolarSystemViewRotation(view);
            planetRoot.rotation = lockRot;
        }
        else
        {
            planetRoot.rotation = cameraManager.SolarSystemViewRotation * BodyRotation;
        }
    }

    /// <summary>
    /// 仅把太阳系视角 View 归到「相对当前 Body 的指南针正北」基准，不改游戏时 / 自转相位 / 晨昏。
    /// 曾误在此调用 ResetToEpoch，导致按 N 时间归零、晨昏线跳回历元——已禁止。
    /// </summary>
    /// <returns>void；重算 Body（来自当前时间）、View=I，跟随则重抓锁。</returns>
    public void AlignViewToCompassNorth()
    {
        ResolveRefs();
        RebuildBodyFromTime();
        if (cameraManager != null)
        {
            // View = I → 伪太阳按黄道；Body 仍跟当前历元 → 晨昏线不动
            cameraManager.SetSolarSystemViewRotation(Quaternion.identity);
            if (planetRoot != null) planetRoot.rotation = BodyRotation;
            // 不改观测/跟随模式：跟随则重抓锁，观测则按 View×Body 继续
            if (cameraManager.FollowPlanetSpin)
                cameraManager.CancelObservingPlanetSpin();
            else
                ApplyRoot();
            return;
        }
        if (planetRoot != null) planetRoot.rotation = BodyRotation;
        ApplyRoot();
    }

    /// <summary>
    /// 兼容旧名：等同 <see cref="AlignViewToCompassNorth"/>，绝不重置历元。
    /// 需要时间归零请显式调用 <see cref="GameTimeManager.ResetToEpoch"/>（仅开局/换种子）。
    /// </summary>
    public void ResetSpin() => AlignViewToCompassNorth();

    public void EnsureObliquityBaseline()
    {
        BodyRotation = ObliquityRotation();
        ApplyRoot();
    }

    public static Quaternion ObliquityRotation()
    {
        return Quaternion.AngleAxis(CelestialScaleConstants.EarthObliquityDeg, Vector3.right);
    }

    /// <summary>经度 0 子午线地方时（小时，0~24）；只用 Body×黄道太阳，不含 View。</summary>
    public static float Lon0SolarHours(float yearPhase01, float siderealDayPhase01)
        => LocalSolarHours(yearPhase01, siderealDayPhase01, 0f);

    /// <summary>
    /// 指定地理经度的地方太阳时（小时，0~24）。
    /// 经度约定与网格一致：本地 (cosL·cosλ, sinL, cosL·sinλ)，λ 东经为正；与 View/拖拽无关。
    /// </summary>
    /// <param name="yearPhase01">公转相位 0~1。</param>
    /// <param name="siderealDayPhase01">恒星日相位 0~1。</param>
    /// <param name="lonDeg">地理经度（度，东经为正）。</param>
    /// <returns>地方时小时数，[0,24)。</returns>
    public static float LocalSolarHours(float yearPhase01, float siderealDayPhase01, float lonDeg)
    {
        Vector3 sun = EarthOrbitCore.SunDirectionEcliptic(yearPhase01);
        Quaternion body = ObliquityRotation() * Quaternion.AngleAxis(siderealDayPhase01 * 360f, Vector3.up);
        Vector3 north = body * Vector3.up;
        float lon = lonDeg * Mathf.Deg2Rad;
        Vector3 meridianLocal = new Vector3(Mathf.Cos(lon), 0f, Mathf.Sin(lon)); // 赤道上该经线
        Vector3 meridian = body * meridianLocal;
        Vector3 sunEq = Vector3.ProjectOnPlane(sun, north);
        Vector3 merEq = Vector3.ProjectOnPlane(meridian, north);
        if (sunEq.sqrMagnitude < 1e-8f || merEq.sqrMagnitude < 1e-8f) return 12f;
        sunEq.Normalize();
        merEq.Normalize();
        float ang = Vector3.SignedAngle(merEq, sunEq, north);
        return Mathf.Repeat(12f + ang / 15f, 24f);
    }
}
