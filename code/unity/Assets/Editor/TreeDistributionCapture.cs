#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v3.11：Demo4 树分布验收截图。
/// 六视图（距 3.6R / FOV 39.6°）+ 森林/平原/河畔/荒漠近景。
/// 批处理：-batchmode -executeMethod TreeDistributionCapture.CaptureAll
/// </summary>
public static class TreeDistributionCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const int ImageSize = 1024;
    const float CameraDistanceFactor = 3.6f;
    const float CameraFov = 39.6f;

    static Camera _cam;
    static RenderTexture _rt;
    static string _outDir;
    static Light _sun;
    static AtmosphereManager _atmo;
    static Material _captureLandMat;

    [MenuItem("星纪/数字孪生v3.11/捕获树分布六视图与近景")]
    public static void CaptureAll()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
            _cam = Camera.main;
            _sun = GameObject.Find("Sun") != null ? GameObject.Find("Sun").GetComponent<Light>() : null;
            _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
            if (planet == null) throw new Exception("PlanetManager not found in " + ScenePath);
            if (_cam == null) throw new Exception("Main Camera not found");

            planet.radius = 1000f;
            planet.subdivisions = 7;
            if (planet.landMaterial != null)
            {
                _captureLandMat = new Material(planet.landMaterial);
                _captureLandMat.SetFloat("_Radius", planet.radius);
                _captureLandMat.SetFloat("_WaterLevel", planet.waterLevel);
                planet.landMaterial = _captureLandMat;
            }

            planet.Rebuild();
            if (_atmo != null)
            {
                _atmo.body = planet;
                _atmo.Build();
            }

            QualitySettings.shadows = ShadowQuality.All;
            QualitySettings.shadowDistance = planet.radius * 3.2f;

            _outDir = ResolveArtDir();
            Directory.CreateDirectory(_outDir);
            Debug.Log($"[TreeDistributionCapture] trees={planet.TreeCount} out={_outDir}");

            _cam.clearFlags = CameraClearFlags.SolidColor;
            _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
            _cam.fieldOfView = CameraFov;
            _cam.nearClipPlane = 0.5f;
            _cam.farClipPlane = 160000f;
            _cam.depthTextureMode |= DepthTextureMode.Depth;

            _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32);
            _rt.antiAliasing = 4;
            _rt.Create();
            _cam.targetTexture = _rt;

            float dist = planet.radius * CameraDistanceFactor;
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
                _cam.transform.position = dir * dist;
                _cam.transform.rotation = Quaternion.LookRotation(-dir, up);
                _cam.fieldOfView = CameraFov;
                AimSun(dir);
                Shoot($"unity_view_{v.name}_{Mathf.RoundToInt(v.horizontalDeg)}_{Mathf.RoundToInt(v.verticalDeg)}");
            }

            ShootHabitatCloseup(planet, TreeBiomeMask.Mountain, "closeup_forest", 380f, 38f, 48f);
            ShootHabitatCloseup(planet, TreeBiomeMask.Plain, "closeup_plain", 320f, 36f, 46f);
            ShootHabitatCloseup(planet, TreeBiomeMask.Riparian, "closeup_riparian", 280f, 32f, 44f);
            ShootHabitatCloseup(planet, TreeBiomeMask.Desert, "closeup_desert", 420f, 34f, 48f);

            // 额外：森林俯视看聚集
            int fi = FindTreeIndex(planet, TreeBiomeMask.Mountain);
            if (fi >= 0)
            {
                LookFromAbove(planet, planet.TreeDirection(fi), 520f, 42f);
                Shoot("closeup_forest_top");
            }

            _cam.targetTexture = null;
            _rt.Release();
            UnityEngine.Object.DestroyImmediate(_rt);
            if (_captureLandMat != null) UnityEngine.Object.DestroyImmediate(_captureLandMat);
            AssetDatabase.Refresh();
            Debug.Log("[TreeDistributionCapture] done");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[TreeDistributionCapture] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static string ResolveArtDir()
    {
        string data = Application.dataPath;
        string repo = Path.GetFullPath(Path.Combine(data, "..", "..", "..", ".."));
        string art = Path.Combine(repo, "art", "探索", "数字孪生v3.11");
        if (!Directory.Exists(Path.Combine(repo, "art")))
        {
            var dir = new DirectoryInfo(data);
            while (dir != null)
            {
                if (Directory.Exists(Path.Combine(dir.FullName, "art")))
                {
                    art = Path.Combine(dir.FullName, "art", "探索", "数字孪生v3.11");
                    break;
                }
                dir = dir.Parent;
            }
        }
        return art;
    }

    static void ShootHabitatCloseup(PlanetManager planet, TreeBiomeMask habitat, string name, float height, float tilt, float fov)
    {
        int idx = FindTreeIndex(planet, habitat);
        if (idx < 0)
        {
            Debug.LogWarning($"[TreeDistributionCapture] no tree for {habitat}");
            return;
        }
        Vector3 dir = planet.TreeDirection(idx);
        LookOblique(planet, dir, height, tilt, fov);
        Shoot(name);
        Debug.Log($"[TreeDistributionCapture] {name} species={planet.TreeSpeciesAt(idx)} habitat={habitat}");
    }

    static int FindTreeIndex(PlanetManager planet, TreeBiomeMask habitat)
    {
        int best = -1;
        float bestLat = 99f;
        for (int i = 0; i < planet.TreeCount; i++)
        {
            if (planet.TreeHabitatAt(i) != habitat) continue;
            Vector3 d = planet.TreeDirection(i);
            float lat = Mathf.Abs(Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg);
            // 偏赤道方向，便于六视图方位对照
            if (lat < bestLat)
            {
                bestLat = lat;
                best = i;
            }
        }
        return best;
    }

    static void AimSun(Vector3 dir)
    {
        if (_sun == null) return;
        Vector3 sunPos = (dir + _cam.transform.right * -0.55f + _cam.transform.up * 0.70f).normalized;
        _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
    }

    static void LookFromAbove(PlanetManager planet, Vector3 dir, float height, float fov)
    {
        Vector3 up = Mathf.Abs(dir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
        _cam.transform.position = dir * (planet.radius + height);
        _cam.transform.rotation = Quaternion.LookRotation(-dir, up);
        _cam.fieldOfView = fov;
        AimSun(dir);
    }

    static void LookOblique(PlanetManager planet, Vector3 dir, float height, float tiltDeg, float fov)
    {
        Vector3 n = dir.normalized;
        Vector3 t = Vector3.Cross(Vector3.up, n);
        if (t.sqrMagnitude < 1e-6f) t = Vector3.right;
        t.Normalize();
        float tilt = tiltDeg * Mathf.Deg2Rad;
        Vector3 surface = n * planet.radius;
        Vector3 target = surface - n * 6f;
        _cam.transform.position = surface + n * height + t * (height * Mathf.Tan(tilt));
        _cam.transform.rotation = Quaternion.LookRotation((target - _cam.transform.position).normalized, n);
        _cam.fieldOfView = fov;
        AimSun(dir);
    }

    static void Shoot(string name)
    {
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        string path = Path.Combine(_outDir, name + ".png");
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        Debug.Log("[TreeDistributionCapture] wrote " + path);
    }

    struct ViewSpec
    {
        public string name;
        public float horizontalDeg;
        public float verticalDeg;
        public ViewSpec(string n, float h, float v) { name = n; horizontalDeg = h; verticalDeg = v; }
    }
}
#endif
