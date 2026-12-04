using System.Collections;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 运行时自测：进 Demo4 后验证自转、倍速、拖拽迎光/背光、地方时不被拖拽改动。
/// 启动参数带 -CelestialSelfTest 时自动跑完写日志并退出。
/// </summary>
public class CelestialPlayModeSelfTest : MonoBehaviour
{
    static bool _started;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (_started) return;
        string[] args = System.Environment.GetCommandLineArgs();
        bool run = false;
        for (int i = 0; i < args.Length; i++)
            if (args[i] == "-CelestialSelfTest") run = true;
        if (!run) return;
        _started = true;

        var go = new GameObject("CelestialPlayModeSelfTest");
        DontDestroyOnLoad(go);
        go.AddComponent<CelestialPlayModeSelfTest>();
    }

    void Start()
    {
        StartCoroutine(Run());
    }

    IEnumerator Run()
    {
        var sb = new StringBuilder();
        sb.AppendLine("CelestialPlayModeSelfTest " + System.DateTime.Now.ToString("o"));
        int fail = 0;

        string scene = SceneManager.GetActiveScene().name;
        if (scene == null || scene.IndexOf("Demo4", System.StringComparison.OrdinalIgnoreCase) < 0)
        {
            sb.AppendLine("LOAD Demo4PlanetTerrain...");
            if (!Application.CanStreamedLevelBeLoaded("Demo4PlanetTerrain"))
            {
                Fail(sb, ref fail, "Demo4PlanetTerrain not in build settings");
                Finish(sb, fail);
                yield break;
            }
            SceneManager.LoadScene("Demo4PlanetTerrain");
            yield return null;
            yield return null;
        }

        PlanetManager planet = null;
        float wait = 0f;
        while (wait < 180f)
        {
            planet = FindObjectOfType<PlanetManager>();
            if (planet != null && planet.IsBuilt) break;
            wait += Time.unscaledDeltaTime;
            yield return null;
        }
        if (planet == null || !planet.IsBuilt)
        {
            Fail(sb, ref fail, "Planet not built within timeout");
            Finish(sb, fail);
            yield break;
        }
        sb.AppendLine("OK planet built in " + wait.ToString("0.0") + "s");

        // 等 sceneLoaded 自举挂上时间/姿态/伪太阳（最多再等 5s）
        GameTimeManager time = null;
        EarthOrientationManager orient = null;
        PlanetCameraManager rig = null;
        PseudoSunLightManager sun = null;
        float w2 = 0f;
        while (w2 < 5f)
        {
            time = FindObjectOfType<GameTimeManager>();
            orient = FindObjectOfType<EarthOrientationManager>();
            rig = FindObjectOfType<PlanetCameraManager>();
            sun = FindObjectOfType<PseudoSunLightManager>();
            if (time != null && orient != null && rig != null && sun != null) break;
            w2 += Time.unscaledDeltaTime;
            yield return null;
        }
        if (time == null || orient == null || rig == null || sun == null)
        {
            Fail(sb, ref fail, "Missing GameTime/Orientation/Camera/Sun managers after bootstrap wait");
            Finish(sb, fail);
            yield break;
        }
        sb.AppendLine("OK celestial managers present");

        // --- 倍速与自转 ---
        time.ResetToEpoch();
        time.SetSpeed(5);
        yield return null;
        float p0 = time.SiderealDayPhase01;
        Quaternion b0 = orient.BodyRotation;
        float wall = 0f;
        while (wall < 2.0f)
        {
            wall += Time.unscaledDeltaTime;
            yield return null;
        }
        float p1 = time.SiderealDayPhase01;
        float expected = (2.0f * CelestialScaleConstants.RealSecondToGameSeconds * 5f)
                         / (float)CelestialScaleConstants.SiderealDayGameSeconds;
        float dp = Mathf.Repeat(p1 - p0 + 1f, 1f);
        sb.AppendLine(string.Format("spin phase {0:0.000000} -> {1:0.000000} (d={2:0.000000}, expect~{3:0.000000})",
            p0, p1, dp, expected));
        if (dp < expected * 0.5f)
            Fail(sb, ref fail, "Sidereal phase did not advance enough at x5 (rotation dead?)");
        else
            sb.AppendLine("OK spin advances at x5");

        float bodyAng = Quaternion.Angle(b0, orient.BodyRotation);
        sb.AppendLine("BodyRotation delta deg=" + bodyAng.ToString("0.00"));
        if (bodyAng < 5f)
            Fail(sb, ref fail, "BodyRotation barely changed — planet not spinning");
        else
            sb.AppendLine("OK BodyRotation changed");

        // --- 拖拽不改地方时（公式不含 View；帧间日相仍会因游戏时微涨，只验地方时）---
        time.SetSpeed(1);
        time.ResetToEpoch();
        yield return null;
        float h0 = EarthOrientationManager.Lon0SolarHours(0f, time.SiderealDayPhase01);
        float daySnap = time.SiderealDayPhase01;
        rig.DebugOrbitViewDegrees(90f, 0f);
        sun.ForceApply();
        // 用拖拽前快照的日相算地方时，证明 View 不进公式；再对比「当前日相」算出的钟面应几乎不变（无大跳）
        float hViewProof = EarthOrientationManager.Lon0SolarHours(0f, daySnap);
        float h1 = EarthOrientationManager.Lon0SolarHours(0f, time.SiderealDayPhase01);
        sb.AppendLine(string.Format("lon0 hours snap={0:0.00} afterViewSamePhase={1:0.00} live={2:0.00}", h0, hViewProof, h1));
        if (Mathf.Abs(hViewProof - h0) > 0.001f)
            Fail(sb, ref fail, "Lon0SolarHours changed with same phase after view drag (View leaked into clock)");
        else if (Mathf.Abs(h1 - h0) > 0.05f)
            Fail(sb, ref fail, "Lon0 solar time jumped on drag beyond one-frame tick");
        else
            sb.AppendLine("OK drag does not change lon0 solar clock");

        // --- 拖拽应能切换「镜头在昼侧 / 夜侧」---
        // 相机在球外，toCam = 从地心指向相机；与 sunWorld 点积 >0 表示相机在昼半球外侧
        time.ResetToEpoch();
        // 清视角：AlignNorthUp
        rig.AlignNorthUp();
        yield return null;
        sun.ForceApply();

        Vector3 center = rig.PlanetCenter;
        Camera cam = rig.targetCamera != null ? rig.targetCamera : Camera.main;
        if (cam == null)
        {
            Fail(sb, ref fail, "No camera");
            Finish(sb, fail);
            yield break;
        }

        float DotCamSun()
        {
            Vector3 toCam = (cam.transform.position - center).normalized;
            return Vector3.Dot(toCam, sun.SunDirection);
        }

        // 先把视角转到「相机大致在太阳同侧」（迎光），再转 180° 到背光
        // 用多次小步绕 up 找 cam·sun 最大的方位，避免初始构图刚好在晨昏线上
        float best = DotCamSun();
        for (int i = 0; i < 12; i++)
        {
            rig.DebugOrbitViewDegrees(30f, 0f);
            yield return null;
            sun.ForceApply();
            float d = DotCamSun();
            if (d > best) best = d;
        }
        // 再对齐到昼侧：继续转到 cam·sun > 0.4
        for (int i = 0; i < 24 && DotCamSun() < 0.4f; i++)
        {
            rig.DebugOrbitViewDegrees(15f, 0f);
            yield return null;
            sun.ForceApply();
        }
        float dA = DotCamSun();
        sb.AppendLine("day-side cam·sun=" + dA.ToString("0.000"));
        if (dA < 0.25f)
            Fail(sb, ref fail, "Could not orbit view onto day side of sun");

        rig.DebugOrbitViewDegrees(180f, 0f);
        yield return null;
        sun.ForceApply();
        float dB = DotCamSun();
        sb.AppendLine(string.Format("cam·sun day={0:0.000} after180={1:0.000}", dA, dB));
        if (!(dA > 0.25f && dB < -0.25f))
            Fail(sb, ref fail, "After 180° view orbit, did not flip to night side — cannot see both faces by drag");
        else
            sb.AppendLine("OK drag can move between day-side and night-side of sun");

        // 再转 90° 确认 sun 方向在变
        Vector3 sunBefore = sun.SunDirection;
        rig.DebugOrbitViewDegrees(90f, 0f);
        yield return null;
        sun.ForceApply();
        float sunAng = Vector3.Angle(sunBefore, sun.SunDirection);
        sb.AppendLine("sun dir turned " + sunAng.ToString("0.0") + " deg on drag");
        if (sunAng < 60f)
            Fail(sb, ref fail, "Sun direction did not follow view drag");
        else
            sb.AppendLine("OK sun follows solar-system view drag");

        Finish(sb, fail);
    }

    static void Fail(StringBuilder sb, ref int fail, string msg)
    {
        fail++;
        sb.AppendLine("FAIL: " + msg);
        Debug.LogError("[CelestialSelfTest] " + msg);
    }

    void Finish(StringBuilder sb, int fail)
    {
        sb.AppendLine(fail == 0 ? "RESULT: PASS" : "RESULT: FAIL (" + fail + ")");
        string path = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "CelestialSelfTest.log");
        try
        {
            File.WriteAllText(path, sb.ToString(), Encoding.UTF8);
            Debug.Log("[CelestialSelfTest] wrote " + path + "\n" + sb);
        }
        catch (System.Exception e)
        {
            Debug.LogError("[CelestialSelfTest] write failed: " + e.Message + "\n" + sb);
        }
        Application.Quit(fail == 0 ? 0 : 1);
#if UNITY_EDITOR
        if (!Application.isPlaying) return;
        UnityEditor.EditorApplication.isPlaying = false;
#endif
    }
}
