using System.Collections;
using UnityEngine;

/// <summary>
/// 速率器自测：验证暂停冻结游戏秒、倍速放大推进量。
/// 启动：命令行 -gameRateSelfTest 或环境变量 STELLAR_GAME_RATE_SELFTEST=1。
/// </summary>
public class GameRateSelfTest : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void MaybeStart()
    {
        bool flag = false;
        foreach (string a in System.Environment.GetCommandLineArgs())
            if (a == "-gameRateSelfTest") flag = true;
        string env = System.Environment.GetEnvironmentVariable("STELLAR_GAME_RATE_SELFTEST");
        if (env == "1" || env == "true") flag = true;
        if (!flag) return;

        var go = new GameObject("GameRateSelfTest");
        DontDestroyOnLoad(go);
        go.AddComponent<GameRateSelfTest>();
    }

    IEnumerator Start()
    {
        float wait = 0f;
        GameRateManager rate = null;
        GameTimeManager time = null;
        while (wait < 30f)
        {
            rate = FindObjectOfType<GameRateManager>();
            time = FindObjectOfType<GameTimeManager>();
            if (rate != null && time != null) break;
            wait += Time.unscaledDeltaTime;
            yield return null;
        }
        if (rate == null || time == null)
        {
            Debug.LogError("[GameRateSelfTest] FAIL: missing GameRateManager/GameTimeManager");
            Quit(1);
            yield break;
        }

        rate.Resume();
        rate.SetSpeed(1);
        double t0 = time.TotalGameSeconds;
        float sim0 = rate.SimulationTime;
        yield return WaitWall(0.5f);
        double t1 = time.TotalGameSeconds;
        float sim1 = rate.SimulationTime;
        double d1 = t1 - t0;
        float sd1 = sim1 - sim0;
        if (d1 <= 0d || sd1 <= 0f)
        {
            Debug.LogError($"[GameRateSelfTest] FAIL: ×1 did not advance game={d1} sim={sd1}");
            Quit(2);
            yield break;
        }

        rate.Pause();
        double tp0 = time.TotalGameSeconds;
        float sp0 = rate.SimulationTime;
        yield return WaitWall(0.4f);
        double tp1 = time.TotalGameSeconds;
        float sp1 = rate.SimulationTime;
        if (System.Math.Abs(tp1 - tp0) > 1e-3 || Mathf.Abs(sp1 - sp0) > 1e-4f)
        {
            Debug.LogError($"[GameRateSelfTest] FAIL: pause leaked gameΔ={tp1 - tp0} simΔ={sp1 - sp0}");
            Quit(3);
            yield break;
        }

        rate.Resume();
        rate.SetSpeed(5);
        double t5a = time.TotalGameSeconds;
        yield return WaitWall(0.5f);
        double t5b = time.TotalGameSeconds;
        double d5 = t5b - t5a;
        // ×5 应明显快于 ×1 同墙钟窗口
        if (d5 < d1 * 3.0)
        {
            Debug.LogError($"[GameRateSelfTest] FAIL: ×5 not fast enough d5={d5} d1={d1}");
            Quit(4);
            yield break;
        }

        Debug.Log($"[GameRateSelfTest] PASS d1={d1:F1} d5={d5:F1} pauseOK sim×1={sd1:F3}");
        Quit(0);
    }

    static IEnumerator WaitWall(float sec)
    {
        float t = 0f;
        while (t < sec) { t += Time.unscaledDeltaTime; yield return null; }
    }

    static void Quit(int code)
    {
        if (Application.isEditor)
            Debug.Log($"[GameRateSelfTest] editor exit code {code}");
        else
            Application.Quit(code);
    }
}
