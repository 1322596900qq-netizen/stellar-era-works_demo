using UnityEngine;

/// <summary>
/// 游戏时间：现实 1s = 游戏 120s；倍速 1～5；历元 0年1月1日00:00。
/// </summary>
[DisallowMultipleComponent]
public class GameTimeManager : MonoBehaviour
{
    public GameTimeCore time = new GameTimeCore();

    [SerializeField, Range(CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed)]
    int speed = 1;

    public int Speed => speed;
    public double TotalGameSeconds => time != null ? time.totalGameSeconds : 0d;
    public float SiderealDayPhase01 => time != null ? time.SiderealDayPhase01() : 0f;
    public float YearPhase01 => time != null ? time.YearPhase01() : 0f;
    public string CalendarText => time != null ? time.FormatCalendar() : "0年01月01日 00:00";

    public void SetSpeed(int value)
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
        time.Advance(Time.unscaledDeltaTime, speed);
    }
}
