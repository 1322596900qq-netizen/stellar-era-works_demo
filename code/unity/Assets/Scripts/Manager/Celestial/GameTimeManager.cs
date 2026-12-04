using UnityEngine;

/// <summary>
/// 游戏时间：现实 1s = 游戏 120s；历元 0年1月1日00:00。
/// 倍速/暂停权威在 GameRateManager；本组件只按 EffectiveSpeed 推进 GameTimeCore。
/// </summary>
[DisallowMultipleComponent]
public class GameTimeManager : MonoBehaviour
{
    public GameTimeCore time = new GameTimeCore();

    [SerializeField, Range(CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed)]
    int speed = 1;

    public int Speed
    {
        get
        {
            var rate = GameRateManager.Instance;
            return rate != null ? rate.Speed : speed;
        }
    }

    public double TotalGameSeconds => time != null ? time.totalGameSeconds : 0d;
    public float SiderealDayPhase01 => time != null ? time.SiderealDayPhase01() : 0f;
    public float YearPhase01 => time != null ? time.YearPhase01() : 0f;
    public string CalendarText => time != null ? time.FormatCalendar() : "0年01月01日 00:00";

    /// <summary>无速率器时的本地倍速；有速率器时转发到 GameRateManager。</summary>
    public void SetSpeed(int value)
    {
        speed = Mathf.Clamp(value, CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed);
        var rate = GameRateManager.Instance;
        if (rate != null) rate.SetSpeed(speed);
    }

    /// <summary>由 GameRateManager 回写 Inspector 镜像字段。</summary>
    public void SyncSpeedFromRate(int value)
    {
        speed = Mathf.Clamp(value, CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed);
    }

    public void ResetToEpoch()
    {
        if (time == null) time = new GameTimeCore();
        time.ResetToEpoch();
    }

    void Awake()
    {
        if (time == null) time = new GameTimeCore();
        if (time.totalGameSeconds < 0d) time.totalGameSeconds = 0d;
    }

    void Update()
    {
        if (time == null) time = new GameTimeCore();
        int effective = speed;
        var rate = GameRateManager.Instance;
        if (rate != null) effective = rate.EffectiveSpeed;
        // effective=0 为暂停；Advance 内部也会对 ≤0 直接 return（勿再 Clamp 成 MinTimeSpeed）
        if (effective <= 0) return;
        time.Advance(Time.unscaledDeltaTime, effective);
    }
}
