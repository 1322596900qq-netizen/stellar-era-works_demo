// BuildV7.1 · Pack16 批处理：远景建设视频 + 16 栋近景静帧
// 用法：Tuanjie.exe -batchmode -quit -executeMethod Pack16DemoCapture.Run -projectPath <proj> -pack16Out <dir>
using System;
using System.Diagnostics;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using BuildV71;

public static class Pack16DemoCapture
{
    const int W = 1280, H = 720;
    const float Fps = 30f;
    const float Duration = 32f;
    static string OutDir = "D:/gitcode/stellar-era-works/art/探索/建设v7.1";
    static string FrameDir;
    static string LogPath;
    static bool Quick;

    static void P(string m)
    {
        try { File.AppendAllText(LogPath, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-pack16Out");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Quick = Array.IndexOf(args, "-pack16Quick") >= 0;

        Directory.CreateDirectory(OutDir);
        FrameDir = Path.Combine(OutDir, "_frames");
        if (Directory.Exists(FrameDir)) Directory.Delete(FrameDir, true);
        Directory.CreateDirectory(FrameDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        File.WriteAllText(LogPath, "");
        P("start unity=" + Application.unityVersion + " quick=" + Quick);

        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        var bootGo = new GameObject("Pack16_Bootstrap");
        bootGo.AddComponent<Pack16Bootstrap>();
        Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, "Assets/Scenes/Pack16Demo.unity");
        AssetDatabase.Refresh();
        P("scene saved");

        var dir = bootGo.AddComponent<Pack16DemoDirector>();
        dir.autoPlay = false;
        dir.BuildAll();
        P("scene built buildings=" + dir.Buildings.Count);
        if (dir.Cam == null) { P("FAIL no camera"); return; }

        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        dir.Cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        int total = Mathf.RoundToInt(Duration * Fps);
        float dt = 1f / Fps;
        // 远景关键静帧
        var overviewStills = new (float t, string name)[]
        {
            (2.0f, "00_overview_blueprint.png"),
            (14.0f, "00_overview_building.png"),
            (24.0f, "00_overview_complete.png"),
            (28.0f, "00_overview_villager_enter.png"),
        };

        var sw = Stopwatch.StartNew();
        for (int f = 0; f < total; f++)
        {
            dir.Step(dt);
            dir.PoseOverview();

            bool wroteFrame = false;
            if (!Quick)
            {
                dir.Cam.Render();
                File.WriteAllBytes(Path.Combine(FrameDir, "f_" + f.ToString("D4") + ".png"), Capture(rt, tex));
                wroteFrame = true;
            }

            foreach (var st in overviewStills)
            {
                if (f != Mathf.RoundToInt(st.t * Fps)) continue;
                if (!wroteFrame) dir.Cam.Render();
                File.WriteAllBytes(Path.Combine(OutDir, st.name), Capture(rt, tex));
            }

            if ((f & 63) == 0) P("frame " + f + "/" + total + " t=" + (f * dt).ToString("F1") + "s pct=" + dir.Progress.ToString("F0"));
        }

        // 建造完成后拍 16 栋近景
        dir.PoseOverview();
        for (int i = 0; i < dir.Buildings.Count; i++)
        {
            dir.PoseCloseup(i);
            dir.Cam.Render();
            string id = MedievalCatalog.All[i].id;
            string name = "closeup_" + id + ".png";
            File.WriteAllBytes(Path.Combine(OutDir, name), Capture(rt, tex));
            P("closeup " + name);
        }

        dir.Cam.targetTexture = null;
        RenderTexture.active = null;
        P("frames done in " + sw.Elapsed.TotalSeconds.ToString("F1") + "s");

        rt.Release();
        UnityEngine.Object.DestroyImmediate(tex);

        if (Quick)
        {
            P("quick mode: skip ffmpeg");
            return;
        }

        string mp4 = Path.Combine(OutDir, "BuildV71_Pack16_Construction_Overview.mp4");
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

    static byte[] Capture(RenderTexture rt, Texture2D tex)
    {
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        return tex.EncodeToPNG();
    }
}
