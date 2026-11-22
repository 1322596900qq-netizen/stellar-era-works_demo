using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v3.0 星球草地出图 + 缩放视频：4km 星球（半径 2000 / 8 级细分），
/// 草只长在草地生物群系上，四层 LOD 与平原版一致。
/// 批处理：-batchmode -executeMethod PlanetGrassCapture.CaptureAll
/// 出图：art/探索/数字孪生v3.0/4km/*.png
/// 视频帧：D:\gitcode\grass_planet_frames\f_####.png（300 帧，30fps → 10s）
/// </summary>
public static class PlanetGrassCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const int ImageSize = 1200;
    const int VideoWidth = 1920;
    const int VideoHeight = 1080;
    const int VideoFrames = 300;
    const string FrameDir = @"D:\gitcode\grass_planet_frames";

    // v3.2：15 秒风场视频（30fps × 450 帧）
    const int WindVideoFrames = 450;
    const int WindVideoFps = 30;
    const string WindFrameDir = @"D:\gitcode\grass_v32_wind_frames";

    static Camera _cam;
    static RenderTexture _rt;
    static string _outDir;
    static Light _sun;
    static AtmosphereManager _atmo;
    static PlanetManager _planet;
    static GrassManager _grass;

    static Vector3 _up;      // 草场中心径向
    static Vector3 _fwd;     // 镜头朝向（切平面）
    static float _groundElev;

    public static void CaptureAll()
    {
        try { Run(); }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetGrassCapture] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void Run()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null) throw new Exception("PlanetManager not found in " + ScenePath);
        if (_cam == null) throw new Exception("Main Camera not found");
        if (_grass == null) throw new Exception("GrassManager not found（先跑 SetupPlanetTerrainDemo.RunBatchV3）");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        // 4km：半径 2000 / 8 级细分（场景已是这个尺度，这里再保底一次）
        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null)
        {
            _atmo.body = _planet;
            _atmo.glowWidth = 0.09f;             // 0.09R：亮芯不变，外层 65% 做渐隐到太空
            _atmo.densityScaleHeight = 0.20f;    // 标高固定为 36m，核心宽度不变
            _atmo.Build();
        }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.depthTextureMode |= DepthTextureMode.Depth;
        _cam.farClipPlane = 200000f;

        // ---- 挑一块连续的草地，镜头全程锁定这里 ----
        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("找不到连续草地顶点");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        // 镜头朝向海边：缩放视频收尾时能看到草原尽头、沙滩与海，而不是一整屏纯绿
        _fwd = FindSeawardTangent(_planet, _up);

        _grass.lockPatchDirection = true;
        _grass.lockedPatchDirection = _up;

        // 光从镜头后上方来：草叶正面受光，星球也有清晰的明暗交界
        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.72f - _fwd * 0.45f + side * 0.20f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outDir = Path.Combine(repoRoot, "art", "探索", "数字孪生v3.0", "4km");
        Directory.CreateDirectory(_outDir);

        // ---- 1. 星球全貌（能看到草原所在的绿色大陆） ----
        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;

        Vector3 overviewPos = _up * (_planet.radius * 3.6f);
        SetCam(overviewPos, Vector3.zero, _up, 39.6f, 0.5f);
        Shoot("v3_planet_overview");

        // ---- 2. 大陆级：300m 高空，草是极简剪影 ----
        LookAtPatch(300f, 70f, 45f, "v3_lod1_continent_300m");

        // ---- 3. 城市级：30m 高空，稀疏双三角草（微俯，带出远处海岸） ----
        LookAtPatch(30f, 24f, 55f, "v3_lod2_city_30m");

        // ---- 4. 建筑级：1.7m 人眼高度，密集完整草叶 ----
        LookAtPatch(1.7f, 14f, 60f, "v3_lod3_building_eye");

        // ---- 5. 近景草叶细节 ----
        LookAtPatch(0.7f, 22f, 60f, "v3_grass_close");

        // ---- 6. 星球近景：低空斜看草场与远处海岸线 ----
        LookAtPatch(120f, 22f, 52f, "v3_planet_near_120m");

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);

        // ---- 7. 10s 缩放视频：星球全貌 → 草原建筑级 ----
        CaptureVideo();

        AssetDatabase.Refresh();
        EditorApplication.Exit(0);
    }

    // ------------------------------------------------------------------ v3.2
    // 草高随机化（≤30%）+ 富饶土壤 +30% + 边界渐矮（≥-30%）+ 保留稀疏渐变
    // 出图：art/探索/数字孪生v3.2/4km/*.png
    // 视频：D:\gitcode\grass_v32_wind_frames → 15s 风场

    public static void CaptureV32()
    {
        try { RunV32(true); }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetGrassCapture] V32 EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>只出 5 张图，不录视频（先校验草高/边界，再花时间渲染 450 帧）。</summary>
    public static void CaptureV32Stills()
    {
        try { RunV32(false); }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetGrassCapture] V32 EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>
    /// 诊断：模拟从太空连续下降到地面（不锁草场），逐帧记录渲染耗时 + 采样贴图重建耗时，
    /// 用来定位「每次缩放卡 1 秒」的真实来源。产物是日志，不出图。
    /// </summary>
    public static void DiagZoom()
    {
        try { RunDiagZoom(); }
        catch (Exception ex)
        {
            Debug.LogError("[DiagZoom] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunDiagZoom()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.farClipPlane = 200000f;

        _grass.grassShadow = true;
        _grass.windEnabled = true;
        _grass.windStrength = 0.24f;
        // 关键：关掉锁定，模拟真实移动/缩放（贴图会因相机移动而重建）
        _grass.lockPatchDirection = false;
        GrassManager.logPatchStats = true;

        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("no grass vertex");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        _fwd = FindSeawardTangent(_planet, _up);

        var rt = new RenderTexture(960, 540, 24, RenderTextureFormat.ARGB32);
        rt.Create();
        _cam.targetTexture = rt;

        Vector3 ground = _up * (_planet.radius + _groundElev);
        var sw = new System.Diagnostics.Stopwatch();
        float prevH = -1f;
        int frames = 160;
        for (int i = 0; i < frames; i++)
        {
            float t = i / (frames - 1f);
            float u = Mathf.SmoothStep(0f, 1f, t);
            float alt = Mathf.Exp(Mathf.Lerp(Mathf.Log(5200f), Mathf.Log(1.2f), u));
            float tilt = Mathf.Lerp(2f, 78f, u);
            float fov = Mathf.Lerp(39.6f, 62f, u);
            float back = alt * Mathf.Tan(tilt * Mathf.Deg2Rad);
            SetCam(ground + _up * alt - _fwd * back, ground + _up * (alt * 0.35f), _up, fov,
                   Mathf.Clamp(alt * 0.02f, 0.05f, 3f));
            if (_atmo != null) _atmo.UpdateView(_cam, _sun);

            sw.Restart();
            _cam.Render();
            sw.Stop();
            double ms = sw.Elapsed.TotalMilliseconds;

            float h = _grass.CameraHeight;
            if (ms > 40.0 || (prevH > 0f && Mathf.Abs(h - prevH) > 30f && h < 200f))
                Debug.Log($"[DiagZoom] frame={i} alt={alt:F1}m grassH={h:F1}m frame={ms:F1}ms lod={_grass.CurrentLodName}");
            prevH = h;
        }

        _cam.targetTexture = null;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
        Debug.Log("[DiagZoom] done");
        EditorApplication.Exit(0);
    }

    // ---------------- 验证：草地世界锚定 / 不长在水里 ----------------

    public static void DiagGrass()
    {
        try { RunDiagGrass(); }
        catch (Exception ex)
        {
            Debug.LogError("[DiagGrass] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunDiagGrass()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.farClipPlane = 200000f;

        // 关掉风和草影：画面固定，才好判断草是不是钉在地面上
        _grass.grassShadow = false;
        _grass.windEnabled = false;
        GrassManager.windTimeOverride = 0f;
        GrassManager.logPatchStats = true;
        _grass.lockPatchDirection = false;   // 不锁定：模拟真实移动

        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("no grass vertex");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        _fwd = FindSeawardTangent(_planet, _up);

        // 只固定太阳，不锁草场（锚定测试必须让草场跟着相机走）
        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.72f - _fwd * 0.45f + side * 0.20f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        string outDir = Path.Combine(repoRoot, "Build", "diag_grass");
        Directory.CreateDirectory(outDir);

        _rt = new RenderTexture(1200, 1200, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;

        // 1) 同朝向、相机沿前进方向挪 0 / 2 / 6 米：草必须跟着地面走，不能钉在屏幕上
        DiagGroundCam(0f, 1.55f, 32f, 52f);
        _cam.Render();                                   // 暖机一帧，等后台贴图上传
        System.Threading.Thread.Sleep(600);
        ShootTo(outDir, "anchor_0m");
        DiagGroundCam(2f, 1.55f, 32f, 52f);
        ShootTo(outDir, "anchor_2m");
        DiagGroundCam(6f, 1.55f, 32f, 52f);
        ShootTo(outDir, "anchor_6m");

        // 2) 世界锚定数值断言：相机完全不动，只把「草场中心」平移 2m。
        //    草叶挂在经纬格上，所以画面应该几乎不变；若草跟着草场中心走（旧实现），整片草会平移。
        DiagGroundCam(0f, 1.55f, 32f, 52f);
        Vector3 groundPt = _up * (_planet.radius + _groundElev);
        Vector3 dirA = (groundPt - _planet.transform.position).normalized;
        Vector3 dirB = (groundPt + _fwd * 2f - _planet.transform.position).normalized;
        SetLockedDir(dirA);
        var pa = ShootPixels(outDir, "lock_a");
        SetLockedDir(dirB);
        var pb = ShootPixels(outDir, "lock_b");
        SetLockedDir(dirA);
        var pa2 = ShootPixels(outDir, "lock_a2");
        Debug.Log($"[DiagGrass] anchorDiff A~B={Diff01(pa, pb):P2} A~A2={Diff01(pa, pa2):P2}");
        _grass.lockPatchDirection = false;

        // 3) 平视草尖：看草高随机与边界高度
        DiagGroundCam(0f, 0.72f, 4f, 58f);
        ShootTo(outDir, "look_flat");

        // 4) 30m 高空朝海看：水面/沙滩上不允许有草
        DiagGroundCam(0f, 30f, 18f, 55f);
        ShootTo(outDir, "shore_30m");

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        GrassManager.windTimeOverride = -1f;
        AssetDatabase.Refresh();
        Debug.Log("[DiagGrass] done");
        EditorApplication.Exit(0);
    }

    /// <summary>
    /// 诊断：完全按 Demo4 相机实际可达的高度出图（nearAltitude=110m）。
    /// 用来回答「为什么 Demo4 里草地又短又稀」——那是大陆级高度上的亚像素草叶。
    /// </summary>
    public static void DiagDemoView()
    {
        try { RunDiagDemoView(); }
        catch (Exception ex)
        {
            Debug.LogError("[DiagDemoView] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunDiagDemoView()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.depthTextureMode |= DepthTextureMode.Depth;
        _cam.farClipPlane = 200000f;

        _grass.grassShadow = true;
        _grass.windEnabled = false;
        GrassManager.windTimeOverride = 0f;
        GrassManager.logPatchStats = true;
        _grass.lockPatchDirection = false;

        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("no grass vertex");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        _fwd = FindSeawardTangent(_planet, _up);

        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.72f - _fwd * 0.45f + side * 0.20f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        string outDir = Path.Combine(repoRoot, "Build", "diag_demo4");
        Directory.CreateDirectory(outDir);

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;
        _cam.Render();
        System.Threading.Thread.Sleep(800);

        var rigZoom = rig != null ? rig.ZoomProfile : new ZoomProfileCore(_planet.radius);
        rigZoom.RefreshRadius(_planet.radius);
        var pitchUser = rig != null ? rig.pitchUserDeg : 0f;
        float[] ts = { 0f, 0.08f, 0.20f, 0.35f, 0.78f };
        for (int i = 0; i < ts.Length; i++)
        {
            float alt = rigZoom.LogAltitude(ts[i]);
            float pitch = Mathf.Clamp(rigZoom.DefaultPitch(ts[i]) + pitchUser, rigZoom.pitchMin, rigZoom.pitchMax);
            DiagGroundCam(0f, alt, pitch, 52f);
            _cam.Render();
            System.Threading.Thread.Sleep(400);      // 等换档后的采样贴图在后台建好
            ShootTo(outDir, "demo_t" + ts[i].ToString("F2").Replace('.', '_'));
            Debug.Log($"[DiagDemoView] t={ts[i]:F2} alt={alt:F1}m pitch={pitch:F1} lod={_grass.CurrentLodName}");
        }

        // 岸边：验证水面/湖底不长草（数据层水位裁剪）
        float shoreD = FindShoreDistance(_planet, _up, _fwd, 3000f);
        DiagGroundCam(Mathf.Max(0f, shoreD - 25f), 12f, 16f, 55f);
        _cam.Render();
        System.Threading.Thread.Sleep(400);
        ShootTo(outDir, "demo_shore_water");
        Debug.Log($"[DiagDemoView] shore d={shoreD:F0}m lod={_grass.CurrentLodName}");

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        GrassManager.windTimeOverride = -1f;
        AssetDatabase.Refresh();
        Debug.Log("[DiagDemoView] done");
        EditorApplication.Exit(0);
    }

    // ------------------------------------------------------------------ v3.5
    // 山体自然化：噪声轮廓 + 山脊 + 外裙，噪声幅度统一收到 40%（MountainNoiseGain）。
    // 湖岸按用户要求保持 v3.4 原样，不参与本开关。
    // 只在出图进程里把 naturalTerrainMix 置 1，场景文件保持 0（Demo4 不受影响）。
    // 产物：art/探索/数字孪生v3.5/4km/*.png

    /// <summary>v3.5 出图入口：山体轮廓新旧对比、斜视、山脚衔接、星球级远景。</summary>
    public static void CaptureV35()
    {
        try { RunV35(); }
        catch (Exception ex)
        {
            Debug.LogError("[V35] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunV35()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.naturalTerrainMix = 1f;              // 仅本进程：场景文件不动
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.depthTextureMode |= DepthTextureMode.Depth;
        _cam.farClipPlane = 200000f;

        _grass.grassShadow = true;
        _grass.windEnabled = false;
        GrassManager.windTimeOverride = 0f;
        _grass.lockPatchDirection = false;           // 山体附近没有预设草场，让采样贴图跟着镜头

        FindMountainPeak(out Vector3 peakDir, out float peakElev);
        _up = peakDir;
        _groundElev = peakElev;
        _fwd = FindDownhillTangent(_planet, peakDir);

        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.55f - _fwd * 0.50f + side * 0.40f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outDir = Path.Combine(repoRoot, "art", "探索", "数字孪生v3.5", "4km");
        Directory.CreateDirectory(_outDir);

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;
        _cam.Render();
        System.Threading.Thread.Sleep(900);          // 首帧暖机：草场采样贴图在后台建

        Debug.Log($"[V35] peak elev={peakElev:F1}m mix={_planet.naturalTerrainMix}");

        // 1) 斜俯视：山脚轮廓是否还是正圆（俯角 25°，接近人看山的自然视角）
        ShootAerial(peakDir, peakElev, 380f, 25f, 46f, "v35_mountain_new_400m");
        // 2) 斜视：山脊、肩部与坡面
        ShootAerial(peakDir, peakElev, 130f, 20f, 50f, "v35_mountain_new_130m");
        // 3) 山脚：站在山脚回看山体，验证与草地衔接
        ShootFoot(peakDir, peakElev, 300f, 5f, 60f, "v35_mountain_foot_5m");
        // 4) 星球级：与用户截图同量级，看远景下的山体剪影
        ShootAerial(peakDir, peakElev, 1200f, 58f, 40f, "v35_mountain_new_1200m");

        // 5) 旧版对照：同机位同光源，只把混合度降回 0
        _planet.naturalTerrainMix = 0f;
        _planet.Rebuild();
        ShootAerial(peakDir, peakElev, 380f, 25f, 46f, "v35_mountain_old_400m");
        ShootAerial(peakDir, peakElev, 130f, 20f, 50f, "v35_mountain_old_130m");
        ShootAerial(peakDir, peakElev, 1200f, 58f, 40f, "v35_mountain_old_1200m");

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        GrassManager.windTimeOverride = -1f;
        AssetDatabase.Refresh();
        Debug.Log("[V35] done");
        EditorApplication.Exit(0);
    }

    // ------------------------------------------------------------------ 资源层验收
    // 产物：Build/reslayer_check/*.png（临时验收图，不归档）

    /// <summary>v3.6 资源层验收：同一机位拍「资源层开 / 关」，另加一张海岸同框。</summary>
    public static void CaptureResourceLayer()
    {
        try { RunResourceLayer(); }
        catch (Exception ex)
        {
            Debug.LogError("[ResLayer] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunResourceLayer()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.naturalTerrainMix = 1f;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.farClipPlane = 200000f;

        _grass.grassShadow = true;
        _grass.windEnabled = false;
        GrassManager.windTimeOverride = 0f;
        _grass.lockPatchDirection = false;

        FindMountainPeak(out Vector3 peakDir, out float peakElev);
        _up = peakDir;
        _groundElev = peakElev;
        _fwd = FindDownhillTangent(_planet, peakDir);

        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.55f - _fwd * 0.50f + side * 0.40f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outDir = Path.Combine(repoRoot, "Build", "reslayer_check");
        Directory.CreateDirectory(_outDir);

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;
        _cam.Render();
        System.Threading.Thread.Sleep(900);

        Shader.SetGlobalFloat("_ResLayerOn", 1f);
        Shader.SetGlobalVector("_ResLayerMask", Vector4.one);
        _planet.SetTreesVisible(false);

        ShootAerial(peakDir, peakElev, 380f, 25f, 46f, "rl_mountain_400m");
        ShootAerial(peakDir, peakElev, 1200f, 58f, 40f, "rl_mountain_1200m");

        Vector3 shoreDir = FindShorePoint(out float shoreElev);
        ShootAerial(shoreDir, shoreElev, 600f, 55f, 46f, "rl_coast_600m");

        Shader.SetGlobalFloat("_ResLayerOn", 0f);
        _planet.SetTreesVisible(true);
        ShootAerial(peakDir, peakElev, 380f, 25f, 46f, "rl_mountain_400m_off");

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        GrassManager.windTimeOverride = -1f;
        Shader.SetGlobalFloat("_ResLayerOn", 0f);
        AssetDatabase.Refresh();
        Debug.Log("[ResLayer] done");
        EditorApplication.Exit(0);
    }

    /// <summary>v3.6：找一处靠海的干顶点，让森林/肥沃/水同框。</summary>
    static Vector3 FindShorePoint(out float elev)
    {
        Vector3 best = Vector3.up;
        elev = 0f;
        float bestScore = float.MaxValue;
        for (int i = 0; i < _planet.Directions.Length; i++)
        {
            if (_planet.Wet[i]) continue;
            float e = _planet.Elevation[i];
            if (e < 1.5f || e > 14f) continue;
            float shore = _planet.ShoreDistance[i];
            if (shore < 4f || shore > 40f) continue;
            // 取「离海很近但还站在陆地上」的点，视野里海陆各占一半
            float score = Mathf.Abs(shore - 12f) + Mathf.Abs(e - 5f) * 0.5f;
            if (score < bestScore) { bestScore = score; best = _planet.Directions[i].normalized; elev = e; }
        }
        return best;
    }

    /// <summary>v3.5：陆地最高点（山体峰 34~56m，明显高于小丘 8~20m）。</summary>
    static void FindMountainPeak(out Vector3 dir, out float elev)
    {
        dir = Vector3.up;
        elev = 0f;
        for (int i = 0; i < _planet.Directions.Length; i++)
        {
            if (_planet.Wet[i]) continue;
            if (_planet.Elevation[i] > elev)
            {
                elev = _planet.Elevation[i];
                dir = _planet.Directions[i].normalized;
            }
        }
    }

    /// <summary>v3.5：挑一条下坡切向，镜头退到这一侧，山体前面不会被别的山脊挡住。</summary>
    static Vector3 FindDownhillTangent(PlanetManager planet, Vector3 up)
    {
        Vector3 t = Vector3.Cross(Vector3.up, up);
        if (t.sqrMagnitude < 1e-4f) t = Vector3.right;
        t.Normalize();
        Vector3 b = Vector3.Cross(up, t).normalized;
        Vector3 best = t;
        float lowest = float.MaxValue;
        for (int k = 0; k < 24; k++)
        {
            float a = k * Mathf.PI * 2f / 24f;
            Vector3 tangent = (t * Mathf.Cos(a) + b * Mathf.Sin(a)).normalized;
            float e = planet.SampleElevation((up + tangent * 0.10f).normalized);
            if (e < lowest) { lowest = e; best = tangent; }
        }
        return best;
    }

    /// <summary>v3.5：架在 centerDir 上方俯视，用于看轮廓与山脊。</summary>
    static void ShootAerial(Vector3 centerDir, float centerElev, float height, float pitchDeg, float fov, string name)
    {
        Vector3 up = centerDir.normalized;
        Vector3 fwd = Vector3.ProjectOnPlane(_fwd, up).normalized;
        if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.Cross(Vector3.up, up).normalized;
        float pitch = pitchDeg * Mathf.Deg2Rad;
        float back = height / Mathf.Max(0.05f, Mathf.Tan(pitch));
        Vector3 ground = up * (_planet.radius + centerElev);
        Vector3 camPos = ground + up * height - fwd * back;
        SetCam(camPos, ground + up * (height * 0.25f), up, fov, Mathf.Clamp(height * 0.02f, 0.05f, 3f));
        _cam.Render();
        System.Threading.Thread.Sleep(450);          // 等换档后的草场采样贴图在后台建好
        Shoot(name);
    }

    /// <summary>v3.5：从山脚回看山体，验证山脚与草地、沙滩式过渡的衔接。</summary>
    static void ShootFoot(Vector3 peakDir, float peakElev, float distanceM, float eyeHeight, float fov, string name)
    {
        Vector3 up = peakDir.normalized;
        Vector3 fwd = Vector3.ProjectOnPlane(_fwd, up).normalized;
        Vector3 footDir = (up * _planet.radius + fwd * distanceM).normalized;
        var g = _planet.SampleGround(footDir);
        float ground = g.valid ? g.elevation : 0f;
        Vector3 camPos = footDir * (_planet.radius + ground + eyeHeight);
        Vector3 look = up * (_planet.radius + peakElev);
        SetCam(camPos, look, up, fov, 0.1f);
        _cam.Render();
        System.Threading.Thread.Sleep(450);
        Shoot(name);
    }

    /// <summary>
    /// 诊断「深绿色是什么」：同一机位分别关掉 阴影 / 边缘光 / 顶点色 / 草毯，逐项排除。
    /// 产物：Build/diag_demo4/dg_*.png
    /// </summary>
    public static void DiagDeepGreen()
    {
        try { RunDiagDeepGreen(); }
        catch (Exception ex)
        {
            Debug.LogError("[DiagDeepGreen] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }

    static void RunDiagDeepGreen()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null || _cam == null || _grass == null) throw new Exception("scene refs missing");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null) { _atmo.body = _planet; _atmo.Build(); }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.depthTextureMode |= DepthTextureMode.Depth;
        _cam.farClipPlane = 200000f;

        _grass.grassShadow = true;
        _grass.windEnabled = false;
        GrassManager.windTimeOverride = 0f;
        _grass.lockPatchDirection = false;

        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("no grass vertex");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        _fwd = FindSeawardTangent(_planet, _up);

        Vector3 side = Vector3.Cross(_up, _fwd).normalized;
        Vector3 sunPos = (_up * 0.72f - _fwd * 0.45f + side * 0.20f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        string outDir = Path.Combine(repoRoot, "Build", "diag_demo4");
        Directory.CreateDirectory(outDir);

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;
        _cam.Render();
        System.Threading.Thread.Sleep(800);

        var rigZoom = rig != null ? rig.ZoomProfile : new ZoomProfileCore(_planet.radius);
        rigZoom.RefreshRadius(_planet.radius);
        var mat = _planet.landMaterial;
        float rim0 = mat.GetFloat("_RimStrength");
        float vc0 = mat.GetFloat("_UseVertexColor");
        float carpet0 = mat.GetFloat("_GrassCarpet");

        // ---- A. 高空 1032m：逐项关掉一个贡献 ----
        float t = 0.78f;
        float alt = rigZoom.LogAltitude(t);
        float pitch = rigZoom.DefaultPitch(t);
        DiagGroundCam(0f, alt, pitch, 52f);
        _cam.Render(); System.Threading.Thread.Sleep(400);
        ShootTo(outDir, "dg_a_base_1032m");

        QualitySettings.shadows = ShadowQuality.Disable;
        _cam.Render(); System.Threading.Thread.Sleep(60);
        ShootTo(outDir, "dg_b_noshadow");
        QualitySettings.shadows = ShadowQuality.All;

        mat.SetFloat("_RimStrength", 0f);
        _cam.Render(); System.Threading.Thread.Sleep(60);
        ShootTo(outDir, "dg_c_norim");
        mat.SetFloat("_RimStrength", rim0);

        mat.SetFloat("_UseVertexColor", 0f);
        _cam.Render(); System.Threading.Thread.Sleep(60);
        ShootTo(outDir, "dg_d_novertexcolor");
        mat.SetFloat("_UseVertexColor", vc0);

        // 草毯在 1032m 早已按 fwidth 淡出，这里只为确认
        mat.SetFloat("_GrassCarpet", 0f);
        _cam.Render(); System.Threading.Thread.Sleep(60);
        ShootTo(outDir, "dg_e_nocarpet_1032m");
        mat.SetFloat("_GrassCarpet", carpet0);

        // ---- B. 近景 8.4m：草毯开 / 关 ----
        float alt2 = rigZoom.LogAltitude(0.20f);
        float pitch2 = rigZoom.DefaultPitch(0.20f);
        DiagGroundCam(0f, alt2, pitch2, 52f);
        _cam.Render(); System.Threading.Thread.Sleep(400);
        ShootTo(outDir, "dg_f_base_8m");

        mat.SetFloat("_GrassCarpet", 0f);
        _cam.Render(); System.Threading.Thread.Sleep(60);
        ShootTo(outDir, "dg_g_nocarpet_8m");
        mat.SetFloat("_GrassCarpet", carpet0);

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        GrassManager.windTimeOverride = -1f;
        AssetDatabase.Refresh();
        Debug.Log("[DiagDeepGreen] done");
        EditorApplication.Exit(0);
    }

    /// <summary>站在草场上空看前方：offsetFwd 让整个机位沿 _fwd 平移（模拟走动）。</summary>
    static void DiagGroundCam(float offsetFwd, float height, float pitchDeg, float fov)
    {
        Vector3 ground = _up * (_planet.radius + _groundElev);
        float pitch = pitchDeg * Mathf.Deg2Rad;
        float back = height / Mathf.Tan(pitch);
        Vector3 camPos = ground + _up * height - _fwd * (back - offsetFwd);
        Vector3 lookDir = (_fwd * Mathf.Cos(pitch) - _up * Mathf.Sin(pitch)).normalized;
        SetCam(camPos, camPos + lookDir * 5000f, _up, fov, Mathf.Clamp(height * 0.02f, 0.05f, 3f));
    }

    static void ShootTo(string dir, string name)
    {
        ShootPixels(dir, name);
    }

    static void SetLockedDir(Vector3 dir)
    {
        _grass.lockPatchDirection = true;
        _grass.lockedPatchDirection = dir;
    }

    /// <summary>两个画面的差异像素占比（每通道差值合计 > 24 记为不同）。</summary>
    static float Diff01(Color32[] a, Color32[] b)
    {
        if (a == null || b == null || a.Length != b.Length) return 1f;
        int diff = 0;
        for (int i = 0; i < a.Length; i++)
        {
            int d = Mathf.Abs(a[i].r - b[i].r) + Mathf.Abs(a[i].g - b[i].g) + Mathf.Abs(a[i].b - b[i].b);
            if (d > 24) diff++;
        }
        return diff / (float)a.Length;
    }

    static Color32[] ShootPixels(string dir, string name)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(_rt.width, _rt.height, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, _rt.width, _rt.height), 0, 0);
        tex.Apply();
        if (!string.IsNullOrEmpty(name))
        {
            string file = Path.Combine(dir, name + ".png");
            File.WriteAllBytes(file, tex.EncodeToPNG());
            Debug.Log("[DiagGrass] saved " + file);
        }
        var px = tex.GetPixels32();
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        return px;
    }

    static void RunV32(bool withVideo)
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        var sunGo = GameObject.Find("Sun");
        _sun = sunGo != null ? sunGo.GetComponent<Light>() : null;
        if (_planet == null) throw new Exception("PlanetManager not found");
        if (_cam == null) throw new Exception("Main Camera not found");
        if (_grass == null) throw new Exception("GrassManager not found");

        var rig = _cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        _planet.radius = 2000f;
        _planet.subdivisions = 8;
        _planet.landMaterial.SetFloat("_Radius", _planet.radius);
        _planet.landMaterial.SetFloat("_WaterLevel", _planet.waterLevel);
        _planet.Rebuild();
        if (_atmo != null)
        {
            _atmo.body = _planet;
            _atmo.glowWidth = 0.09f;
            _atmo.densityScaleHeight = 0.20f;
            _atmo.Build();
        }

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.depthTextureMode |= DepthTextureMode.Depth;
        _cam.farClipPlane = 200000f;

        // 草高改造 + 风场：打开草影与风，出图即最终形态
        _grass.grassShadow = true;
        _grass.windEnabled = true;
        _grass.windStrength = 0.24f;

        int gi = FindGrassPatchVertex(_planet);
        if (gi < 0) throw new Exception("找不到连续草地顶点");
        _up = _planet.Directions[gi].normalized;
        _groundElev = _planet.Elevation[gi];
        _fwd = FindSeawardTangent(_planet, _up);

        _grass.lockPatchDirection = true;
        _grass.lockedPatchDirection = _up;
        LockGrassAndSun(_up, _fwd);

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outDir = Path.Combine(repoRoot, "art", "探索", "数字孪生v3.2", "4km");
        Directory.CreateDirectory(_outDir);

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;

        var patch = _planet.SampleGround(_up);
        Debug.Log($"[V32] patch elev={_groundElev:F1} grass={patch.grass:F2} fert={patch.fertility:F2} " +
                  $"lat={Mathf.Asin(Mathf.Clamp(_up.y, -1f, 1f)) * Mathf.Rad2Deg:F1}");

        // 1) 星球总预览：看草原大陆
        Vector3 overviewPos = _up * (_planet.radius * 3.6f);
        SetCam(overviewPos, Vector3.zero, _up, 39.6f, 0.5f);
        Shoot("v32_planet_overview");

        // 2) 草原平视：镜头在草尖上方一点、几乎水平，草尖高低差异在天空背景上更清楚
        LookAtPatchV32(0.72f, 4f, 58f, "v32_grass_flat");

        // 3) 两张近景：中近景看草叶高低 + 人眼高度俯看整片草的层次
        LookAtPatchV32(0.95f, 18f, 58f, "v32_near_ground");
        LookAtPatchV32(1.55f, 32f, 52f, "v32_near_eye");

        // 4) 草原 / 普通土壤交界：逐渐变矮 + 逐渐稀疏
        ShootBoundaryV32();

        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);

        // 5) 15 秒风场视频
        if (withVideo) CaptureWindVideoV32();

        AssetDatabase.Refresh();
        EditorApplication.Exit(0);
    }

    /// <summary>v3.2 近景：和 LookAtPatch 相同，但草场锁定点可能不在镜头正下方，用锁定方向算地面。</summary>
    static void LookAtPatchV32(float height, float pitchDeg, float fov, string name)
    {
        Vector3 ground = _up * (_planet.radius + _groundElev);
        float pitch = pitchDeg * Mathf.Deg2Rad;
        float back = height / Mathf.Tan(pitch);
        Vector3 camPos = ground + _up * height - _fwd * back;
        Vector3 lookDir = (_fwd * Mathf.Cos(pitch) - _up * Mathf.Sin(pitch)).normalized;
        SetCam(camPos, camPos + lookDir * 5000f, _up, fov, Mathf.Clamp(height * 0.02f, 0.05f, 3f));
        Shoot(name);
    }

    /// <summary>找一条草→土的过渡带，镜头站在草一侧、朝普通土壤方向平视。</summary>
    static void ShootBoundaryV32()
    {
        int n = _planet.Directions.Length;
        int stride = Mathf.Max(1, n / 1500);
        int best = -1;
        float bestScore = -1f;
        Vector3 bestToward = Vector3.zero;
        float bestGrass = 0f;
        float bestSoilDist = 0f;

        for (int i = 0; i < n; i += stride)
        {
            Vector3 d = _planet.Directions[i];
            if (d.z < 0.10f) continue;
            var s = _planet.SampleGround(d);
            // 只找“草原→荒漠土”的边界，排除海岸线（离岸距离必须够远）
            if (!s.valid || s.grass < 0.35f || s.grass > 0.62f || s.shoreDist < 220f) continue;

            Vector3 t = Vector3.Cross(Vector3.up, d);
            if (t.sqrMagnitude < 1e-4f) continue;
            t.Normalize();
            Vector3 b = Vector3.Cross(d, t).normalized;
            float minG = 2f, maxG = -1f;
            Vector3 toward = t;
            bool coastal = false;
            for (int k = 0; k < 8; k++)
            {
                float a = k * Mathf.PI * 0.25f;
                Vector3 tan = (t * Mathf.Cos(a) + b * Mathf.Sin(a)).normalized;
                Vector3 nd = (d + tan * 0.015f).normalized;   // 约 30m 外
                var ns = _planet.SampleGround(nd);
                if (ns.shoreDist < 120f) coastal = true;
                if (ns.grass < minG) { minG = ns.grass; toward = tan; }
                if (ns.grass > maxG) maxG = ns.grass;
            }
            if (coastal) continue;

            // 只接受“缓过渡”：从当前点走到完全无草需要 40~180m，
            // 这样一张图里才能同时看到草变矮、变稀、最后露出裸土。
            float soilDist = 0f;
            for (float dd = 6f; dd <= 200f; dd += 6f)
            {
                Vector3 nd = (d + toward * (dd / _planet.radius)).normalized;
                if (_planet.SampleGround(nd).grass < 0.06f) { soilDist = dd; break; }
            }
            if (soilDist < 40f || soilDist > 180f) continue;

            float score = (maxG - minG) + (1f - Mathf.Abs(s.grass - 0.48f) * 4f) * 0.8f
                        + Mathf.Min(soilDist, 120f) / 120f * 0.5f;
            if (score > bestScore)
            {
                bestScore = score;
                best = i;
                bestToward = toward;
                bestGrass = s.grass;
                bestSoilDist = soilDist;
            }
        }

        if (best < 0)
        {
            Debug.LogWarning("[V32] 找不到草地/土壤交界，跳过边界图");
            return;
        }

        Vector3 up = _planet.Directions[best].normalized;
        float elev = _planet.Elevation[best];
        Vector3 ground = up * (_planet.radius + elev);
        Vector3 towardSoil = (bestToward - up * Vector3.Dot(bestToward, up)).normalized;

        // 草场必须锁到这个交界点：否则草还留在原来的锁定草场，图上只剩地表颜色
        LockGrassAndSun(up, towardSoil);

        // 量一下沿这个方向走多远才彻底没有草，镜头就压在那之前 12m，草变矮变稀才看得清
        float distToSoil = bestSoilDist;

        // 站在过渡带靠草的一侧：近处草密而高，越往前越矮越稀，最后是裸土
        float height = 0.90f;
        float pitch = 8f * Mathf.Deg2Rad;
        Vector3 soilPoint = ground + towardSoil * distToSoil;
        Vector3 camPos = soilPoint - towardSoil * Mathf.Min(45f, distToSoil * 0.9f) + up * height;
        Vector3 lookDir = (towardSoil * Mathf.Cos(pitch) - up * Mathf.Sin(pitch)).normalized;
        SetCam(camPos, camPos + lookDir * 5000f, up, 62f, 0.05f);

        Debug.Log($"[V32] boundary idx={best} grass={bestGrass:F2} score={bestScore:F2} " +
                  $"soilDist={distToSoil:F1} lat={Mathf.Asin(Mathf.Clamp(up.y, -1f, 1f)) * Mathf.Rad2Deg:F1}");
        Shoot("v32_grass_edge");

        // 恢复草原主草场，后面录视频还用原取景
        LockGrassAndSun(_up, _fwd);
    }

    /// <summary>把草场锁到指定球面点，并让阳光从镜头后上方来（每个镜头单独摆光，避免背光发黑）。</summary>
    static void LockGrassAndSun(Vector3 up, Vector3 fwd)
    {
        _grass.lockPatchDirection = true;
        _grass.lockedPatchDirection = up;
        Vector3 side = Vector3.Cross(up, fwd).normalized;
        Vector3 sunPos = (up * 0.72f - fwd * 0.45f + side * 0.20f).normalized;
        if (_sun != null) _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        _grass.sunDirection = sunPos;
    }

    /// <summary>15 秒风场视频：低空缓慢前推，风场时间按固定步长推进（与渲染耗时无关）。</summary>
    static void CaptureWindVideoV32()
    {
        Directory.CreateDirectory(WindFrameDir);
        foreach (var f in Directory.GetFiles(WindFrameDir, "f_*.png")) File.Delete(f);

        _rt = new RenderTexture(VideoWidth, VideoHeight, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;

        Vector3 ground = _up * (_planet.radius + _groundElev);
        var tex = new Texture2D(VideoWidth, VideoHeight, TextureFormat.RGB24, false, false);
        float height = 1.0f;
        float pitch = 8f * Mathf.Deg2Rad;
        float back = height / Mathf.Tan(pitch);

        for (int i = 0; i < WindVideoFrames; i++)
        {
            float t = i / (WindVideoFps - 0f);          // 0 ~ 15s
            // 沿草场缓慢前推 6m，镜头不抖，风摆才是画面主动作
            Vector3 origin = ground - _fwd * (back + Mathf.Lerp(0f, 6f, t / 15f));
            SetCam(origin + _up * height,
                   origin + _up * height + (_fwd * Mathf.Cos(pitch) - _up * Mathf.Sin(pitch)) * 5000f,
                   _up, 55f, 0.05f);

            GrassManager.windTimeOverride = t;            // 固定步长：450 帧正好 15 秒
            if (_atmo != null) _atmo.UpdateView(_cam, _sun);
            _cam.Render();
            RenderTexture.active = _rt;
            tex.ReadPixels(new Rect(0, 0, VideoWidth, VideoHeight), 0, 0);
            tex.Apply();
            File.WriteAllBytes(Path.Combine(WindFrameDir, $"f_{i:0000}.png"), tex.EncodeToPNG());
            RenderTexture.active = null;
        }

        GrassManager.windTimeOverride = -1f;
        UnityEngine.Object.DestroyImmediate(tex);
        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        Debug.Log("[V32] wind frames saved to " + WindFrameDir);
    }

    static void CaptureVideo()
    {
        Directory.CreateDirectory(FrameDir);
        foreach (var f in Directory.GetFiles(FrameDir, "f_*.png")) File.Delete(f);

        _rt = new RenderTexture(VideoWidth, VideoHeight, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        _rt.Create();
        _cam.targetTexture = _rt;

        const float highAlt = 5200f;   // 离地高度 ≈ 3.6R 处看全貌
        const float lowAlt = 1.15f;
        Vector3 ground = _up * (_planet.radius + _groundElev);
        var tex = new Texture2D(VideoWidth, VideoHeight, TextureFormat.RGB24, false, false);

        for (int i = 0; i < VideoFrames; i++)
        {
            float t = i / (VideoFrames - 1f);
            float u = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t / 0.92f));   // 起落都放缓，最后 8% 贴地
            // 高度按 u^1.45 下降：前半段慢慢靠近星球，后半段才扎进草原
            float alt = Mathf.Exp(Mathf.Lerp(Mathf.Log(highAlt), Mathf.Log(lowAlt), Mathf.Pow(u, 1.45f)));
            // 俯角全程连续变大：中段就已经斜看出去，能看到海岸线而不是一路垂直俯视的绿色噪点
            float tilt = Mathf.Lerp(2f, 78f, Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t / 0.90f)));
            float fov = Mathf.Lerp(39.6f, 62f, Mathf.SmoothStep(0f, 1f, u));

            float back = alt * Mathf.Tan(tilt * Mathf.Deg2Rad);
            Vector3 camPos = ground + _up * alt - _fwd * back;   // 内陆一侧起降，全程朝海
            // 看向草场略上方：中段下降时能把远处海岸线留在画面里
            SetCam(camPos, ground + _up * (alt * 0.35f), _up, fov, Mathf.Clamp(alt * 0.02f, 0.05f, 3f));

            if (_atmo != null) _atmo.UpdateView(_cam, _sun);
            _cam.Render();
            RenderTexture.active = _rt;
            tex.ReadPixels(new Rect(0, 0, VideoWidth, VideoHeight), 0, 0);
            tex.Apply();
            File.WriteAllBytes(Path.Combine(FrameDir, $"f_{i:0000}.png"), tex.EncodeToPNG());
            RenderTexture.active = null;
        }

        UnityEngine.Object.DestroyImmediate(tex);
        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        Debug.Log("[PlanetGrassCapture] video frames saved to " + FrameDir);
    }

    static void SetCam(Vector3 pos, Vector3 look, Vector3 up, float fov, float near)
    {
        _cam.transform.position = pos;
        Vector3 dir = (look - pos).normalized;
        _cam.transform.rotation = Quaternion.LookRotation(dir, up);
        _cam.fieldOfView = fov;
        _cam.nearClipPlane = near;
        _cam.farClipPlane = 200000f;
    }

    /// <summary>
    /// 相机站在草场内陆一侧、朝海俯看（pitch 为低头角度：90°=垂直向下，0°=平视）。
    /// 这样画面自上而下依次是海 → 沙滩 → 草原，而不是一整屏纯绿。
    /// </summary>
    static void LookAtPatch(float height, float pitchDeg, float fov, string name)
    {
        Vector3 ground = _up * (_planet.radius + _groundElev);
        float pitch = pitchDeg * Mathf.Deg2Rad;
        float back = height / Mathf.Tan(pitch);          // 相机到草场中心的水平距离（内陆侧）
        Vector3 camPos = ground + _up * height - _fwd * back;
        Vector3 lookDir = (_fwd * Mathf.Cos(pitch) - _up * Mathf.Sin(pitch)).normalized;
        SetCam(camPos, camPos + lookDir * 5000f, _up, fov, Mathf.Clamp(height * 0.02f, 0.05f, 3f));
        Shoot(name);
    }

    /// <summary>草场处切平面朝海的方向（切平面若干方向里 240m 外离水最近的那个）。</summary>
    static Vector3 FindSeawardTangent(PlanetManager planet, Vector3 up) => FindSeawardTangent(planet, up, 24);

    static Vector3 FindSeawardTangent(PlanetManager planet, Vector3 up, int count)
    {
        Vector3 t = Vector3.Cross(Vector3.up, up);
        if (t.sqrMagnitude < 1e-4f) t = Vector3.right;
        t.Normalize();
        Vector3 b = Vector3.Cross(up, t).normalized;

        Vector3 bestDir = t;
        float bestShore = float.MaxValue;
        for (int k = 0; k < count; k++)
        {
            float a = k * Mathf.PI * 2f / count;
            Vector3 tangent = (t * Mathf.Cos(a) + b * Mathf.Sin(a)).normalized;
            Vector3 dir = (up + tangent * 0.12f).normalized;   // 约 240m 外
            int vi = planet.FindNearestVertex(dir);
            float shore = (vi >= 0 && planet.ShoreDistance != null) ? planet.ShoreDistance[vi] : 99999f;
            if (shore < bestShore) { bestShore = shore; bestDir = tangent; }
        }
        return bestDir;
    }

    /// <summary>沿某个切向找第一个水面（数据层 wet / 高程≤水位），返回距离（米）。</summary>
    static float FindShoreDistance(PlanetManager planet, Vector3 up, Vector3 fwd, float maxD)
    {
        for (float d = 10f; d <= maxD; d += 5f)
        {
            Vector3 dir = (up * planet.radius + fwd * d).normalized;
            var g = planet.SampleGround(dir);
            if (!g.valid) continue;
            if (g.wet || g.elevation <= planet.waterLevel + 0.35f) return d;
        }
        return maxD;
    }

    /// <summary>
    /// 挑一块“周围也长草”的点，避免把镜头架在草地边缘的斑块上。
    /// 关键约束：镜头看向海的方向 150m 内不能有松树（否则近景全被树挡住，看不到草原和海岸）。
    /// 树太密时会按 2 档放宽离岸要求，保证一定能选到点。
    /// </summary>
    static int FindGrassPatchVertex(PlanetManager planet)
    {
        int n = planet.Directions.Length;
        int stride = Mathf.Max(1, n / 6000);

        // 先缓存树的方向，避免在 6000 个候选 × 1.2 万棵树里反复取 List
        var treeDirs = new Vector3[planet.TreeCount];
        for (int ti = 0; ti < treeDirs.Length; ti++) treeDirs[ti] = planet.TreeDirection(ti);

        // 离岸距离门槛逐档放宽：优先“草原深处”，实在没有就退到“稍近海”
        float[] shoreTiers = { 110f, 60f, 0f };
        int best = -1;
        float bestScore = float.MinValue;
        float bestShore = 0f, bestFwdClear = 0f;

        foreach (float shoreMin in shoreTiers)
        {
            for (int i = 0; i < n; i += stride)
            {
                Vector3 d = planet.Directions[i];
                if (d.z < 0.15f) continue;                 // 取朝前的半球，全貌图更好看
                if (!planet.IsGrassVertex(i)) continue;

                float shore = planet.ShoreDistance != null ? planet.ShoreDistance[i] : 99999f;
                if (shore < shoreMin) continue;             // 太靠海：草场会被沙滩截断

                Vector3 ti = Vector3.Cross(Vector3.up, d);
                if (ti.sqrMagnitude < 1e-4f) continue;
                ti.Normalize();
                Vector3 bi = Vector3.Cross(d, ti).normalized;

                int hit = 0;
                for (int k = 0; k < 8; k++)
                {
                    float a = k * 0.7853982f;
                    float r = (k % 2 == 0) ? 0.055f : 0.022f;   // 约 110m / 44m
                    Vector3 nd = (d + (ti * Mathf.Cos(a) + bi * Mathf.Sin(a)) * r).normalized;
                    int ni = planet.FindNearestVertex(nd);
                    if (ni >= 0 && planet.IsGrassVertex(ni)) hit++;
                }
                if (hit < 3) continue;

                // 镜头朝向：切平面 12 个方向里 240m 外离水最近的那个
                Vector3 fwd = FindSeawardTangent(planet, d, 12);

                // 只看“朝海那一侧”的树：树在身后不影响画面
                float frontTreeDist = 99999f;
                for (int tj = 0; tj < treeDirs.Length; tj++)
                {
                    Vector3 td = treeDirs[tj];
                    float dotFwd = Vector3.Dot(td, fwd);
                    if (dotFwd < 0.30f) continue;           // 不在镜头前方 72° 范围内
                    float ang = Mathf.Acos(Mathf.Clamp(Vector3.Dot(td, d), -1f, 1f)) * planet.radius;
                    if (ang < frontTreeDist) frontTreeDist = ang;
                }
                float fwdClear = Mathf.Clamp01(frontTreeDist / 160f);
                // 前两档严格要求镜头前方 145m 无树；最后一档（shore=0）放宽，保证一定选到点
                if (shoreMin > 0f && fwdClear < 0.90f) continue;

                float relief = planet.Relief != null ? planet.Relief[i] : 0f;
                // 离岸约 230m 最好：低空镜头里能看到草原尽头和海岸线
                float coast = 1f - Mathf.Clamp01(Mathf.Abs(shore - 230f) / 260f);
                float score = hit * 2.0f + coast * 3.0f + fwdClear * 5f - relief * 0.35f;
                if (score > bestScore)
                {
                    bestScore = score;
                    best = i;
                    bestShore = shore;
                    bestFwdClear = fwdClear;
                }
            }
            if (best >= 0) break;   // 当前档已有候选，不再放宽
        }

        if (best >= 0)
            Debug.Log($"[PlanetGrassCapture] grass patch dir={planet.Directions[best]} elev={planet.Elevation[best]:F1} " +
                      $"shore={bestShore:F0} fwdClear={bestFwdClear:F2} hitScore={bestScore:F1} trees={treeDirs.Length}");
        return best;
    }

    /// <summary>
    /// 唯一的出图入口：先把所有“依赖相机状态”的对象（大气壳层、天空穹顶）刷新到当前相机，
    /// 再 Render。任何新增镜头都必须走这里，否则就会像 v3.0 全貌图那样把大气丢掉。
    /// </summary>
    static void Shoot(string name)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply();
        VerifyAtmosphere(tex, name);
        string file = Path.Combine(_outDir, name + ".png");
        File.WriteAllBytes(file, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        Debug.Log("[PlanetGrassCapture] saved " + file);
    }

    /// <summary>
    /// 大气硬校验：只要星球完整落在画面内，行星边缘外 4%~10% 半径处必须出现明显蓝色辉光，
    /// 否则直接抛异常终止出图——防止再次出现“大气忘了驱动、画面却照常产出”的静默失败。
    /// </summary>
    static void VerifyAtmosphere(Texture2D tex, string shotName)
    {
        Vector3 center = _planet.transform.position;
        float d = Vector3.Distance(_cam.transform.position, center);
        if (d < _planet.radius * 1.6f) return;      // 贴地镜头：星球占满画面，无从判定

        Vector3 sp = _cam.WorldToScreenPoint(center);
        if (sp.z <= 0f) return;
        float theta = Mathf.Asin(Mathf.Clamp(_planet.radius / d, 0f, 1f));
        float rPix = Mathf.Tan(theta) / Mathf.Tan(_cam.fieldOfView * 0.5f * Mathf.Deg2Rad) * (tex.height * 0.5f);
        if (rPix * 1.14f > tex.width * 0.5f) return; // 边缘被裁掉，判不了

        float cx = sp.x;
        float cy = sp.y;
        float maxB = 0f, maxR = 0f;
        for (float f = 1.04f; f <= 1.101f; f += 0.02f)
        {
            for (int k = 0; k < 16; k++)
            {
                float a = k * Mathf.PI * 2f / 16f;
                int x = Mathf.RoundToInt(cx + Mathf.Cos(a) * rPix * f);
                int y = Mathf.RoundToInt(cy + Mathf.Sin(a) * rPix * f);
                if (x < 0 || y < 0 || x >= tex.width || y >= tex.height) continue;
                Color c = tex.GetPixel(x, y);
                maxB = Mathf.Max(maxB, c.b);
                maxR = Mathf.Max(maxR, c.r);
            }
        }
        Debug.Log($"[AtmoCheck] {shotName} limbR={rPix:F0}px haloMaxB={maxB:F3} haloMaxR={maxR:F3}");
        if (maxB < 0.08f || maxB < maxR * 1.15f)
            throw new Exception($"[AtmoCheck] {shotName} 大气辉光缺失（maxB={maxB:F3} maxR={maxR:F3}）：检查 AtmosphereManager.UpdateView 是否在 Render 前被调用");
    }
}
