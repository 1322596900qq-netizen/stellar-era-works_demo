using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Demo4 六视图批量截图：正面[0,0]、左[-90,0]、右[90,0]、后[180,0]、上[0,90]、下[0,-90]。
/// 输出到 stellar-era-works/art/探索/20261119/unity_view_*.png，完成后退出编辑器。
/// 批处理：-batchmode -executeMethod PlanetTerrainCapture.CaptureAll
/// </summary>
public static class PlanetTerrainCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const int ImageSize = 1024;

    // 与参考 blend 六视图一致：距离 2.8R，竖直 FOV 约 39.6°
    const float CameraDistanceFactor = 2.8f;
    const float CameraFov = 39.6f;

    public static void CaptureAll()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var planet = UnityEngine.Object.FindObjectOfType<ProceduralPlanet>();
            var cam = Camera.main;
            if (planet == null) throw new Exception("ProceduralPlanet not found in " + ScenePath);
            if (cam == null) throw new Exception("Main Camera not found");

            // 编辑器非运行态需要显式重建
            planet.Rebuild();

            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            string outDir = Path.Combine(repoRoot, "art", "探索", "20261119");
            Directory.CreateDirectory(outDir);

            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.43f, 0.45f, 0.47f);
            cam.fieldOfView = CameraFov;
            cam.nearClipPlane = 0.5f;
            cam.farClipPlane = 160000f;

            float dist = planet.radius * CameraDistanceFactor;
            var rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            rt.Create();
            cam.targetTexture = rt;

            var views = new[]
            {
                new ViewSpec("front", 0f, 0f),
                new ViewSpec("left", -90f, 0f),
                new ViewSpec("right", 90f, 0f),
                new ViewSpec("back", 180f, 0f),
                new ViewSpec("top", 0f, 90f),
                new ViewSpec("bottom", 0f, -90f),
            };

            foreach (var v in views)
            {
                float h = v.horizontalDeg * Mathf.Deg2Rad;
                float p = v.verticalDeg * Mathf.Deg2Rad;
                Vector3 dir = new Vector3(Mathf.Cos(p) * Mathf.Sin(h), Mathf.Sin(p), Mathf.Cos(p) * Mathf.Cos(h));
                Vector3 up = Mathf.Abs(dir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
                cam.transform.position = dir * dist;
                cam.transform.rotation = Quaternion.LookRotation(-dir, up);

                cam.Render();

                RenderTexture.active = rt;
                var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
                tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
                tex.Apply();
                string file = Path.Combine(outDir, $"unity_view_{v.name}_{Mathf.RoundToInt(v.horizontalDeg)}_{Mathf.RoundToInt(v.verticalDeg)}.png");
                File.WriteAllBytes(file, tex.EncodeToPNG());
                UnityEngine.Object.DestroyImmediate(tex);
                RenderTexture.active = null;
                Debug.Log("[PlanetTerrainCapture] saved " + file);
            }

            cam.targetTexture = null;
            rt.Release();
            UnityEngine.Object.DestroyImmediate(rt);
            AssetDatabase.Refresh();
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetTerrainCapture] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    struct ViewSpec
    {
        public string name;
        public float horizontalDeg;
        public float verticalDeg;
        public ViewSpec(string n, float h, float v) { name = n; horizontalDeg = h; verticalDeg = v; }
    }
}
