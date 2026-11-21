using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

/// <summary>
/// v2.6 草地性能基准：在四层 LOD 的基础上，加入
///   1) 草投射阴影的等效开销（相机额外深度 Pass 代理）
///   2) 风场顶点摆动开关
/// 用来回答“加光影会不会卡、加风场会不会更卡”。
///
/// 为什么用代理：Tuanjie 内置前向管线下，DrawProcedural 提交的草
/// 无法写进引擎阴影贴图（光源 BeforeShadowMapPass 命令缓冲实测无输出，
/// 而同一场景里方柱的影子正常），所以草影只能自建阴影贴图并把整片草
/// 再画一遍；其开销与这里“整片草再画一遍、只写深度”的 Pass 同量级。
///
/// 只在独立播放器中运行：GrassLab.exe -grassbench
/// 结果写到可执行文件旁的 grass_bench_shadow.md。
/// </summary>
public class GrassBenchmarkTool : MonoBehaviour
{
    public GrassManager grass;
    public Camera cam;

    const int W = 1920;
    const int H = 1080;

    class Variant
    {
        public string name;
        public bool shadowPass;   // 额外深度 Pass（草影的等效开销）
        public bool wind;
    }

    // 每档相机高度与俯角：大陆 / 城市 / 建筑；1500m 是每组的空场基线（不画草）
    static readonly float[] Heights = { 1500f, 420f, 30f, 1.7f };
    static readonly float[] Pitches = { 70f, 62f, 34f, 6f };

    float _baseline = -1f;
    static bool _started;

    // v3.2：星球模式基准。把相机放到锁定草地点的球面上，等价于玩家贴着地表跑。
    bool PlanetMode => grass != null && grass.planetMode && grass.planet != null;
    Vector3 _patchUp = Vector3.up;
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
        var bench = go.AddComponent<GrassBenchmarkTool>();
        bench.grass = FindObjectOfType<GrassManager>();
        bench.cam = Camera.main;
    }

    void Start()
    {
        if (Application.isEditor || _started) return;
        bool enabledByArgs = false;
        foreach (var a in Environment.GetCommandLineArgs())
            if (a == "-grassbench") { enabledByArgs = true; break; }
        if (!enabledByArgs) return;
        if (grass == null) grass = FindObjectOfType<GrassManager>();
        if (cam == null) cam = Camera.main;
        if (grass == null || cam == null) { Debug.LogError("[GrassBenchPlayer] 缺少 GrassManager / Camera"); return; }
        _started = true;
        StartCoroutine(Run());
    }

    IEnumerator Run()
    {
        Screen.SetResolution(W, H, false);
        QualitySettings.vSyncCount = 0;
        Application.targetFrameRate = -1;
        QualitySettings.antiAliasing = 0;
        // 草影是自建 Pass，引擎阴影贴图全程关闭，组间差异只来自草本身
        QualitySettings.shadows = ShadowQuality.Disable;

        cam.fieldOfView = 60f;
        // 场景里的镜头控制器每帧会覆盖位置，基准必须自己接管相机
        var rig = cam.GetComponent<PlanetCameraManager>();
        if (rig != null) rig.enabled = false;

        // 星球模式：等地形生成完，并把草场锁在一块连续草地上
        if (PlanetMode)
        {
            float waitStart = Time.realtimeSinceStartup;
            while (grass.planet != null && !grass.planet.IsBuilt && Time.realtimeSinceStartup - waitStart < 120f)
                yield return null;
            PickPlanetPatch();
        }

        yield return new WaitForSeconds(2f);

        var variants = new[]
        {
            new Variant { name = "只用光照明 · 风开", shadowPass = false, wind = true  },
            new Variant { name = "只用光照明 · 风关", shadowPass = false, wind = false },
            new Variant { name = "加草影（深度Pass） · 风开", shadowPass = true, wind = true  },
            new Variant { name = "加草影（深度Pass） · 风关", shadowPass = true, wind = false },
        };

        var sb = new StringBuilder();
        sb.AppendLine("# 草地光影 / 风场性能测试（v2.6）");
        sb.AppendLine();
        sb.AppendLine($"- GPU: {SystemInfo.graphicsDeviceName}");
        sb.AppendLine($"- 输出分辨率: {Screen.width}×{Screen.height}，VSync off，MSAA off");
        sb.AppendLine($"- 引擎阴影: {QualitySettings.shadows}（草影为自建深度 Pass，不依赖引擎阴影贴图）");
        sb.AppendLine($"- 计时: FrameTimingManager 的 gpuFrameTime（每项采集 2 秒）");
        sb.AppendLine($"- 三角形上限: {grass.maxTriangles}");
        sb.AppendLine($"- 场景: {(PlanetMode ? "4km 星球地表（半径 2000m / 8 级细分）" : "GrassLab 平原")}");
        sb.AppendLine($"- 风场: {(PlanetMode ? "地球三圈环流，纬度带周期 12/15/18s，峰值倾角 10~15°" : "平原行波")}");
        sb.AppendLine("- 说明：「深度Pass」是把整片草再画一遍、只写深度，等于草影投影的成本下界；");
        sb.AppendLine("  若真要落地草影，还需 1024² 阴影贴图与地面采样，量级与这一遍重绘相当。");
        sb.AppendLine("- 相对增量为该档「空场（1500m 无草）」基线的差值，即草的净增量。");
        sb.AppendLine();
        sb.AppendLine("| 变体 | 级别 | 相机离地(m) | 每根草三角形 | 草叶数 | 三角形数 | GPU 均值(ms) | 相对本组空场增量(ms) | P95(ms) | 平均FPS |");
        sb.AppendLine("|---|---|---|---|---|---|---|---|---|---|");

        foreach (var v in variants)
        {
            ApplyVariant(v);
            yield return null;
            yield return null;   // 让 GrassManager 在新状态下完成一帧重建

            _baseline = -1f;
            for (int i = 0; i < Heights.Length; i++)
            {
                string levelOverride = i == 0 ? "空场基线（无草）" : null;
                yield return MeasureConfig(sb, v, Heights[i], Pitches[i], levelOverride, i == 0);
            }
        }

        string path = Path.Combine(Application.dataPath, "..", "grass_bench_shadow.md");
        File.WriteAllText(path, sb.ToString());
        Debug.Log("[GrassBenchPlayer] saved " + path);

        // 留一张玩家视角截图（开深度 Pass，视觉应与不开一致）
        ApplyVariant(variants[2]);
        yield return new WaitForSeconds(0.3f);
        if (!PlanetMode)
        {
            cam.transform.position = new Vector3(0f, 1.7f, -8f);
            cam.transform.rotation = Quaternion.LookRotation(new Vector3(0f, -0.18f, 1f).normalized, Vector3.up);
        }
        else
        {
            PlaceCamera(1.7f, 6f);
        }
        yield return new WaitForSeconds(0.6f);
        string shot = Path.Combine(Application.dataPath, "..", "grass_shadow_player.png");
        ScreenCapture.CaptureScreenshot(shot);
        yield return new WaitForSeconds(0.6f);

        Application.Quit();
    }

    void ApplyVariant(Variant v)
    {
        grass.extraDepthPass = v.shadowPass;
        grass.windEnabled = v.wind;
    }

    /// <summary>在星球上挑一块连续草地，把草场锁在这里，四档高度都围着它测。</summary>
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
        Debug.Log($"[GrassBenchPlayer] planet patch elev={_patchElev:F1} lat={Mathf.Asin(Mathf.Clamp(_patchUp.y, -1f, 1f)) * Mathf.Rad2Deg:F1}");
    }

    /// <summary>星球模式按球面切平面摆相机；平原模式沿用 y=height 的老位置。</summary>
    void PlaceCamera(float height, float pitch)
    {
        if (!PlanetMode)
        {
            cam.transform.position = new Vector3(0f, height, -8f);
            cam.transform.rotation = Quaternion.Euler(pitch, 0f, 0f);
            return;
        }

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

    IEnumerator MeasureConfig(StringBuilder sb, Variant v, float height, float pitch, string labelOverride,
                              bool isBaseline)
    {
        PlaceCamera(height, pitch);

        // 预热，让降频先稳定；同时让 GrassManager 在本帧完成 LOD 计算
        yield return new WaitForSeconds(1.0f);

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
        float delta = (_baseline > 0f && !isBaseline) ? avg - _baseline : 0f;
        string deltaText = isBaseline ? "-" : delta.ToString("F3");

        string level = labelOverride ?? grass.CurrentLodName;
        sb.AppendLine($"| {v.name} | {level} | {height:F1} | {grass.TrisPerBlade} | {grass.TotalBlades} | {grass.TotalTriangles} | {avg:F3} | {deltaText} | {p95:F3} | {fps:F1} |");
        Debug.Log($"[GrassBenchPlayer] {v.name} {level} h={height:F1} gpu={avg:F3}ms p95={p95:F3} tris={grass.TotalTriangles}");
    }
}
