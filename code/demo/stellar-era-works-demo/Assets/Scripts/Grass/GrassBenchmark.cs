using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

/// <summary>
/// v2.5 草地四档 LOD 性能基准（只在独立播放器中运行）。
/// 运行方式：GrassLab.exe -grassbench
/// 用 FrameTimingManager 取真实 GPU 帧时间，结果写到可执行文件旁的 grass_bench_lod.md。
/// 编辑器里不运行，避免影响出图。
/// </summary>
public class GrassBenchmark : MonoBehaviour
{
    public GrassField grass;
    public Camera cam;

    const int W = 1920;
    const int H = 1080;

    void Start()
    {
        if (Application.isEditor) return;
        bool enabledByArgs = false;
        foreach (var a in Environment.GetCommandLineArgs())
            if (a == "-grassbench") { enabledByArgs = true; break; }
        if (!enabledByArgs) return;
        StartCoroutine(Run());
    }

    IEnumerator Run()
    {
        Screen.SetResolution(W, H, false);
        QualitySettings.vSyncCount = 0;
        Application.targetFrameRate = -1;
        QualitySettings.antiAliasing = 0;
        QualitySettings.shadows = ShadowQuality.Disable;

        cam.fieldOfView = 60f;
        yield return new WaitForSeconds(2f);

        var sb = new StringBuilder();
        sb.AppendLine("# 草地四层 LOD 性能测试（v2.5）");
        sb.AppendLine();
        sb.AppendLine($"- GPU: {SystemInfo.graphicsDeviceName}");
        sb.AppendLine($"- 输出分辨率: {Screen.width}×{Screen.height}，VSync off，MSAA off");
        sb.AppendLine($"- 计时: FrameTimingManager 的 gpuFrameTime（每项采集 2 秒）");
        sb.AppendLine($"- 三角形上限: {grass.maxTriangles}");
        sb.AppendLine();
        sb.AppendLine("| 级别 | 相机离地(m) | 每根草三角形 | 草叶数 | 三角形数 | GPU 均值(ms) | 相对空场增量(ms) | P95(ms) | 平均FPS |");
        sb.AppendLine("|---|---|---|---|---|---|---|---|---|");

        // 星球级即空场基线（不画草）
        yield return MeasureConfig(sb, 1500f, 70f, "空场基线（星球级无草）");

        // 大陆级 / 城市级 / 建筑级：保持俯角，让草占满画面下半部
        yield return MeasureConfig(sb, 420f, 62f, null);
        yield return MeasureConfig(sb, 30f, 34f, null);
        yield return MeasureConfig(sb, 1.7f, 6f, null);

        string path = Path.Combine(Application.dataPath, "..", "grass_bench_lod.md");
        File.WriteAllText(path, sb.ToString());
        Debug.Log("[GrassBenchPlayer] saved " + path);

        // 留一张玩家视角截图，确认独立播放器里草确实被渲染
        cam.transform.position = new Vector3(0f, 1.7f, -8f);
        cam.transform.rotation = Quaternion.LookRotation(new Vector3(0f, -0.10f, 1f).normalized, Vector3.up);
        yield return new WaitForSeconds(0.5f);
        string shot = Path.Combine(Application.dataPath, "..", "grass_player_view.png");
        ScreenCapture.CaptureScreenshot(shot);
        yield return new WaitForSeconds(0.5f);

        yield return new WaitForSeconds(0.2f);
        Application.Quit();
    }

    float _baseline = -1f;

    IEnumerator MeasureConfig(StringBuilder sb, float height, float pitch, string labelOverride)
    {
        cam.transform.position = new Vector3(0f, height, -8f);
        cam.transform.rotation = Quaternion.Euler(pitch, 0f, 0f);

        // 预热，让降频先稳定；同时让 GrassField 在本帧完成 LOD 计算
        yield return new WaitForSeconds(1.0f);

        var gpu = new List<float>();
        var cpu = new List<float>();
        int frames = 0;
        float t0 = Time.realtimeSinceStartup;
        var ft = new FrameTiming[1];

        while (Time.realtimeSinceStartup - t0 < 2.0f)
        {
            FrameTimingManager.CaptureFrameTimings();
            if (FrameTimingManager.GetLatestTimings(1, ft) > 0)
            {
                if (ft[0].gpuFrameTime > 0.01f && ft[0].gpuFrameTime < 200f) gpu.Add((float)ft[0].gpuFrameTime);
                if (ft[0].cpuFrameTime > 0.01f) cpu.Add((float)ft[0].cpuFrameTime);
            }
            frames++;
            yield return null;
        }

        float elapsed = Time.realtimeSinceStartup - t0;
        float fps = frames / Mathf.Max(0.001f, elapsed);
        float avg = 0f, p95 = 0f, cpuAvg = 0f;
        if (gpu.Count > 0)
        {
            gpu.Sort();
            float sum = 0f;
            for (int i = 0; i < gpu.Count; i++) sum += gpu[i];
            avg = sum / gpu.Count;
            p95 = gpu[Mathf.Clamp(Mathf.RoundToInt(gpu.Count * 0.95f) - 1, 0, gpu.Count - 1)];
        }
        if (cpu.Count > 0)
        {
            float s = 0f;
            for (int i = 0; i < cpu.Count; i++) s += cpu[i];
            cpuAvg = s / cpu.Count;
        }

        // 第一项空场作为基线，后续全部换算成“草地自身的 GPU 增量”
        if (_baseline < 0f) _baseline = avg;
        float delta = _baseline > 0f ? avg - _baseline : 0f;

        string level = labelOverride ?? grass.CurrentLodName;
        string line = $"| {level} | {height:F1} | {grass.TrisPerBlade} | {grass.TotalBlades} | {grass.TotalTriangles} | {avg:F3} | {delta:F3} | {p95:F3} | {fps:F1} |";
        sb.AppendLine(line);
        Debug.Log($"[GrassBenchPlayer] {line} cpu={cpuAvg:F3} samples={gpu.Count}/{frames}");
    }
}
