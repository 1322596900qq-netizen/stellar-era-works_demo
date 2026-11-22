using UnityEngine;

/// <summary>
/// 地球本体姿态：Body = 倾角 × 恒星日自旋（只跟游戏时）。
/// planetRoot.rotation = View × Body；拖拽只改 View，不改 Body / 时间。
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(100)]
public class EarthOrientationManager : MonoBehaviour
{
    public Transform planetRoot;
    public GameTimeManager gameTime;
    public PlanetCameraManager cameraManager;
    public bool applySpin = true;

    /// <summary>仅倾角+自旋（不含拖拽视角）。</summary>
    public Quaternion BodyRotation { get; private set; } = Quaternion.identity;

    void Awake()
    {
        ResolveRefs();
        RebuildBodyFromTime();
        ApplyRoot();
    }

    void LateUpdate()
    {
        ResolveRefs();
        if (planetRoot == null) return;
        Quaternion bodyOld = BodyRotation;
        RebuildBodyFromTime();
        // 默认跟随：补偿 View，使地表相对镜头不动；观测模式跳过
        if (cameraManager != null)
            cameraManager.OnBodySpinUpdated(bodyOld, BodyRotation);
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

    /// <summary>planetRoot = View × Body。</summary>
    public void ApplyRoot()
    {
        if (planetRoot == null) return;
        Quaternion view = cameraManager != null ? cameraManager.SolarSystemViewRotation : Quaternion.identity;
        planetRoot.rotation = view * BodyRotation;
    }

    /// <summary>归北/开局：历元 + Body 仅倾角。</summary>
    public void ResetSpin()
    {
        ResolveRefs();
        if (gameTime != null) gameTime.ResetToEpoch();
        BodyRotation = ObliquityRotation();
        ApplyRoot();
    }

    public void EnsureObliquityBaseline()
    {
        BodyRotation = ObliquityRotation();
        ApplyRoot();
    }

    public static Quaternion ObliquityRotation()
    {
        return Quaternion.AngleAxis(CelestialScaleConstants.EarthObliquityDeg, Vector3.right);
    }

    /// <summary>经度0地方时（小时）：只用黄道太阳×Body，不含 View。</summary>
    public static float Lon0SolarHours(float yearPhase01, float siderealDayPhase01)
    {
        Vector3 sun = EarthOrbitCore.SunDirectionEcliptic(yearPhase01);
        Quaternion body = ObliquityRotation() * Quaternion.AngleAxis(siderealDayPhase01 * 360f, Vector3.up);
        Vector3 north = body * Vector3.up;
        Vector3 lon0 = body * Vector3.right;
        Vector3 sunEq = Vector3.ProjectOnPlane(sun, north);
        Vector3 lon0Eq = Vector3.ProjectOnPlane(lon0, north);
        if (sunEq.sqrMagnitude < 1e-8f || lon0Eq.sqrMagnitude < 1e-8f) return 12f;
        sunEq.Normalize();
        lon0Eq.Normalize();
        float ang = Vector3.SignedAngle(lon0Eq, sunEq, north);
        return Mathf.Repeat(12f + ang / 15f, 24f);
    }
}
