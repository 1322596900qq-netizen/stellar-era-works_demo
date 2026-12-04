using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 游戏速率控制器（Manager 层）：倍速 1～5、暂停、模拟时、注册表。
/// 职责：作为世界模拟的唯一速率源；推进 SimulationTime；通知 IGameRateDriven；推送 _GameSimTime。
/// 不做：不改 Time.timeScale；不画 UI（见 GameRateOverlay）；不直接算自转矩阵。
/// 依赖：CelestialScaleConstants、GameTimeManager（日历推进）、EarthOrientationManager.Lon0SolarHours。
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(50)]
public class GameRateManager : MonoBehaviour
{
    static readonly int GameSimTimeId = Shader.PropertyToID("_GameSimTime");
    static readonly int UseGameSimTimeId = Shader.PropertyToID("_UseGameSimTime");

    static GameRateManager _instance;

    /// <summary>场景内速率器；未自举时可为 null。</summary>
    public static GameRateManager Instance => _instance;

    [SerializeField, Range(CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed)]
    int speed = 1;

    [SerializeField]
    bool paused;

    readonly List<IGameRateDriven> _driven = new List<IGameRateDriven>(16);
    float _simulationTime;
    GameTimeManager _gameTime;

    public int Speed => speed;
    public bool Paused => paused;

    /// <summary>本帧缩放墙钟 Δt；暂停为 0。</summary>
    public float ScaledDeltaTime =>
        paused ? 0f : Time.unscaledDeltaTime * Mathf.Max(0, speed);

    /// <summary>按倍速累加的模拟时（秒）；暂停冻结。</summary>
    public float SimulationTime => _simulationTime;

    /// <summary>暂停时为 0，否则为 Speed（供 GameTimeManager.Advance）。</summary>
    public int EffectiveSpeed => paused ? 0 : speed;

    public string CalendarText =>
        _gameTime != null ? _gameTime.CalendarText : "0年01月01日 00:00";

    public string Lon0SolarText
    {
        get
        {
            float year = _gameTime != null ? _gameTime.YearPhase01 : 0f;
            float day = _gameTime != null ? _gameTime.SiderealDayPhase01 : 0f;
            float hours = EarthOrientationManager.Lon0SolarHours(year, day);
            int h = Mathf.FloorToInt(hours);
            int m = Mathf.FloorToInt((hours - h) * 60f);
            return string.Format("{0:00}:{1:00}", h, m);
        }
    }

    void Awake()
    {
        if (_instance != null && _instance != this)
        {
            Destroy(gameObject);
            return;
        }
        _instance = this;
        speed = Mathf.Clamp(speed, CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed);
        Shader.SetGlobalFloat(UseGameSimTimeId, 1f);
        Shader.SetGlobalFloat(GameSimTimeId, _simulationTime);
    }

    void OnDestroy()
    {
        if (_instance == this) _instance = null;
    }

    public void SetSpeed(int value)
    {
        speed = Mathf.Clamp(value, CelestialScaleConstants.MinTimeSpeed, CelestialScaleConstants.MaxTimeSpeed);
        if (_gameTime != null) _gameTime.SyncSpeedFromRate(speed);
    }

    public void Pause() => paused = true;
    public void Resume() => paused = false;
    public void TogglePause() => paused = !paused;

    public void Register(IGameRateDriven driven)
    {
        if (driven == null) return;
        if (!_driven.Contains(driven)) _driven.Add(driven);
    }

    public void Unregister(IGameRateDriven driven)
    {
        if (driven == null) return;
        _driven.Remove(driven);
    }

    void Update()
    {
        if (_gameTime == null) _gameTime = FindObjectOfType<GameTimeManager>();

        float wall = Time.unscaledDeltaTime;
        int effective = EffectiveSpeed;
        float scaled = wall * effective;
        _simulationTime += scaled;

        float gameDt = scaled * CelestialScaleConstants.RealSecondToGameSeconds;
        double total = _gameTime != null ? _gameTime.TotalGameSeconds : 0d;

        var tick = new GameRateTick(
            wall, scaled, gameDt, speed, paused, total, _simulationTime);

        Shader.SetGlobalFloat(GameSimTimeId, _simulationTime);

        for (int i = _driven.Count - 1; i >= 0; i--)
        {
            var d = _driven[i];
            if (d == null)
            {
                _driven.RemoveAt(i);
                continue;
            }
            d.OnGameRateTick(in tick);
        }
    }
}
