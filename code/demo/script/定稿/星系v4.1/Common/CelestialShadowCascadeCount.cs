/// <summary>
/// 伪太阳平行光阴影级联档位（Common 层枚举）。
/// 职责：语义化级联数量，禁止业务里写裸数字 1/2/4。
/// 不做：不持有运行时状态、不引用 Unity 场景对象。
/// 被谁用：CelestialLightingConfig、PseudoSunLightManager.ApplyShadowBudget。
/// </summary>
public enum CelestialShadowCascadeCount
{
    /// <summary>单级联：最省，远景精度差。</summary>
    One = 1,

    /// <summary>两级联：v4.1 默认，约 0.4～0.9ms 阴影预算档。</summary>
    Two = 2,

    /// <summary>四级联：近景更细，GPU 更高（正式机慎用）。</summary>
    Four = 4,
}
