#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 平原树木画廊截图（Unity / 团结真机 RenderTexture）。
/// 菜单：星纪/数字孪生v3.10/捕获夏天 Foundation 树
/// 批处理：-executeMethod TreeSeasonGalleryCapture.CaptureSummer
/// </summary>
public static class TreeSeasonGalleryCapture
{
    static string ArtDir
    {
        get
        {
            // Assets → demo → code → repo
            string data = Application.dataPath;
            string repo = Path.GetFullPath(Path.Combine(data, "..", "..", "..", ".."));
            string art = Path.Combine(repo, "art", "探索", "数字孪生v3.10");
            if (!Directory.Exists(art))
            {
                // 兜底：从 data 向上找含 art/探索 的根
                var dir = new DirectoryInfo(data);
                while (dir != null)
                {
                    string cand = Path.Combine(dir.FullName, "art", "探索", "数字孪生v3.10");
                    if (Directory.Exists(Path.Combine(dir.FullName, "art")))
                    {
                        art = cand;
                        break;
                    }
                    dir = dir.Parent;
                }
            }
            Directory.CreateDirectory(art);
            return art;
        }
    }

    [MenuItem("星纪/数字孪生v3.10/捕获夏天 Foundation 树")]
    public static void CaptureSummer()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("TreeSeasonGallery");
        var boot = root.AddComponent<TreeSeasonGalleryBootstrap>();

        var lightGo = new GameObject("Sun");
        var light = lightGo.AddComponent<Light>();
        light.type = LightType.Directional;
        light.intensity = 1.25f;
        light.color = new Color(1f, 0.98f, 0.92f);
        light.shadows = LightShadows.Soft;
        lightGo.transform.rotation = Quaternion.Euler(48f, -40f, 0f);
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.42f, 0.48f, 0.40f);

        var camGo = new GameObject("CaptureCam");
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.55f, 0.72f, 0.90f);
        cam.orthographic = false;
        cam.fieldOfView = 38f;
        // 俯斜视角贴近 Foundation 城建机位，并框住 10 棵树
        cam.transform.position = new Vector3(0f, 42f, -78f);
        cam.transform.LookAt(new Vector3(0f, 6f, 0f));

        CaptureOne(boot, cam, TreeSeason.SpringSummer, "preview_summer_foundation_v2.png");
        CapturePineCloseup(boot, cam);

        Debug.Log("[TreeSeasonGalleryCapture] v2 summer saved to " + ArtDir);
        EditorSceneManager.CloseScene(scene, true);
    }

    /// <summary>只拍油松+云杉近景，确认 360° 闭合（非半边）。</summary>
    static void CapturePineCloseup(TreeSeasonGalleryBootstrap boot, Camera cam)
    {
        boot.Rebuild(TreeSeason.SpringSummer);
        // 隐藏非针叶
        for (int i = boot.transform.childCount - 1; i >= 0; i--)
        {
            var ch = boot.transform.GetChild(i);
            if (ch.name == "PlainGround") continue;
            bool pine = ch.name == "油松" || ch.name == "云杉";
            ch.gameObject.SetActive(pine);
            if (pine)
            {
                // 拉近并排
                float x = ch.name == "油松" ? -8f : 8f;
                ch.localPosition = new Vector3(x, 0f, 0f);
            }
        }
        cam.fieldOfView = 28f;
        cam.transform.position = new Vector3(0f, 14f, -28f);
        cam.transform.LookAt(new Vector3(0f, 7f, 0f));
        cam.backgroundColor = new Color(0.55f, 0.72f, 0.90f);

        string path = Path.Combine(ArtDir, "preview_pine_closed_v2.png");
        int w = 1200, h = 900;
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        cam.targetTexture = null;
        RenderTexture.active = null;
        Object.DestroyImmediate(rt);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        Object.DestroyImmediate(tex);
        Debug.Log("[TreeSeasonGalleryCapture] pine closeup " + path);
    }

    [MenuItem("星纪/数字孪生v3.10/捕获树木季节画廊")]
    public static void CaptureAll()
    {
        // 兼容旧菜单：仍可出三季，但当前主交付是夏天
        CaptureSummer();
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("TreeSeasonGallery");
        var boot = root.AddComponent<TreeSeasonGalleryBootstrap>();

        var lightGo = new GameObject("Sun");
        var light = lightGo.AddComponent<Light>();
        light.type = LightType.Directional;
        light.intensity = 1.15f;
        light.shadows = LightShadows.Soft;
        lightGo.transform.rotation = Quaternion.Euler(42f, -35f, 0f);
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.35f, 0.38f, 0.42f);

        var camGo = new GameObject("CaptureCam");
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.orthographic = false;
        cam.fieldOfView = 32f;
        cam.transform.position = new Vector3(0f, 38f, -95f);
        cam.transform.LookAt(new Vector3(0f, 10f, 0f));

        CaptureOne(boot, cam, TreeSeason.Autumn, "preview_02_autumn_litter.png");
        CaptureOne(boot, cam, TreeSeason.Winter, "preview_03_winter_snow.png");

        Debug.Log("[TreeSeasonGalleryCapture] all saved to " + ArtDir);
        EditorSceneManager.CloseScene(scene, true);
    }

    static void CaptureOne(TreeSeasonGalleryBootstrap boot, Camera cam, TreeSeason season, string fileName)
    {
        boot.Rebuild(season);
        switch (season)
        {
            case TreeSeason.Autumn:
                cam.backgroundColor = new Color(0.62f, 0.70f, 0.78f);
                break;
            case TreeSeason.Winter:
                cam.backgroundColor = new Color(0.72f, 0.80f, 0.90f);
                break;
            default:
                cam.backgroundColor = new Color(0.55f, 0.72f, 0.90f);
                break;
        }

        string path = Path.Combine(ArtDir, fileName);
        int w = 1600, h = 700;
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        cam.targetTexture = null;
        RenderTexture.active = null;
        Object.DestroyImmediate(rt);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        Object.DestroyImmediate(tex);
        Debug.Log("[TreeSeasonGalleryCapture] " + path);
    }
}
#endif
