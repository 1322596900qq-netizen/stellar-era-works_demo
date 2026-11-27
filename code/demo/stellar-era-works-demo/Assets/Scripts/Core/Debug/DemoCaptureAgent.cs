using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 无人值守验收代理：只在命令行带 <c>-shot</c> 时创建，正常游玩不受影响。
///
/// 用法：
///   StellarEraWorksDemo.exe -shot D:/tmp/menu.png -startScene MainMenu -shotDelay 4
///   StellarEraWorksDemo.exe -shot D:/tmp/forest.png -startScene TreeShowcase -pageAction forest -shotDelay 5
///
/// 参数：
///   -shot &lt;绝对路径&gt;   截图输出文件（PNG），截完自动退出。
///   -startScene &lt;场景名&gt; 先切到指定场景再截（留空 = 当前首场景）。
///   -pageAction &lt;动作&gt;  截图前向场景内所有 MonoBehaviour 广播 OnCaptureAction(动作)。
///   -shotDelay &lt;秒&gt;     进入场景后等待多久再截，默认 4 秒。
///   -shotCount &lt;张&gt;     连拍张数，默认 1；&gt;1 时输出 xxx_000.png、xxx_001.png…
///   -shotEvery &lt;秒&gt;     连拍间隔，默认 1 秒（用于把过程录成视频）。
///
/// 之所以不抓屏而是让游戏自己截：打包后的窗口可能在另一个会话里，外部工具拿不到窗口表面。
/// </summary>
public class DemoCaptureAgent : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        string shotPath = GetArg("-shot");
        if (string.IsNullOrEmpty(shotPath)) return;

        var go = new GameObject("DemoCaptureAgent");
        DontDestroyOnLoad(go);
        var agent = go.AddComponent<DemoCaptureAgent>();
        agent.StartCoroutine(agent.Run(
            shotPath,
            GetArg("-startScene"),
            GetArg("-pageAction"),
            GetFloatArg("-shotDelay", 4f)));
    }

    IEnumerator Run(string shotPath, string startScene, string pageAction, float delay)
    {
        yield return new WaitForSeconds(0.8f);

        if (!string.IsNullOrEmpty(startScene) &&
            SceneManager.GetActiveScene().name != startScene &&
            Application.CanStreamedLevelBeLoaded(startScene))
        {
            SceneManager.LoadScene(startScene);
            yield return new WaitForSeconds(1.0f);
        }

        yield return new WaitForSeconds(Mathf.Max(0.2f, delay));

        if (!string.IsNullOrEmpty(pageAction))
        {
            MonoBehaviour[] all = FindObjectsOfType<MonoBehaviour>();
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i] == null) continue;
                all[i].SendMessage("OnCaptureAction", pageAction, SendMessageOptions.DontRequireReceiver);
            }
            yield return new WaitForSeconds(1.5f);
        }

        yield return new WaitForEndOfFrame();

        int shotCount = Mathf.Max(1, (int)GetFloatArg("-shotCount", 1f));
        float shotEvery = Mathf.Max(0.02f, GetFloatArg("-shotEvery", 1f));

        if (shotCount == 1)
        {
            ScreenCapture.CaptureScreenshot(shotPath, 1);
            Debug.Log("[DemoCaptureAgent] 截图已写入：" + shotPath);
        }
        else
        {
            // 连拍：xxx_000.png, xxx_001.png ... 用于把过程录成视频，而不是只交一张静帧
            string dir = Path.GetDirectoryName(shotPath) ?? ".";
            string stem = Path.GetFileNameWithoutExtension(shotPath);
            for (int i = 0; i < shotCount; i++)
            {
                string framePath = Path.Combine(dir, stem + "_" + i.ToString("000") + ".png");
                ScreenCapture.CaptureScreenshot(framePath, 1);
                Debug.Log("[DemoCaptureAgent] 连拍 " + (i + 1) + "/" + shotCount + "：" + framePath);
                yield return new WaitForEndOfFrame();
                yield return new WaitForSeconds(shotEvery);
            }
        }

        // 等文件落盘再退出
        yield return new WaitForSeconds(1.5f);
        Application.Quit();
    }

    static string GetArg(string name)
    {
        string[] args = System.Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i] == name) return args[i + 1];
        }
        return null;
    }

    static float GetFloatArg(string name, float fallback)
    {
        string raw = GetArg(name);
        return float.TryParse(raw, out float v) ? v : fallback;
    }
}
