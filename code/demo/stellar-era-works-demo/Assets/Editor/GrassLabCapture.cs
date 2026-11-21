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
    static MeshRenderer _groundReceiver;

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
        const float hHigh = 120f;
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

    /// <summary>
    /// 光影验证出图：方向光照明下的草（受光面 / 逆光面）+ 引擎阴影可用性参照。
    /// 批处理：-batchmode -quit -executeMethod GrassLabCapture.CaptureShadows
    ///
    /// 注意：DrawProcedural 提交的草写不进引擎阴影贴图（实测无输出），
    /// 所以这里拍到的是“光照”而不是“草影”；shadow_ref_std 那张用来证明
    /// 同一条渲染路径下、方柱的引擎阴影是正常的。
    /// </summary>
    public static void CaptureShadows()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            _cam = Camera.main;
            _grass = UnityEngine.Object.FindObjectOfType<GrassField>();
            if (_cam == null) throw new Exception("Main Camera not found");
            if (_grass == null) throw new Exception("GrassField not found");

            // 这些是工程级设置，出完图必须还原，否则会被批处理退出时写回 ProjectSettings
            var prevShadows = QualitySettings.shadows;
            var prevCascades = QualitySettings.shadowCascades;
            var prevDistance = QualitySettings.shadowDistance;
            var prevResolution = QualitySettings.shadowResolution;
            QualitySettings.shadows = ShadowQuality.All;
            QualitySettings.shadowCascades = 2;
            QualitySettings.shadowDistance = 60f;
            QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
            Light mainLight = null;
            float maxIntensity = -1f;
            foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            {
                if (l.type != LightType.Directional) continue;
                // 场景里的光原本是 Baked，永远不会生成阴影贴图；这里改成实时光
                l.lightmapBakeType = LightmapBakeType.Realtime;
                l.shadows = LightShadows.Hard;
                if (l.intensity > maxIntensity) { maxIntensity = l.intensity; mainLight = l; }
            }
            if (mainLight != null) RenderSettings.sun = mainLight;

            var groundGo = GameObject.Find("GrassGround");
            if (groundGo != null)
            {
                var mr = groundGo.GetComponent<MeshRenderer>();
                if (mr != null) { mr.receiveShadows = true; _groundReceiver = mr; }
            }

            _grass.extraDepthPass = false;
            _grass.windEnabled = true;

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

            // 光照：侧光 / 逆光（草叶明暗方向感）
            Shoot("grass_light_eye", new Vector3(0f, 1.70f, -8f), new Vector3(0f, 0.35f, 6f), 60f);
            Shoot("grass_light_back", new Vector3(0f, 0.85f, 3.2f), new Vector3(0f, 0.20f, -12f), 45f);

            // 诊断：Standard 地面 + 新建实时光，排除场景光源与自定义地面着色器
            var groundMr = GameObject.Find("GrassGround");
            if (groundMr != null)
                groundMr.GetComponent<MeshRenderer>().sharedMaterial = new Material(Shader.Find("Standard"));
            var freshGo = new GameObject("FreshSun");
            var fresh = freshGo.AddComponent<Light>();
            fresh.type = LightType.Directional;
            fresh.intensity = 1.0f;
            fresh.color = Color.white;
            fresh.shadows = LightShadows.Hard;
            fresh.lightmapBakeType = LightmapBakeType.Realtime;
            freshGo.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
                if (l != fresh && l.type == LightType.Directional) l.enabled = false;
            RenderSettings.sun = fresh;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.35f, 0.35f, 0.35f);
            var cube2 = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube2.transform.position = new Vector3(2.5f, 2.5f, 2.5f);
            cube2.transform.localScale = new Vector3(1.2f, 5f, 1.2f);
            Shoot("shadow_ref_std", new Vector3(0f, 1.70f, -8f), new Vector3(0f, 0.35f, 6f), 60f);
            UnityEngine.Object.DestroyImmediate(cube2);
            UnityEngine.Object.DestroyImmediate(freshGo);

            UnityEngine.Debug.Log($"[ShadowProbe] sun={(RenderSettings.sun != null ? RenderSettings.sun.name : "null")} " +
                                  $"shadows={QualitySettings.shadows} lightShadows={(RenderSettings.sun != null ? RenderSettings.sun.shadows.ToString() : "-")} " +
                                  $"dist={QualitySettings.shadowDistance} cascades={QualitySettings.shadowCascades} " +
                                  $"groundRecv={(_groundReceiver != null ? _groundReceiver.receiveShadows.ToString() : "null")}");

            QualitySettings.shadows = prevShadows;
            QualitySettings.shadowCascades = prevCascades;
            QualitySettings.shadowDistance = prevDistance;
            QualitySettings.shadowResolution = prevResolution;

            _cam.targetTexture = null;
            _rt.Release();
            UnityEngine.Object.DestroyImmediate(_rt);
            AssetDatabase.Refresh();
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            UnityEngine.Debug.LogError("[GrassLabCapture] SHADOW EXCEPTION " + ex);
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
