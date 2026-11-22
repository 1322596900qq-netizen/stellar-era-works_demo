using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// v3.8 草地 GPU 基准：量 450m / 100m / 贴地三个典型视角下的一帧草地渲染耗时。
/// 450m 是远景模糊档（每根 1 个三角形、风摆为 0），100m 是近景详细档的临界点，
/// 2m 是最大缩放、俯角 20° 的贴地视角；600m 作为空场基线（不画草）。
/// 只在独立播放器中运行：StellarEraWorksDemo.exe -grassbench
/// 结果写到可执行文件旁的 grass_v38_bench.md。
/// </summary>
public class GrassBenchmarkTool : MonoBehaviour
{
    public GrassManager grass;
    public Camera cam;

    const int W = 1920;
    const int H = 1080;

    /// <summary>测量高度（米）：0 项是空场基线，其余对应设计文档里的观测视角（248m 是用户实机高度）。</summary>
    static readonly float[] Heights = { 600f, 400f, 300f, 248f, 150f, 100f, 53f, 2f };

    /// <summary>对应俯角（度）：248m 用用户实机 HUD 的 59.3°，100m/53m 中景，2m 最大缩放贴地 20°。</summary>
    static readonly float[] Pitches = { 73f, 73f, 73f, 59.3f, 55f, 55f, 55f, 20f };

    /// <summary>每项的空场基线 GPU 时间（毫秒），由 600m 无草视角测得。</summary>
    float _baseline = -1f;
    /// <summary>进程内只跑一次，避免自动挂载与场景里的组件各跑一遍。</summary>
    static bool _started;

    /// <summary>截图左上角的实测位姿标签（镜头真实离地高度与俯角），由 Shot/ShotNadir 写入。</summary>
    string _shotLabel;
    /// <summary>实测位姿标签的 IMGUI 样式（白字 20px），首次 OnGUI 时创建。</summary>
    GUIStyle _labelStyle;

    /// <summary>是否处于星球模式（Demo4 的 4km 星球地表）。</summary>
    bool PlanetMode => grass != null && grass.planetMode && grass.planet != null;

    /// <summary>锁定的草场中心方向（世界单位向量，从球心指向地面）。</summary>
    Vector3 _patchUp = Vector3.up;
    /// <summary>锁定草场中心点的地表高程（米）。</summary>
    float _patchElev;

    /// <summary>带 -grassbench 启动时自动挂载，避免依赖场景里的组件引用。</summary>
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void AutoBoot()
    {
        bool on = false;
        foreach (var a in Environment.GetCommandLineArgs())
            if (a == "-grassbench") { on = true; break; }
        if (!on || _started) return;
        var go = new GameObject("GrassBenchmarkTool(Auto)");
        DontDestroyOnLoad(go);   // 基准要跨主菜单 → Demo4 切场景存活
        var bench = go.AddComponent<GrassBenchmarkTool>();
        bench.grass = FindObjectOfType<GrassManager>();
        bench.cam = FindCam();
    }

    /// <summary>找主渲染相机：Camera.main 为空时（场景相机没打 MainCamera 标签）退回 depth 最大的启用相机。</summary>
    /// <returns>可用相机；场景中没有任何相机时返回 null。</returns>
    static Camera FindCam()
    {
        var main = Camera.main;
        if (main != null) return main;
        Camera best = null;
        foreach (var c in FindObjectsOfType<Camera>())
        {
            if (!c.isActiveAndEnabled) continue;
            if (best == null || c.depth > best.depth) best = c;
        }
        return best;
    }

    /// <summary>补全引用并在独立播放器里启动测量协程。</summary>
    /// <returns>void；编辑器内或未带 -grassbench 时直接返回。</returns>
    void Start()
    {
        if (Application.isEditor || _started) return;
        bool enabledByArgs = false;
        foreach (var a in Environment.GetCommandLineArgs())
            if (a == "-grassbench") { enabledByArgs = true; break; }
        if (!enabledByArgs) return;
        _started = true;
        StartCoroutine(BootWait());
    }

    /// <summary>等待场景就绪：Demo4 由启动流程异步载入，AutoBoot 执行时 GrassManager / Camera 可能还没创建。</summary>
    /// <returns>协程枚举器；超时未就绪时记录错误并退出。</returns>
    IEnumerator BootWait()
    {
        float t0 = Time.realtimeSinceStartup;
        bool sceneLoaded = false;
        while ((grass == null || cam == null) && Time.realtimeSinceStartup - t0 < 180f)
        {
            // 启动场景是主菜单，基准必须自己进入 Demo4 才能拿到 GrassManager
            if (!sceneLoaded && Time.realtimeSinceStartup - t0 > 3f)
            {
                sceneLoaded = true;
                if (Application.CanStreamedLevelBeLoaded("Demo4PlanetTerrain"))
                    SceneManager.LoadScene("Demo4PlanetTerrain");
            }
            if (grass == null) grass = FindObjectOfType<GrassManager>();
            if (cam == null) cam = FindCam();
            yield return null;
        }
        if (grass == null || cam == null)
        {
            Debug.LogError("[GrassBench] 缺少 GrassManager / Camera");
            Application.Quit();
            yield break;
        }
        yield return StartCoroutine(Run());
    }

    /// <summary>主流程：接管相机 -> 等地形生成 -> 逐个高度采集 GPU 帧时间 -> 写报告 -> 退出。</summary>
    /// <returns>协程枚举器。</returns>
    IEnumerator Run()
    {
        Screen.SetResolution(W, H, false);
        QualitySettings.vSyncCount = 0;
        Application.targetFrameRate = -1;
        QualitySettings.antiAliasing = 0;
        QualitySettings.shadows = ShadowQuality.Disable;

        cam.fieldOfView = 60f;
        // 场景里的镜头控制器每帧会覆盖位置，基准必须自己接管相机。
        // 注意：PlanetCameraManager 可能挂在父物体上，必须停掉场景里的全部实例，否则 LateUpdate 会把位姿改回去。
        foreach (var r in FindObjectsOfType<PlanetCameraManager>()) r.enabled = false;
        // Demo4 的 HUD 读的是 PlanetCameraManager 的内部状态，停掉后数字会过期；隐藏它，改由本工具绘制实测高度。
        foreach (var page in FindObjectsOfType<Demo4PlanetPage>()) page.enabled = false;

        if (PlanetMode)
        {
            float waitStart = Time.realtimeSinceStartup;
            while (grass.planet != null && !grass.planet.IsBuilt && Time.realtimeSinceStartup - waitStart < 120f)
                yield return null;
            PickPlanetPatch();
        }

        // 草影关掉，只量草地本身的几何与风场开销
        grass.extraDepthPass = false;
        grass.windEnabled = true;

        yield return new WaitForSeconds(2f);

        var sb = new StringBuilder();
        sb.AppendLine("# v3.9 草地分档 GPU 性能（248m / 150m / 100m / 贴地）");
        sb.AppendLine();
        sb.AppendLine($"- GPU: {SystemInfo.graphicsDeviceName}");
        sb.AppendLine($"- 输出分辨率: {Screen.width}×{Screen.height}，VSync off，MSAA off");
        sb.AppendLine($"- 计时: FrameTimingManager 的 gpuFrameTime，每项采集 2 秒；基线为 600m 无草视角");
        sb.AppendLine($"- 三角形上限: {grass.maxTriangles}");
        sb.AppendLine($"- 场景: 4km 星球地表（半径 2000m / 8 级细分），草场锁定在同一块连续草地");
        sb.AppendLine("- 档位规则: ≥450m 无草；450~100m 整屏 1 个三角形、不剔除；<100m 圆内 3 个三角形、圆外 1 个，100~110m 窄混合");
        sb.AppendLine("- 说明：相对基线 = 该视角 GPU 均值 − 600m 空场均值，即草地本身的净开销。");
        sb.AppendLine();
        sb.AppendLine("| 视角 | 相机离地(m) | 档位 | 贴图边长(m) | 每根三角形 | 草叶数 | 三角形数 | 近景三角形 | 模糊三角形 | GPU均值(ms) | 相对基线(ms) | P95(ms) | 平均FPS |");
        sb.AppendLine("|---|---|---|---|---|---|---|---|---|---|---|---|---|");

        _baseline = -1f;
        for (int i = 0; i < Heights.Length; i++)
            yield return MeasureConfig(sb, Heights[i], Pitches[i], i == 0);

        string path = Path.Combine(Application.dataPath, "..", "grass_v39_bench.md");
        File.WriteAllText(path, sb.ToString());
        Debug.Log("[GrassBench] saved " + path);

        // 留各档视角截图：248m 验证「必须看得见模糊草」，150m 验证 100m 以上没有圆盘，
        // 53m 验证圆环边界是否自然，贴地验证叶形与密度
        yield return Shot(400f, 73f, "grass_v39_400m.png");
        yield return Shot(300f, 73f, "grass_v39_300m.png");
        yield return Shot(248f, 59.3f, "grass_v39_248m.png");
        yield return Shot(150f, 55f, "grass_v39_150m.png");
        yield return Shot(100f, 55f, "grass_v39_100m.png");
        yield return Shot(53f, 55f, "grass_v39_53m.png");
        // v3.9.2：还原实际游玩视角——相机在草场正上方（星下点），俯角 44.9° 前视，
        // 这样草场中心在画面下方而不是正中，用来验收「低于100米能看见草」。
        yield return ShotNadir(66.8f, 44.9f, "grass_v39_real_66m.png");
        yield return ShotNadir(150f, 45f, "grass_v39_real_150m.png");
        yield return Shot(2f, 20f, "grass_v39_player.png");

        // 用户指定的四个高度区间验收图（实际游玩视角，俯角 55°）
        yield return ShotNadir(350f, 55f, "grass_range_400_300m.png");
        yield return ShotNadir(250f, 55f, "grass_range_300_200m.png");
        yield return ShotNadir(150f, 55f, "grass_range_200_100m.png");
        yield return ShotNadir(60f, 55f, "grass_range_100_20m.png");

        // v3.11：用户实机反馈的那个视角（37.4m / 33.2°），必须能看见草
        yield return ShotNadir(37.4f, 33.2f, "grass_range_37m.png");
        yield return ShotNadir(37.4f, 55f, "grass_range_37m_steep.png");

        // v3.12：用户反馈「三层圆环」的那个视角（60.1m / 45.6°），用来验收圆环是否消失
        yield return ShotNadir(60.1f, 45.6f, "grass_v312_ring_60m.png");
        yield return ShotNadir(60.1f, 45.6f, "grass_v312_ring_60m_b.png");
        yield return ShotNadir(25f, 45.6f, "grass_v312_ring_25m.png");

        Application.Quit();
    }

    /// <summary>把相机摆到指定高度/俯角，等一帧稳定后截图。</summary>
    /// <param name="height">相机离地高度（米）。</param>
    /// <param name="pitch">俯角（度）。</param>
    /// <param name="fileName">截图文件名（写到 exe 同级目录）。</param>
    /// <returns>协程枚举器。</returns>
    IEnumerator Shot(float height, float pitch, string fileName)
    {
        PlaceCamera(height, pitch);
        SetShotLabel();
        yield return new WaitForSeconds(0.8f);
        ScreenCapture.CaptureScreenshot(Path.Combine(Application.dataPath, "..", fileName));
        yield return new WaitForSeconds(0.4f);
    }

    /// <summary>实际游玩视角截图：相机在草场正上方（星下点），按指定俯角前视。</summary>
    /// <param name="height">相机离地高度（米）。</param>
    /// <param name="pitch">俯角（度，相对地平向下为正）。</param>
    /// <param name="fileName">截图文件名（写到 exe 同级目录）。</param>
    /// <returns>协程枚举器。</returns>
    IEnumerator ShotNadir(float height, float pitch, string fileName)
    {
        PlaceCameraNadir(height, pitch);
        SetShotLabel();
        yield return new WaitForSeconds(0.8f);
        ScreenCapture.CaptureScreenshot(Path.Combine(Application.dataPath, "..", fileName));
        yield return new WaitForSeconds(0.4f);
    }

    /// <summary>按相机实际位姿计算离地高度与俯角，写到截图标签上，避免用「过期 HUD」自证。</summary>
    /// <returns>void；会写入 _shotLabel 并打一条日志。</returns>
    void SetShotLabel()
    {
        var p = grass.planet;
        Vector3 up = _patchUp;
        Vector3 ground = p.transform.position + up * (p.radius + _patchElev);
        float alt = Vector3.Dot(cam.transform.position - ground, up);   // 沿当地天顶的高度（米）
        float pitch = Mathf.Asin(Mathf.Clamp(-Vector3.Dot(cam.transform.forward, up), -1f, 1f)) * Mathf.Rad2Deg;
        _shotLabel = $"实测镜头离地 {alt:0} m · 俯角 {pitch:0.0}°";
        Debug.Log($"[GrassBench] shot alt={alt:F1}m pitch={pitch:F1}° pos={cam.transform.position}");
    }

    /// <summary>截图左上角绘制实测位姿标签（Demo4 原 HUD 已隐藏，避免显示过期的管理器状态）。</summary>
    /// <returns>void；仅本帧 IMGUI 绘制。</returns>
    void OnGUI()
    {
        if (string.IsNullOrEmpty(_shotLabel)) return;
        if (_labelStyle == null)
        {
            _labelStyle = new GUIStyle(GUI.skin.label) { fontSize = 20, fontStyle = FontStyle.Bold };
            _labelStyle.normal.textColor = Color.white;
        }
        GUI.Label(new Rect(24, 16, 900, 30), _shotLabel, _labelStyle);
    }

    /// <summary>把相机放到草场中心正上方，只按俯角前视（草场中心落在画面下方，模拟真实游玩）。</summary>
    /// <param name="height">相机离地高度（米）。</param>
    /// <param name="pitch">俯角（度）。</param>
    /// <returns>void；只写相机位姿与裁剪面。</returns>
    void PlaceCameraNadir(float height, float pitch)
    {
        var p = grass.planet;
        Vector3 up = _patchUp;
        Vector3 fwd = Vector3.Cross(Vector3.up, up);
        if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.forward;
        fwd.Normalize();
        Vector3 ground = p.transform.position + up * (p.radius + _patchElev);
        float pr = pitch * Mathf.Deg2Rad;
        cam.transform.position = ground + up * height;
        Vector3 lookDir = (fwd * Mathf.Cos(pr) - up * Mathf.Sin(pr)).normalized;
        cam.transform.rotation = Quaternion.LookRotation(lookDir, up);
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = 200000f;
    }

    /// <summary>在星球上挑一块连续草地，把草场锁在这里，四档高度都围着它测。</summary>
    /// <returns>void；会写入 _patchUp / _patchElev 并把锁定方向交给 GrassManager。</returns>
    void PickPlanetPatch()
    {
        var p = grass.planet;
        int n = p.Directions.Length;
        int stride = Mathf.Max(1, n / 4000);
        for (int i = 0; i < n; i += stride)
        {
            Vector3 d = p.Directions[i];
            if (d.z < 0.10f) continue;
            if (!p.IsGrassVertex(i)) continue;
            _patchUp = d.normalized;
            _patchElev = p.Elevation[i];
            break;
        }
        grass.lockPatchDirection = true;
        grass.lockedPatchDirection = _patchUp;
        Debug.Log($"[GrassBench] planet patch elev={_patchElev:F1} lat={Mathf.Asin(Mathf.Clamp(_patchUp.y, -1f, 1f)) * Mathf.Rad2Deg:F1}");
    }

    /// <summary>按球面切平面把相机摆在草场上方指定高度与俯角。</summary>
    /// <param name="height">相机离地高度（米）。</param>
    /// <param name="pitch">俯角（度，相对地平向下为正）。</param>
    /// <returns>void；只写相机位姿与裁剪面。</returns>
    void PlaceCamera(float height, float pitch)
    {
        var p = grass.planet;
        Vector3 up = _patchUp;
        Vector3 fwd = Vector3.Cross(Vector3.up, up);
        if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.forward;
        fwd.Normalize();
        Vector3 ground = p.transform.position + up * (p.radius + _patchElev);
        float pr = pitch * Mathf.Deg2Rad;
        float back = height / Mathf.Max(0.02f, Mathf.Tan(pr));
        cam.transform.position = ground + up * height - fwd * back;
        Vector3 lookDir = (fwd * Mathf.Cos(pr) - up * Mathf.Sin(pr)).normalized;
        cam.transform.rotation = Quaternion.LookRotation(lookDir, up);
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = 200000f;
    }

    /// <summary>在指定高度/俯角采集 2 秒 GPU 帧时间，并把一行结果写进报告。</summary>
    /// <param name="sb">报告缓冲，不能为空。</param>
    /// <param name="height">相机离地高度（米）。</param>
    /// <param name="pitch">俯角（度）。</param>
    /// <param name="isBaseline">true 表示空场基线（无草），用于计算相对增量。</param>
    /// <returns>协程枚举器。</returns>
    IEnumerator MeasureConfig(StringBuilder sb, float height, float pitch, bool isBaseline)
    {
        PlaceCamera(height, pitch);

        // 预热：等降频稳定，同时让 GrassManager 完成换档后的贴图重建
        yield return new WaitForSeconds(1.5f);

        var gpu = new List<float>();
        int frames = 0;
        float t0 = Time.realtimeSinceStartup;
        var ft = new FrameTiming[1];

        while (Time.realtimeSinceStartup - t0 < 2.0f)
        {
            FrameTimingManager.CaptureFrameTimings();
            if (FrameTimingManager.GetLatestTimings(1, ft) > 0)
            {
                if (ft[0].gpuFrameTime > 0.01f && ft[0].gpuFrameTime < 200f) gpu.Add((float)ft[0].gpuFrameTime);
            }
            frames++;
            yield return null;
        }

        float elapsed = Time.realtimeSinceStartup - t0;
        float fps = frames / Mathf.Max(0.001f, elapsed);
        float avg = 0f, p95 = 0f;
        if (gpu.Count > 0)
        {
            gpu.Sort();
            float sum = 0f;
            for (int i = 0; i < gpu.Count; i++) sum += gpu[i];
            avg = sum / gpu.Count;
            p95 = gpu[Mathf.Clamp(Mathf.RoundToInt(gpu.Count * 0.95f) - 1, 0, gpu.Count - 1)];
        }
        if (isBaseline) _baseline = avg;
        string deltaText = isBaseline ? "-" : (avg - _baseline).ToString("F3");
        string view = isBaseline ? "空场基线（无草）"
            : (height >= 150f ? "远景模糊"
            : (height >= 90f ? "近景详细临界"
            : (height >= 40f ? "近景圆环" : "贴地最大缩放")));
        string patchSize = isBaseline ? "-" : grass.PatchSizeMeters.ToString("F0");

        sb.AppendLine($"| {view} | {height:F0} | {grass.CurrentLodName} | {patchSize} | {grass.TrisPerBlade} | {grass.TotalBlades} | {grass.TotalTriangles} | {grass.NearTriangles} | {grass.FarTriangles} | {avg:F3} | {deltaText} | {p95:F3} | {fps:F1} |");
        Debug.Log($"[GrassBench] {view} h={height:F0} lod={grass.CurrentLodName} blades={grass.TotalBlades} tris={grass.TotalTriangles} gpu={avg:F3}ms p95={p95:F3}");
    }
}
