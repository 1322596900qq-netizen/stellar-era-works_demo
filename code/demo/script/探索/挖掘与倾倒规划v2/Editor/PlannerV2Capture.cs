// 挖掘与倾倒规划 v2。禁止 -nographics。
// Tuanjie.exe -batchmode -quit -projectPath <proj> -executeMethod PlannerV2Capture.Run
using System;
using System.Diagnostics;
using System.IO;
using ExcavationPlannerV2;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class PlannerV2Capture
{
    const int W = 1280, H = 720;
    static string OutDir = "D:/gitcode/stellar-era-works/art/探索/挖掘与倾倒规划v2";
    static string LogPath;

    static void P(string m)
    {
        try { File.AppendAllText(LogPath, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n"); } catch { }
        UnityEngine.Debug.Log(m);
    }

    public static void Diagnose()
    {
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_diag.txt");
        File.WriteAllText(LogPath, "diag\n");
        var sim = new PlannerSim();
        sim.ApplyPresetPit();
        sim.Speed = 20f;
        sim.ForceRun();
        for (int i = 0; i < 1200; i++)
        {
            sim.Step(1f / 15f);
            if (i % 40 == 0 || !sim.Running)
            {
                var e = sim.Excavator;
                int vn = ExcavationV82.Core.ExcavationConstants.Vn;
                int node = Mathf.Clamp(Mathf.RoundToInt(ExcavationV82.Core.ExcavationConstants.WorldToGridF(e.Pos.x)), 1, 39);
                int nodeZ = Mathf.Clamp(Mathf.RoundToInt(ExcavationV82.Core.ExcavationConstants.WorldToGridF(e.Pos.z)), 1, 39);
                int nid = ExcavationV82.Core.ExcavationConstants.VIdx(node, nodeZ);
                var path = e.DumpStand >= 0 ? sim.Paths.FindPath(nid, e.DumpStand) : null;
                sim.GetTotals(out int mc, out int dc, out float mv, out float dv);
                P("t=" + i + " run=" + sim.Running + " ex=" + e.State + " lock=" + e.HasDump
                    + " pos=" + e.Pos.x.ToString("0.0") + "," + e.Pos.y.ToString("0.0") + "," + e.Pos.z.ToString("0.0")
                    + " node=" + node + "," + nodeZ + " pass=" + sim.Terrain.NavPassable[nid]
                    + " cell=" + e.DumpIx + "," + e.DumpIz + " stand=" + e.DumpStand
                    + " standPass=" + (e.DumpStand >= 0 ? sim.Terrain.NavPassable[e.DumpStand].ToString() : "-")
                    + " path=" + (path == null ? "null" : path.Nodes.Count.ToString())
                    + " dug=" + sim.DugVol.ToString("0.0") + " held=" + sim.HeldVolume().ToString("0.0")
                    + " mine=" + mc);
                foreach (var t in sim.Trucks)
                    P("  " + t.Name + " " + t.State + " load=" + t.Load.ToString("0.0")
                        + " pos=" + t.Pos.x.ToString("0") + "," + t.Pos.z.ToString("0")
                        + " goal=" + t.Goal + " stand=" + t.DumpStand);
                if (!sim.Running) break;
            }
        }
        int gn = ExcavationV82.Core.ExcavationConstants.GridN;
        for (int z = 1; z < gn; z++)
        for (int x = 1; x < gn; x++)
        {
            int id = ExcavationV82.Core.ExcavationConstants.VIdx(x, z);
            if (sim.MineMask[id] == 0) continue;
            P("cell " + x + "," + z + " h=" + sim.Terrain.Heights[id].ToString("0.00")
                + " tgt=" + sim.MineTargetH[id].ToString("0.00")
                + " pass=" + sim.Terrain.NavPassable[id]);
        }
        P("diag done");
    }

    public static void Run()
    {
        var args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-plannerOut");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        LogPath = Path.Combine(OutDir, "_capture_log.txt");
        File.WriteAllText(LogPath, "planner v2 capture\n");
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        var sim = new PlannerSim();
        var go = new GameObject("Planner");
        var dir = go.AddComponent<PlannerDirector>();
        dir.Build(sim);

        var rt = new RenderTexture(W, H, 24);
        dir.Cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        string interact = Path.Combine(OutDir, "Planner_Interact.mp4");
        string sea = Path.Combine(OutDir, "Planner_SeaFill_20x.mp4");
        string pit = Path.Combine(OutDir, "Planner_Pit30_20x.mp4");
        CaptureInteract(dir, rt, tex, interact);
        CaptureRun(dir, rt, tex, sea, pit: false);
        CaptureRun(dir, rt, tex, pit, pit: true);
        P("done");
    }

    static void CaptureInteract(PlannerDirector dir, RenderTexture rt, Texture2D tex, string mp4)
    {
        var frameDir = Path.Combine(OutDir, "_frames_interact");
        if (Directory.Exists(frameDir)) Directory.Delete(frameDir, true);
        Directory.CreateDirectory(frameDir);
        var sim = dir.Sim;
        sim.ResetWorld();
        sim.XRay = false;
        sim.ShowSlope = true;
        sim.Tool = PlanTool.Mine;
        sim.MineMode = MineSub.Flat;
        int frame = 0;
        void Shot()
        {
            dir.Sync();
            dir.Cam.Render();
            RenderTexture.active = rt;
            tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
            tex.Apply(false);
            File.WriteAllBytes(Path.Combine(frameDir, "f_" + frame.ToString("0000") + ".png"), tex.EncodeToPNG());
            frame++;
        }
        for (int i = 0; i < 12; i++) Shot();
        // 只画挖掘区：禁止开工
        sim.Commit(18, 17, 11, 22);
        sim.TryStart();
        P("gate only-mine running=" + sim.Running + " msg=" + sim.GateMessage);
        for (int i = 0; i < 20; i++) Shot();
        // 手绘感：预览矩形从起点长到填海区
        sim.Tool = PlanTool.Dump;
        sim.DumpMode = DumpSub.Level;
        sim.XRay = true;
        int ax = 27, az = 16, bx = 33, bz = 24;
        for (int s = 1; s <= 10; s++)
        {
            int x = ax + (bx - ax) * s / 10;
            int z = az + (bz - az) * s / 10;
            dir.PreviewActive = true;
            dir.Preview = sim.ComputeStroke(ax, az, x, z, PlanTool.Dump, MineSub.Flat, DumpSub.Level);
            Shot();
        }
        dir.PreviewActive = false;
        sim.Commit(ax, az, bx, bz);
        sim.Tool = PlanTool.Orbit;
        P("sea plan committed");
        for (int i = 0; i < 8; i++) Shot();
        // 向下 30° 预览，强制透视
        sim.Tool = PlanTool.Mine;
        sim.MineMode = MineSub.Down30;
        sim.XRay = true;
        ax = 21; az = 29; bx = 18; bz = 33;
        for (int s = 1; s <= 12; s++)
        {
            int x = ax + (bx - ax) * s / 12;
            int z = az + (bz - az) * s / 12;
            dir.PreviewActive = true;
            dir.Preview = sim.ComputeStroke(ax, az, x, z, PlanTool.Mine, MineSub.Down30, DumpSub.Level);
            dir.OrbitYaw += 0.01f;
            dir.ApplyCamera();
            Shot();
        }
        sim.Commit(ax, az, bx, bz);
        for (int i = 0; i < 10; i++) { dir.OrbitYaw += 0.02f; dir.ApplyCamera(); Shot(); }
        // 红框删除这段地下规划
        sim.Tool = PlanTool.Erase;
        for (int s = 1; s <= 8; s++)
        {
            int x = ax + (bx - ax) * s / 8;
            int z = az + (bz - az) * s / 8;
            dir.PreviewActive = true;
            dir.Preview = sim.ComputeStroke(ax, az, x, z, PlanTool.Erase, MineSub.Flat, DumpSub.Level);
            Shot();
        }
        dir.PreviewActive = false;
        sim.Commit(ax, az, bx, bz);
        P("erased down30");
        for (int i = 0; i < 12; i++) Shot();
        Encode(frameDir, mp4, 15);
        try { Directory.Delete(frameDir, true); } catch { }
    }

    static void CaptureRun(PlannerDirector dir, RenderTexture rt, Texture2D tex, string mp4, bool pit)
    {
        var sim = dir.Sim;
        if (pit) sim.ApplyPresetPit();
        else sim.ApplyPresetSea();
        sim.XRay = true;
        sim.ShowSlope = true;
        sim.Speed = 20f;
        sim.ForceRun();
        sim.GetTotals(out int mc, out int dc, out float mv, out float dv);
        P((pit ? "pit" : "sea") + " start mine=" + mc + " dump=" + dc + " mineVol=" + mv.ToString("0.0") + " dumpVol=" + dv.ToString("0.0") + " run=" + sim.Running);
        var frameDir = Path.Combine(OutDir, pit ? "_frames_pit" : "_frames_sea");
        if (Directory.Exists(frameDir)) Directory.Delete(frameDir, true);
        Directory.CreateDirectory(frameDir);
        int frame = 0;
        int max = pit ? 2400 : 3600;
        float maxPitch = 0f;
        for (int i = 0; i < max && sim.Running; i++)
        {
            sim.Step(1f / 15f);
            if ((i % 2) == 0)
            {
                dir.Sync();
                dir.Cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
                tex.Apply(false);
                File.WriteAllBytes(Path.Combine(frameDir, "f_" + frame.ToString("0000") + ".png"), tex.EncodeToPNG());
                frame++;
            }
        }
        dir.Sync();
        sim.GetTotals(out mc, out dc, out mv, out dv);
        float held = sim.HeldVolume();
        float err = sim.DugVol - sim.DumpedVol - held;
        float bump = 0f;
        for (int id = 0; id < sim.DumpMask.Length; id++)
        {
            if (sim.DumpMask[id] != 1) continue;
            float over = sim.Terrain.Heights[id] - sim.DumpTargetH[id];
            if (over > bump) bump = over;
        }
        P((pit ? "pit" : "sea")
            + " levelBump=" + bump.ToString("0.000")
            + " end running=" + sim.Running
            + " frames=" + frame
            + " dug=" + sim.DugVol.ToString("0.000")
            + " dumped=" + sim.DumpedVol.ToString("0.000")
            + " held=" + held.ToString("0.000")
            + " err=" + err.ToString("0.000")
            + " mineLeft=" + mc
            + " mineVol=" + mv.ToString("0.0")
            + " replan=" + sim.ReplanCount
            + " gate=" + sim.GateMessage);
        foreach (var t in sim.Trucks)
            P("  " + t.Name + " trips=" + t.Trips + " load=" + t.Load.ToString("0.00") + " state=" + t.State);
        Encode(frameDir, mp4, 15);
        try { Directory.Delete(frameDir, true); } catch { }
        File.WriteAllText(Path.Combine(OutDir, (pit ? "pit" : "sea") + "_result.txt"),
            "dug=" + sim.DugVol.ToString("0.000") + " dumped=" + sim.DumpedVol.ToString("0.000")
            + " held=" + held.ToString("0.000") + " err=" + err.ToString("0.000")
            + " mineLeft=" + mc + " running=" + sim.Running + "\n");
    }

    static void Encode(string frameDir, string mp4, int fps)
    {
        try
        {
            var p = new Process();
            p.StartInfo = new ProcessStartInfo
            {
                FileName = "ffmpeg",
                Arguments = "-y -framerate " + fps + " -i \"" + Path.Combine(frameDir, "f_%04d.png") + "\" -c:v libx264 -pix_fmt yuv420p \"" + mp4 + "\"",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            p.Start();
            if (!p.WaitForExit(300000)) { try { p.Kill(); } catch { } P("ffmpeg timeout"); return; }
            P("ffmpeg " + Path.GetFileName(mp4) + " exit=" + p.ExitCode + " size=" + (File.Exists(mp4) ? new FileInfo(mp4).Length : 0));
        }
        catch (Exception e) { P("ffmpeg fail " + e.Message); }
    }
}
