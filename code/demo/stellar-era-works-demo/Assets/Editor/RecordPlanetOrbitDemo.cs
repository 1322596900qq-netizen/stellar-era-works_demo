using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Debug = UnityEngine.Debug;
using Process = System.Diagnostics.Process;

/// <summary>
/// 离线关键帧：宇宙 → 拉近地表 → 环视 → 拉远回宇宙，导出到 art/20261117。
/// </summary>
public static class RecordPlanetOrbitDemo
{
    const string ScenePath = "Assets/Scenes/PlanetOrbitCamera.unity";
    const int Width = 1280;
    const int Height = 720;
    const int Fps = 30;

    [MenuItem("StellarEra/Record Planet Orbit Demo Video")]
    public static void RunMenu() => Run(exitWhenDone: false);

    public static void RunBatch() => Run(exitWhenDone: true);

    static void Run(bool exitWhenDone)
    {
        try
        {
            if (AssetDatabase.LoadAssetAtPath<Object>(ScenePath) == null)
                SetupPlanetOrbitCamera.RunMenu();

            var scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var rig = Object.FindObjectOfType<PlanetCameraManager>();
            var cam = Camera.main;
            if (rig == null || cam == null)
                throw new System.Exception("PlanetCameraManager / Camera missing in " + ScenePath);

            // 录制时关掉 HUD
            var hud = Object.FindObjectOfType<PlanetOrbitPage>();
            if (hud != null) hud.enabled = false;
            var input = Object.FindObjectOfType<PlanetCameraInputController>();
            if (input != null) input.enabled = false;

            string repo = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            string artDir = Path.Combine(repo, "art", "20261117");
            string framesDir = Path.Combine(artDir, "_frames_orbit_cam");
            Directory.CreateDirectory(framesDir);
            foreach (var old in Directory.GetFiles(framesDir, "*.png"))
                File.Delete(old);

            // 运镜时间轴（秒）
            // 0-1 hold space; 1-5 zoom in; 5-9 orbit; 9-13 zoom out; 13-14 hold
            float[] keysT = { 0f, 1f, 5f, 9f, 13f, 14f };
            float[] valsT = { 1.0f, 1.0f, 0.08f, 0.08f, 1.0f, 1.0f };
            float lon0 = 20f;
            float lat0 = 14f;

            int totalFrames = Mathf.RoundToInt(keysT[keysT.Length - 1] * Fps);
            var rt = new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            var tex = new Texture2D(Width, Height, TextureFormat.RGB24, false);

            for (int i = 0; i < totalFrames; i++)
            {
                float time = i / (float)Fps;
                float t = EvalPolyline(keysT, valsT, time);
                float lon = lon0;
                float yaw = 0f;
                float pitchUser = 0f;

                // 5s~9s 环视：转经度 + 轻微 yaw
                if (time >= 5f && time <= 9f)
                {
                    float u = Mathf.InverseLerp(5f, 9f, time);
                    lon = lon0 + Mathf.Lerp(0f, 110f, Smooth01(u));
                    yaw = Mathf.Lerp(0f, 25f, Mathf.Sin(u * Mathf.PI));
                    pitchUser = Mathf.Lerp(0f, -8f, Mathf.Sin(u * Mathf.PI));
                }
                else if (time > 9f)
                {
                    lon = lon0 + 110f;
                }

                rig.SetPoseImmediate(t, lon, lat0, yaw, pitchUser);

                cam.targetTexture = rt;
                cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
                tex.Apply(false, false);
                cam.targetTexture = null;
                RenderTexture.active = null;

                string framePath = Path.Combine(framesDir, string.Format("frame_{0:D4}.png", i));
                File.WriteAllBytes(framePath, tex.EncodeToPNG());
            }

            Object.DestroyImmediate(tex);
            Object.DestroyImmediate(rt);

            string mp4 = Path.Combine(artDir, "planet_orbit_camera_zoom_rotate.mp4");
            string gif = Path.Combine(artDir, "planet_orbit_camera_zoom_rotate.gif");
            bool encoded = TryEncodeFfmpeg(framesDir, mp4, gif);

            // 抽 3 张关键帧封面
            CopyKeyframe(framesDir, 15, Path.Combine(artDir, "orbit_01_space.png"));
            CopyKeyframe(framesDir, Mathf.RoundToInt(5f * Fps), Path.Combine(artDir, "orbit_02_surface.png"));
            CopyKeyframe(framesDir, Mathf.RoundToInt(7f * Fps), Path.Combine(artDir, "orbit_03_rotate.png"));
            CopyKeyframe(framesDir, totalFrames - 5, Path.Combine(artDir, "orbit_04_space_again.png"));

            File.WriteAllText(Path.Combine(artDir, "README.md"),
                "# 20261117 · 星球相机 Demo 交付\n\n" +
                "- `planet_orbit_camera_zoom_rotate.mp4`：宇宙→拉近→环视→拉远\n" +
                "- `planet_orbit_camera_zoom_rotate.gif`：同内容预览（若 ffmpeg 可用）\n" +
                "- `orbit_01~04_*.png`：关键帧截图\n" +
                "- 操作：滚轮缩放（俯仰联动），右键/中键环视，Esc 回菜单\n" +
                "- 场景：`Assets/Scenes/PlanetOrbitCamera.unity`\n" +
                (encoded ? "- 视频编码：ffmpeg OK\n" : "- 视频编码：ffmpeg 失败，请用 `_frames_orbit_cam/frame_%04d.png` 自行合成\n"),
                System.Text.Encoding.UTF8);

            AssetDatabase.SaveAssets();
            Debug.Log("[PlanetOrbitRecord] wrote " + artDir + " encoded=" + encoded);
            if (exitWhenDone) EditorApplication.Exit(encoded ? 0 : 2);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetOrbitRecord] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
            throw;
        }
    }

    static void CopyKeyframe(string framesDir, int index, string dst)
    {
        string src = Path.Combine(framesDir, string.Format("frame_{0:D4}.png", index));
        if (File.Exists(src)) File.Copy(src, dst, true);
    }

    static float EvalPolyline(float[] xs, float[] ys, float x)
    {
        if (x <= xs[0]) return ys[0];
        for (int i = 1; i < xs.Length; i++)
        {
            if (x <= xs[i])
            {
                float u = Mathf.InverseLerp(xs[i - 1], xs[i], x);
                return Mathf.Lerp(ys[i - 1], ys[i], Smooth01(u));
            }
        }
        return ys[ys.Length - 1];
    }

    static float Smooth01(float u)
    {
        u = Mathf.Clamp01(u);
        return u * u * (3f - 2f * u);
    }

    static bool TryEncodeFfmpeg(string framesDir, string mp4, string gif)
    {
        string ffmpeg = FindFfmpeg();
        if (string.IsNullOrEmpty(ffmpeg))
        {
            Debug.LogWarning("[PlanetOrbitRecord] ffmpeg not found");
            return false;
        }

        string pattern = Path.Combine(framesDir, "frame_%04d.png");
        if (File.Exists(mp4)) File.Delete(mp4);
        if (File.Exists(gif)) File.Delete(gif);

        int codeMp4 = RunProcess(ffmpeg,
            string.Format("-y -framerate {0} -i \"{1}\" -c:v libx264 -pix_fmt yuv420p -crf 18 \"{2}\"",
                Fps, pattern, mp4));
        int codeGif = RunProcess(ffmpeg,
            string.Format("-y -framerate {0} -i \"{1}\" -vf \"fps=15,scale=640:-1:flags=lanczos\" -loop 0 \"{2}\"",
                Fps, pattern, gif));
        Debug.Log("[PlanetOrbitRecord] ffmpeg mp4=" + codeMp4 + " gif=" + codeGif);
        return codeMp4 == 0 && File.Exists(mp4);
    }

    static string FindFfmpeg()
    {
        string[] candidates =
        {
            "ffmpeg",
            @"D:\Program\ffmpeg\bin\ffmpeg.exe",
            @"C:\ffmpeg\bin\ffmpeg.exe",
            @"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
            @"D:\ffmpeg\bin\ffmpeg.exe",
        };
        foreach (var c in candidates)
        {
            try
            {
                var p = new Process();
                p.StartInfo.FileName = c;
                p.StartInfo.Arguments = "-version";
                p.StartInfo.UseShellExecute = false;
                p.StartInfo.RedirectStandardOutput = true;
                p.StartInfo.RedirectStandardError = true;
                p.StartInfo.CreateNoWindow = true;
                p.Start();
                p.WaitForExit(5000);
                if (p.ExitCode == 0 || p.ExitCode == 1) return c;
            }
            catch { /* try next */ }
        }
        return null;
    }

    static int RunProcess(string file, string args)
    {
        var p = new Process();
        p.StartInfo.FileName = file;
        p.StartInfo.Arguments = args;
        p.StartInfo.UseShellExecute = false;
        p.StartInfo.RedirectStandardOutput = true;
        p.StartInfo.RedirectStandardError = true;
        p.StartInfo.CreateNoWindow = true;
        p.Start();
        p.WaitForExit();
        string err = p.StandardError.ReadToEnd();
        if (p.ExitCode != 0) Debug.LogWarning("[ffmpeg] " + err);
        return p.ExitCode;
    }
}
