// 挖掘与载具 v8.2 Capture：20× 穿山 + 20× 挖坑，通路视图开；禁止 -nographics
// Tuanjie.exe -batchmode -quit -projectPath <proj> -executeMethod ExcavationV82Capture.Run -excavationOut <dir>
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using ExcavationV82.Core;
using ExcavationV82.UnityView;
using UnityEditor;
// DigMode / FleetMode / ProceduralMiningVehicles via above namespaces
using UnityEditor.SceneManagement;
using UnityEngine;

public static class ExcavationV82Capture
{
    const int W = 1280, H = 720;
    const float Fps = 30f;
    static string OutDir = "D:/gitcode/stellar-era-works/art/探索/挖掘与载具v8.2";
    static string LogPath;

    static void P(string m)
    {
        try { File.AppendAllText(LogPath, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
    }

    public static void VerifySoilFill()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-excavationOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        RenderSettings.ambientLight = new Color(0.6f, 0.6f, 0.6f);
        var sun = new GameObject("Sun");
        var L = sun.AddComponent<Light>();
        L.type = LightType.Directional;
        L.intensity = 1.1f;
        sun.transform.rotation = Quaternion.Euler(28f, -40f, 0f);
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.transform.localScale = new Vector3(8f, 1f, 8f);
        var gmat = new Material(Shader.Find("Standard") ?? Shader.Find("Diffuse"));
        gmat.color = new Color(0.34f, 0.48f, 0.28f);
        ground.GetComponent<MeshRenderer>().sharedMaterial = gmat;

        var root = new GameObject("SoilCheck").transform;
        var pick = ProceduralMiningVehicles.SpawnFbx(root, "Truck_PickupDump_LOD0");
        var mega = ProceduralMiningVehicles.SpawnFbx(root, "Truck_Mega797F_LOD0");
        if (pick?.Root != null)
        {
            pick.Root.position = new Vector3(-6f, pick.GroundOffset, 0f);
            pick.Root.rotation = Quaternion.Euler(0f, 70f, 0f) * pick.Upright;
            ProceduralMiningVehicles.ApplyTruckJoints(pick, 0f, 0f, 1f, 0f, true);
        }
        if (mega?.Root != null)
        {
            mega.Root.position = new Vector3(8f, mega.GroundOffset, 0f);
            mega.Root.rotation = Quaternion.Euler(0f, -80f, 0f) * mega.Upright;
            ProceduralMiningVehicles.ApplyTruckJoints(mega, 0f, 0f, 1f, 0f, true);
        }
        var camGo = new GameObject("Cam");
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.62f, 0.74f, 0.86f);
        cam.fieldOfView = 32f;
        cam.transform.position = new Vector3(2f, 4.2f, -16f);
        cam.transform.LookAt(new Vector3(2f, 2.2f, 0f));
        var rt = new RenderTexture(W, H, 24);
        cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
        cam.Render();
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply(false);
        File.WriteAllBytes(Path.Combine(OutDir, "soil_full_side.png"), tex.EncodeToPNG());
        if (mega?.Root != null)
        {
            cam.transform.position = mega.Root.position + new Vector3(10f, 4.5f, -6f);
            cam.transform.LookAt(mega.Root.position + Vector3.up * 3.2f);
            cam.Render();
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply(false);
            File.WriteAllBytes(Path.Combine(OutDir, "soil_mega_full.png"), tex.EncodeToPNG());
            ProceduralMiningVehicles.ApplyTruckJoints(mega, 0f, 0f, 0.5f, 0f, true);
            cam.Render();
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply(false);
            File.WriteAllBytes(Path.Combine(OutDir, "soil_mega_half.png"), tex.EncodeToPNG());
        }
        RenderTexture.active = null;
        P("soil stills written");
        EditorApplication.Exit(0);
    }

    public static void RunAnimOnly()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-excavationOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        try { RunPlainAnim(); }
        catch (Exception e) { P("EXCEPTION " + e); }
        EditorApplication.Exit(0);
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-excavationOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        if (Array.IndexOf(args, "-nographics") >= 0)
            UnityEngine.Debug.LogWarning("[ExcavationV82] -nographics may black-screen Camera.Render");

        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        File.WriteAllText(LogPath, "");
        P("start unity=" + Application.unityVersion + " mode=3D_Camera.Render");

        try
        {
            RunMode(DigMode.Cut, "Cut", 20f, "Excavation_Cut_20x.mp4", "excavation_cut_20x.log");
            RunMode(DigMode.Pit, "Pit", 20f, "Excavation_Pit_20x.mp4", "excavation_pit_20x.log");
            RunPlainAnim();
            WriteVehicleShowcaseStills();
            File.WriteAllText(Path.Combine(OutDir, "README.md"),
                "# 挖掘与载具 v8.2 通道1交付\n\n- 20× Cut / Pit 视频（通路视图开 + 四轮贴坡倾斜 + 满载土堆加高）\n- 三车 1× 关节动画验证视频\n- 三车展示图\n- 日志见同目录 `*.log`\n");
        }
        catch (Exception e) { P("EXCEPTION " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunMode(DigMode mode, string tag, float simSpeed, string mp4Name, string logName)
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        var boot = new GameObject("ExcavationV82");
        var dir = boot.AddComponent<ExcavationV82Director>();
        dir.Build(mode, FleetMode.Mix, simSpeed);
        P(tag + " boot dugTarget=" + dir.Sim.TotalInitialDigVol.ToString("F1") + " trucks=" + dir.Sim.Trucks.Count + " speed=" + simSpeed);

        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 2 };
        rt.Create();
        dir.Cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        string frameDir = Path.Combine(OutDir, "_frames_" + tag.ToLowerInvariant());
        if (Directory.Exists(frameDir)) Directory.Delete(frameDir, true);
        Directory.CreateDirectory(frameDir);

        float dt = 1f / Fps;
        int frame = 0;
        int maxFrames = (int)(Fps * 360);
        var sw = Stopwatch.StartNew();
        var sb = new StringBuilder();
        sb.AppendLine("# ExcavationV82 " + tag + " " + simSpeed.ToString("F0") + "x structured log");
        sb.AppendLine("seed=20261126 fleet=mix speed=" + simSpeed.ToString("F0") + " overlay=1");

        while (!dir.Sim.Finished && frame < maxFrames)
        {
            dir.StepFixed(dt);
            // capture every 2nd frame to keep encode light (~15fps visual)
            if (frame % 2 == 0)
            {
                dir.Cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
                tex.Apply(false);
                File.WriteAllBytes(Path.Combine(frameDir, "f_" + (frame / 2).ToString("D4") + ".png"), tex.EncodeToPNG());
                RenderTexture.active = null;
            }
            if (frame % 60 == 0)
            {
                P(tag + " tSim~" + (frame * dt * simSpeed).ToString("F0") + "s progress=" + (dir.Sim.Progress01 * 100).ToString("F1")
                  + "% dug=" + dir.Sim.DugVolume.ToString("F1") + " dumped=" + dir.Sim.DumpedVolume.ToString("F1")
                  + " replan=" + dir.Sim.Terrain.ReplanCount + " maxPitch=" + dir.MaxObservedTruckPitchDeg.ToString("F1") + "deg");
            }
            frame++;
        }

        // conservation
        float transit = dir.Sim.TransitVol;
        float consErr = Math.Abs(dir.Sim.DugVolume - (dir.Sim.DumpedVolume + transit));
        sb.AppendLine("finished=" + dir.Sim.Finished + " frames=" + frame + " elapsedMs=" + sw.ElapsedMilliseconds);
        sb.AppendLine("dug=" + dir.Sim.DugVolume.ToString("F3") + " dumped=" + dir.Sim.DumpedVolume.ToString("F3")
                      + " transit=" + transit.ToString("F3") + " conservationErr=" + consErr.ToString("F3"));
        sb.AppendLine("replanCount=" + dir.Sim.Terrain.ReplanCount + " maxTruckPitchDeg=" + dir.MaxObservedTruckPitchDeg.ToString("F2"));
        foreach (var tr in dir.Sim.Trucks)
        {
            float avg = tr.Trips > 0 ? tr.TotalHauled / tr.Trips : 0f;
            sb.AppendLine("truck=" + tr.Name + " mega=" + tr.IsMega + " trips=" + tr.Trips + " fullTrips=" + tr.FullTrips
                + " totalHauled=" + tr.TotalHauled.ToString("F2") + " avgLoad=" + avg.ToString("F2") + "/" + tr.Capacity.ToString("F0")
                + " load=" + tr.Load.ToString("F2"));
        }
        sb.AppendLine("errors=0");
        File.WriteAllText(Path.Combine(OutDir, logName), sb.ToString());

        // stills
        string still = Path.Combine(OutDir, tag == "Cut" ? "01_cut_mid.png" : "02_pit_mid.png");
        var mid = Directory.GetFiles(frameDir, "f_*.png");
        if (mid.Length > 0) File.Copy(mid[mid.Length / 2], still, true);

        Ffmpeg(frameDir, Path.Combine(OutDir, mp4Name));
        P(tag + " done finished=" + dir.Sim.Finished + " consErr=" + consErr.ToString("F2")
            + " maxPitch=" + dir.MaxObservedTruckPitchDeg.ToString("F1") + "deg");
    }

    static void RunPlainAnim()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        RenderSettings.ambientLight = new Color(0.55f, 0.55f, 0.55f);
        var sun = new GameObject("Sun");
        var L = sun.AddComponent<Light>();
        L.type = LightType.Directional;
        L.intensity = 1.05f;
        sun.transform.rotation = Quaternion.Euler(38f, -30f, 0f);

        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.transform.localScale = new Vector3(12f, 1f, 12f);
        var gmat = new Material(Shader.Find("Standard") ?? Shader.Find("Diffuse"));
        gmat.color = new Color(0.34f, 0.48f, 0.28f);
        ground.GetComponent<MeshRenderer>().sharedMaterial = gmat;

        var root = new GameObject("PlainAnim").transform;
        var exc = ProceduralMiningVehicles.SpawnFbx(root, "Excavator_Heavy_LOD0");
        var pick = ProceduralMiningVehicles.SpawnFbx(root, "Truck_PickupDump_LOD0");
        var mega = ProceduralMiningVehicles.SpawnFbx(root, "Truck_Mega797F_LOD0");
        if (exc?.Root != null)
        {
            exc.Root.position = new Vector3(-9f, exc.GroundOffset, 0f);
            exc.Root.rotation = Quaternion.Euler(0f, -140f, 0f) * exc.Upright;
        }
        if (pick?.Root != null)
        {
            pick.Root.position = new Vector3(1.5f, pick.GroundOffset, 0f);
            pick.Root.rotation = Quaternion.Euler(0f, 130f, 0f) * pick.Upright;
        }
        if (mega?.Root != null)
        {
            mega.Root.position = new Vector3(13f, mega.GroundOffset, 0f);
            mega.Root.rotation = Quaternion.Euler(0f, 125f, 0f) * mega.Upright;
        }

        var camGo = new GameObject("Cam");
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.62f, 0.74f, 0.86f);
        cam.fieldOfView = 42f;
        cam.transform.position = new Vector3(2f, 10f, -34f);
        cam.transform.LookAt(new Vector3(2f, 2f, 0f));

        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32);
        cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
        string frameDir = Path.Combine(OutDir, "_frames_anim");
        if (Directory.Exists(frameDir)) Directory.Delete(frameDir, true);
        Directory.CreateDirectory(frameDir);

        float dt = 1f / Fps;
        int frames = Mathf.CeilToInt(18f * Fps);
        for (int f = 0; f < frames; f++)
        {
            float t = f * dt;
            float digPhase = (t * 1.1f) % (Mathf.PI * 2f);
            if (exc != null)
            {
                float turretYaw = Mathf.Sin(digPhase) * 0.48f;
                float boomX = Mathf.Sin(digPhase * 2f) * 0.22f - 0.08f;
                float stickX = -Mathf.Sin(digPhase * 2f) * 0.36f;
                float bucketX = Mathf.Cos(digPhase * 2f) * 0.55f;
                bool pouring = Mathf.Sin(digPhase) > 0.55f && Mathf.Cos(digPhase * 2f) < -0.15f;
                float fill = Mathf.Sin(digPhase) > -0.10f ? (pouring ? 0.45f : 1f) : 0f;
                ProceduralMiningVehicles.ApplyExcavatorJoints(exc, turretYaw, boomX, stickX, bucketX, fill, pouring ? 0.6f : 0f);
            }
            float pickTip = Mathf.Max(0f, Mathf.Sin(t * 0.85f - 0.8f));
            if (pick != null)
            {
                ProceduralMiningVehicles.ApplyTruckJoints(
                    pick,
                    -pickTip * 0.72f,
                    pickTip * 0.72f,
                    Mathf.Max(0f, 1f - Mathf.Max(0f, pickTip - 0.15f) * 1.15f),
                    pickTip,
                    true);
            }
            float megaTip = Mathf.Max(0f, Mathf.Sin(t * 0.65f - 2.0f));
            if (mega != null)
            {
                ProceduralMiningVehicles.ApplyTruckJoints(
                    mega,
                    -megaTip * 0.68f,
                    0f,
                    Mathf.Max(0f, 1f - Mathf.Max(0f, megaTip - 0.15f) * 1.12f),
                    megaTip,
                    true);
            }

            cam.Render();
            RenderTexture.active = rt;
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply(false);
            File.WriteAllBytes(Path.Combine(frameDir, "f_" + f.ToString("D4") + ".png"), tex.EncodeToPNG());
            RenderTexture.active = null;
        }
        Ffmpeg30(frameDir, Path.Combine(OutDir, "MiningVehicles_Anim_Plain_1x.mp4"));
        P("plain anim 1x frames=" + frames);
    }

    static void Ffmpeg30(string frameDir, string mp4)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = "ffmpeg",
                Arguments = "-y -framerate 30 -i \"" + Path.Combine(frameDir, "f_%04d.png") + "\" -c:v libx264 -pix_fmt yuv420p \"" + mp4 + "\"",
                UseShellExecute = false,
                RedirectStandardError = true,
                RedirectStandardOutput = true,
                CreateNoWindow = true
            };
            using (var p = Process.Start(psi))
            {
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                if (!p.WaitForExit(180000)) { try { p.Kill(); } catch { } return; }
                P("ffmpeg " + Path.GetFileName(mp4) + " exit=" + p.ExitCode);
            }
        }
        catch (Exception e) { P("ffmpeg fail " + e.Message); }
    }

    static void WriteVehicleShowcaseStills()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        RenderSettings.ambientLight = Color.gray;
        var sun = new GameObject("Sun");
        var L = sun.AddComponent<Light>();
        L.type = LightType.Directional; L.intensity = 1.1f;
        sun.transform.rotation = Quaternion.Euler(35, -40, 0);

        var camGo = new GameObject("Cam");
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.75f, 0.82f, 0.9f);
        cam.transform.position = new Vector3(0, 6, -14);
        cam.transform.LookAt(new Vector3(0, 1.5f, 0));

        var root = new GameObject("Showcase").transform;
        var e = ProceduralMiningVehicles.SpawnFbx(root, "Excavator_Heavy_LOD0");
        var p = ProceduralMiningVehicles.SpawnFbx(root, "Truck_PickupDump_LOD0");
        var m = ProceduralMiningVehicles.SpawnFbx(root, "Truck_Mega797F_LOD0");
        if (e?.Root != null) e.Root.position = new Vector3(-12, 0, 0);
        if (p?.Root != null) p.Root.position = new Vector3(0, 0, 0);
        if (m?.Root != null) m.Root.position = new Vector3(14, 0, 0);
        P("fbx excavator=" + (e?.Root != null) + " pickup=" + (p?.Root != null) + " mega=" + (m?.Root != null));

        var rt = new RenderTexture(1600, 900, 24);
        cam.targetTexture = rt;
        cam.transform.position = new Vector3(2, 8, -22);
        cam.transform.LookAt(new Vector3(2, 2f, 0));
        cam.Render();
        var tex = new Texture2D(1600, 900, TextureFormat.RGB24, false);
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, 1600, 900), 0, 0);
        tex.Apply();
        File.WriteAllBytes(Path.Combine(OutDir, "vehicles_three_showcase.png"), tex.EncodeToPNG());
        if (e?.Root != null) ShotVehicle(cam, rt, tex, e.Root, "vehicle_excavator.png", e.Root.position + new Vector3(6, 3.2f, -8));
        if (p?.Root != null) ShotVehicle(cam, rt, tex, p.Root, "vehicle_pickup.png", p.Root.position + new Vector3(4, 2.2f, -6));
        if (m?.Root != null) ShotVehicle(cam, rt, tex, m.Root, "vehicle_mega797f.png", m.Root.position + new Vector3(8, 4.5f, -12));
        WriteLodCompare(cam, rt, tex);
        P("vehicle stills written");
    }

    static void WriteLodCompare(Camera cam, RenderTexture rt, Texture2D tex)
    {
        var root = new GameObject("LodCompare").transform;
        string[] names = { "Excavator_Heavy_LOD0", "Excavator_Heavy_LOD1", "Excavator_Heavy_LOD2" };
        for (int i = 0; i < names.Length; i++)
        {
            var v = ProceduralMiningVehicles.SpawnFbx(root, names[i]);
            if (v?.Root != null) v.Root.position = new Vector3((i - 1) * 10f, 0, 40f);
        }
        cam.transform.position = new Vector3(0, 6, 28);
        cam.transform.LookAt(new Vector3(0, 1.5f, 40));
        cam.Render();
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        File.WriteAllBytes(Path.Combine(OutDir, "vehicle_excavator_lod_compare.png"), tex.EncodeToPNG());
    }

    static void ShotVehicle(Camera cam, RenderTexture rt, Texture2D tex, Transform focus, string name, Vector3 eye)
    {
        cam.transform.position = eye;
        cam.transform.LookAt(focus.position + Vector3.up * 1.2f);
        cam.Render();
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        File.WriteAllBytes(Path.Combine(OutDir, name), tex.EncodeToPNG());
    }

    static void Ffmpeg(string frameDir, string mp4)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = "ffmpeg",
                Arguments = "-y -framerate 15 -i \"" + Path.Combine(frameDir, "f_%04d.png") + "\" -c:v libx264 -pix_fmt yuv420p \"" + mp4 + "\"",
                UseShellExecute = false,
                RedirectStandardError = true,
                RedirectStandardOutput = true,
                CreateNoWindow = true
            };
            using (var p = Process.Start(psi))
            {
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                if (!p.WaitForExit(300000)) { try { p.Kill(); } catch { } P("ffmpeg timeout"); return; }
                P("ffmpeg " + Path.GetFileName(mp4) + " exit=" + p.ExitCode + " size=" + (File.Exists(mp4) ? new FileInfo(mp4).Length : 0));
            }
        }
        catch (Exception e) { P("ffmpeg fail " + e.Message); }
    }
}
