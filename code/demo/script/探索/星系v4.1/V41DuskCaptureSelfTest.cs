using System.Collections;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// v4.1 验收截图：昼半球 / 夜侧无盖子 / 整星晨昏 / 近景长影 / 地表夕阳天空。
/// 启动参数 -V41DuskCapture；输出 Build/Windows/V41DuskCapture/ 与日志。
/// </summary>
public class V41DuskCaptureSelfTest : MonoBehaviour
{
    static bool _started;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_started) return;
        foreach (var a in System.Environment.GetCommandLineArgs())
            if (a == "-V41DuskCapture") { _started = true; break; }
        if (!_started) return;
        var go = new GameObject("V41DuskCaptureSelfTest");
        DontDestroyOnLoad(go);
        go.AddComponent<V41DuskCaptureSelfTest>();
    }

    void Start() { StartCoroutine(Run()); }

    IEnumerator Run()
    {
        var sb = new StringBuilder();
        sb.AppendLine("V41DuskCapture " + System.DateTime.Now.ToString("o"));
        string shotDir = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "V41DuskCapture");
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
            sb.AppendLine("FAIL: planet not built");
            Finish(sb, 1, shotDir);
            yield break;
        }

        PlanetCameraManager rig = null;
        PseudoSunLightManager sun = null;
        GameTimeManager time = null;
        for (int i = 0; i < 90; i++)
        {
            rig = FindObjectOfType<PlanetCameraManager>();
            sun = FindObjectOfType<PseudoSunLightManager>();
            time = FindObjectOfType<GameTimeManager>();
            if (rig != null && sun != null && time != null) break;
            yield return null;
        }
        if (rig == null || sun == null)
        {
            sb.AppendLine("FAIL: missing rig/sun");
            Finish(sb, 1, shotDir);
            yield break;
        }

        sun.ApplyShadowBudget();
        Shader.SetGlobalFloat("_DayNightLayerOn", 0f); // 关假彩盖子
        time.SetSpeed(1);
        time.ResetToEpoch();
        rig.CancelObservingPlanetSpin();
        yield return null;

        // 1) 昼半球整星
        rig.AlignNorthUp();
        yield return Wait(0.4f);
        // 把太阳系视角转到昼侧对着相机
        rig.DebugOrbitViewDegrees(90f, 0f);
        yield return Wait(0.3f);
        yield return Shot(shotDir, "01_planet_day_hemisphere.png");
        sb.AppendLine("shot 01 day");

        // 2) 夜侧（转 180°）— 应暗且非蓝盖
        rig.DebugOrbitViewDegrees(180f, 0f);
        yield return Wait(0.3f);
        yield return Shot(shotDir, "02_planet_night_no_lid.png");
        sb.AppendLine("shot 02 night");

        // 3) 晨昏线整星
        rig.AlignNorthUp();
        yield return Wait(0.2f);
        rig.DebugOrbitViewDegrees(35f, 8f);
        yield return Wait(0.3f);
        yield return Shot(shotDir, "03_terminator_planet.png");
        sb.AppendLine("shot 03 terminator planet");

        // 4) 晨昏长影：中低空平视树丛，太阳掠射（侧光）
        rig.AlignNorthUp();
        yield return Wait(0.2f);
        rig.DebugOrbitViewDegrees(55f, 0f);
        yield return Wait(0.2f);
        // zoom~0.35 ≈ 数百米高度；俯仰略抬平视
        rig.SetPoseImmediate(0.35f, 25f, 18f, 90f, 5f);
        yield return Wait(0.5f);
        for (int k = 0; k < 50; k++)
        {
            Vector3 up = (rig.targetCamera.transform.position - rig.PlanetCenter).normalized;
            float elev = Vector3.Dot(sun.SunDirection, up);
            if (elev > 0.06f && elev < 0.20f) break;
            rig.DebugOrbitViewDegrees(elev >= 0.20f ? 4f : -4f, 0f);
            yield return null;
        }
        // 侧光：让太阳大致在相机右侧
        for (int k = 0; k < 16; k++)
        {
            float side = Vector3.Dot(rig.targetCamera.transform.right, sun.SunDirection);
            if (side > 0.35f) break;
            rig.DebugOrbitViewDegrees(side < 0.35f ? 8f : -8f, 0f);
            yield return null;
        }
        yield return Wait(1.0f);
        float e4 = Vector3.Dot(sun.SunDirection, (rig.targetCamera.transform.position - rig.PlanetCenter).normalized);
        yield return Shot(shotDir, "04_terminator_long_shadow.png");
        sb.AppendLine("shot 04 long shadow elev~" + e4.ToString("0.000") +
            " side=" + Vector3.Dot(rig.targetCamera.transform.right, sun.SunDirection).ToString("0.00"));

        // 5) 地表夕阳：贴地看向太阳方向地平线
        rig.SetPoseImmediate(0.18f, 15f, 6f, 175f, -22f);
        yield return Wait(0.5f);
        for (int k = 0; k < 40; k++)
        {
            Vector3 up = (rig.targetCamera.transform.position - rig.PlanetCenter).normalized;
            float elev = Vector3.Dot(sun.SunDirection, up);
            if (elev > 0.02f && elev < 0.14f) break;
            rig.DebugOrbitViewDegrees(elev >= 0.14f ? 4f : -4f, 0f);
            yield return null;
        }
        // 让相机 yaw 偏向太阳方位（水平）
        Vector3 sunFlat = Vector3.ProjectOnPlane(sun.SunDirection, (rig.targetCamera.transform.position - rig.PlanetCenter).normalized);
        if (sunFlat.sqrMagnitude > 1e-4f)
        {
            // 轻微再转 View，使太阳进入画面
            for (int k = 0; k < 12; k++)
            {
                Vector3 toSun = sun.SunDirection;
                float side = Vector3.Dot(rig.targetCamera.transform.right, toSun);
                if (Mathf.Abs(side) < 0.15f) break;
                rig.DebugOrbitViewDegrees(side > 0 ? -6f : 6f, 0f);
                yield return null;
            }
        }
        yield return Wait(0.8f);
        yield return Shot(shotDir, "05_surface_sunset_sky.png");
        sb.AppendLine("shot 05 sunset sky");

        sb.AppendLine("shadowDistance=" + QualitySettings.shadowDistance);
        sb.AppendLine("shadows=" + QualitySettings.shadows);
        sb.AppendLine("RESULT: PASS");
        Finish(sb, 0, shotDir);
    }

    static IEnumerator Wait(float sec)
    {
        float t = 0f;
        while (t < sec) { t += Time.unscaledDeltaTime; yield return null; }
    }

    static IEnumerator Shot(string dir, string name)
    {
        ScreenCapture.CaptureScreenshot(Path.Combine(dir, name));
        yield return null;
        yield return null;
        yield return null;
    }

    void Finish(StringBuilder sb, int code, string shotDir)
    {
        sb.AppendLine("shots: " + shotDir);
        string log = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "V41DuskCapture.log");
        File.WriteAllText(log, sb.ToString(), Encoding.UTF8);
        Debug.Log(sb.ToString());
        Application.Quit(code);
    }
}
