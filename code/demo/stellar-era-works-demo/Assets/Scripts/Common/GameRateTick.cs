/// <summary>
/// 速率器一帧的只读快照（Common 层）。
/// 由 GameRateManager 填充后传给 IGameRateDriven；实现方不要再乘一遍 Speed。
/// </summary>
public readonly struct GameRateTick
{
    /// <summary>本帧墙钟秒（Time.unscaledDeltaTime）。</summary>
    public readonly float WallDelta;

    /// <summary>缩放后的墙钟秒：Paused 时为 0，否则 WallDelta × Speed。</summary>
    public readonly float ScaledWallDelta;

    /// <summary>本帧推进的游戏秒（ScaledWallDelta × RealSecondToGameSeconds）。</summary>
    public readonly float GameDeltaSeconds;

    /// <summary>玩家倍速 1～5（暂停时仍保留上次选择，不改成 0）。</summary>
    public readonly int Speed;

    /// <summary>是否全局暂停世界模拟。</summary>
    public readonly bool Paused;

    /// <summary>历元起累计游戏秒（推进后）。</summary>
    public readonly double TotalGameSeconds;

    /// <summary>模拟时（秒）：按 ScaledWallDelta 累加，供草/水等着色器用。</summary>
    public readonly float SimulationTime;

    public GameRateTick(
        float wallDelta,
        float scaledWallDelta,
        float gameDeltaSeconds,
        int speed,
        bool paused,
        double totalGameSeconds,
        float simulationTime)
    {
        WallDelta = wallDelta;
        ScaledWallDelta = scaledWallDelta;
        GameDeltaSeconds = gameDeltaSeconds;
        Speed = speed;
        Paused = paused;
        TotalGameSeconds = totalGameSeconds;
        SimulationTime = simulationTime;
    }
}
