/// <summary>
/// 受游戏速率驱动的系统（Common 层接口）。
/// 在 GameRateManager 注册后，每帧收到一次 OnGameRateTick；暂停帧 Scaled/Game Δt 为 0。
/// </summary>
public interface IGameRateDriven
{
    /// <summary>速率器推送的一帧；不要再乘 Speed。</summary>
    void OnGameRateTick(in GameRateTick tick);
}
