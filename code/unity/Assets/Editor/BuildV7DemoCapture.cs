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

    // 快速预览：只推进时间轴、只渲染 7 张静帧，用于调色/贴图迭代
    static bool Quick;

    static void RunInner()
    {
        Quick = Array.IndexOf(Environment.GetCommandLineArgs(), "-buildv7Quick") >= 0;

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
        P("scene built quick=" + Quick);

        if (dir.Cam == null) { P("FAIL no camera"); return; }

        // 2. 逐帧渲染
        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        dir.Cam.targetTexture = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);

        int total = Mathf.RoundToInt(Duration * Fps);
        float dt = 1f / Fps;
        // shot: 0 = 导演机位, 1 = 前墙横木特写, 2 = 屋面瓦片特写
        var stills = new (float t, string name, int shot)[]
        {
            (1.6f, "01_blueprint_hologram.png", 0),
            (10.2f, "02_building_stage3.png", 0),
            (18.5f, "03_building_complete.png", 0),
            (20.8f, "04_door_open_villager.png", 0),
            (24.0f, "05_villager_inside.png", 0),
            (18.54f, "06_closeup_front_wood_beam.png", 1),
            (18.57f, "07_closeup_roof_shingles.png", 2)
        };
        var sw = Stopwatch.StartNew();
        for (int f = 0; f < total; f++)
        {
            dir.Step(dt);

            bool wroteFrame = false;
            if (!Quick)
            {
                dir.Cam.Render();
                File.WriteAllBytes(Path.Combine(FrameDir, "f_" + f.ToString("D4") + ".png"), Capture(rt, tex));
                wroteFrame = true;
            }

            foreach (var st in stills)
            {
                if (f != Mathf.RoundToInt(st.t * Fps)) continue;
                if (st.shot == 0)
                {
                    if (!wroteFrame) dir.Cam.Render();
                    File.WriteAllBytes(Path.Combine(OutDir, st.name), Capture(rt, tex));
                }
                else
                {
                    dir.SetDetailShotMode(true);
                    ApplyCloseup(dir.Cam, st.shot);
                    dir.Cam.Render();
                    File.WriteAllBytes(Path.Combine(OutDir, st.name), Capture(rt, tex));
                    dir.SetDetailShotMode(false);
                }
            }
            if ((f & 63) == 0) P("frame " + f + "/" + total + " t=" + (f * dt).ToString("F1") + "s");
        }
        dir.Cam.targetTexture = null;
        RenderTexture.active = null;
        P("frames done in " + sw.Elapsed.TotalSeconds.ToString("F1") + "s");

        P("stills done");

        rt.Release();
        UnityEngine.Object.DestroyImmediate(tex);

        if (Quick)
        {
            P("quick mode: skip ffmpeg");
            return;
        }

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

    static byte[] Capture(RenderTexture rt, Texture2D tex)
    {
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        return tex.EncodeToPNG();
    }

    static void ApplyCloseup(Camera cam, int shot)
    {
        if (shot == 1)
        {
            // 前墙近景：横木、门框、木板纹理与色温
            cam.fieldOfView = 34f;
            cam.transform.position = new Vector3(-2.05f, 2.10f, 8.15f);
            cam.transform.LookAt(new Vector3(0.05f, 2.42f, 3.10f));
        }
        else
        {
            // 屋面近景斜拍：瓦片层叠、法线细节、压风木杆贴合
            cam.fieldOfView = 33f;
            cam.transform.position = new Vector3(4.60f, 5.90f, 6.20f);
            cam.transform.LookAt(new Vector3(0.35f, 4.35f, 0.70f));
        }
    }

}
