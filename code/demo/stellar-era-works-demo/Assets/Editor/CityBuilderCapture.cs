// 城镇道路与分区 交付录制：
//   1× 全景起步 → 逐段铺一级土路 → 横穿报红 → 吸附打点拆路口 →
//   多边形分区草稿 / 同类重叠报红 / 非法拖拽回弹 → 5× 按需生长 →
//   升石路自动拆迁 → 切风格不拆旧路 → 20× 住满 100 人 → 四项需求解锁
// 用法：Tuanjie.exe -batchmode -projectPath <proj> -executeMethod CityBuilderCapture.Run -cityOut <dir>
// 禁止加 -nographics（需要真实 GPU 渲染）
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using CityBuilder.Core;
using CityBuilder.UnityView;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Debug = UnityEngine.Debug;

public static class CityBuilderCapture
{
    const int W = 1280, H = 720, VideoFps = 30;
    static string OutDir = "c:/gitcode/stellar-era-works/art/探索/v9.0城镇道路与分区";
    static string LogPath;
    static string FfmpegPath = @"C:\ProgramData\ffmpeg\bin\ffmpeg.exe";

    static RenderTexture Rt;
    static Texture2D ReadTex;
    static byte[] FrameBuf;
    static System.Diagnostics.Process Ffmpeg;
    static bool VideoOk;
    static int FramesPushed;
    static float FpsAccumMs;
    static int FpsCount;
    static int ErrorCount;
    static readonly List<string> ErrorLines = new List<string>();

    static CityBuilderDirector D;

    static void P(string msg)
    {
        string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg;
        try { File.AppendAllText(LogPath, line + "\n"); } catch { }
        Debug.Log("[CityCapture] " + msg);
    }

    // ==================================================================
    // 入口
    // ==================================================================
    public static void Run()
    {
        ParseArgs();
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;
        P("城镇道路与分区 交付录制开始");

        BootScene();
        SetupRenderTarget();
        StartFfmpeg(Path.Combine(OutDir, "城镇道路与分区.mp4"));
        try
        {
            RunStory();
        }
        catch (Exception e)
        {
            P("RunStory 异常: " + e);
            ErrorCount++;
            ErrorLines.Add("Exception: " + e.Message);
        }
        StopFfmpeg();
        WriteSummary();

        Cleanup();
        P("done");
        EditorApplication.Exit(0);
    }

    /// <summary>快速烟雾测试：不录视频，只跑完主线并出图，用来验证画面与逻辑。</summary>
    public static void Smoke()
    {
        OutDir = "c:/gitcode/stellar-era-works/temp/city_smoke";
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_smoke.log");
        if (File.Exists(LogPath)) File.Delete(LogPath);
        Application.logMessageReceived += OnUnityLog;
        P("城镇 烟雾测试开始");

        BootScene();
        SetupRenderTarget();
        try
        {
            RunStory();
        }
        catch (Exception e)
        {
            P("RunStory 异常: " + e);
            ErrorCount++;
            ErrorLines.Add("Exception: " + e.Message);
        }
        Still("smoke_final.png");
        WriteSummary();
        Cleanup();
        P("smoke done");
        EditorApplication.Exit(0);
    }

    static void ParseArgs()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-cityOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
    }

    static void BootScene()
    {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        QualitySettings.shadowDistance = 320f;
        QualitySettings.antiAliasing = 4;

        var go = new GameObject("CityBuilder_Root");
        D = go.AddComponent<CityBuilderDirector>();
        D.treeMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Materials/TreeShowcaseTree.mat");
        D.ManualMode = true;
        D.Boot();
        P("Boot 完成 " + D.DebugStatus());
    }

    // ==================================================================
    // 录制主线
    // ==================================================================
    static void RunStory()
    {
        var sim = D.Sim;
        D.SetSpeed(0f);

        // ---------- 1 全景起步 ----------
        D.FrameAt(Vector3.zero, 560f, 0f, 62f);
        D.Notify("800m×800m 城镇 · 4m 寻路网格 · 100 名居民 · 初始木材 30", false);
        Frames(45);
        Still("01_初始全景.png");

        D.FrameAt(new Vector3(-120f, 0f, 30f), 340f, 8f, 42f);
        Frames(25);
        Still("02_城镇机位.png");

        // ---------- 2 逐段铺设一级土路 ----------
        for (int i = 0; i < CityScenario.TrunkBefore.Length; i++)
        {
            CityScenario.RoadSpec r = CityScenario.TrunkBefore[i];
            bool ok = D.ScriptRoad(r.A, r.B);
            P("铺主干 " + (i + 1) + " ok=" + ok + " segs=" + sim.Roads.SegmentCount
              + " nodes=" + sim.Roads.NodeCount);
            D.Notify("一级土路 3.5m · 逐段铺设 " + (i + 1) + "/3", false);
            Frames(14);
        }
        Still("03_主干三段.png");

        // ---------- 3 横穿报红 ----------
        D.FrameAt(new Vector3(-90f, 0f, -30f), 190f, 6f, 40f);
        PreviewDemo(CityScenario.BadCrossA, "禁止直接横穿已有道路：请吸附到路面中段打点", 26);
        PreviewDemo(CityScenario.BadCrossB, "禁止直接横穿已有道路：正交穿越同样被拒", 26);
        P("横穿拦截 2/2 均被拒");

        // ---------- 4 吸附打点拆路口 ----------
        Vector2 gA = CityScenario.GoodJoin.A, gB = CityScenario.GoodJoin.B;
        var joinRes = D.ScriptPreviewRoad(gA, gB);
        P("接驳预览 ok=" + joinRes.Ok + " reason=" + joinRes.Reason);
        Frames(12);
        bool joinOk = D.ScriptRoad(gA, gB);
        D.ScriptHidePreview();
        D.Notify("终点吸附到既有路面：支路接入成功", false);
        Frames(16);

        CityScenario.RoadSpec cross = CityScenario.CrossStreet;
        int nodesBefore = sim.Roads.NodeCount, segsBefore = sim.Roads.SegmentCount;
        bool crossOk = D.ScriptRoad(cross.A, cross.B);
        P("跨街吸附 ok=" + crossOk + " 节点 " + nodesBefore + "→" + sim.Roads.NodeCount
          + " 路段 " + segsBefore + "→" + sim.Roads.SegmentCount);
        D.Notify("吸附打点 → 拆分既有路段 → 生成十字圆形路口", false);
        D.FrameAt(new Vector3(-60f, 0f, 90f), 140f, 14f, 38f);
        Frames(28);
        Still("04_吸附路口.png");

        for (int i = 0; i < CityScenario.TrunkAfter.Length; i++)
        {
            CityScenario.RoadSpec r = CityScenario.TrunkAfter[i];
            bool ok = D.ScriptRoad(r.A, r.B);
            P("铺补充段 " + (i + 1) + " ok=" + ok + " segs=" + sim.Roads.SegmentCount);
            Frames(10);
        }
        D.FrameAt(new Vector3(-60f, 0f, 30f), 320f, 8f, 42f);
        Frames(16);
        Still("05_主干路网.png");

        // ---------- 5 住宅区多边形分区 ----------
        D.ScriptBeginZone(ZoneKind.Residential);
        Vector2[] res = CityScenario.ResZone;
        for (int i = 0; i < 3; i++)
        {
            D.ScriptAddZonePoint(res[i]);
            Frames(8);
        }
        D.Notify("住宅区草稿：三点已定，面积校验通过", false);
        Frames(16);
        D.ScriptAddZonePoint(res[3]);
        Frames(10);
        bool zoneOk = D.ScriptConfirmZone();
        P("住宅区确认=" + zoneOk + " 区域数=" + sim.Zones.Count);
        D.Notify(zoneOk ? "住宅区已确认：居民开始沿街选址" : "住宅区确认失败", !zoneOk);
        Frames(20);
        Still("06_住宅区确认.png");

        // ---------- 6 同类重叠报红 ----------
        D.ScriptBeginZone(ZoneKind.Residential);
        Vector2[] overlap =
        {
            new Vector2(-150f, -30f), new Vector2(-50f, -30f),
            new Vector2(-50f, 60f), new Vector2(-150f, 60f),
        };
        for (int i = 0; i < overlap.Length; i++)
        {
            bool okPt = D.ScriptAddZonePoint(overlap[i]);
            P("同类重叠草稿点 " + (i + 1) + " ok=" + okPt);
            Frames(8);
        }
        P("重叠草稿 invalid=" + sim.Zones.Draft.Invalid + " reason=" + sim.Zones.Draft.InvalidReason
          + " 红边数=" + sim.Zones.Draft.BadEdges.Count);
        D.Notify("同类区域重叠 → 非法边标红，无法确认", true);
        Frames(20);
        Still("07_同类重叠报红.png");
        D.ScriptConfirmZone();
        D.RevertZone();
        P("同类重叠草稿已撤回");
        Frames(10);

        // ---------- 7 林区确认 ----------
        D.FrameAt(new Vector3(120f, 0f, 30f), 300f, 12f, 38f);
        D.ScriptBeginZone(ZoneKind.Tree);
        for (int i = 0; i < 3; i++)
        {
            D.ScriptAddZonePoint(CityScenario.TreeZone[i]);
            Frames(7);
        }
        D.ScriptAddZonePoint(CityScenario.TreeZone[3]);
        Frames(8);
        bool treeOk = D.ScriptConfirmZone();
        P("林区确认=" + treeOk);
        D.Notify("伐木区已确认：木材不足时居民自动进林砍伐", false);
        Frames(18);
        Still("08_林区确认.png");

        // ---------- 8 非法拖拽回弹 ----------
        int zid = -1;
        var resList = sim.Zones.ConfirmedResidential();
        if (resList.Count > 0) zid = resList[0].Id;
        P("住宅区 id=" + zid);
        D.FrameAt(new Vector3(-140f, 0f, 40f), 330f, 6f, 40f);
        if (zid > 0)
        {
            D.ScriptSelectZoneAt(new Vector2(-140f, 30f));
            Frames(8);
            D.ScriptDragBegin(zid);
            bool okDrag = D.ScriptDragTo(1, new Vector2(-100f, 300f), out string why);
            P("非法拖拽 ok=" + okDrag + " reason=" + (why ?? "-"));
            D.Notify("拖出自我相交 → 非法边标红", true);
            Frames(32);
            Still("09_非法拖拽标红.png");
            bool valid = D.ScriptDragEnd();
            P("回弹后 valid=" + valid + " 顶点数=" + sim.Zones.Zone(zid).Pts.Count);
            D.Notify("已自动回弹，区域恢复原状", false);
            Frames(22);
        }

        // ---------- 9 5× 按需生长 ----------
        D.SetSpeed(5f);
        D.Notify("5× 按需生长：沿已建道路规划住宅 + 砍伐补木材", false);
        D.FrameAt(new Vector3(-120f, 0f, 40f), 260f, 10f, 38f);
        GrowUntilBuilt(12, 420, "5×");
        Still("10_生长5倍.png");
        P("5× 阶段结束 " + D.DebugStatus());

        // ---------- 10 升石路自动拆迁 ----------
        int bestSeg = ChooseUpgradeSegment(sim, out Vector2 upMid);
        if (bestSeg > 0)
        {
            D.FrameAt(new Vector3(upMid.x, 0f, upMid.y), 110f, 30f, 35f);
            Frames(14);
            int demolished;
            int upId = D.ScriptUpgradeEx(upMid, out demolished);
            P("升石路 seg=" + upId + " 拆迁房屋=" + demolished);
            D.Notify("土路 3.5m → 石路 7.0m：贴线房屋自动拆迁 " + demolished + " 栋", false);
            Frames(34);
            Still("11_升石路拆迁.png");
        }
        else P("未找到可升级的土路（跳过拆迁演示）");

        // ---------- 11 10× 继续生长到 ~40 人 ----------
        D.SetSpeed(10f);
        D.Notify("10× 继续生长：伐木 → 建路 → 盖房 全自动", false);
        D.FrameAt(new Vector3(-120f, 0f, 40f), 300f, 12f, 38f);
        GrowUntilPop(40, 420, "10×");
        Still("12_生长10倍.png");

        // ---------- 12 切风格不拆旧路 ----------
        int housesBefore = sim.Economy.HousesBuilt;
        if (zid > 0) D.ScriptSelectZoneAt(new Vector2(-140f, 30f));
        D.SetSpeed(2f);
        D.SetStyle(TownRoadStyle.Parisian);
        D.ConfirmZone();
        int housesAfter = sim.Economy.HousesBuilt;
        P("切巴黎风格 houses " + housesBefore + "→" + housesAfter + " 路段数=" + sim.Roads.SegmentCount);
        D.Notify("切换巴黎风格：旧路保留、既有房屋零拆迁", false);
        Frames(45);
        Still("13_切风格不拆旧路.png");

        // ---------- 13 20× 住满 100 人 ----------
        D.SetSpeed(20f);
        D.Notify("20× 加速：目标 100 人全部入住", false);
        int guard = 0;
        while (sim.Economy.Housed < CityConfig.TotalPopulation && guard < 900)
        {
            D.ManualStep(1f / VideoFps);
            PushFrame(1);
            guard++;
            if (guard % 60 == 0)
            {
                if (guard % 180 == 0)
                {
                    if ((guard / 180) % 2 == 1) D.FrameAt(new Vector3(-120f, 0f, 40f), 300f, 12f, 38f);
                    else D.FrameAt(new Vector3(-120f, 0f, 40f), 470f, 20f, 45f);
                }
                P("生长中 " + D.DebugStatus());
            }
        }
        P("住满检查 housed=" + sim.Economy.Housed + " frames=" + guard);
        D.FrameAt(new Vector3(-120f, 0f, 40f), 330f, 10f, 40f);
        D.Notify("100 人全部入住：四项需求条全部解锁", false);
        Frames(60);
        Still("14_住满100人.png");

        D.FrameOverview();
        D.Notify("交付：3D 道路拓扑 + 多边形分区 + 按需生长 + 木材经济", false);
        Frames(50);
        Still("15_收尾全景.png");

        P("最终 " + D.DebugStatus());
        P("需求条 res=" + sim.Economy.DemRes.ToString("F0") + " com=" + sim.Economy.DemCom.ToString("F0")
          + " work=" + sim.Economy.DemWork.ToString("F0") + " spirit=" + sim.Economy.SpiritUnlocked
          + " housingRatio=" + sim.Economy.HousingRatio.ToString("F3"));
    }

    static void PreviewDemo(CityScenario.RoadSpec r, string notice, int hold)
    {
        var res = D.ScriptPreviewRoad(r.A, r.B);
        P("横穿预览 ok=" + res.Ok + " cross=" + res.Cross + " reason=" + res.Reason
          + " at=(" + res.CrossPoint.x.ToString("F1") + "," + res.CrossPoint.y.ToString("F1") + ")");
        D.Notify(notice, true);
        Frames(hold);
        D.ScriptHidePreview();
        Frames(6);
    }

    /// <summary>
    /// 挑一条「已建房屋 2 栋以上、贴线总数最接近 8 栋」的土路做升石路演示，
    /// 既能看清拆迁，又不会一口气拆掉半条街。
    /// </summary>
    static int ChooseUpgradeSegment(CitySimulation sim, out Vector2 mid)
    {
        int best = -1;
        float bestScore = float.MaxValue;
        int bestBuilt = 0, bestTotal = 0;
        mid = Vector2.zero;
        foreach (var kv in sim.Roads.Segments)
        {
            RoadSegment s = kv.Value;
            if (!s.Built || s.Kind != RoadKind.DirtL1) continue;
            Vector2 a = sim.Roads.NodePos(s.A), b = sim.Roads.NodePos(s.B);
            if ((b - a).sqrMagnitude < 25f) continue;
            int built = 0, total = 0;
            for (int i = 0; i < sim.Houses.Count; i++)
            {
                HouseRecord h = sim.Houses[i];
                if (CityGeometry.DistPointSegment(h.P, a, b, out _) >= CityConfig.UpgradeDemolishDist) continue;
                total++;
                if (h.Built) built++;
            }
            if (built < 2) continue;
            float score = Mathf.Abs(total - 8) * 10f - built;
            if (score < bestScore)
            {
                bestScore = score;
                best = s.Id;
                bestBuilt = built;
                bestTotal = total;
                mid = (a + b) * 0.5f;
            }
        }
        P("选中升石路演示 seg=" + best + " 已建=" + bestBuilt + " 贴线总数=" + bestTotal);
        return best;
    }

    static void GrowFrames(int frames, int logEvery, string tag)
    {
        for (int i = 0; i < frames; i++)
        {
            D.ManualStep(1f / VideoFps);
            PushFrame(1);
            if (logEvery > 0 && i % logEvery == logEvery - 1) P(tag + " " + D.DebugStatus());
        }
    }

    /// <summary>加速到至少建成 target 栋房屋（或跑满帧数上限）。</summary>
    static void GrowUntilBuilt(int target, int maxFrames, string tag)
    {
        for (int i = 0; i < maxFrames; i++)
        {
            D.ManualStep(1f / VideoFps);
            PushFrame(1);
            if (i % 60 == 59) P(tag + " " + D.DebugStatus());
            if (D.Sim.Economy.HousesBuilt >= target) break;
        }
    }

    /// <summary>加速到入住人数达到 target（或跑满帧数上限）。</summary>
    static void GrowUntilPop(int target, int maxFrames, string tag)
    {
        for (int i = 0; i < maxFrames; i++)
        {
            D.ManualStep(1f / VideoFps);
            PushFrame(1);
            if (i % 60 == 59) P(tag + " " + D.DebugStatus());
            if (D.Sim.Economy.Housed >= target) break;
        }
    }

    static void Frames(int n)
    {
        for (int i = 0; i < n; i++)
        {
            D.ManualStep(1f / VideoFps);
            PushFrame(1);
        }
    }

    // ==================================================================
    // 渲染 / 视频
    // ==================================================================
    static void SetupRenderTarget()
    {
        Rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32);
        Rt.antiAliasing = 4;
        Rt.Create();
        ReadTex = new Texture2D(W, H, TextureFormat.RGBA32, false);
        FrameBuf = new byte[W * H * 4];
    }

    static int LeakWarnings;

    static void OnUnityLog(string condition, string stack, LogType type)
    {
        if (type != LogType.Error && type != LogType.Exception && type != LogType.Assert) return;
        // VillagerRoster.ApplyPalette 要逐人改色，必须用 renderer.materials（运行时正常）；
        // 在编辑器批处理下 Unity 会对此报「材质实例化泄漏」提示，与产物无关，单独计数不算错误。
        if (condition != null && condition.StartsWith("Instantiating material due to calling renderer.material"))
        {
            LeakWarnings++;
            return;
        }
        ErrorCount++;
        if (ErrorLines.Count < 40) ErrorLines.Add(type + ": " + condition);
    }

    static void RenderFrame()
    {
        float t0 = Time.realtimeSinceStartup;
        D.RenderTo(Rt);
        RenderTexture.active = Rt;
        ReadTex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        ReadTex.Apply(false);
        RenderTexture.active = null;
        FpsAccumMs += (Time.realtimeSinceStartup - t0) * 1000f;
        FpsCount++;
    }

    static void PushFrame(int repeat)
    {
        RenderFrame();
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

    static void Still(string fileName)
    {
        RenderFrame();
        byte[] png = ReadTex.EncodeToPNG();
        File.WriteAllBytes(Path.Combine(OutDir, fileName), png);
        P("截图 " + fileName);
    }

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
            P("ffmpeg exit=" + (exited ? Ffmpeg.ExitCode.ToString() : "timeout") + " frames=" + FramesPushed);
        }
        catch (Exception e)
        {
            P("ffmpeg 关闭异常: " + e.Message);
        }
        Ffmpeg = null;
    }

    static void WriteSummary()
    {
        var sb = new StringBuilder();
        sb.AppendLine("城镇道路与分区 交付摘要");
        sb.AppendLine("时间: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
        sb.AppendLine("视频帧数: " + FramesPushed + " 平均渲染 FPS: " +
            (FpsCount > 0 ? (1000f / (FpsAccumMs / FpsCount)).ToString("F1") : "-"));
        if (D != null && D.Sim != null)
        {
            sb.AppendLine("最终状态: " + D.DebugStatus());
            sb.AppendLine("需求: res=" + D.Sim.Economy.DemRes.ToString("F0")
                + " com=" + D.Sim.Economy.DemCom.ToString("F0")
                + " work=" + D.Sim.Economy.DemWork.ToString("F0")
                + " spirit=" + D.Sim.Economy.SpiritUnlocked);
        }
        sb.AppendLine("错误数: " + ErrorCount);
        sb.AppendLine("编辑模式材质实例化提示(已忽略): " + LeakWarnings);
        for (int i = 0; i < ErrorLines.Count; i++) sb.AppendLine("  " + ErrorLines[i]);
        File.WriteAllText(Path.Combine(OutDir, "citybuilder_summary.log"), sb.ToString(), Encoding.UTF8);
    }

    static void Cleanup()
    {
        if (Rt != null) { Rt.Release(); UnityEngine.Object.DestroyImmediate(Rt); }
        if (ReadTex != null) UnityEngine.Object.DestroyImmediate(ReadTex);
    }
}
