using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using C4Blast.Core;
using C4Blast.UnityView;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using Debug = UnityEngine.Debug;

/// <summary>
/// C4 爆破穿山隧道 demo 的交付录制：Editor 批处理逐帧推进仿真 → RenderTexture → ffmpeg rawvideo。
/// 命令：Tuanjie.exe -batchmode -projectPath &lt;proj&gt; -executeMethod C4BlastCapture.Run
/// 可选：-c4Out &lt;输出目录&gt;
/// </summary>
public static class C4BlastCapture
{
    const int W = 1280, H = 720;
    const int VideoFps = 30;
    static string OutDir = "c:/gitcode/stellar-era-works/art/探索/v8.4 C4爆破穿山隧道";
    static string LogPath;
    static string ScenarioLogPath;
    static int ErrorCount;
    static readonly List<string> ErrorLines = new List<string>();

    static RenderTexture Rt;
    static Texture2D ReadTex;
    static byte[] FrameBuf;
    static Process Ffmpeg;
    const string FfmpegPath = @"C:\ProgramData\ffmpeg\bin\ffmpeg.exe";
    static bool VideoOk;
    static int FramesPushed;
    static float FpsAccumMs;
    static int FpsCount;
    static C4Director DirectorRef;

    static void P(string msg)
    {
        string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg;
        try { File.AppendAllText(LogPath, line + "\n"); } catch { }
        Debug.Log("[C4Capture] " + msg);
    }

    static void PS(string msg)
    {
        string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg;
        try { File.AppendAllText(ScenarioLogPath, line + "\n"); } catch { }
        Debug.Log("[C4Capture] " + msg);
    }

    /// <summary>快速自检：只跑 120 帧渲染 2 张 PNG（用于核对 HUD 与画面，不录视频）。</summary>
    public static void RunProbe()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-c4Out");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_probe_log.txt");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        QualitySettings.shadowDistance = 260f;
        QualitySettings.antiAliasing = 4;

        var sim = new C4Simulation();
        sim.Reset(C4SceneType.HardRock);
        sim.Speed = 20f;
        sim.AutoMode = true;
        sim.ExcEnabled = true;

        var go = new GameObject("C4_Root");
        var director = go.AddComponent<C4Director>();
        director.Boot(sim);
        SetupRenderTarget();
        for (int f = 0; f < 150; f++) director.Simulate(1f / VideoFps);

        director.SetCameraPreset(0, true);
        RenderStill(director, "probe_01_全景.png");
        director.SetCameraPreset(4, true);
        RenderStill(director, "probe_02_近景.png");
        P("probe done frames=150 hud=" + (director.Hud != null) + " stage=" + sim.StageIdx);
        EditorApplication.Exit(0);
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-c4Out");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;

        P("C4 爆破穿山隧道 交付录制开始");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        QualitySettings.shadowDistance = 260f;
        QualitySettings.antiAliasing = 4;

        var sim = new C4Simulation
        {
            Telemetry = new C4Telemetry(Path.Combine(OutDir, "simulation_telemetry.log"))
        };
        sim.Reset(C4SceneType.HardRock);

        var go = new GameObject("C4_Root");
        var director = go.AddComponent<C4Director>();
        director.Boot(sim);
        DirectorRef = director;
        SetupRenderTarget();

        bool hardOk = RunScenario(sim, director, C4SceneType.HardRock, "01_HardRock_Mountain_20x", 3300);
        bool softOk = RunScenario(sim, director, C4SceneType.SoftSoil, "02_SoftSoil_Mountain_20x", 3300);
        bool plainOk = RunScenario(sim, director, C4SceneType.Plain, "03_Plain_Crater_20x", 2600);
        bool hardPlainOk = RunScenario(sim, director, C4SceneType.HardRockPlain, "04_HardRock_Plain_20x", 2800);
        plainOk = plainOk && hardPlainOk;

        WriteSummary(sim, hardOk, softOk, plainOk);
        Cleanup();
        P("done");
        EditorApplication.Exit(0);
    }

    static void SetupRenderTarget()
    {
        Rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        Rt.Create();
        ReadTex = new Texture2D(W, H, TextureFormat.RGBA32, false);
        FrameBuf = new byte[W * H * 4];
    }

    static void OnUnityLog(string condition, string stack, LogType type)
    {
        if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert)
        {
            // 过滤引擎环境噪声（Licensing / 组播 / 无 GPU 提示），只统计我们自己的实现错误
            if (condition.Contains("Licensing") || condition.Contains("multicast")
                || condition.Contains("Code 10") || condition.Contains("GfxDevice")
                || condition.Contains("Instantiating material")) return;
            ErrorCount++;
            if (ErrorLines.Count < 40) ErrorLines.Add(type + ": " + condition);
        }
    }

    static bool RunScenario(C4Simulation sim, C4Director director, C4SceneType scene, string tag, int maxFrames)
    {
        ScenarioLogPath = Path.Combine(OutDir, "_scenario_" + scene + ".log");
        if (File.Exists(ScenarioLogPath)) File.Delete(ScenarioLogPath);
        string videoPath = Path.Combine(OutDir, tag + ".mp4");

        PS("=== 场景开始 " + tag + " ===");
        sim.Reset(scene);
        sim.Speed = 20f;
        sim.AutoMode = true;
        sim.ExcEnabled = true;
        director.ApplySceneType(scene);
        director.SetCameraPreset(0, true);
        sim.Telemetry?.Log("RECORD_BEGIN " + scene);

        FramesPushed = 0;
        FpsAccumMs = 0;
        FpsCount = 0;
        StartFfmpeg(videoPath);

        int[] presets = { 0, 1, 4, 3, 2, 1 };
        int frames = 0;
        int lastStage = 0;
        bool stillShotDone = false;
        while (frames < maxFrames)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
            frames++;

            if (frames % 120 == 0)
                director.SetCameraPreset(presets[(frames / 120) % presets.Length], false);

            if (!stillShotDone && sim.StageIdx >= 2)
            {
                stillShotDone = true;
                director.SetCameraPreset(1, true);
                RenderStill(director, tag + "_01_爆破中.png");
            }
            if (sim.StageIdx != lastStage)
            {
                PS("stage=" + sim.StageIdx + " sim_t=" + sim.SimTime.ToString("F1")
                   + " blasted=" + sim.BlastedTotal.ToString("F1")
                   + " ground=" + sim.GroundRubble.ToString("F1")
                   + " cons=" + sim.ConservationPct.ToString("F2"));
                lastStage = sim.StageIdx;
            }
            if (!C4Config.IsPlainScene(scene) && sim.Finished) break;
            // 平原：同一个坑反复下炸到底 + 清运干净后收尾（证明「往下炸能一直炸」）
            if (C4Config.IsPlainScene(scene) && frames > 120
                && sim.PlainCurrentPointBottomed() && sim.GroundRubble < 40f) break;
        }

        // 收尾：1× 展示最终状态
        sim.Speed = 1f;
        director.SetCameraPreset(3, false);
        for (int k = 0; k < 60; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        RenderStill(director, tag + "_02_天平称重.png");
        director.SetCameraPreset(0, false);
        for (int k = 0; k < 45; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        RenderStill(director, tag + "_03_全景.png");

        sim.Telemetry?.Log("RECORD_END " + scene + " " + sim.Snapshot("FINAL"));
        StopFfmpeg();

        PS("blasted_m3=" + sim.BlastedTotal.ToString("F1"));
        PS("ground_rubble_m3=" + sim.GroundRubble.ToString("F1"));
        PS("bucket_m3=" + sim.BucketVol.ToString("F1"));
        PS("scale_weighed_m3=" + sim.WeighedVol.ToString("F1"));
        PS("scale_tons=" + sim.WeighedTons.ToString("F1"));
        PS("conservation_pct=" + sim.ConservationPct.ToString("F3"));
        PS("stages=" + sim.StageIdx + "/" + C4Config.TunnelStages);
        PS("finished=" + sim.Finished);
        PS("avg_sim_ms=" + sim.AvgSimMs.ToString("F3"));
        PS("video_frames=" + FramesPushed + " video_ok=" + VideoOk);
        PS("errors=" + ErrorCount);
        PS("=== 场景结束 " + tag + " ===");
        return C4Config.IsPlainScene(scene) ? sim.StageIdx >= 8 : sim.Finished;
    }

    // =========================================================
    // 渲染 / 视频
    // =========================================================
    static void RenderFrame(C4Director director)
    {
        float t0 = Time.realtimeSinceStartup;
        var cam = director.Cam;
        cam.targetTexture = Rt;
        director.Render();
        RenderTexture.active = Rt;
        ReadTex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        ReadTex.Apply(false);
        RenderTexture.active = null;
        cam.targetTexture = null;
        FpsAccumMs += (Time.realtimeSinceStartup - t0) * 1000f;
        FpsCount++;
    }

    static void PushFrame(int repeat)
    {
        RenderFrame(DirectorRef);
        if (!VideoOk || Ffmpeg == null) return;
        var raw = ReadTex.GetRawTextureData<byte>();
        raw.CopyTo(FrameBuf);
        try
        {
            for (int r = 0; r < repeat; r++)
            {
                Ffmpeg.StandardInput.BaseStream.Write(FrameBuf, 0, FrameBuf.Length);
                FramesPushed++;
            }
        }
        catch (Exception e)
        {
            VideoOk = false;
            P("ffmpeg 写入失败: " + e.Message);
        }
    }

    static void StartFfmpeg(string path)
    {
        StopFfmpeg();
        try
        {
            if (File.Exists(path)) File.Delete(path);
            string exe = File.Exists(FfmpegPath) ? FfmpegPath : "ffmpeg";
            var psi = new ProcessStartInfo
            {
                FileName = exe,
                Arguments = "-hide_banner -loglevel error -y -f rawvideo -pixel_format rgba -video_size " + W + "x" + H
                            + " -framerate " + VideoFps + " -i - -vf vflip -an -c:v libx264 -pix_fmt yuv420p -preset veryfast -crf 20 \"" + path + "\"",
                UseShellExecute = false,
                RedirectStandardInput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            Ffmpeg = Process.Start(psi);
            Ffmpeg.ErrorDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) P("ffmpeg: " + e.Data); };
            Ffmpeg.BeginErrorReadLine();
            VideoOk = true;
            P("ffmpeg 启动 -> " + Path.GetFileName(path));
        }
        catch (Exception e)
        {
            VideoOk = false;
            P("ffmpeg 启动失败: " + e.Message);
        }
    }

    static void StopFfmpeg()
    {
        if (Ffmpeg == null) return;
        try
        {
            Ffmpeg.StandardInput.BaseStream.Flush();
            Ffmpeg.StandardInput.Close();
            bool exited = Ffmpeg.WaitForExit(240000);
            P("ffmpeg exit=" + (exited ? Ffmpeg.ExitCode.ToString() : "timeout"));
        }
        catch (Exception e)
        {
            P("ffmpeg 关闭异常: " + e.Message);
        }
        Ffmpeg = null;
    }

    static void RenderStill(C4Director director, string fileName)
    {
        RenderFrame(director);
        var png = ReadTex.EncodeToPNG();
        try { File.WriteAllBytes(Path.Combine(OutDir, fileName), png); } catch { }
        P("still " + fileName);
    }

    static void WriteSummary(C4Simulation sim, bool hardOk, bool softOk, bool plainOk)
    {
        var sb = new System.Text.StringBuilder();
        sb.AppendLine("C4 爆破穿山隧道 Unity 交付摘要");
        sb.AppendLine("生成时间：" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
        sb.AppendLine("硬岩_完成=" + hardOk);
        sb.AppendLine("软土_完成=" + softOk);
        sb.AppendLine("平原_完成=" + plainOk);
        sb.AppendLine("最终快照：" + sim.Snapshot("SUMMARY"));
        sb.AppendLine("保守统计：blasted/ground/bucket/scale 四项由 C4Simulation 实时累加。");
        sb.AppendLine("错误数=" + ErrorCount);
        for (int i = 0; i < ErrorLines.Count; i++) sb.AppendLine("ERR: " + ErrorLines[i]);
        try { File.WriteAllText(Path.Combine(OutDir, "_summary.txt"), sb.ToString()); } catch { }
        P("summary written");
    }

    static void Cleanup()
    {
        try
        {
            if (Rt != null) { Rt.Release(); Rt = null; }
            if (ReadTex != null) { UnityEngine.Object.DestroyImmediate(ReadTex); ReadTex = null; }
        }
        catch { }
        Application.logMessageReceived -= OnUnityLog;
    }
}
