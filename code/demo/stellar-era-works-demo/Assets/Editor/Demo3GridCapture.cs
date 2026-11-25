using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Demo3 网格出图/录帧：默认地表、高纬 78°、北极点 90°、上空间、下空间、立体细节。
/// 批处理出图：Tuanjie.exe -batchmode -quit -executeMethod Demo3GridCapture.Run -gridShot &lt;输出目录&gt;
/// 批处理录帧：Tuanjie.exe -batchmode -quit -executeMethod Demo3GridCapture.RunVideo -gridVideo &lt;帧目录&gt;
/// </summary>
public static class Demo3GridCapture
{
    const string ScenePath = "Assets/Scenes/Demo3PlanetGrid.unity";

    public static void Run()
    {
        string outDir = Arg("-gridShot") ?? "D:/gitcode/stellar-era-works/art/20261125";
        try
        {
            Directory.CreateDirectory(outDir);
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);

            var ctrl = UnityEngine.Object.FindObjectOfType<PlanetGridDemoController>();
            if (ctrl == null) throw new InvalidOperationException("场景里没有 PlanetGridDemoController");
            ctrl.Build();

            var cam = Camera.main;
            if (cam == null) throw new InvalidOperationException("没有 MainCamera");
            ConfigureCamera(cam);

            float R = ctrl.config.planetRadius;
            var dir = DysonGridLayout.LatLonToDir(22f, 10f);

            Debug.Log(string.Format("[GridShot] R={0} 赤道={1} 格宽={2:F2}m Chunk={3} 带={4} Chunk总={5} 格总={6} 顶点={7}",
                R, ctrl.config.equatorLongitudeCount, ctrl.config.equatorCellWidth, ctrl.config.chunkSize,
                ctrl.Layout.Bands.Length, ctrl.Layout.TotalChunks, ctrl.Layout.TotalCells, ctrl.SurfaceVertexCount));

            // 1) 默认地表（整星）
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
            if (ctrl.LocalDetailOn) ctrl.ToggleLocalDetail();
            PoseGlobe(cam, dir, R * 3.6f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-默认.png"), 1600, 1000);

            // 2) 高纬 78° 近景：验证 4m 小格不拉扁、错位线不闪
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
            var highLatDir = DysonGridLayout.LatLonToDir(77.25f, 10f);
            PoseClose(cam, highLatDir, R + 55f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-高纬78.png"), 1600, 1000);

            // 3) 北极点 90° 正俯视：最内 8 三角 + 外圈 4m 环
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
            PosePole(cam, R + 50f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-北极点90.png"), 1600, 1000);

            // 4) 上空间（实体地表已隐藏，只剩壳层与标尺）
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.Upper);
            PoseGlobe(cam, dir, R * 3.6f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-上空间.png"), 1600, 1000);

            // 5) 下空间（实体地表已隐藏，地下分层与基岩内壳）
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.Lower);
            PoseGlobe(cam, dir, R * 3.6f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-下空间.png"), 1600, 1000);

            // 6) 立体细节：8×8 格、4m 立体块、1m 挖层刻度
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
            if (!ctrl.LocalDetailOn) ctrl.ToggleLocalDetail();
            PoseLocalDetail(cam, R, 0.72f, 92f);
            Shoot(cam, Path.Combine(outDir, "demo3-网格-立体细节.png"), 1600, 1000);

            ctrl.ToggleLocalDetail();
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
            Debug.Log("[GridShot] done -> " + outDir);
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[GridShot] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>录 18 秒审核视频帧：默认环绕 6s → 上空间 3s → 下空间 3s → 立体细节 6s。</summary>
    public static void RunVideo()
    {
        string outDir = Arg("-gridVideo") ?? "D:/gitcode/stellar-era-works/art/20261125/video_frames";
        const int fps = 12;
        const int width = 960;
        const int height = 600;
        int totalFrames = fps * 18;

        try
        {
            Directory.CreateDirectory(outDir);
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);

            var ctrl = UnityEngine.Object.FindObjectOfType<PlanetGridDemoController>();
            if (ctrl == null) throw new InvalidOperationException("场景里没有 PlanetGridDemoController");
            ctrl.Build();

            var cam = Camera.main;
            if (cam == null) throw new InvalidOperationException("没有 MainCamera");
            ConfigureCamera(cam);

            float R = ctrl.config.planetRadius;
            var rt = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32);
            var tex = new Texture2D(width, height, TextureFormat.RGB24, false);

            for (int i = 0; i < totalFrames; i++)
            {
                int seg;
                float t;
                if (i < 72) { seg = 0; t = i / 72f; }
                else if (i < 108) { seg = 1; t = (i - 72) / 36f; }
                else if (i < 144) { seg = 2; t = (i - 108) / 36f; }
                else { seg = 3; t = (i - 144) / (float)(totalFrames - 144); }

                if (i == 0)
                {
                    ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
                    if (ctrl.LocalDetailOn) ctrl.ToggleLocalDetail();
                }
                else if (i == 72) ctrl.SetMode(PlanetGridDemoController.SpaceMode.Upper);
                else if (i == 108) ctrl.SetMode(PlanetGridDemoController.SpaceMode.Lower);
                else if (i == 144)
                {
                    ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);
                    if (!ctrl.LocalDetailOn) ctrl.ToggleLocalDetail();
                }

                if (seg < 3)
                {
                    float lon = 10f + t * 340f;
                    var dir = DysonGridLayout.LatLonToDir(22f, lon);
                    PoseGlobe(cam, dir, R * (seg == 0 ? 3.6f : 3.2f));
                }
                else
                {
                    PoseLocalDetail(cam, R, 0.45f + t * 4.8f, 92f);
                }

                RenderJpg(cam, rt, tex, Path.Combine(outDir, string.Format("frame_{0:0000}.jpg", i)));
            }

            cam.targetTexture = null;
            UnityEngine.Object.DestroyImmediate(tex);
            UnityEngine.Object.DestroyImmediate(rt);
            ctrl.ToggleLocalDetail();
            ctrl.SetMode(PlanetGridDemoController.SpaceMode.None);

            Debug.Log("[GridVideo] " + totalFrames + " frames -> " + outDir);
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[GridVideo] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    static void ConfigureCamera(Camera cam)
    {
        cam.fieldOfView = 35f;
        cam.nearClipPlane = 0.5f;
        cam.farClipPlane = 60000f;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.004f, 0.010f, 0.020f, 1f);
    }

    static void PoseGlobe(Camera cam, Vector3 dir, float dist)
    {
        cam.transform.position = dir * dist;
        cam.transform.rotation = Quaternion.LookRotation(-dir, Vector3.up);
    }

    static void PoseClose(Camera cam, Vector3 dir, float radius)
    {
        Vector3 tangent = Vector3.Cross(Vector3.up, dir);
        if (tangent.sqrMagnitude < 1e-4f) tangent = Vector3.Cross(Vector3.right, dir);
        tangent.Normalize();
        cam.transform.position = dir * radius;
        cam.transform.rotation = Quaternion.LookRotation(-dir, tangent);
    }

    static void PosePole(Camera cam, float radius)
    {
        Vector3 dir = Vector3.up;
        cam.transform.position = dir * radius;
        cam.transform.rotation = Quaternion.LookRotation(-dir, Vector3.forward);
    }

    static void PoseLocalDetail(Camera cam, float R, float yaw, float distance)
    {
        Vector3 center = Vector3.right * R;
        Vector3 radial = Vector3.right;
        Vector3 up = Vector3.up;
        Vector3 east = Vector3.forward;
        Vector3 offset = (radial * 0.55f + up * Mathf.Cos(yaw) * 0.62f + east * Mathf.Sin(yaw) * 0.62f).normalized;
        cam.transform.position = center + offset * distance;
        cam.transform.rotation = Quaternion.LookRotation(center - cam.transform.position, up);
    }

    static void Shoot(Camera cam, string path, int w, int h)
    {
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        cam.targetTexture = null;
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        UnityEngine.Object.DestroyImmediate(rt);
        Debug.Log("[GridShot] wrote " + path);
    }

    static void RenderJpg(Camera cam, RenderTexture rt, Texture2D tex, string path)
    {
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        cam.targetTexture = null;
        File.WriteAllBytes(path, tex.EncodeToJPG(86));
    }

    static string Arg(string key)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length - 1; i++)
            if (args[i] == key) return args[i + 1];
        return null;
    }
}
