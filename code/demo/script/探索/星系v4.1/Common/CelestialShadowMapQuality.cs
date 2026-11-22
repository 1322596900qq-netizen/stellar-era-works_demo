/// <summary>
/// 伪太阳阴影图分辨率档位（Common 层枚举）。
/// 职责：映射到 Unity ShadowResolution，避免 Manager 里写裸枚举数字。
/// 不做：不持有运行时状态。
/// 被谁用：CelestialLightingConfig、PseudoSunLightManager.ApplyShadowBudget。
/// </summary>
public enum CelestialShadowMapQuality
{
    /// <summary>对应 ShadowResolution.Low。</summary>
    Low = 0,

    /// <summary>对应 ShadowResolution.Medium；v4.1 默认。</summary>
    Medium = 1,

    /// <summary>对应 ShadowResolution.High。</summary>
    High = 2,

    /// <summary>对应 ShadowResolution.VeryHigh。</summary>
    VeryHigh = 3,
}
