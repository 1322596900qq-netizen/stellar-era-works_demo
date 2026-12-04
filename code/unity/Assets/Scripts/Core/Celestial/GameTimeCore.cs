using UnityEngine;

/// <summary>
/// 游戏时间纯计算（Core 层）：累加游戏秒、倍速夹取、恒星日/年相位、历元日历。
/// 历元 = 0 年 1 月 1 日 00:00（totalGameSeconds = 0）。
/// </summary>
[System.Serializable]
public class GameTimeCore
{
    /// <summary>自历元起已流逝的游戏秒。</summary>
    public double totalGameSeconds;

    /// <summary>
    /// 推进游戏秒。speed≤0 表示暂停（不推进）；speed≥1 时夹取到 [MinTimeSpeed, MaxTimeSpeed]。
    /// 注意：不可对暂停态使用 Clamp(speed, MinTimeSpeed, …)，否则 0 会被抬成 1，暂停失效。
    /// </summary>
    public void Advance(float wallDeltaSeconds, int speed)
    {
        if (speed <= 0) return;
        int s = Mathf.Clamp(speed, CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed);
        totalGameSeconds += wallDeltaSeconds * CelestialScaleConstants.RealSecondToGameSeconds * s;
        if (totalGameSeconds < 0d) totalGameSeconds = 0d;
    }

    /// <summary>回到 0 年 1 月 1 日 00:00。</summary>
    public void ResetToEpoch()
    {
        totalGameSeconds = 0d;
    }

    public float SiderealDayPhase01()
    {
        double day = CelestialScaleConstants.SiderealDayGameSeconds;
        double p = totalGameSeconds / day;
        p -= System.Math.Floor(p);
        return (float)p;
    }

    public float YearPhase01()
    {
        double year = CelestialScaleConstants.TropicalYearGameSeconds;
        double p = totalGameSeconds / year;
        p -= System.Math.Floor(p);
        return (float)p;
    }

    /// <summary>
    /// 历元日历（平太阳日 86400s，年 365 天，月长固定无闰）。
    /// year 从 0 起；month/day 从 1 起；hour/minute 从 0 起。
    /// </summary>
    public void GetCalendar(out int year, out int month, out int day, out int hour, out int minute)
    {
        double daySec = CelestialScaleConstants.MeanSolarDayGameSeconds;
        long totalDays = (long)System.Math.Floor(totalGameSeconds / daySec);
        double tod = totalGameSeconds - totalDays * daySec;
        if (tod < 0d) tod = 0d;

        year = (int)(totalDays / CelestialScaleConstants.CalendarDaysPerYear);
        int doy = (int)(totalDays % CelestialScaleConstants.CalendarDaysPerYear);
        if (doy < 0) doy = 0;

        // 平年各月天数
        int[] md = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
        month = 1;
        day = doy + 1;
        for (int m = 0; m < 12; m++)
        {
            if (day <= md[m]) { month = m + 1; break; }
            day -= md[m];
            month = m + 2;
        }

        hour = (int)(tod / 3600d);
        minute = (int)((tod - hour * 3600d) / 60d);
        if (hour > 23) hour = 23;
        if (minute > 59) minute = 59;
    }

    public string FormatCalendar()
    {
        GetCalendar(out int y, out int mo, out int d, out int h, out int mi);
        return string.Format("{0}年{1:00}月{2:00}日 {3:00}:{4:00}", y, mo, d, h, mi);
    }
}
