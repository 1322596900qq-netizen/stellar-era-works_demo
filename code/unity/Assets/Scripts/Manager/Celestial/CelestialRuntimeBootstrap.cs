using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 星系 v4.0 运行时自举：每次进入 Demo4/Demo5 星球场景都挂上时间/姿态/伪太阳。
/// 注意：RuntimeInitialize AfterSceneLoad 只在首场景触发一次，必须再订 sceneLoaded，
/// 否则从主菜单进 Demo4 时自转/光照整套都不会出现。
/// </summary>
public static class CelestialRuntimeBootstrap
{
    static bool _hooked;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Init()
    {
        if (!_hooked)
        {
            _hooked = true;
            SceneManager.sceneLoaded += OnSceneLoaded;
        }
        TryBootstrap(SceneManager.GetActiveScene());
    }

    static void OnSceneLoaded(Scene scene, LoadSceneMode mode)
    {
        TryBootstrap(scene);
    }

    static void TryBootstrap(Scene scene)
    {
        if (!scene.IsValid() || string.IsNullOrEmpty(scene.name)) return;
        string n = scene.name;
        if (n.IndexOf("Demo4", System.StringComparison.OrdinalIgnoreCase) < 0
            && n.IndexOf("Demo5", System.StringComparison.OrdinalIgnoreCase) < 0
            && n.IndexOf("Planet", System.StringComparison.OrdinalIgnoreCase) < 0)
            return;

        if (Object.FindObjectOfType<PlanetManager>() == null
            && Object.FindObjectOfType<PlanetCameraManager>() == null)
            return;

        Ensure<GameTimeManager>("GameTime");
        Ensure<GameRateManager>("GameRate");
        Ensure<EarthOrientationManager>("EarthOrientation");
        Ensure<PseudoSunLightManager>("PseudoSunLight");
        // 初值：把 GameTime 上的 Inspector 倍速同步到速率器（若有）
        var time = Object.FindObjectOfType<GameTimeManager>();
        var rate = Object.FindObjectOfType<GameRateManager>();
        if (time != null && rate != null) rate.SetSpeed(time.Speed);
        Shader.SetGlobalFloat("_DayNightLayerOn", 0f);
        Debug.Log("[CelestialRuntimeBootstrap] ensured celestial managers in " + n);
    }

    static void Ensure<T>(string name) where T : Component
    {
        if (Object.FindObjectOfType<T>() != null) return;
        var go = new GameObject(name);
        go.AddComponent<T>();
    }
}
