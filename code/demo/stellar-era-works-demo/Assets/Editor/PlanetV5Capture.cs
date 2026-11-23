using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v5.0 出图：打开 Demo6（四大陆布局），输出
/// 1) 星球六视角（clean）；
/// 2) 资源六视图（all / forest / fertile / ore / water）。
/// 全部为编辑器内真实渲染（PlanetManager 已重建、AtmosphereManager 已驱动），不是概念图。
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod PlanetV5Capture.CaptureAll</c>
/// </summary>
public static class PlanetV5Capture
{
    const string ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";
    const int ImageSize = 1024;
    const float CameraDistanceFactor = 3.6f;
    const float CameraFov = 39.6f;

    static Camera _cam;
    static RenderTexture _rt;
    static Light _sun;
    static AtmosphereManager _atmo;
    static PlanetManager _planet;
    static Material _captureLandMat;
    static string _outRoot;

    /// <summary>批处理入口：4km 直径（半径 2000）星球六视图 + 资源六视图。</summary>
    public static void CaptureAll()
    {
        RunBatch(2000f, "planet", true);
    }

    /// <summary>批处理入口：6km 直径（半径 3000）星球六视图（面积约为 4km 的 2.25 倍）。</summary>
    public static void CaptureAll6000()
    {
        RunBatch(3000f, "planet_6km", false);
    }

    static void RunBatch(float planetRadius, string planetSubDir, bool includeResources)
    {
        try
        {
            Capture(planetRadius, planetSubDir, includeResources);
            Debug.Log($"[PlanetV5Capture] 半径 {planetRadius:F0}m 六视图输出完成。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetV5Capture] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    static void Capture(float planetRadius, string planetSubDir, bool includeResources)
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _sun = GameObject.Find("Sun") != null ? GameObject.Find("Sun").GetComponent<Light>() : null;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        if (_planet == null) throw new Exception("Demo6 中找不到 PlanetManager");
        if (_cam == null) throw new Exception("Main Camera 未找到");
        if (!_planet.useFourContinentLayout) throw new Exception("Demo6 未开启 useFourContinentLayout，请先运行 SetupDemo6Planet");

        // 半径可能是 2000（4km）或 3000（6km）；山高/山体/湖/浅滩带由 PlanetManager 按半径等比缩放，
        // 这里按球面面积等比覆盖树量、林簇与岸线留空，保证两个尺寸的树木疏密一致。
        _planet.radius = planetRadius;
        float rScale = Mathf.Max(1f, planetRadius / 2000f);
        float areaScale = rScale * rScale;
        _planet.treeCount = Mathf.RoundToInt(3500f * areaScale);
        _planet.forestClusterCount = Mathf.RoundToInt(28f * areaScale);
        _planet.coastClearMeters = 110f * rScale;

        // 临时材质实例：避免 _Radius / _ResMaskTex 写回 .mat 资产
        if (_planet.landMaterial != null)
        {
            _captureLandMat = new Material(_planet.landMaterial);
            _captureLandMat.SetFloat("_Radius", _planet.radius);
            _captureLandMat.SetFloat("_WaterLevel", _planet.waterLevel);
            _planet.landMaterial = _captureLandMat;
        }

        _planet.Rebuild();
        if (_atmo != null)
        {
            _atmo.body = _planet;
            // 不覆盖 glowWidth / densityScaleHeight：沿用场景（复制自 Demo4）的序列化大气参数
            _atmo.Build();
        }

        QualitySettings.shadows = ShadowQuality.All;
        float prevShadowDistance = QualitySettings.shadowDistance;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outRoot = Path.Combine(repoRoot, "art", "探索", "星球地形重构与资源分布重新设计v5.0");
        Directory.CreateDirectory(_outRoot);

        LogLayoutStats();
        LogChannelStats();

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

        // ---- 1. 星球六视角：保留树木，展示真实地表 ----
        string planetDir = Path.Combine(_outRoot, planetSubDir);
        Directory.CreateDirectory(planetDir);
        ShootSixViews(planetDir, true);

        // ---- 2. 资源视图：隐藏树木，逐层开关（仅 4km 版本输出） ----
        if (includeResources)
        {
            _planet.SetTreesVisible(false);
            var sets = new (string dir, Vector4 mask)[]
            {
                ("resource_all",     new Vector4(1f, 1f, 1f, 1f)),
                ("resource_forest",  new Vector4(1f, 0f, 0f, 0f)),
                ("resource_fertile", new Vector4(0f, 1f, 0f, 0f)),
                ("resource_ore",     new Vector4(0f, 0f, 1f, 0f)),
                ("resource_water",   new Vector4(0f, 0f, 0f, 1f)),
            };
            foreach (var set in sets)
            {
                Shader.SetGlobalFloat("_ResLayerOn", 1f);
                Shader.SetGlobalVector("_ResLayerMask", set.mask);
                string dir = Path.Combine(_outRoot, set.dir);
                Directory.CreateDirectory(dir);
                ShootSixViews(dir, false);
            }
            Shader.SetGlobalFloat("_ResLayerOn", 0f);
            Shader.SetGlobalVector("_ResLayerMask", Vector4.zero);
            _planet.SetTreesVisible(true);
        }

        // ---- 清理 ----
        QualitySettings.shadowDistance = prevShadowDistance;
        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        if (_captureLandMat != null) UnityEngine.Object.DestroyImmediate(_captureLandMat);
        AssetDatabase.Refresh();
    }

    /// <summary>按既有六视图约定（front/left/right/back/top/bottom）逐个渲染；clean 视图做大气像素校验。</summary>
    /// <param name="dir">输出子目录，必须已存在。</param>
    /// <param name="verifyAtmo">是否执行大气辉光硬校验。资源视图整场去饱和，不校验蓝色比例。</param>
    static void ShootSixViews(string dir, bool verifyAtmo)
    {
        float dist = _planet.radius * CameraDistanceFactor;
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
            Vector3 viewDir = new Vector3(Mathf.Cos(p) * Mathf.Sin(h), Mathf.Sin(p), Mathf.Cos(p) * Mathf.Cos(h));
            Vector3 up = Mathf.Abs(viewDir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
            _cam.transform.position = viewDir * dist;
            _cam.transform.rotation = Quaternion.LookRotation(-viewDir, up);
            _cam.fieldOfView = CameraFov;
            AimSun(viewDir);
            Shoot(Path.Combine(dir, $"{v.name}_{Mathf.RoundToInt(v.horizontalDeg)}_{Mathf.RoundToInt(v.verticalDeg)}.png"), verifyAtmo);
        }
    }

    static void Shoot(string file, bool verifyAtmo)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply();
        File.WriteAllBytes(file, tex.EncodeToPNG());
        VerifyAtmosphere(tex, Path.GetFileName(file), verifyAtmo);
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        Debug.Log("[PlanetV5Capture] saved " + file);
    }

    static void AimSun(Vector3 dir)
    {
        if (_sun == null) return;
        Vector3 sunPos = (dir + _cam.transform.right * -0.55f + _cam.transform.up * 0.70f).normalized;
        _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
    }

    /// <summary>大气硬校验：行星边缘外 4%~10% 半径必须出现蓝色辉光，否则终止出图。</summary>
    /// <param name="tex">刚渲染完成的图像。</param>
    /// <param name="shotName">图像名，用于日志。</param>
    /// <param name="verify">false 时只记录不判定（资源视图整场去饱和）。</param>
    static void VerifyAtmosphere(Texture2D tex, string shotName, bool verify)
    {
        Vector3 center = _planet.transform.position;
        float d = Vector3.Distance(_cam.transform.position, center);
        if (d < _planet.radius * 1.6f) return;

        Vector3 sp = _cam.WorldToScreenPoint(center);
        if (sp.z <= 0f) return;
        float theta = Mathf.Asin(Mathf.Clamp(_planet.radius / d, 0f, 1f));
        float rPix = Mathf.Tan(theta) / Mathf.Tan(_cam.fieldOfView * 0.5f * Mathf.Deg2Rad) * (tex.height * 0.5f);
        if (rPix * 1.14f > tex.width * 0.5f) return;

        float maxB = 0f, maxR = 0f;
        for (float f = 1.04f; f <= 1.101f; f += 0.02f)
        {
            for (int k = 0; k < 16; k++)
            {
                float a = k * Mathf.PI * 2f / 16f;
                int x = Mathf.RoundToInt(sp.x + Mathf.Cos(a) * rPix * f);
                int y = Mathf.RoundToInt(sp.y + Mathf.Sin(a) * rPix * f);
                if (x < 0 || y < 0 || x >= tex.width || y >= tex.height) continue;
                Color c = tex.GetPixel(x, y);
                maxB = Mathf.Max(maxB, c.b);
                maxR = Mathf.Max(maxR, c.r);
            }
        }
        Debug.Log($"[AtmoCheck] {shotName} limbR={rPix:F0}px haloMaxB={maxB:F3} haloMaxR={maxR:F3}");
        if (!verify) return;
        if (maxB < 0.08f || maxB < maxR * 1.15f)
            throw new Exception($"[AtmoCheck] {shotName} 大气辉光缺失（maxB={maxB:F3} maxR={maxR:F3}）");
    }

    /// <summary>日志断言：陆地占比与四洲面积/肥力均值，便于审核时对照设计表。</summary>
    static void LogLayoutStats()
    {
        Vector3[] centers = V5Centers;
        string[] names = V5Names;
        int n = _planet.Directions.Length;
        int land = 0;
        var contCount = new int[4];
        var contLand = new int[4];
        var contFert = new double[4];

        for (int i = 0; i < n; i++)
        {
            bool wet = _planet.Wet[i];
            if (!wet) land++;
            int best = 0;
            float bestDot = -2f;
            for (int k = 0; k < 4; k++)
            {
                float dot = Vector3.Dot(_planet.Directions[i], centers[k]);
                if (dot > bestDot) { bestDot = dot; best = k; }
            }
            contCount[best]++;
            if (!wet) { contLand[best]++; contFert[best] += _planet.Fertility[i]; }
        }

        Debug.Log($"[V5Stats] 顶点={n} 陆地占比={(float)land / n:P1}");
        for (int k = 0; k < 4; k++)
        {
            float landPct = contCount[k] > 0 ? (float)contLand[k] / contCount[k] : 0f;
            double fert = contLand[k] > 0 ? contFert[k] / contLand[k] : 0;
            Debug.Log($"[V5Stats] {names[k]}: 顶点={contCount[k]} 陆地占该区={landPct:P1} 陆地均肥={fert:F3}");
        }
    }

    static readonly Vector3[] V5Centers =
    {
        LatLonDir(90f, 0f), LatLonDir(-24f, 25f), LatLonDir(-26f, 145f), LatLonDir(-32f, 265f)
    };
    static readonly string[] V5Names = { "晨曦", "翡翠", "赤铜", "霜脊" };

    /// <summary>
    /// 沿两两洲心的大圆航线采样，统计中段陆地点与最长连续水面，
    /// 用于验证「四洲之间没有陆桥、文明初期只能海运」。
    /// </summary>
    static void LogChannelStats()
    {
        int[,] pairs = { { 0, 1 }, { 0, 2 }, { 0, 3 }, { 1, 2 }, { 1, 3 }, { 2, 3 } };
        const int steps = 400;
        for (int p = 0; p < pairs.GetLength(0); p++)
        {
            int ia = pairs[p, 0], ib = pairs[p, 1];
            Vector3 a = V5Centers[ia], b = V5Centers[ib];
            float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(a, b), -1f, 1f));
            int landHits = 0, landEpisodes = 0;
            float run = 0f, maxRun = 0f;
            bool inLand = false;
            for (int i = 0; i <= steps; i++)
            {
                float t = Mathf.Lerp(0.18f, 0.82f, i / (float)steps);
                Vector3 d = Vector3.Slerp(a, b, t).normalized;
                int vi = _planet.FindNearestVertex(d);
                bool land = vi >= 0 && !_planet.Wet[vi];
                if (land)
                {
                    landHits++;
                    if (!inLand) landEpisodes++;
                    inLand = true;
                    run = 0f;
                }
                else
                {
                    inLand = false;
                    run += ang * _planet.radius * (0.64f / steps);
                    if (run > maxRun) maxRun = run;
                }
            }
            Debug.Log($"[V5Channel] {V5Names[ia]}–{V5Names[ib]}: 中段陆地点={landHits} 陆段={landEpisodes} 最长连续水面={maxRun:F0}m");
        }
    }

    /// <summary>面积统计入口：分别按 4km(2000m) 与 6km(3000m) 重建，输出北极大陆可建面积。</summary>
    public static void ReportAreas()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
            if (_planet == null) throw new Exception("Demo6 中找不到 PlanetManager");
            foreach (float r in new[] { 2000f, 3000f })
            {
                _planet.radius = r;
                _planet.Rebuild();
                LogAreaStats(r);
            }
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetV5Capture] 面积统计失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>
    /// 按顶点等面积近似统计：球面总面积、四洲陆地、北极大陆（ContA）陆地、
    /// 低地可建（海拔 ≤26m，与地表配色的岩石阈值一致）、低地非极冠、极冠低地。
    /// </summary>
    static void LogAreaStats(float r)
    {
        int n = _planet.Directions.Length;
        double km2PerVert = 4.0 * Math.PI * r * r / n / 1e6;
        int aLand = 0, aLow = 0, aTempLow = 0, aPolarLow = 0, aHigh = 0;
        int totalLand = 0;
        for (int i = 0; i < n; i++)
        {
            if (!_planet.Wet[i]) totalLand++;
            Vector3 d = _planet.Directions[i];
            int best = 0;
            float bestDot = -2f;
            for (int k = 0; k < 4; k++)
            {
                float dot = Vector3.Dot(d, V5Centers[k]);
                if (dot > bestDot) { bestDot = dot; best = k; }
            }
            if (best != 0 || _planet.Wet[i]) continue;

            aLand++;
            float elev = _planet.Elevation[i];
            bool low = elev <= 26f;
            if (!low) { aHigh++; continue; }
            aLow++;
            float lat = Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg;
            if (Mathf.Abs(lat) > 70f) aPolarLow++;
            else aTempLow++;
        }
        double sphere = 4.0 * Math.PI * r * r / 1e6;
        Debug.Log(
            $"[Area] R={r:F0}m 球面={sphere:F2}km² 全球陆地={totalLand * km2PerVert:F2}km² | " +
            $"A陆地={aLand * km2PerVert:F2}km² 低地≤26m={aLow * km2PerVert:F2}km² " +
            $"其中非极冠={aTempLow * km2PerVert:F2}km² 极冠低地={aPolarLow * km2PerVert:F2}km² " +
            $"山地岩石>26m={aHigh * km2PerVert:F2}km²");
    }

    static Vector3 LatLonDir(float latDeg, float lonDeg)
    {
        float lat = latDeg * Mathf.Deg2Rad;
        float lon = lonDeg * Mathf.Deg2Rad;
        return new Vector3(Mathf.Cos(lat) * Mathf.Cos(lon), Mathf.Sin(lat), Mathf.Cos(lat) * Mathf.Sin(lon));
    }

    struct ViewSpec
    {
        public string name;
        public float horizontalDeg;
        public float verticalDeg;
        public ViewSpec(string n, float h, float v) { name = n; horizontalDeg = h; verticalDeg = v; }
    }
}
