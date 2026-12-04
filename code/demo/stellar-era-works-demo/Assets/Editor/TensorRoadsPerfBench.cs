#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using TensorRoads.Core;
using TensorRoads.UnityView;
using Debug = UnityEngine.Debug;

/// <summary>
/// 张量场城市路网实验室 · 50倍速 200年 全量性能压测工具（海港城市 harbor_city 等预设）。
/// 真实驱动主循环（StepDays 50x + 动态网格构建 + 1600×900 相机渲染），统计帧率、P50/P95/P99/Max 帧时、
/// 各子系统毫秒分解、顶点/三角面数与 GC 内存，用于多轮对比优化。
/// </summary>
[InitializeOnLoad]
public static class TensorRoadsPerfBench
{
    const string ScenePath = "Assets/Scenes/TensorRoadsDemo.unity";
    const string KeyArmed = "TensorRoadsPerfBench_Armed";

    static TensorRoadsPerfBench()
    {
        EditorApplication.playModeStateChanged -= OnPlayModeChanged;
        EditorApplication.playModeStateChanged += OnPlayModeChanged;
    }

    [MenuItem("Stellar Era/TensorRoads 50x 200年性能压测")]
    public static void Run()
    {
        SessionState.SetBool(KeyArmed, true);
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        EditorApplication.isPlaying = true;
    }

    static void OnPlayModeChanged(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        if (!SessionState.GetBool(KeyArmed, false)) return;
        SessionState.SetBool(KeyArmed, false);

        var go = new GameObject("__TensorRoadsPerfBenchRunner");
        var runner = go.AddComponent<TensorRoadsPerfBenchRunner>();
        runner.Init(() =>
        {
            EditorApplication.delayCall += () =>
            {
                EditorApplication.isPlaying = false;
                EditorApplication.delayCall += () =>
                {
                    Debug.Log("[TensorRoadsPerfBench] finished");
                    EditorApplication.Exit(0);
                };
            };
        });
    }
}

public sealed class TensorRoadsPerfBenchRunner : MonoBehaviour
{
    const int W = 1600, H = 900;
    Action _done;
    bool _ran;

    public void Init(Action done) => _done = done;

    void Start()
    {
        // 等 1 帧让 Director Awake/Start 完成，然后在 Update 里执行完整 200 年压测
    }

    void Update()
    {
        if (_ran) return;
        _ran = true;

        try
        {
            var dir = FindObjectOfType<TensorRoadsDirector>();
            if (dir == null)
            {
                Debug.LogError("[TensorRoadsPerfBench] 未找到 TensorRoadsDirector");
                _done?.Invoke();
                return;
            }

            string preset = Environment.GetEnvironmentVariable("TENSOR_BENCH_PRESET");
            if (string.IsNullOrEmpty(preset)) preset = "harbor_city";
            string yearsStr = Environment.GetEnvironmentVariable("TENSOR_BENCH_YEARS");
            int targetYears = int.TryParse(yearsStr, out int yv) ? yv : 200;
            string seedStr = Environment.GetEnvironmentVariable("TENSOR_BENCH_SEED");
            int seed = int.TryParse(seedStr, out int sv) ? sv : 2026;
            string outDir = Environment.GetEnvironmentVariable("TENSOR_BENCH_OUT");
            string tag = Environment.GetEnvironmentVariable("TENSOR_BENCH_TAG");
            if (string.IsNullOrEmpty(tag)) tag = "round0";

            dir.HudVisible = false;
            dir.MapRenderer.overrideViewW = W;
            dir.MapRenderer.overrideViewH = H;

            // 初始化计时
            var swSetup = Stopwatch.StartNew();
            dir.Field.seed = seed;
            dir.ApplyPreset(preset);
            dir.MapRenderer.MarkDirty();
            dir.MapRenderer.RenderIfNeeded();
            swSetup.Stop();

            var sim = dir.Sim;
            var ren = dir.MapRenderer;
            var cam = dir.MainCam;
            sim.perf.enabled = true;
            sim.perf.Reset();

            var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
            rt.Create();
            var prevRt = cam.targetTexture;
            cam.targetTexture = rt;

            int targetMonths = targetYears * 12;
            int[] cpYears = { 1, 10, 30, 60, 100, 150, 200 };
            int cpIdx = 0;

            var allFrameMs = new List<double>(8192);
            var lateFrameMs = new List<double>(4096); // Y120..Y200
            var winFrameMs = new List<double>(1024);
            double winLogicMs = 0, winRebuildMs = 0, winGpuMs = 0;
            double winBuiltRoadMs = 0, winCrossMs = 0, winHwDrawMs = 0, winApplyMs = 0;
            double totalLogicMs = 0, totalRebuildMs = 0, totalGpuMs = 0;

            int gc0Start = GC.CollectionCount(0);
            int gc1Start = GC.CollectionCount(1);
            int gc2Start = GC.CollectionCount(2);

            // 模拟真实 50× 倍速主循环（闭环 dt = clamp(lastFrameSec, 1/60, 0.08)）
            float simDt = 1f / 60f;
            int frameCount = 0;
            var swTotal = Stopwatch.StartNew();

            Debug.Log($"[TensorRoadsPerfBench] START tag={tag} preset={preset} seed={seed} years={targetYears} speed=50x setup={swSetup.Elapsed.TotalMilliseconds:F1}ms crossField={ren.showCrossField}");

            while (sim.totalMonths < targetMonths && frameCount < 25000)
            {
                frameCount++;
                int prevMonths = sim.totalMonths;

                var swL = Stopwatch.StartNew();
                sim.StepDays(simDt * 50f * 18f);
                swL.Stop();
                double lMs = swL.Elapsed.TotalMilliseconds;

                if (sim.totalMonths != prevMonths) ren.MarkDirty();

                var swR = Stopwatch.StartNew();
                ren.RenderIfNeeded();
                swR.Stop();
                double rMs = swR.Elapsed.TotalMilliseconds;

                var swG = Stopwatch.StartNew();
                cam.Render();
                swG.Stop();
                double gMs = swG.Elapsed.TotalMilliseconds;

                double fMs = lMs + rMs + gMs;
                allFrameMs.Add(fMs);
                winFrameMs.Add(fMs);
                if (sim.year >= 120) lateFrameMs.Add(fMs);

                winLogicMs += lMs; winRebuildMs += rMs; winGpuMs += gMs;
                winBuiltRoadMs += ren.LastBuiltRoadsDrawMs;
                winCrossMs += ren.LastCrossFieldDrawMs;
                winHwDrawMs += ren.LastHighwaysDrawMs;
                winApplyMs += ren.LastApplyMeshMs;

                totalLogicMs += lMs; totalRebuildMs += rMs; totalGpuMs += gMs;

                // 真实闭环帧时间（不低于 60Hz 的 16.67ms，上限与 app.js/Director 一致为 80ms）
                simDt = Mathf.Clamp((float)(fMs / 1000.0), 1f / 60f, 0.08f);

                while (cpIdx < cpYears.Length && sim.totalMonths >= cpYears[cpIdx] * 12)
                {
                    int yr = cpYears[cpIdx++];
                    int wc = Math.Max(1, winFrameMs.Count);
                    winFrameMs.Sort();
                    double wAvg = (winLogicMs + winRebuildMs + winGpuMs) / wc;
                    double wP95 = winFrameMs[Math.Min(wc - 1, (int)(wc * 0.95))];
                    double wMax = winFrameMs[wc - 1];
                    double fps = 1000.0 / Math.Max(16.67, wAvg);
                    double rawFps = 1000.0 / Math.Max(0.1, wAvg);
                    double memMB = GC.GetTotalMemory(false) / (1024.0 * 1024.0);

                    Debug.Log(
                        $"[TensorRoadsPerfBench] Y{yr,3} (M{sim.totalMonths,4} F{frameCount,4}): " +
                        $"rawFPS={rawFps:F1} cap60FPS={fps:F1} frameAvg={wAvg:F2}ms P95={wP95:F2}ms MAX={wMax:F2}ms " +
                        $"| logic={winLogicMs / wc:F2}ms mesh={winRebuildMs / wc:F2}ms(road={winBuiltRoadMs / wc:F2} cross={winCrossMs / wc:F2} hw={winHwDrawMs / wc:F2} apply={winApplyMs / wc:F2}) gpu={winGpuMs / wc:F2}ms " +
                        $"| verts={ren.LastMeshVerts} tris={ren.LastMeshTris} built={sim.stats.builtSegs} actPlan={sim.activePlannedSegments.Count} totPlan={sim.plannedSegments.Count} hw={sim.stats.highways} sub={sim.subcenters.Count} gcHeap={memMB:F1}MB"
                    );
                    winFrameMs.Clear();
                    winLogicMs = winRebuildMs = winGpuMs = 0;
                    winBuiltRoadMs = winCrossMs = winHwDrawMs = winApplyMs = 0;
                }
            }

            swTotal.Stop();
            allFrameMs.Sort();
            lateFrameMs.Sort();
            double Pct(List<double> list, double p) => list.Count == 0 ? 0 : list[Math.Min(list.Count - 1, (int)(list.Count * p))];
            double avgAll = (totalLogicMs + totalRebuildMs + totalGpuMs) / Math.Max(1, frameCount);
            double avgLate = 0;
            for (int i = 0; i < lateFrameMs.Count; i++) avgLate += lateFrameMs[i];
            if (lateFrameMs.Count > 0) avgLate /= lateFrameMs.Count;

            int gc0 = GC.CollectionCount(0) - gc0Start;
            int gc1 = GC.CollectionCount(1) - gc1Start;
            int gc2 = GC.CollectionCount(2) - gc2Start;

            Debug.Log(
                $"[TensorRoadsPerfBench] SUMMARY tag={tag}: frames={frameCount} wall={swTotal.Elapsed.TotalMilliseconds:F0}ms " +
                $"| ALL avg={avgAll:F2}ms P50={Pct(allFrameMs, 0.5):F2}ms P95={Pct(allFrameMs, 0.95):F2}ms P99={Pct(allFrameMs, 0.99):F2}ms MAX={Pct(allFrameMs, 1.0):F2}ms " +
                $"| LATE(Y120-200) avg={avgLate:F2}ms rawFPS={1000.0 / Math.Max(0.1, avgLate):F1} P95={Pct(lateFrameMs, 0.95):F2}ms MAX={Pct(lateFrameMs, 1.0):F2}ms " +
                $"| totals: logic={totalLogicMs:F0}ms mesh={totalRebuildMs:F0}ms gpu={totalGpuMs:F0}ms | GC(0/1/2)={gc0}/{gc1}/{gc2} " +
                $"| lutBakes={dir.Field.LutBakes} lutHits={dir.Field.LutHits}/{dir.Field.FieldLookups} hwHashQ={dir.Field.HwHashQueries} clamps={sim.budgetClamps} " +
                $"| chunks={ren.ActiveRoadChunks} rdCache(hit/inc/rebake)={ren.BuiltCacheHits}/{ren.BuiltCacheIncDraws}/{ren.BuiltCacheRebakes} cfHits={ren.CrossCacheHits} hwHits={ren.HwCacheHits}"
            );

            var p = sim.perf;
            Debug.Log(
                $"[TensorRoadsPerfBench] LOGIC_BREAKDOWN(200y): " +
                $"hwPlanner={p.hwPlannerMs:F1}ms({p.hwPlannerCalls}x max={p.hwPlannerMax:F1}) | " +
                $"commitModern={p.commitModernMs:F1}ms({p.commitModernCalls}x max={p.commitModernMax:F1}) | " +
                $"matureOuter={p.matureOuterMs:F1}ms({p.matureOuterCalls}x max={p.matureOuterMax:F1}) | " +
                $"expandHorizon={p.expandHorizonMs:F1}ms({p.expandHorizonCalls}x max={p.expandHorizonMax:F1}) | " +
                $"subcenter={p.subcenterMs:F1}ms({p.subcenterCalls}x max={p.subcenterMax:F1}) | " +
                $"hwAdvance={p.hwAdvanceMs:F1}ms({p.hwAdvanceCalls}x max={p.hwAdvanceMax:F1}) | " +
                $"updateParks={p.updateParksMs:F1}ms({p.updateParksCalls}x max={p.updateParksMax:F1}) | " +
                $"updateStats={p.updateStatsMs:F1}ms({p.updateStatsCalls}x max={p.updateStatsMax:F1})"
            );

            // 保存 Y200 验收截图
            if (!string.IsNullOrEmpty(outDir))
            {
                Directory.CreateDirectory(outDir);
                ren.camZoom = 0.088f;
                ren.MarkDirty();
                ren.RenderIfNeeded();
                cam.Render();
                RenderTexture.active = rt;
                var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
                tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
                tex.Apply();
                RenderTexture.active = null;
                string pngPath = Path.Combine(outDir, $"{tag}_{preset}_y{targetYears}.png");
                File.WriteAllBytes(pngPath, tex.EncodeToPNG());
                Destroy(tex);
                Debug.Log("[TensorRoadsPerfBench] saved screenshot " + pngPath);
            }

            cam.targetTexture = prevRt;
            rt.Release();
            Destroy(rt);
        }
        catch (Exception e)
        {
            Debug.LogError("[TensorRoadsPerfBench] EXCEPTION: " + e);
        }

        _done?.Invoke();
    }
}
#endif
