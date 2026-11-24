// Demo6「放置人 + 拖拽星球不漂移」验证视频（编辑模式确定性出帧，不依赖 playmode）。
// 用法：Tuanjie.exe -batchmode -quit -executeMethod Demo6PlacementVideoCapture.Run
//        -projectPath <proj> -videoOut <dir>
// 流程：建星球 → 放 3 个村民（经纬度落点）→ 相机绕村民 ±35° 环绕 60 帧 → ffmpeg 合成 mp4。
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Threading;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class Demo6PlacementVideoCapture
{
    const string ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";
    const int W = 1280, H = 720, Frames = 60;
    const float Fps = 20f;
    static string OutDir = "D:/gitcode/stellar-era-works/art/20261124";
    static string FrameDir, Probe;
    static Camera _cam;
    static PlanetManager _planet;

    static void P(string m)
    {
        try { File.AppendAllText(Probe, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-videoOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        FrameDir = Path.Combine(OutDir, "_frames_drag");
        Directory.CreateDirectory(FrameDir);
        Probe = Path.Combine(OutDir, "_video_probe.txt");
        File.WriteAllText(Probe, "");
        P("start unity=" + Application.unityVersion);
        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        if (_planet == null) { P("FAIL no planet"); return; }

        if (!_planet.IsBuilt)
        {
            var mi = typeof(PlanetManager).GetMethod("BuildRoutine", BindingFlags.NonPublic | BindingFlags.Instance);
            var e = (IEnumerator)mi.Invoke(_planet, null);
            var sw = System.Diagnostics.Stopwatch.StartNew();
            long n = 0;
            while (e.MoveNext())
            {
                n++;
                if ((n & 255) == 0) Thread.Sleep(1);
                if (sw.Elapsed.TotalSeconds > 900) { P("FAIL build timeout"); return; }
            }
            P("planet built t=" + sw.Elapsed.TotalSeconds.ToString("F1") + "s trees=" + _planet.TreeCount);
        }

        // 放置组件 + 角色补光
        var go = new GameObject("VillagerPlacementV61");
        var placement = go.AddComponent<ChibiV61.VillagerPlacementV61>();
        placement.EnsureCharFill();

        // 找一块向阳、内陆、茂密的草地
        var sunTo = SunToDir();
        Vector3 treeDir;
        Vector3 center = FindTreeSideGrass(_planet, sunTo, out treeDir);
        var cg = _planet.SampleGround(center);
        P("center dir=" + center.ToString("F3") + " elev=" + cg.elevation.ToString("F1") +
          "m grass=" + cg.grass.ToString("F2") + " shore=" + cg.shoreDist.ToString("F0"));

        // 3 个村民：中心 + 切向 ±1.4m
        var tangent = Vector3.Cross(center, Vector3.right);
        if (tangent.sqrMagnitude < 0.01f) tangent = Vector3.Cross(center, Vector3.up);
        tangent.Normalize();
        float arc = 1.4f / _planet.radius * Mathf.Rad2Deg;
        var placed = new List<Transform>();
        for (int k = -1; k <= 1; k++)
        {
            Vector3 d = (Quaternion.AngleAxis(arc * k, tangent) * center).normalized;
            var v = placement.PlaceVillagerAt(d);
            if (v != null) placed.Add(v.transform);
        }
        P("placed=" + placed.Count);
        if (placed.Count == 0) return;

        // 相机：绕人物 ±35° 环绕（模拟拖拽星球）
        var camMgr = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        _cam = camMgr != null && camMgr.targetCamera != null ? camMgr.targetCamera : Camera.main;
        if (_cam == null) { P("FAIL no camera"); return; }
        if (camMgr != null) camMgr.enabled = false;
        _cam.fieldOfView = 40f;
        _cam.nearClipPlane = 0.05f;
        _cam.farClipPlane = Mathf.Max(_cam.farClipPlane, 2000f);

        ApplyRuntimeLighting(sunTo);

        Vector3 up = center;
        Vector3 sunTang = Vector3.ProjectOnPlane(sunTo, up).normalized;
        if (sunTang.sqrMagnitude < 1e-4f) sunTang = tangent;
        float dist = 9.0f;

        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4; rt.Create();
        var oldTarget = _cam.targetTexture;
        _cam.targetTexture = rt;

        // 预热：先在起始机位多渲染几帧，让 GrassManager 把草场铺满（否则前几帧地面是白的）
        {
            Vector3 azi0 = Quaternion.AngleAxis(-25f, up) * sunTang;
            Vector3 camDir0 = (up + azi0 * (dist / _planet.radius)).normalized;
            var gs0 = _planet.SampleGround(camDir0);
            float elev0 = (gs0.valid ? gs0.elevation : 0f) + 1.55f;
            _cam.transform.position = _planet.transform.TransformPoint(camDir0 * (_planet.radius + elev0));
            _cam.transform.rotation = Quaternion.LookRotation(placed[1].position + up * 1.15f - _cam.transform.position, up);
            for (int w = 0; w < 8; w++) { _cam.Render(); Thread.Sleep(60); }
            P("grass warmup done");
        }

        for (int f = 0; f < Frames; f++)
        {
            float a = Mathf.Lerp(-25f, 25f, f / (Frames - 1f));
            Vector3 azimuth = Quaternion.AngleAxis(a, up) * sunTang;
            Vector3 camDir = (up + azimuth * (dist / _planet.radius)).normalized;
            var gs = _planet.SampleGround(camDir);
            float camElev = (gs.valid ? gs.elevation : 0f) + 1.55f;
            _cam.transform.position = _planet.transform.TransformPoint(camDir * (_planet.radius + camElev));
            Vector3 target = placed[1].position + up * 1.15f;
            _cam.transform.rotation = Quaternion.LookRotation(target - _cam.transform.position, up);

            var fill = GameObject.Find("VillagerFillLight");
            if (fill != null) fill.transform.rotation = _cam.transform.rotation;

            _cam.Render();          // 首帧触发草场构建
            _cam.Render();          // 次帧消费草地

            RenderTexture.active = rt;
            var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply();
            RenderTexture.active = null;
            File.WriteAllBytes(Path.Combine(FrameDir, "frame_" + f.ToString("D4") + ".png"), tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
            if ((f % 10) == 0) P("frame " + f + "/" + Frames);
        }
        _cam.targetTexture = oldTarget;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);

        // ffmpeg 合成
        string ff = File.Exists(@"D:/Program/ffmpeg/bin/ffmpeg.exe") ? @"D:/Program/ffmpeg/bin/ffmpeg.exe" : "ffmpeg";
        string outMp4 = Path.Combine(OutDir, "demo6-放置人-拖拽不漂移.mp4");
        var psi = new System.Diagnostics.ProcessStartInfo(ff,
            "-y -framerate " + Fps + " -i \"" + Path.Combine(FrameDir, "frame_%04d.png") +
            "\" -c:v libx264 -pix_fmt yuv420p -crf 18 \"" + outMp4 + "\"")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        var proc = System.Diagnostics.Process.Start(psi);
        proc.WaitForExit(180000);
        P("video -> " + outMp4 + " exit=" + proc.ExitCode);
    }

    static Vector3 SunToDir()
    {
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.enabled && l.gameObject.name == "Sun")
                return (-l.transform.forward).normalized;
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.enabled)
                return (-l.transform.forward).normalized;
        return Vector3.up;
    }

    // 找「树旁 3m 的向阳草地」：视频里以树为参照物，环绕时人应始终贴着同一棵树
    static Vector3 FindTreeSideGrass(PlanetManager planet, Vector3 sunTo, out Vector3 treeDir)
    {
        treeDir = Vector3.up;
        int n = planet.TreeCount;
        if (n <= 0) return Vector3.up;
        int step = Mathf.Max(1, n / 800);
        float sideDeg = 3.0f / planet.radius * Mathf.Rad2Deg;
        for (int i = 0; i < n; i += step)
        {
            Vector3 td = planet.TreeDirection(i);
            if (Vector3.Dot(td, sunTo) < 0.62f) continue;
            var ta = Vector3.Cross(td, Vector3.right);
            if (ta.sqrMagnitude < 0.01f) ta = Vector3.Cross(td, Vector3.up);
            ta.Normalize();
            Vector3 best = Vector3.zero; float bestG = -1f;
            for (int k = 0; k < 6; k++)
            {
                Vector3 d = (Quaternion.AngleAxis(sideDeg, Quaternion.AngleAxis(k * 60f, td) * ta) * td).normalized;
                if (Vector3.Dot(d, sunTo) < 0.6f) continue;
                var g = planet.SampleGround(d);
                if (!g.valid || g.wet || g.shoreDist < 60f) continue;
                if (g.grass > bestG) { bestG = g.grass; best = d; }
            }
            if (bestG > 0.75f) { treeDir = td; return best; }
        }
        return Vector3.up;
    }

    static void ApplyRuntimeLighting(Vector3 sunTo)
    {
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
        {
            if (l.type == LightType.Directional && l.gameObject.name == "Sun")
            {
                l.intensity = 0.85f;
                l.color = new Color(1f, 0.97f, 0.90f, 1f);
                l.shadows = LightShadows.Soft;
            }
        }
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.33f, 0.36f, 0.40f, 1f);
        RenderSettings.ambientIntensity = 1f;
        Shader.SetGlobalVector("_SunDir", sunTo);
        Shader.SetGlobalColor("_SunColor", new Color(1f, 0.97f, 0.90f, 1f));
        Shader.SetGlobalColor("_Ambient", new Color(0.33f, 0.36f, 0.40f, 1f));
        var grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        if (grass != null)
        {
            grass.sunDirection = sunTo;
            grass.sunColor = new Color(1f, 0.97f, 0.90f, 1f);
            grass.ambientColor = new Color(0.33f, 0.36f, 0.40f, 1f);
        }
    }
}
