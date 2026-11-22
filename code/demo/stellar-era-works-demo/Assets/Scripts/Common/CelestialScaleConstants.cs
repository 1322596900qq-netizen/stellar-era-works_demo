/// <summary>
/// 天体尺度与地球自转常量（Common 层）。
/// 职责：游戏地球直径 4km 相对真实地球的缩放系数、轴倾角、恒星日、时间倍率；供轨道/姿态/时间模块只读。
/// 不做：不持有运行时状态、不引用 Unity 场景对象。
/// </summary>
public static class CelestialScaleConstants
{
    /// <summary>真实地球赤道直径（米）。</summary>
    public const double RealEarthDiameterMeters = 12_742_000d;

    /// <summary>游戏中地球直径（米）= 2 × Demo4 radius(2000)。</summary>
    public const float GameEarthDiameterMeters = 4000f;

    /// <summary>游戏中地球半径（米）。</summary>
    public const float GameEarthRadiusMeters = GameEarthDiameterMeters * 0.5f;

    /// <summary>尺度系数 k = 游戏地球直径 / 真实地球直径。</summary>
    public const double ScaleK = GameEarthDiameterMeters / RealEarthDiameterMeters;

    /// <summary>地球自转轴相对黄道法向的倾角（度）。</summary>
    public const float EarthObliquityDeg = 23.44f;

    /// <summary>恒星日长度（游戏秒）。</summary>
    public const double SiderealDayGameSeconds = 86_164.0905d;

    /// <summary>回归年长度（游戏秒），用于公转相位。</summary>
    public const double TropicalYearGameSeconds = 31_556_925.216d;

    /// <summary>现实 1 秒对应的游戏秒数（1s = 2 游戏分钟）。</summary>
    public const float RealSecondToGameSeconds = 120f;

    /// <summary>玩家可选时间倍速下限。</summary>
    public const int MinTimeSpeed = 1;

    /// <summary>玩家可选时间倍速上限。</summary>
    public const int MaxTimeSpeed = 5;

    /// <summary>缩放后的 1 AU（米）。</summary>
    public static double ScaledAuMeters => 149_597_870_700d * ScaleK;

    /// <summary>缩放后的太阳直径（米），约 437 km。</summary>
    public static double ScaledSunDiameterMeters => 1_392_700_000d * ScaleK;

    /// <summary>缩放后太阳直径（公里），便于文档/HUD。</summary>
    public static double ScaledSunDiameterKm => ScaledSunDiameterMeters / 1000d;

    /// <summary>历法用平太阳日（游戏秒）。</summary>
    public const double MeanSolarDayGameSeconds = 86_400d;

    /// <summary>历法用年天数（无闰，年 0 起算）。</summary>
    public const int CalendarDaysPerYear = 365;

    /// <summary>
    /// 地球上看太阳的角直径（弧度）。地日距离与太阳直径同乘 ScaleK，角径与真实一致 ≈ 0.53°。
    /// </summary>
    public static double SunAngularDiameterRadians
    {
        get
        {
            double r = ScaledSunDiameterMeters * 0.5d;
            double d = ScaledAuMeters;
            if (d <= 1e-9d) return 0d;
            return 2d * System.Math.Atan(r / d);
        }
    }
}
