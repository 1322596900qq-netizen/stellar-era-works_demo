using System.Collections;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 赤道跟随锁自测：跟随/取消后 planetRoot 世界朝向应几乎不动；仅观测自转时才大转。
/// 启动参数 -FollowSpinSelfTest；截图写到 Build/Windows/FollowSpinSelfTest/。
/// </summary>
public class FollowSpinSelfTest : MonoBehaviour
{
    static bool _started;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_started) return;
        foreach (var a in System.Environment.GetCommandLineArgs())
            if (a == "-FollowSpinSelfTest") { _started = true; break; }
        if (!_started) return;
        var go = new GameObject("FollowSpinSelfTest");
        DontDestroyOnLoad(go);
        go.AddComponent<FollowSpinSelfTest>();
    }

    void Start() { StartCoroutine(Run()); }

    IEnumerator Run()
    {
        var sb = new StringBuilder();
        int fail = 0;
        sb.AppendLine("FollowSpinSelfTest " + System.DateTime.Now.ToString("o"));

        string shotDir = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "FollowSpinSelfTest");
        Directory.CreateDirectory(shotDir);

        if (SceneManager.GetActiveScene().name.IndexOf("Demo4", System.StringComparison.OrdinalIgnoreCase) < 0)
        {
            SceneManager.LoadScene("Demo4PlanetTerrain");
            yield return null;
            yield return null;
        }

        PlanetManager planet = null;
        float w = 0f;
        while (w < 180f)
        {
            planet = FindObjectOfType<PlanetManager>();
            if (planet != null && planet.IsBuilt) break;
            w += Time.unscaledDeltaTime;
            yield return null;
        }
        if (planet == null || !planet.IsBuilt)
        {
            fail++; sb.AppendLine("FAIL: planet not built");
            Finish(sb, fail, shotDir);
            yield break;
        }

        // 等自举
        PlanetCameraManager rig = null;
        EarthOrientationManager orient = null;
        GameTimeManager time = null;
        for (int i = 0; i < 60; i++)
        {
            rig = FindObjectOfType<PlanetCameraManager>();
            orient = FindObjectOfType<EarthOrientationManager>();
            time = FindObjectOfType<GameTimeManager>();
            if (rig != null && orient != null && time != null) break;
            yield return null;
        }
        if (rig == null || orient == null || time == null)
        {
            fail++; sb.AppendLine("FAIL: missing managers");
            Finish(sb, fail, shotDir);
            yield break;
        }

        // 赤道侧视：焦点 lat0，略降缩放+俯仰，大陆左右移更明显
        rig.AlignNorthUp();
        yield return null;
        rig.SetPoseImmediate(0.72f, 0f, 0f, PlanetCameraConstants.AxisPlanetViewYawDeg, -8f);
        yield return null;
        time.SetSpeed(5);
        // 再钉一次：模拟「取消」路径
        rig.CancelObservingPlanetSpin();
        yield return null;
        // 观测段加长，截图对比更明显
        // （跟随/取消仍 2s；观测 4s）

        sb.AppendLine("Follow=" + rig.FollowPlanetSpin + " Observing=" + rig.ObservingPlanetSpin);
        if (!rig.FollowPlanetSpin)
        {
            fail++; sb.AppendLine("FAIL: default/cancel should Follow=true");
        }

        // --- 跟随：root 朝向应钉住 ---
        Quaternion r0 = rig.planetRoot.rotation;
        yield return Shot(shotDir, "01_follow_t0.png");
        yield return WaitWall(2f);
        Quaternion r1 = rig.planetRoot.rotation;
        float angFollow = Quaternion.Angle(r0, r1);
        sb.AppendLine(string.Format("FOLLOW 2s@x5 planetRoot delta={0:0.000} deg", angFollow));
        yield return Shot(shotDir, "02_follow_t1.png");
        if (angFollow > 1.5f)
        {
            fail++; sb.AppendLine("FAIL: follow mode but planetRoot still spinning (unlocked)");
        }
        else sb.AppendLine("OK follow locks planetRoot");

        // --- 观测：应明显转 ---
        rig.SetObservingPlanetSpin(true);
        yield return null;
        Quaternion o0 = rig.planetRoot.rotation;
        yield return Shot(shotDir, "03_observe_t0.png");
        yield return WaitWall(4f);
        Quaternion o1 = rig.planetRoot.rotation;
        float angObs = Quaternion.Angle(o0, o1);
        sb.AppendLine(string.Format("OBSERVE 4s@x5 planetRoot delta={0:0.000} deg", angObs));
        yield return Shot(shotDir, "04_observe_t1.png");
        if (angObs < 8f)
        {
            fail++; sb.AppendLine("FAIL: observe mode but planetRoot barely moved");
        }
        else sb.AppendLine("OK observe lets planetRoot spin");

        // --- 取消：再次钉住 ---
        rig.CancelObservingPlanetSpin();
        yield return null;
        if (!rig.FollowPlanetSpin)
        {
            fail++; sb.AppendLine("FAIL: after Cancel, Follow still false");
        }
        Quaternion c0 = rig.planetRoot.rotation;
        yield return Shot(shotDir, "05_cancel_t0.png");
        yield return WaitWall(2f);
        Quaternion c1 = rig.planetRoot.rotation;
        float angCancel = Quaternion.Angle(c0, c1);
        sb.AppendLine(string.Format("CANCEL 2s@x5 planetRoot delta={0:0.000} deg", angCancel));
        yield return Shot(shotDir, "06_cancel_t1.png");
        if (angCancel > 1.5f)
        {
            fail++; sb.AppendLine("FAIL: after Cancel, planetRoot still spinning");
        }
        else sb.AppendLine("OK cancel re-locks planetRoot");

        Finish(sb, fail, shotDir);
    }

    static IEnumerator WaitWall(float sec)
    {
        float t = 0f;
        while (t < sec) { t += Time.unscaledDeltaTime; yield return null; }
    }

    static IEnumerator Shot(string dir, string name)
    {
        string path = Path.Combine(dir, name);
        ScreenCapture.CaptureScreenshot(path);
        // 等一帧写出
        yield return null;
        yield return null;
    }

    void Finish(StringBuilder sb, int fail, string shotDir)
    {
        sb.AppendLine(fail == 0 ? "RESULT: PASS" : "RESULT: FAIL (" + fail + ")");
        sb.AppendLine("shots: " + shotDir);
        string log = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "FollowSpinSelfTest.log");
        File.WriteAllText(log, sb.ToString(), Encoding.UTF8);
        Debug.Log(sb.ToString());
        Application.Quit(fail == 0 ? 0 : 1);
    }
}
