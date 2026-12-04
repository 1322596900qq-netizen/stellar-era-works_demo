using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Demo7 出图/录制：逐城市真实渲染 isometric-city 复刻场景，输出
///   1) 定帧：全城俯视图 + 近处街景（PNG）
///   2) 视频序列：全城俯视推进 + 近景推进（JPG 序列，供 ffmpeg 编码）
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod IsometricCityCapture.RunBatch</c>
/// 输出目录：art/探索/isometric-city复刻/&lt;city&gt;/ 与 .../frames/&lt;city&gt;_overview|street/。
/// </summary>
public static class IsometricCityCapture
{
    const string ScenePath = "Assets/Scenes/Demo7IsometricCity.unity";
    const int Width = 1600;
    const int Height = 900;
    const int FramesPerVideo = 96;

    /// <summary>批处理入口。</summary>
    public static void RunBatch()
    {
        try
        {
            CaptureAll();
            Debug.Log("[IsometricCityCapture] 完成。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[IsometricCityCapture] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    static void CaptureAll()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        var rig = UnityEngine.Object.FindObjectOfType<IsometricCityCamera>();
        if (rig == null) throw new Exception("Demo7 场景里找不到 IsometricCityCamera");
        var cam = rig.GetComponent<Camera>();
        if (cam == null) throw new Exception("Demo7 场景里找不到 Camera");
        var builder = rig.builder != null ? rig.builder : UnityEngine.Object.FindObjectOfType<IsometricCityBuilder>();
        if (builder == null) throw new Exception("Demo7 场景里找不到 IsometricCityBuilder");

        // 批处理不要 UI 与自动构建
        foreach (var ui in UnityEngine.Object.FindObjectsOfType<IsometricCityUI>()) ui.enabled = false;
        builder.autoBuildOnStart = false;
        rig.showHud = false;
        rig.enabled = false;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        string outRoot = Path.Combine(repoRoot, "art", "探索", "isometric-city复刻");
        Directory.CreateDirectory(outRoot);

        var rt = new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        cam.targetTexture = rt;
        cam.aspect = (float)Width / Height;

        var cities = IsometricCityCatalog.Load();
        foreach (var city in cities)
        {
            Debug.Log("[IsometricCityCapture] 构建 " + city.id);
            builder.BuildImmediate(city.id);
            var data = builder.Data;
            if (data == null) { Debug.LogError("构建失败：" + city.id); continue; }
            rig.ApplyCityData(data);

            string cityDir = Path.Combine(outRoot, city.id);
            Directory.CreateDirectory(cityDir);
            float w = data.widthM > 0f ? data.widthM : city.widthM;

            // 1) 全城俯视定帧
            rig.SetWidth(w);
            RenderPng(cam, rt, Path.Combine(cityDir, $"overview_{Mathf.RoundToInt(w)}m.png"));

            // 2) 近处街景定帧
            float streetW = Mathf.Max(240f, w * 0.16f);
            rig.SetWidth(streetW);
            RenderPng(cam, rt, Path.Combine(cityDir, $"street_{Mathf.RoundToInt(streetW)}m.png"));

            // 3) 全城俯视推进：从 55% 视野拉到全城
            string ovDir = Path.Combine(outRoot, "frames", city.id + "_overview");
            Directory.CreateDirectory(ovDir);
            for (int i = 0; i < FramesPerVideo; i++)
            {
                float t = Mathf.SmoothStep(0f, 1f, i / (float)(FramesPerVideo - 1));
                rig.SetWidth(Mathf.Lerp(w * 0.55f, w, t));
                RenderJpg(cam, rt, Path.Combine(ovDir, $"frame_{i:0000}.jpg"));
            }

            // 4) 近景推进：从 30% 视野推进到街区级
            string stDir = Path.Combine(outRoot, "frames", city.id + "_street");
            Directory.CreateDirectory(stDir);
            float nearW = Mathf.Max(200f, w * 0.13f);
            for (int i = 0; i < FramesPerVideo; i++)
            {
                float t = Mathf.SmoothStep(0f, 1f, i / (float)(FramesPerVideo - 1));
                rig.SetWidth(Mathf.Lerp(w * 0.30f, nearW, t));
                RenderJpg(cam, rt, Path.Combine(stDir, $"frame_{i:0000}.jpg"));
            }
            Debug.Log("[IsometricCityCapture] " + city.id + " 完成");
        }

        cam.targetTexture = null;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
    }

    static void RenderPng(Camera cam, RenderTexture rt, string path)
    {
        RenderToTexture(cam, rt, path, false);
        Debug.Log("[IsometricCityCapture] " + path);
    }

    static void RenderJpg(Camera cam, RenderTexture rt, string path)
    {
        RenderToTexture(cam, rt, path, true);
    }

    static void RenderToTexture(Camera cam, RenderTexture rt, string path, bool jpg)
    {
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        File.WriteAllBytes(path, jpg ? tex.EncodeToJPG(88) : tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
    }
}
