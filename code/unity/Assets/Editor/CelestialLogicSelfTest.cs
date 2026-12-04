using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;

/// <summary>
/// 批处理逻辑自测（不进 Play）：自转相位、地方时、View 翻转昼夜侧。
/// Tuanjie -batchmode -executeMethod CelestialLogicSelfTest.Run
/// </summary>
public static class CelestialLogicSelfTest
{
    [MenuItem("StellarEra/Celestial Logic Self Test")]
    public static void Run()
    {
        var sb = new StringBuilder();
        int fail = 0;
        sb.AppendLine("CelestialLogicSelfTest " + System.DateTime.Now.ToString("o"));

        // 1) 时间推进
        var core = new GameTimeCore();
        core.ResetToEpoch();
        core.Advance(1f, 5); // 600 game seconds
        float phase = core.SiderealDayPhase01();
        float expect = 600f / (float)CelestialScaleConstants.SiderealDayGameSeconds;
        sb.AppendLine(string.Format("phase after 1s wall x5 = {0:0.000000} expect {1:0.000000}", phase, expect));
        if (Mathf.Abs(phase - expect) > expect * 0.05f)
        {
            fail++;
            sb.AppendLine("FAIL: time scale / sidereal phase");
        }
        else sb.AppendLine("OK time scale");

        // 2) 自转改变地方时；View 不在公式里
        float h0 = EarthOrientationManager.Lon0SolarHours(0f, 0f);
        float hQ = EarthOrientationManager.Lon0SolarHours(0f, 0.25f);
        sb.AppendLine(string.Format("lon0 hours phase0={0:0.00} phase0.25={1:0.00}", h0, hQ));
        if (Mathf.Abs(Mathf.DeltaAngle(h0 * 15f, hQ * 15f)) < 20f)
        {
            fail++;
            sb.AppendLine("FAIL: spin phase should move lon0 solar time ~6h");
        }
        else sb.AppendLine("OK spin moves lon0 solar time");

        // 3) 拖拽 View：相机先在太阳同侧（昼），View 绕 Y 转 180° 后到背光侧（夜）
        Vector3 ecliptic = EarthOrbitCore.SunDirectionEcliptic(0f);
        Vector3 toCam = ecliptic; // 镜头在太阳方向外侧 = 看迎光面
        float d0 = Vector3.Dot(toCam, ecliptic);
        Quaternion view180 = Quaternion.AngleAxis(180f, Vector3.up);
        float d1 = Vector3.Dot(toCam, view180 * ecliptic);
        sb.AppendLine(string.Format("cam·sun view0={0:0.000} view180={1:0.000}", d0, d1));
        if (!(d0 > 0.5f && d1 < -0.5f))
        {
            fail++;
            sb.AppendLine("FAIL: 180 view should flip day(+)/night(-) side vs fixed camera");
        }
        else sb.AppendLine("OK view orbit flips day/night side vs camera");

        // 4) Body 自旋改变地表相对太阳（mesh 上一点）
        Vector3 localN = Vector3.right; // lon0
        Quaternion body0 = EarthOrientationManager.ObliquityRotation();
        Quaternion body1 = EarthOrientationManager.ObliquityRotation() * Quaternion.AngleAxis(90f, Vector3.up);
        float n0 = Vector3.Dot(body0 * localN, ecliptic);
        float n1 = Vector3.Dot(body1 * localN, ecliptic);
        sb.AppendLine(string.Format("lon0·sun body0={0:0.000} body90={1:0.000}", n0, n1));
        if (n0 * n1 > 0.2f && Mathf.Abs(n0 - n1) < 0.3f)
        {
            fail++;
            sb.AppendLine("FAIL: body spin should change lighting on lon0");
        }
        else sb.AppendLine("OK body spin changes surface lighting vs sun");

        sb.AppendLine(fail == 0 ? "RESULT: PASS" : "RESULT: FAIL (" + fail + ")");
        string path = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "CelestialLogicSelfTest.log");
        File.WriteAllText(path, sb.ToString(), Encoding.UTF8);
        Debug.Log(sb.ToString());
        Debug.Log("Wrote " + path);

        if (Application.isBatchMode)
            EditorApplication.Exit(fail == 0 ? 0 : 1);
    }
}
