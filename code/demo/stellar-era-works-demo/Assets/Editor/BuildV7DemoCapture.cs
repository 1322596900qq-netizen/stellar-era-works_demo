// BuildV7 · 批处理录制：建场景 → 确定性逐帧渲染 → ffmpeg 合成 MP4
// 用法：Tuanjie.exe -batchmode -quit -executeMethod BuildV7DemoCapture.Run -projectPath <proj> -buildv7Out <dir>
using System;
using System.Diagnostics;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using BuildV7;

public static class BuildV7DemoCapture
{
    const int W = 1280, H = 720;
    const float Fps = 30f;
    const float Duration = 24.5f;
    static string OutDir = "D:/gitcode/stellar-era-works/art/探索/建设v7.0";
    static string FrameDir;
    static string LogPath;

    static void P(string m)
    {
        try { File.AppendAllText(LogPath, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-buildv7Out");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        FrameDir = Path.Combine(OutDir, "_frames");
        if (Directory.Exists(FrameDir)) Directory.Delete(FrameDir, true);
        Directory.CreateDirectory(FrameDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        File.WriteAllText(LogPath, "");
        P("start unity=" + Application.unityVersion);

        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        // 1. 先保存一个最小可运行场景（只含 Bootstrap，运行即自建全部内容）
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        var bootGo = new GameObject("BuildV7_Bootstrap");
        bootGo.AddComponent<BuildV7Bootstrap>();
        Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, "Assets/Scenes/BuildV7Demo.unity");
        AssetDatabase.Refresh();
        P("scene saved");

        // 2. 录制用：同一个场景内显式构建（编辑模式下 Awake 不会自动执行）
        var dir = bootGo.AddComponent<BuildV7DemoDirector>();
        dir.autoPlay = false;
        dir.BuildAll();
        P("scene built");

        if (dir.Cam == null) { P("FAIL no camera"); return; }

        // 2. 逐帧渲染
        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        dir.Cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        int total = Mathf.RoundToInt(Duration * Fps);
        float dt = 1f / Fps;
        var stills = new (float t, string name)[]
        {
            (1.6f, "01_blueprint_hologram.png"),
            (10.2f, "02_building_stage3.png"),
            (18.5f, "03_building_complete.png"),
            (20.8f, "04_door_open_villager.png"),
            (24.0f, "05_villager_inside.png")
        };
        var sw = Stopwatch.StartNew();
        for (int f = 0; f < total; f++)
        {
            dir.Step(dt);
            dir.Cam.Render();
            RenderTexture.active = rt;
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply();
            RenderTexture.active = null;
            byte[] png = tex.EncodeToPNG();
            File.WriteAllBytes(Path.Combine(FrameDir, "f_" + f.ToString("D4") + ".png"), png);
            foreach (var st in stills)
            {
                if (f == Mathf.RoundToInt(st.t * Fps)) File.WriteAllBytes(Path.Combine(OutDir, st.name), png);
            }
            if ((f & 63) == 0) P("frame " + f + "/" + total + " t=" + (f * dt).ToString("F1") + "s");
        }
        dir.Cam.targetTexture = null;
        RenderTexture.active = null;
        P("frames done in " + sw.Elapsed.TotalSeconds.ToString("F1") + "s");

        P("stills done");

        rt.Release();
        UnityEngine.Object.DestroyImmediate(tex);

        // 4. ffmpeg 合成
        string mp4 = Path.Combine(OutDir, "BuildV7_Construction_Demo.mp4");
        string ffArgs = "-y -framerate " + Fps + " -i \"" + Path.Combine(FrameDir, "f_%04d.png") +
                        "\" -c:v libx264 -preset medium -crf 21 -pix_fmt yuv420p \"" + mp4 + "\"";
        P("ffmpeg " + ffArgs);
        var psi = new ProcessStartInfo("ffmpeg", ffArgs)
        {
            UseShellExecute = false,
            RedirectStandardError = true,
            RedirectStandardOutput = true,
            CreateNoWindow = true
        };
        using (var p = Process.Start(psi))
        {
            string err = p.StandardError.ReadToEnd();
            p.WaitForExit();
            P("ffmpeg exit " + p.ExitCode + " tail=" + (err.Length > 400 ? err.Substring(err.Length - 400) : err));
        }
        P("mp4=" + mp4 + " size=" + (File.Exists(mp4) ? new FileInfo(mp4).Length / 1024 + "KB" : "MISSING"));
    }

}
