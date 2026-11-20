using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Demo4 截图：六视图 + 地面视角 + 微地形/岸线/浅水/深海特写 + 可挖掘演示。
/// v2.4：同一套取景分别输出 2km（半径 1000 / 7 级）与 4km（半径 2000 / 8 级）两版。
/// 批处理：-batchmode -executeMethod PlanetTerrainCapture.CaptureAll2km
///         -batchmode -executeMethod PlanetTerrainCapture.CaptureAll4km
/// 输出到 stellar-era-works/art/探索/数字孪生v2.4/{2km,4km}/，完成后退出编辑器。
/// </summary>
public static class PlanetTerrainCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const int ImageSize = 1024;

    // 与参考 blend 六视图一致：距离 3.6R，竖直 FOV 约 39.6°（留出边缘看大气辉光）
    const float CameraDistanceFactor = 3.6f;
    const float CameraFov = 39.6f;

    static Camera _cam;
    static RenderTexture _rt;
    static string _outDir;
    static Light _sun;
    static PlanetAtmosphere _atmo;
    static Material _captureLandMat;   // v2.4：临时材质实例，避免把 4km 半径写回 .mat 资产

    /// <summary>v2.4：2km 直径版本（半径 1000m，7 级细分，约 8.2m 顶点间距）。</summary>
    public static void CaptureAll2km() { CaptureAll(1000f, 7, "2km"); }

    /// <summary>v2.4：4km 直径版本（半径 2000m，8 级细分，保持同样的 8.2m 顶点间距）。</summary>
    public static void CaptureAll4km() { CaptureAll(2000f, 8, "4km"); }

    public static void CaptureAll() { CaptureAll2km(); }

    static void CaptureAll(float radius, int subdiv, string subDir)
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var planet = UnityEngine.Object.FindObjectOfType<ProceduralPlanet>();
            _cam = Camera.main;
            _sun = GameObject.Find("Sun") != null ? GameObject.Find("Sun").GetComponent<Light>() : null;
            _atmo = UnityEngine.Object.FindObjectOfType<PlanetAtmosphere>();
            if (planet == null) throw new Exception("ProceduralPlanet not found in " + ScenePath);
            if (_cam == null) throw new Exception("Main Camera not found");

            // v2.4：出图前把星球切换到目标尺度。材质用临时实例改绝对半径，
            // 否则 4km 的 _Radius 会被编辑器存回 .mat 资产，影响正常 2km 运行。
            planet.radius = radius;
            planet.subdivisions = subdiv;
            if (planet.landMaterial != null)
            {
                _captureLandMat = new Material(planet.landMaterial);
                _captureLandMat.SetFloat("_Radius", radius);
                _captureLandMat.SetFloat("_WaterLevel", planet.waterLevel);
                planet.landMaterial = _captureLandMat;
            }

            // 编辑器非运行态需要显式重建
            planet.Rebuild();
            if (_atmo != null)
            {
                _atmo.body = planet;
                _atmo.skyHeight = radius * 0.6f;   // 4km 版天空穹顶也要按比例放大
                _atmo.Build();
            }

            ApplyLightingQuality(radius);

            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            _outDir = Path.Combine(repoRoot, "art", "探索", "数字孪生v2.4", subDir);
            Directory.CreateDirectory(_outDir);

            _cam.clearFlags = CameraClearFlags.SolidColor;
            // 深空背景：冷调近黑，衬托明亮的星球（戴森球式观感）
            _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
            _cam.fieldOfView = CameraFov;
            _cam.nearClipPlane = 0.5f;
            _cam.farClipPlane = 160000f;
            // 水色渐变依赖深度纹理
            _cam.depthTextureMode |= DepthTextureMode.Depth;

            _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32);
            _rt.antiAliasing = 4;
            _rt.Create();
            _cam.targetTexture = _rt;

            // ---- 1. 六视图（干净地表，先拍） ----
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

            // ---- 1b. 地面视角：站在地表抬头看，应是蓝色天空而不是黑太空 ----
            int gi = FindLowLandVertex(planet);
            if (gi >= 0)
            {
                Vector3 gd = planet.Directions[gi];
                Vector3 gUp = gd;
                Vector3 gPos = gd * (planet.radius + planet.Elevation[gi] + 4f);
                _cam.transform.position = gPos;
                AimSun(gUp);
                Vector3 sunDirWorld = _sun != null ? -_sun.transform.forward : gUp;
                Vector3 tangent = Vector3.ProjectOnPlane(sunDirWorld, gUp);
                if (tangent.sqrMagnitude < 1e-6f) tangent = Vector3.Cross(gUp, Vector3.right);
                tangent.Normalize();
                Vector3 forward = (tangent + gUp * 0.20f).normalized; // 略微抬头看天
                _cam.transform.rotation = Quaternion.LookRotation(forward, gUp);
                _cam.fieldOfView = 70f;
                _cam.nearClipPlane = 0.1f;
                // 地面视角单独压低太阳高度，让太阳圆盘/光晕进入画面，同时避免地面过曝
                if (_sun != null)
                {
                    Vector3 sunPos = (gUp * 0.45f + tangent * 0.88f).normalized;
                    _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
                }
                Shoot("ground_sky");
                _cam.nearClipPlane = 0.5f;
            }

            // ---- 1c. 近景地面：验证 5~10cm 微起伏的凹凸明暗（v2.3）----
            int ri = FindReliefVertex(planet);
            if (ri >= 0)
            {
                Vector3 rd = planet.Directions[ri];
                _cam.transform.position = rd * (planet.radius + planet.Elevation[ri] + 2.6f);
                AimSun(rd);
                Vector3 rSun = _sun != null ? -_sun.transform.forward : rd;
                Vector3 rTan = Vector3.ProjectOnPlane(rSun, rd);
                if (rTan.sqrMagnitude < 1e-6f) rTan = Vector3.Cross(rd, Vector3.right);
                rTan.Normalize();
                _cam.transform.rotation = Quaternion.LookRotation((rTan - rd * 0.05f).normalized, rd);
                _cam.fieldOfView = 75f;
                _cam.nearClipPlane = 0.1f;
                Shoot("ground_relief");
                _cam.nearClipPlane = 0.5f;

                // 俯视丘陵/小山区：看褶皱边界与起伏轮廓
                LookFromAbove(planet, rd, 200f, 45f);
                Shoot("closeup_relief");
            }

            // ---- 2. 浅水特写：验证“能看到水底但不过透” ----
            int wi = FindShallowWaterVertex(planet);
            if (wi >= 0)
            {
                Vector3 wd = planet.Directions[wi];
                LookFromAbove(planet, wd, 600f, 42f);
                Shoot("closeup_water_shallow");

                // v1.2：低空斜视岸线，验证草/沙/水边界是否圆润（无阶梯/菱形）
                LookOblique(planet, wd, 220f, 24f, 40f);
                Shoot("closeup_shore");
            }

            // ---- 2b. 深海特写（v2.0）：检查海沟/海岭与水体吸收 ----
            int di = FindDeepWaterVertex(planet);
            if (di >= 0)
            {
                LookFromAbove(planet, planet.Directions[di], 900f, 45f);
                Shoot("closeup_deep_sea");

                // 诊断：隐藏水面，单独看海床着色（确认水下吸收色是否生效）
                var water = planet.transform.Find("Water");
                if (water != null)
                {
                    water.gameObject.SetActive(false);
                    LookFromAbove(planet, planet.Directions[di], 900f, 45f);
                    Shoot("debug_deep_nowater");
                    water.gameObject.SetActive(true);
                }
            }

            // ---- 3. 可挖掘演示：抬成台地 → 挖干坑 → 旁边堆土 ----
            int li = FindLowLandVertex(planet);
            if (li >= 0)
            {
                Vector3 dir = planet.Directions[li];
                float elev = planet.Elevation[li];

                // 近景只看地形形变，先隐藏树木避免树浮在坑里
                var trees = planet.transform.Find("Trees");
                if (trees != null) trees.gameObject.SetActive(false);

                LookOblique(planet, dir, 420f, 42f, 50f);
                Shoot("closeup_dig_before");

                // 先垫高成缓丘，再在顶部挖坑，保证坑底高于水面（干坑）
                planet.ApplyHeightDelta(dir, 300f, 34f, false);
                float pitDepth = 30f;
                planet.ApplyHeightDelta(dir, 85f, -pitDepth);

                // 堆土：在坑的东侧紧邻处，独立成堆便于辨认
                Vector3 axis = Vector3.Cross(dir, Vector3.up);
                if (axis.sqrMagnitude < 1e-6f) axis = Vector3.right;
                Vector3 moundDir = (Quaternion.AngleAxis(15f, axis.normalized) * dir).normalized;
                planet.ApplyHeightDelta(moundDir, 55f, 24f);

                LookOblique(planet, dir, 420f, 42f, 50f);
                Shoot("closeup_dig_after");

                Vector3 mid = (dir + moundDir).normalized;
                LookOblique(planet, mid, 760f, 32f, 46f);
                Shoot("closeup_dig_wide");

                if (trees != null) trees.gameObject.SetActive(true);

                Debug.Log($"[PlanetTerrainCapture] dig pit base={elev:F1} depth={pitDepth:F1} centerNow={planet.Elevation[li]:F1}");
            }

            _cam.targetTexture = null;
            _rt.Release();
            UnityEngine.Object.DestroyImmediate(_rt);
            if (_captureLandMat != null) UnityEngine.Object.DestroyImmediate(_captureLandMat);
            AssetDatabase.Refresh();
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetTerrainCapture] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>截图时把主光固定到当前视角的左上方，六个方向都能看到“阳光面”，避免背面死黑。</summary>
    static void AimSun(Vector3 dir)
    {
        if (_sun == null) return;
        Vector3 sunPos = (dir + _cam.transform.right * -0.55f + _cam.transform.up * 0.70f).normalized;
        _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
    }

    static void ApplyLightingQuality(float radius)
    {
        QualitySettings.shadows = ShadowQuality.All;
        // 六视图相机距地表约 2.6R，阴影距离必须覆盖到（4km 版相应放大）
        QualitySettings.shadowDistance = radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
    }

    /// <summary>相机沿 dir 抬到离地表 height 米处，俯视该点。</summary>
    static void LookFromAbove(ProceduralPlanet planet, Vector3 dir, float height, float fov)
    {
        Vector3 up = Mathf.Abs(dir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
        _cam.transform.position = dir * (planet.radius + height);
        _cam.transform.rotation = Quaternion.LookRotation(-dir, up);
        _cam.fieldOfView = fov;
        _cam.nearClipPlane = 0.5f;
        _cam.farClipPlane = 160000f;
        AimSun(dir);
    }

    /// <summary>斜俯视：用局部切平面定位，避免球心抬升导致相机过远。</summary>
    static void LookOblique(ProceduralPlanet planet, Vector3 dir, float height, float tiltDeg, float fov)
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
        _cam.nearClipPlane = 0.5f;
        _cam.farClipPlane = 160000f;
        AimSun(dir);
    }

    static int FindShallowWaterVertex(ProceduralPlanet planet)
    {
        int best = -1;
        float bestScore = float.MaxValue;
        for (int i = 0; i < planet.Directions.Length; i++)
        {
            if (!planet.Wet[i]) continue;
            float depth = planet.waterLevel - planet.Elevation[i];
            if (depth < 0.25f || depth > 1.1f) continue;
            // 优先朝向 +Z 的可见半球
            float front = planet.Directions[i].z;
            if (front < 0.35f) continue;
            float score = depth + (1f - front);
            if (score < bestScore) { bestScore = score; best = i; }
        }
        return best;
    }

    static int FindDeepWaterVertex(ProceduralPlanet planet)
    {
        int best = -1;
        float bestDepth = 0f;
        for (int i = 0; i < planet.Directions.Length; i++)
        {
            if (!planet.Wet[i]) continue;
            if (planet.Directions[i].z < 0.35f) continue;
            float depth = planet.waterLevel - planet.Elevation[i];
            if (depth > bestDepth) { bestDepth = depth; best = i; }
        }
        return best;
    }

    /// <summary>v2.3：挑一个丘陵/小山区顶点（起伏最高的朝 +Z 陆地），用于近景起伏验证。</summary>
    static int FindReliefVertex(ProceduralPlanet planet)
    {
        int best = -1;
        float bestRelief = 0f;
        var relief = planet.Relief;
        if (relief == null) return -1;
        for (int i = 0; i < planet.Directions.Length; i++)
        {
            if (planet.Wet[i]) continue;
            Vector3 d = planet.Directions[i];
            if (d.z < 0.35f) continue;
            if (relief[i] > bestRelief) { bestRelief = relief[i]; best = i; }
        }
        return best;
    }

    static int FindLowLandVertex(ProceduralPlanet planet)
    {
        // 低平陆地：地形起伏小，垫高后挖坑形态最清楚
        int best = -1;
        float bestScore = float.MaxValue;
        for (int i = 0; i < planet.Directions.Length; i++)
        {
            if (planet.Wet[i]) continue;
            Vector3 d = planet.Directions[i];
            float elev = planet.Elevation[i];
            if (elev < 2.5f || elev > 7f) continue;
            if (d.z < 0.50f) continue;
            float score = Mathf.Abs(elev - 4f) + (1f - d.z) * 2f;
            if (score < bestScore) { bestScore = score; best = i; }
        }
        if (best >= 0) return best;

        // 退路：任意陆地
        bestScore = float.MaxValue;
        for (int i = 0; i < planet.Directions.Length; i++)
        {
            if (planet.Wet[i]) continue;
            float elev = planet.Elevation[i];
            float score = Mathf.Abs(elev - 5f);
            if (score < bestScore) { bestScore = score; best = i; }
        }
        return best;
    }

    static void Shoot(string name)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply();
        string file = Path.Combine(_outDir, name + ".png");
        File.WriteAllBytes(file, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        Debug.Log("[PlanetTerrainCapture] saved " + file);
    }

    struct ViewSpec
    {
        public string name;
        public float horizontalDeg;
        public float verticalDeg;
        public ViewSpec(string n, float h, float v) { name = n; horizontalDeg = h; verticalDeg = v; }
    }
}


