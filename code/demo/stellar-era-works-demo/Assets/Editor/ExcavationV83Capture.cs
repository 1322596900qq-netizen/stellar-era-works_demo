// 水体 + 3D 实心 SDF 挖掘 v8.3 交付录制：
//   场景 A 硬岩：1× 天空水球注水 -> 30× 车队挖穿山体 -> 1× 自动出水
//   场景 B 软土：同流程（边挖边塌）
// 用法：Tuanjie.exe -batchmode -projectPath <proj> -executeMethod ExcavationV83Capture.Run -excavationOut <dir>
// 禁止加 -nographics（需要真实 GPU 渲染）
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using ExcavationV83.Simulation;
using ExcavationV83.UnityView;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using Debug = UnityEngine.Debug;

public static class ExcavationV83Capture
{
    const int W = 1280, H = 720;
    const int VideoFps = 30;
    static string OutDir = "c:/gitcode/stellar-era-works/art/探索/v8.3水体与挖掘刚体山脉";
    static string LogPath;
    static string ScenarioLogPath;
    static int ErrorCount;

    static RenderTexture Rt;
    static Texture2D ReadTex;
    static byte[] FrameBuf;
    static System.Diagnostics.Process Ffmpeg;
    static string FfmpegPath = @"C:\ProgramData\ffmpeg\bin\ffmpeg.exe";
    static bool VideoOk;
    static int FramesPushed;

    static float FpsAccumMs;
    static int FpsCount;
    static float AvgFps;

    static readonly List<string> ErrorLines = new List<string>();

    static void P(string msg)
    {
        string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg;
        try { File.AppendAllText(LogPath, line + "\n"); } catch { }
        Debug.Log("[V83Capture] " + msg);
    }

    static void PS(string msg)
    {
        string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg;
        try { File.AppendAllText(ScenarioLogPath, line + "\n"); } catch { }
        Debug.Log("[V83Capture] " + msg);
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-excavationOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;

        P("v8.3 水体与挖掘刚体山脉 交付录制开始");

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        QualitySettings.shadowDistance = 220f;
        QualitySettings.antiAliasing = 4;

        var go = new GameObject("V83_Root");
        var director = go.AddComponent<V83Director>();
        director.Boot(V83DigMode.HardRock, V83FleetMode.Mix);
        SetupRenderTarget();

        bool hardOk = RunScenario(director, V83DigMode.HardRock, "硬岩");

        director.ApplyMode(V83DigMode.SoftSoil, V83FleetMode.Mix);
        bool softOk = RunScenario(director, V83DigMode.SoftSoil, "软土");

        WriteSummary(director, hardOk, softOk);

        Cleanup();
        P("done");
        EditorApplication.Exit(0);
    }

    static void SetupRenderTarget()
    {
        Rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32);
        Rt.antiAliasing = 4;
        Rt.Create();
        ReadTex = new Texture2D(W, H, TextureFormat.RGBA32, false);
        FrameBuf = new byte[W * H * 4];
    }

    static void OnUnityLog(string condition, string stack, LogType type)
    {
        if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert)
        {
            ErrorCount++;
            if (ErrorLines.Count < 40) ErrorLines.Add(type + ": " + condition);
        }
    }

    // =========================================================
    // 单场景录制
    // =========================================================
    static bool RunScenario(V83Director director, V83DigMode mode, string tag)
    {
        var sim = director.Sim;
        bool isHard = mode == V83DigMode.HardRock;
        ScenarioLogPath = Path.Combine(OutDir, isHard ? "water_sdf_hardrock.log" : "water_sdf_softsoil.log");
        if (File.Exists(ScenarioLogPath)) File.Delete(ScenarioLogPath);
        string videoName = isHard ? "A_硬岩_投球_挖穿_出水.mp4" : "B_软土_投球_挖穿_出水.mp4";
        string videoPath = Path.Combine(OutDir, videoName);

        PS("=== 场景开始 " + tag + " ===");
        DirectorRef = director;
        var scenarioSw = System.Diagnostics.Stopwatch.StartNew();
        FpsAccumMs = 0; FpsCount = 0;
        FramesPushed = 0;
        StartFfmpeg(videoPath);

        director.SetOverlay(false);
        director.SetCameraPreset(0, true);
        sim.Speed = 1f;
        sim.ExcEnabled = false;

        // -------- 阶段 1：1× 天空水球注水 --------
        for (int k = 0; k < 30; k++) { director.Simulate(1f / VideoFps); }
        RenderStill(director, isHard ? "A_硬岩_01_投球前.png" : "B_软土_01_投球前.png");

        sim.DropBallNow();
        PS("水球落下 drop_volume_m3=" + sim.DropVolume);
        for (int k = 0; k < 110; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        // 水体在盆地内静置
        for (int k = 0; k < 60; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        PS("注水完成 water_injected_m3=" + sim.Water.TotalInjectedVol.ToString("F1")
           + " water_land_plus_ocean_m3=" + sim.WaterLandPlusOcean.ToString("F1"));

        director.SetCameraPreset(2, false);

        // -------- 阶段 2：30× 车队挖穿山体 --------
        sim.Speed = 30f;
        sim.ExcEnabled = true;
        PS("进入挖掘 exc=(" + sim.ExcPos.x.ToString("F1") + "," + sim.ExcPos.z.ToString("F1") + ") fleet=" + FleetInfo(sim)
           + " loading=" + (sim.LoadingTruck != null ? sim.LoadingTruck.id.ToString() : "-")
           + " tasks=" + sim.DigTasks.Count);
        int digFrames = 0;
        const int maxDigFrames = 420;
        while (!sim.Finished && digFrames < maxDigFrames)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(2); // 30× 模拟、视频侧 2 倍慢放便于观察
            digFrames++;
            if (digFrames % 60 == 0)
            {
                PS("挖掘中 dug_m3=" + sim.DugVolume.ToString("F1") + " dumped_m3=" + sim.DumpedVolume.ToString("F1")
                   + " progress=" + (sim.Progress01 * 100f).ToString("F1") + "% state=" + sim.ExcState
                   + " exc=(" + sim.ExcPos.x.ToString("F1") + "," + sim.ExcPos.z.ToString("F1") + ")"
                   + " loading=" + (sim.LoadingTruck != null ? sim.LoadingTruck.id.ToString() : "-")
                   + " loadPos=" + (sim.LoadingTruck != null ? ("(" + sim.LoadingTruck.pos.x.ToString("F1") + "," + sim.LoadingTruck.pos.z.ToString("F1") + ") wt=" + sim.LoadingTruck.waitTimer.ToString("F1")) : "-")
                   + " fleet=" + FleetInfo(sim));
            }
        }
        PS("挖掘结束 dig_frames=" + digFrames + " finished=" + sim.Finished + " dug_m3=" + sim.DugVolume.ToString("F1"));

        // 确保最后一次笔刷后网格与 effFloor 已同步
        sim.Speed = 1f;
        for (int k = 0; k < 12; k++) director.Simulate(1f / VideoFps);

        director.SetCameraPreset(2, true);
        RenderStill(director, isHard ? "A_硬岩_02_挖通.png" : "B_软土_02_挖通.png");

        // -------- 阶段 3：1× 水沿真实洞底自动流出 --------
        director.SetCameraPreset(1, false);
        for (int k = 0; k < 210; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        RenderStill(director, isHard ? "A_硬岩_03_出水.png" : "B_软土_03_出水.png");

        director.SetCameraPreset(0, false);
        for (int k = 0; k < 120; k++)
        {
            director.Simulate(1f / VideoFps);
            PushFrame(1);
        }
        RenderStill(director, isHard ? "A_硬岩_04_全景.png" : "B_软土_04_全景.png");

        StopFfmpeg();
        scenarioSw.Stop();
        AvgFps = scenarioSw.Elapsed.TotalSeconds > 0.1f ? (float)(FpsCount / scenarioSw.Elapsed.TotalSeconds) : 0f;

        float waterErr = sim.Water.ConservationErrorPct();
        float earthTransit = sim.TransitVol;
        float earthErr = sim.DugVolume > 1f
            ? Mathf.Abs(sim.DugVolume - (sim.DumpedVolume + earthTransit)) / sim.DugVolume * 100f
            : 0f;
        double avgWaterMs = sim.Water.StepCount > 0 ? sim.Water.TotalStepMs / sim.Water.StepCount : 0;
        float captureFps = FpsCount > 0 ? 1000f / (FpsAccumMs / FpsCount) : 0f;

        PS("water_injected_m3=" + sim.Water.TotalInjectedVol.ToString("F1"));
        PS("water_land_plus_ocean_m3=" + sim.WaterLandPlusOcean.ToString("F1"));
        PS("water_conservation_error_pct=" + waterErr.ToString("F4"));
        PS("water_evaporated_m3=" + sim.Water.EvaporatedVol.ToString("F2"));
        PS("water_drained_to_ocean_m3=" + sim.Water.DrainedToOceanVol.ToString("F2"));
        PS("earth_dug_m3=" + sim.DugVolume.ToString("F1"));
        PS("earth_dumped_m3=" + sim.DumpedVolume.ToString("F1"));
        PS("earth_transit_m3=" + earthTransit.ToString("F1"));
        PS("earth_conservation_error_pct=" + earthErr.ToString("F4"));
        PS("avg_sim_ms=" + sim.AvgSimMs.ToString("F3"));
        PS("avg_water_step_ms=" + avgWaterMs.ToString("F3"));
        PS("avg_fps=" + AvgFps.ToString("F1") + " capture_fps=" + captureFps.ToString("F1"));
        PS("chunk_sleep_ratio=" + sim.Water.SleepRatio.ToString("F3"));
        PS("max_truck_pitch_deg=" + sim.MaxTruckPitchDeg.ToString("F1"));
        PS("water_ball_state=" + sim.BallState);
        PS("video_frames=" + FramesPushed + " video_ok=" + VideoOk);
        PS(isHard ? "hard_rock_finished=" + sim.Finished : "soft_soil_finished=" + sim.Finished);
        PS("errors=" + ErrorCount);
        PS("=== 场景结束 " + tag + " ===");

        return sim.Finished;
    }

    // =========================================================
    // 渲染 / 视频
    // =========================================================
    static void RenderFrame(V83Director director)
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
        float ms = (Time.realtimeSinceStartup - t0) * 1000f;
        FpsAccumMs += ms; FpsCount++;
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
            PS("ffmpeg 写入失败: " + e.Message);
        }
    }

    static V83Director DirectorRef;

    static void StartFfmpeg(string path)
    {
        VideoOk = false;
        Ffmpeg = null;
        string exe = File.Exists(FfmpegPath) ? FfmpegPath : "ffmpeg";
        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo
            {
                FileName = exe,
                Arguments = "-hide_banner -loglevel error -f rawvideo -pixel_format rgba -video_size " + W + "x" + H
                          + " -framerate " + VideoFps + " -i - -vf vflip -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -y \"" + path + "\"",
                UseShellExecute = false,
                RedirectStandardInput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            Ffmpeg = System.Diagnostics.Process.Start(psi);
            Ffmpeg.ErrorDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) P("ffmpeg: " + e.Data); };
            Ffmpeg.BeginErrorReadLine();
            VideoOk = true;
            P("ffmpeg 启动 -> " + Path.GetFileName(path));
        }
        catch (Exception e)
        {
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
            bool exited = Ffmpeg.WaitForExit(180000);
            P("ffmpeg exit=" + (exited ? Ffmpeg.ExitCode.ToString() : "timeout"));
        }
        catch (Exception e)
        {
            P("ffmpeg 关闭异常: " + e.Message);
        }
        Ffmpeg = null;
    }

    static void RenderStill(V83Director director, string fileName)
    {
        RenderFrame(director);
        var png = ReadTex.EncodeToPNG();
        string path = Path.Combine(OutDir, fileName);
        File.WriteAllBytes(path, png);
        P("截图 " + fileName);
    }

    static void WriteSummary(V83Director director, bool hardOk, bool softOk)
    {
        var sb = new StringBuilder();
        sb.AppendLine("v8.3 水体与挖掘刚体山脉 交付摘要");
        sb.AppendLine("时间: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
        sb.AppendLine("硬岩场景完成: " + hardOk);
        sb.AppendLine("软土场景完成: " + softOk);
        sb.AppendLine("平均渲染 FPS: " + AvgFps.ToString("F1"));
        sb.AppendLine("模拟平均耗时 ms: " + director.Sim.AvgSimMs.ToString("F3"));
        sb.AppendLine("错误数: " + ErrorCount);
        for (int i = 0; i < ErrorLines.Count; i++) sb.AppendLine("  " + ErrorLines[i]);
        File.WriteAllText(Path.Combine(OutDir, "v83_summary.log"), sb.ToString(), Encoding.UTF8);
    }

    static void Cleanup()
    {
        if (Rt != null) { Rt.Release(); UnityEngine.Object.DestroyImmediate(Rt); }
        if (ReadTex != null) UnityEngine.Object.DestroyImmediate(ReadTex);
    }

    /// <summary>快速烟雾测试：只验证编译、网格与水体渲染，输出 2 张图到 temp。</summary>
    public static void Smoke()
    {
        OutDir = "c:/gitcode/stellar-era-works/temp/v83_smoke";
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_smoke.log");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var go = new GameObject("V83_Smoke");
        var d = go.AddComponent<V83Director>();
        DirectorRef = d;
        d.Boot(V83DigMode.HardRock, V83FleetMode.Mix);
        SetupRenderTarget();
        d.SetCameraPreset(0, true);

        P("Smoke: 初始网格已建");
        RenderStill(d, "smoke_00_boot.png");

        d.Sim.DropBallNow();
        for (int k = 0; k < 150; k++) d.Simulate(1f / 30f);
        RenderStill(d, "smoke_01_ball.png");
        P("水球状态=" + d.Sim.BallState + " 注水=" + d.Sim.Water.TotalInjectedVol.ToString("F1"));

        d.Sim.Speed = 30f;
        d.Sim.ExcEnabled = true;
        for (int k = 0; k < 12; k++) d.Simulate(1f / 30f);
        d.SetCameraPreset(2, true);
        RenderStill(d, "smoke_02_dig.png");
        P("挖掘 dug=" + d.Sim.DugVolume.ToString("F1") + " 状态=" + d.Sim.ExcState);

        d.Sim.Speed = 1f;
        for (int k = 0; k < 60; k++) d.Simulate(1f / 30f);
        RenderStill(d, "smoke_03_water.png");
        P("chunk_sleep_ratio=" + d.Sim.Water.SleepRatio.ToString("F3") + " errors=" + ErrorCount);
        foreach (var e in ErrorLines) P("ERR " + e);
        Cleanup();
        P("smoke done");
        EditorApplication.Exit(0);
    }

    /// <summary>完整流程彩排（不录视频）：验证挖穿、同步、出水与统计。</summary>
    public static void Rehearsal()
    {
        OutDir = "c:/gitcode/stellar-era-works/temp/v83_rehearsal";
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_rehearsal.log");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var go = new GameObject("V83_Rehearsal");
        var d = go.AddComponent<V83Director>();
        DirectorRef = d;
        d.Boot(V83DigMode.HardRock, V83FleetMode.Mix);
        SetupRenderTarget();
        var sim = d.Sim;

        d.SetCameraPreset(0, true);
        sim.DropBallNow();
        for (int k = 0; k < 260; k++)
        {
            d.Simulate(1f / 30f);
            if (k % 30 == 29)
                P("settle k=" + (k + 1) + " injected=" + sim.Water.TotalInjectedVol.ToString("F1")
                  + " added=" + sim.Water.AddedVolume.ToString("F1")
                  + " audited=" + sim.Water.AuditedVolume.ToString("F1")
                  + " evap=" + sim.Water.EvaporatedVol.ToString("F2")
                  + " drained=" + sim.Water.DrainedToOceanVol.ToString("F2")
                  + " supply=" + sim.Water.OceanSupplyVol.ToString("F2")
                  + " ball=" + sim.BallState);
        }
        RenderStill(d, "r_01_ball_poured.png");
        P("注水=" + sim.Water.TotalInjectedVol.ToString("F1") + " 陆+海=" + sim.WaterLandPlusOcean.ToString("F1")
          + " 水球=" + sim.BallState);

        d.SetCameraPreset(1, true);
        RenderStill(d, "r_02_crater.png");

        sim.Speed = 30f;
        sim.ExcEnabled = true;
        int frames = 0;
        while (!sim.Finished && frames < 320)
        {
            d.Simulate(1f / 30f);
            frames++;
            if (frames % 40 == 0)
                P("dig frames=" + frames + " dug=" + sim.DugVolume.ToString("F1") + " dumped=" + sim.DumpedVolume.ToString("F1")
                  + " state=" + sim.ExcState + " tasks=" + sim.DigTasks.Count + " progress=" + (sim.Progress01 * 100f).ToString("F1")
                  + " loading=" + (sim.LoadingTruck != null ? sim.LoadingTruck.id.ToString() : "-")
                  + " fleet=" + FleetInfo(sim));
        }
        P("挖掘结束 frames=" + frames + " finished=" + sim.Finished + " dug=" + sim.DugVolume.ToString("F1")
          + " dumped=" + sim.DumpedVolume.ToString("F1") + " transit=" + sim.TransitVol.ToString("F1"));

        sim.Speed = 1f;
        for (int k = 0; k < 15; k++) d.Simulate(1f / 30f);
        d.SetCameraPreset(2, true);
        RenderStill(d, "r_03_breach.png");

        d.SetCameraPreset(1, true);
        for (int k = 0; k < 240; k++) d.Simulate(1f / 30f);
        RenderStill(d, "r_04_flow.png");
        d.SetCameraPreset(0, true);
        RenderStill(d, "r_05_wide.png");

        P("water_injected=" + sim.Water.TotalInjectedVol.ToString("F1"));
        P("water_land_plus_ocean=" + sim.WaterLandPlusOcean.ToString("F1"));
        P("water_err_pct=" + sim.Water.ConservationErrorPct().ToString("F4") + " evap=" + sim.Water.EvaporatedVol.ToString("F2")
          + " drained=" + sim.Water.DrainedToOceanVol.ToString("F2"));
        P("earth_err_pct=" + (Mathf.Abs(sim.DugVolume - (sim.DumpedVolume + sim.TransitVol)) / Mathf.Max(1f, sim.DugVolume) * 100f).ToString("F4"));
        P("avg_sim_ms=" + sim.AvgSimMs.ToString("F3") + " sleep=" + sim.Water.SleepRatio.ToString("F3")
          + " maxPitch=" + sim.MaxTruckPitchDeg.ToString("F1") + " errors=" + ErrorCount);
        foreach (var e in ErrorLines) P("ERR " + e);
        Cleanup();
        P("rehearsal done");
        EditorApplication.Exit(0);
    }

    static string FleetInfo(V83Simulation sim)
    {
        var sb = new StringBuilder();
        for (int i = 0; i < sim.Trucks.Count; i++)
        {
            var t = sim.Trucks[i];
            sb.Append(t.id).Append(':').Append(t.state).Append("(load=").Append(t.load.ToString("F0"))
              .Append(",p=").Append(t.pos.x.ToString("F0")).Append("/").Append(t.pos.z.ToString("F0"))
              .Append(",wt=").Append(t.waitTimer.ToString("F1")).Append(") ");
        }
        return sb.ToString();
    }

    public static void SetDirectorRef(V83Director d) { DirectorRef = d; }
}
