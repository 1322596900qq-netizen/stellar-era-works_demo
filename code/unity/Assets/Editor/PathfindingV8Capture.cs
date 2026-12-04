// 寻路 v8.0 2.5D 批处理：同源 seed 120s 日志 + 独立全景相机(15~45s) + 独立跟随相机(30~60s)
// 严禁 -nographics（真 Camera.Render / GPU 出片）
using System;
using System.Diagnostics;
using System.IO;
using PathfindingV8.Simulation;
using PathfindingV8.UnityView;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class PathfindingV8Capture
{
    const int W = 1280, H = 720;
    const float Fps = 30f;
    static string OutDir = "D:/gitcode/stellar-era-works/art/探索/寻路v8.0";
    static string LogPath;
    static bool Quick;

    static void P(string m)
    {
        try { File.AppendAllText(LogPath, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-pathV8Out");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Quick = Array.IndexOf(args, "-pathV8Quick") >= 0;
        if (Array.IndexOf(args, "-nographics") >= 0)
            P("WARN: -nographics detected — 3D Camera.Render may black-screen; run without -nographics");

        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        File.WriteAllText(LogPath, "");
        P("start unity=" + Application.unityVersion + " quick=" + Quick + " mode=2.5D_DualCamera_Render");

        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        var boot = new GameObject("PathfindingV8_Bootstrap");
        boot.AddComponent<PathfindingV8Bootstrap>();
        Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, "Assets/Scenes/PathfindingV8Bench.unity");
        AssetDatabase.Refresh();
        P("scene saved PathfindingV8Bench");

        string benchLog = Path.Combine(OutDir, "pathfinding_v8_bench.log");
        var dir = boot.AddComponent<PathfindingV8Director>();
        dir.autoPlay = false;
        dir.BuildAll(benchLog);
        if (dir.Bench == null || dir.OverviewCam == null || dir.FollowCam == null) { P("FAIL boot"); return; }
        P("selftest+init ok seed=" + dir.Bench.Seed + " buildings=" + dir.Bench.Town.AllBuildings.Count + " chunkM=" + PathV8VisualScale.ChunkMeters);

        var rtOverview = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 2 };
        var rtFollow = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 2 };
        rtOverview.Create();
        rtFollow.Create();
        dir.OverviewCam.targetTexture = rtOverview;
        dir.FollowCam.targetTexture = rtFollow;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        float dt = 1f / Fps;
        int totalFrames = Mathf.CeilToInt(BenchDriver120s.Duration * Fps);
        string overviewDir = Path.Combine(OutDir, "_frames_overview");
        string followDir = Path.Combine(OutDir, "_frames_follow");
        if (Directory.Exists(overviewDir)) Directory.Delete(overviewDir, true);
        if (Directory.Exists(followDir)) Directory.Delete(followDir, true);
        Directory.CreateDirectory(overviewDir);
        Directory.CreateDirectory(followDir);

        var sw = Stopwatch.StartNew();
        int overviewIdx = 0, followIdx = 0;
        bool followStarted = false;

        for (int f = 0; f < totalFrames; f++)
        {
            float t = f * dt;
            if (!followStarted && t >= 30f)
            {
                followStarted = true;
                dir.BeginFollow();
                P("follow lock agent=" + (dir.Villagers.FollowLogical != null ? dir.Villagers.FollowLogical.Id.ToString() : "null"));
            }

            dir.StepFixed(dt);

            // Render OverviewCam independently for [15s, 45s) — NEVER switches to FollowCam!
            if (t >= 15f && t < 45f)
            {
                RenderCamToPng(dir.OverviewCam, rtOverview, tex, Path.Combine(overviewDir, "f_" + overviewIdx.ToString("D4") + ".png"));
                overviewIdx++;
            }

            // Render FollowCam independently for [30s, 60s) — locked on the same villager throughout!
            if (t >= 30f && t < 60f)
            {
                RenderCamToPng(dir.FollowCam, rtFollow, tex, Path.Combine(followDir, "f_" + followIdx.ToString("D4") + ".png"));
                followIdx++;
            }

            if (f % 300 == 0)
            {
                P("progress t=" + t.ToString("F1") + "s hit=" + dir.Bench.Pipe.RecentHitRatePercent() + "%");
                try { dir.Bench.Log.Flush(); } catch { }
            }
        }

        if (!dir.Bench.Log.Text.Contains("[SUMMARY]"))
            dir.Bench.Finish();
        else
            dir.Bench.Log.Flush();
        P("bench log -> " + benchLog + " elapsedMs=" + sw.ElapsedMilliseconds + " ov=" + overviewIdx + " fl=" + followIdx);

        CopyStill(overviewDir, 0, Path.Combine(OutDir, "01_overview_t15.png"));
        CopyStill(overviewDir, overviewIdx / 2, Path.Combine(OutDir, "02_overview_t30.png"));
        CopyStill(overviewDir, Math.Max(0, overviewIdx - 1), Path.Combine(OutDir, "03_overview_t45.png"));
        CopyStill(followDir, 0, Path.Combine(OutDir, "04_follow_t30.png"));
        CopyStill(followDir, followIdx / 2, Path.Combine(OutDir, "05_follow_t45.png"));
        CopyStill(followDir, Math.Max(0, followIdx - 1), Path.Combine(OutDir, "06_follow_t60.png"));

        if (!Quick)
        {
            Ffmpeg(overviewDir, Path.Combine(OutDir, "PathfindingV8_Overview_15_45.mp4"));
            Ffmpeg(followDir, Path.Combine(OutDir, "PathfindingV8_Follow_30_60.mp4"));
        }
    }

    static void RenderCamToPng(Camera cam, RenderTexture rt, Texture2D tex, string outPng)
    {
        cam.Render();
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply(false);
        File.WriteAllBytes(outPng, tex.EncodeToPNG());
        RenderTexture.active = null;
    }

    static void CopyStill(string dir, int idx, string dest)
    {
        string src = Path.Combine(dir, "f_" + idx.ToString("D4") + ".png");
        if (File.Exists(src)) File.Copy(src, dest, true);
    }

    static void Ffmpeg(string frameDir, string mp4)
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
                if (!p.WaitForExit(180000))
                {
                    try { p.Kill(); } catch { }
                    P("ffmpeg timeout");
                    return;
                }
                P("ffmpeg " + Path.GetFileName(mp4) + " exit=" + p.ExitCode + " size=" + (File.Exists(mp4) ? new FileInfo(mp4).Length : 0));
            }
        }
        catch (Exception e) { P("ffmpeg fail " + e.Message); }
    }
}
