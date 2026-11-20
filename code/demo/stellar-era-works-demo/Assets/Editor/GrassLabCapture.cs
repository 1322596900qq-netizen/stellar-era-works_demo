using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v2.5 草地实验室出图：四层 LOD 效果图 + 挖掘坑/土堆效果图 + 10s 往返视频帧。
/// 批处理：-batchmode -quit -executeMethod GrassLabCapture.CaptureAll
/// 输出：stellar-era-works/art/探索/数字孪生v2.5/4km/
/// </summary>
public static class GrassLabCapture
{
    const string ScenePath = "Assets/Scenes/GrassLab.unity";
    const int Width = 1920;
    const int Height = 1080;

    static Camera _cam;
    static RenderTexture _rt;
    static string _outDir;
    static GrassField _grass;

    public static void CaptureAll()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            _cam = Camera.main;
            _grass = UnityEngine.Object.FindObjectOfType<GrassField>();
            if (_cam == null) throw new Exception("Main Camera not found in " + ScenePath);
            if (_grass == null) throw new Exception("GrassField not found in " + ScenePath);

            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            _outDir = Path.Combine(repoRoot, "art", "探索", "数字孪生v2.5", "4km");
            Directory.CreateDirectory(_outDir);

            _rt = new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32);
            _rt.antiAliasing = 1;
            _rt.Create();
            _cam.targetTexture = _rt;
            _cam.fieldOfView = 60f;
            _cam.nearClipPlane = 0.05f;
            _cam.farClipPlane = 6000f;

            // ---- 四层 LOD 效果图（镜头朝 -Z，避开远处的挖掘坑） ----
            Shoot("lod0_planet", new Vector3(0f, 1500f, 400f), new Vector3(0f, 0f, -200f), 50f);
            Shoot("lod1_continent", new Vector3(0f, 150f, -60f), new Vector3(0f, 0f, -220f), 50f);
            Shoot("lod2_city", new Vector3(0f, 30f, -14f), new Vector3(0f, 0f, -60f), 55f);
            Shoot("lod3_building", new Vector3(0f, 1.70f, -8f), new Vector3(0f, 0.55f, 6f), 60f);

            // 追加两张判定衔接用的近景
            Shoot("grass_close", new Vector3(0f, 0.85f, -3.2f), new Vector3(0f, 0.30f, 4f), 42f);
            Shoot("grass_eye", new Vector3(0f, 1.70f, -8f), new Vector3(0f, 0.55f, 6f), 60f);

            // ---- 挖掘坑 + 土堆 ----
            Shoot("dig_overview", new Vector3(3430f, 32f, 3430f), new Vector3(3500f, -5f, 3500f), 55f);
            Shoot("dig_rim", new Vector3(3456f, 2.2f, 3456f), new Vector3(3500f, -3f, 3500f), 58f);
            Shoot("dig_inside", new Vector3(3486f, -5f, 3486f), new Vector3(3516f, -10f, 3516f), 60f);
            Shoot("dig_mound", new Vector3(3478f, 3.4f, 3436f), new Vector3(3500f, 2.6f, 3458f), 55f);

            _cam.targetTexture = null;
            _rt.Release();
            UnityEngine.Object.DestroyImmediate(_rt);
            AssetDatabase.Refresh();
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            UnityEngine.Debug.LogError("[GrassLabCapture] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>
    /// 10 秒往返推进镜头：星球级（约 1400m，无草）→ 建筑级（1.15m，满密度）→ 回到星球级。
    /// LOD 由 GrassField 按相机高度自动切换，这里不再手工改密度。
    /// 帧序列写盘，由 PowerShell 调 ffmpeg 合成 mp4。
    /// </summary>
    public static void CaptureZoomVideo()
    {
        const int frames = 300;          // 30fps × 10s
        const float hHigh = 1400f;
        const float hLow = 1.15f;

        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            _cam = Camera.main;
            _grass = UnityEngine.Object.FindObjectOfType<GrassField>();
            if (_cam == null || _grass == null) throw new Exception("camera/grass not found");

            string frameDir = @"D:\gitcode\grass_zoom_frames";
            if (Directory.Exists(frameDir)) Directory.Delete(frameDir, true);
            Directory.CreateDirectory(frameDir);

            _rt = new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32);
            _rt.antiAliasing = 1;
            _rt.Create();
            _cam.targetTexture = _rt;
            _cam.fieldOfView = 60f;
            _cam.nearClipPlane = 0.05f;
            _cam.farClipPlane = 6000f;
            _grass.heightMin = 0.18f;
            _grass.heightMax = 0.34f;
            _grass.widthRatio = 0.060f;

            var tex = new Texture2D(Width, Height, TextureFormat.RGB24, false, false);
            for (int i = 0; i < frames; i++)
            {
                float t = frames > 1 ? i / (float)(frames - 1) : 0f;
                // u: 高空(1) → 贴地(0) → 高空(1)
                float u = t < 0.5f ? 1f - t * 2f : 2f * t - 1f;
                float s = u * u * (3f - 2f * u);

                // 高度用对数插值，视觉上才是匀速“推进”
                float h = Mathf.Exp(Mathf.Lerp(Mathf.Log(hLow), Mathf.Log(hHigh), s));
                float pitch = Mathf.Lerp(6f, 72f, Mathf.SmoothStep(0f, 1f, s));

                _cam.transform.position = new Vector3(0f, h, -8f);
                _cam.transform.rotation = Quaternion.Euler(pitch, 0f, 0f);
                _cam.Render();

                RenderTexture.active = _rt;
                tex.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
                tex.Apply();
                RenderTexture.active = null;
                File.WriteAllBytes(Path.Combine(frameDir, "f_" + i.ToString("0000") + ".png"), tex.EncodeToPNG());
            }

            UnityEngine.Object.DestroyImmediate(tex);
            _cam.targetTexture = null;
            _rt.Release();
            UnityEngine.Object.DestroyImmediate(_rt);
            UnityEngine.Debug.Log("[GrassLabCapture] video frames saved to " + frameDir);
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            UnityEngine.Debug.LogError("[GrassLabCapture] VIDEO EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void Shoot(string name, Vector3 pos, Vector3 lookAt, float fov)
    {
        _cam.transform.position = pos;
        _cam.transform.rotation = Quaternion.LookRotation((lookAt - pos).normalized, Vector3.up);
        _cam.fieldOfView = fov;
        _cam.Render();

        RenderTexture.active = _rt;
        var tex = new Texture2D(Width, Height, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
        tex.Apply();
        string file = Path.Combine(_outDir, name + ".png");
        File.WriteAllBytes(file, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        UnityEngine.Debug.Log($"[GrassLabCapture] saved {file} lod={_grass.CurrentLodName} h={_grass.CameraHeight:F1} tris={_grass.TotalTriangles}");
    }
}
