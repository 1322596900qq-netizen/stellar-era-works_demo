#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using TensorRoads.Core;
using TensorRoads.UnityView;

/// <summary>
/// 张量场城市路网实验室 v9.8 批处理功能验收与截图工具：
/// 自动打开 TensorRoadsDemo.unity 进入 PlayMode，依次推演纯平原演进、海湾山脉演进、内陆山水演进、
/// 纯中世纪古城、高速路实验室代价热力共 5 组典型场景并输出 1600×900 PNG，同时校验 A* 寻路与玩家修路/核灾重建链路。
/// </summary>
[InitializeOnLoad]
public static class TensorRoadsCapture
{
    const string ScenePath = "Assets/Scenes/TensorRoadsDemo.unity";
    const string KeyArmed = "TensorRoadsCapture_Armed";
    const string KeyOut = "TensorRoadsCapture_Out";

    static TensorRoadsCapture()
    {
        EditorApplication.playModeStateChanged -= OnPlayModeChanged;
        EditorApplication.playModeStateChanged += OnPlayModeChanged;
    }

    [MenuItem("Stellar Era/TensorRoads v9.8 自动验收截图")]
    public static void Run()
    {
        string outDir = ResolveOutDir();
        Directory.CreateDirectory(outDir);
        SessionState.SetBool(KeyArmed, true);
        SessionState.SetString(KeyOut, outDir);
        Debug.Log("[TensorRoadsCapture] out=" + outDir);

        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        EditorApplication.isPlaying = true;
    }

    static void OnPlayModeChanged(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        if (!SessionState.GetBool(KeyArmed, false)) return;
        SessionState.SetBool(KeyArmed, false);

        var go = new GameObject("__TensorRoadsCaptureRunner");
        var runner = go.AddComponent<TensorRoadsCaptureRunner>();
        runner.Init(SessionState.GetString(KeyOut, ResolveOutDir()), () =>
        {
            EditorApplication.delayCall += () =>
            {
                EditorApplication.isPlaying = false;
                EditorApplication.delayCall += () =>
                {
                    AssetDatabase.Refresh();
                    Debug.Log("[TensorRoadsCapture] finished");
                    EditorApplication.Exit(0);
                };
            };
        });
    }

    static string ResolveOutDir()
    {
        string envDir = Environment.GetEnvironmentVariable("TENSOR_ROADS_CAPTURE_DIR");
        if (!string.IsNullOrEmpty(envDir))
        {
            Directory.CreateDirectory(envDir);
            return envDir;
        }
        string proj = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        string dir = Path.Combine(proj, "Temp", "TensorRoadsCapture");
        Directory.CreateDirectory(dir);
        return dir;
    }
}

public sealed class TensorRoadsCaptureRunner : MonoBehaviour
{
    const int W = 1600, H = 900;

    string _outDir;
    Action _done;
    TensorRoadsDirector _dir;
    int _step;
    int _waitFrames;
    bool _finished;

    public void Init(string outDir, Action done)
    {
        _outDir = outDir;
        _done = done;
    }

    void Start()
    {
        _dir = FindObjectOfType<TensorRoadsDirector>();
        if (_dir == null)
        {
            Debug.LogError("[TensorRoadsCapture] 未找到 TensorRoadsDirector");
            _finished = true;
            _done?.Invoke();
            return;
        }
        _dir.MapRenderer.overrideViewW = W;
        _dir.MapRenderer.overrideViewH = H;
        _waitFrames = 2;
    }

    void Update()
    {
        if (_finished || _dir == null) return;
        if (_waitFrames > 0) { _waitFrames--; return; }

        try
        {
            switch (_step)
            {
                case 0:
                    // 1. 纯平原双时代演进一键全图 + 区域视图 + A* 寻路 + 玩家修路验收
                    _dir.Field.seed = 2026;
                    _dir.Field.eraTerrainMode = "flat";
                    _dir.ApplyPreset("era_evolution");
                    _dir.RunOneShot();
                    _dir.MapRenderer.showZoneView = true;
                    _dir.MapRenderer.showCrossField = false;
                    _dir.MapRenderer.camX = 0f;
                    _dir.MapRenderer.camY = 0f;
                    _dir.MapRenderer.camZoom = 0.088f;
                    LogSimMetrics("01_era_flat_oneshot");
                    RunSelfTests();
                    RenderAndSave("01_era_flat_oneshot");
                    break;

                case 1:
                    // 2. 海湾山脉双时代演进一键全图（验证 512×512 海湾地形贴图 + 公园 + 跨海高架/穿山隧道）
                    _dir.Field.seed = 2026;
                    _dir.Field.eraTerrainMode = "bay";
                    _dir.ApplyPreset("era_evolution");
                    _dir.RunOneShot();
                    _dir.MapRenderer.showCrossField = false;
                    _dir.MapRenderer.showZoneView = true;
                    _dir.MapRenderer.camZoom = 0.082f;
                    LogSimMetrics("02_era_bay_oneshot");
                    RenderAndSave("02_era_bay_oneshot");
                    break;

                case 2:
                    // 3. 内陆山水（山脉+湖泊）+ 张量十字场
                    _dir.Field.seed = 2026;
                    _dir.Field.eraTerrainMode = "inland_hills";
                    _dir.ApplyPreset("era_evolution");
                    _dir.RunOneShot();
                    _dir.MapRenderer.showCrossField = true;
                    _dir.MapRenderer.showZoneView = false;
                    _dir.MapRenderer.camZoom = 0.095f;
                    LogSimMetrics("03_era_inland_cross");
                    RenderAndSave("03_era_inland_cross");
                    break;

                case 3:
                    // 4. 纯中世纪古城（非圆城墙 + 城门 + 商道 + 农田细路）
                    _dir.Field.seed = 2026;
                    _dir.ApplyPreset("medieval");
                    _dir.RunOneShot();
                    _dir.MapRenderer.showCrossField = false;
                    _dir.MapRenderer.camX = 0f;
                    _dir.MapRenderer.camY = 0f;
                    _dir.MapRenderer.camZoom = 0.34f;
                    LogSimMetrics("04_medieval_oneshot");
                    RenderAndSave("04_medieval_oneshot");
                    break;

                case 4:
                    // 5. 高速路实验室 + 2D 代价场热力透视
                    _dir.Field.seed = 2026;
                    _dir.ApplyPreset("highway_lab");
                    _dir.HwLab.showCostHeatmap = true;
                    _dir.MapRenderer.camX = 0f;
                    _dir.MapRenderer.camY = 0f;
                    _dir.MapRenderer.camZoom = 0.088f;
                    var a = _dir.HwLab.audit;
                    Debug.Log($"[TensorRoadsCapture] 05_highway_lab: totalKm={a.totalKm:F1} edges={a.edges} jct3={a.jct3} jct4={a.jct4} ics={a.ics} minDeg={a.minDeg:F1} sharp={a.sharpCount}");
                    RenderAndSave("05_highway_lab_heatmap");
                    break;

                default:
                    _finished = true;
                    _done?.Invoke();
                    return;
            }
        }
        catch (Exception e)
        {
            Debug.LogError("[TensorRoadsCapture] step " + _step + " exception: " + e);
            _finished = true;
            _done?.Invoke();
            return;
        }

        _step++;
        _waitFrames = 1;
    }

    void LogSimMetrics(string tag)
    {
        var s = _dir.Sim.stats;
        int parks = 0, greens = 0;
        if (_dir.Field.terrain != null)
        {
            for (int i = 0; i < _dir.Field.terrain.features.Count; i++)
            {
                var f = _dir.Field.terrain.features[i];
                if (f.urbanGreen) { greens++; if (f.isPark) parks++; }
            }
        }
        Debug.Log($"[TensorRoadsCapture] {tag}: stage={s.stageLabel} built={s.builtSegs} planned={s.plannedSegs} hw={s.highways} jct3={s.jct3Way} jct4={s.jct4Way} ic={s.serviceICs} elev={s.elevatedPct}% tun={s.tunnelPct}% subcenters={_dir.Sim.subcenters.Count} greens={greens} parks={parks} wallVerts={(_dir.Sim.medievalWall != null ? _dir.Sim.medievalWall.verts.Count : 0)}");
    }

    void RunSelfTests()
    {
        // A* 跨城寻路自测
        Vec2 pA = new Vec2(0f, 0f);
        Vec2 pB = _dir.Field.hubs.Count > 1 ? new Vec2(_dir.Field.hubs[_dir.Field.hubs.Count - 1].x, _dir.Field.hubs[_dir.Field.hubs.Count - 1].y) : new Vec2(1600f, 1200f);
        var pathRes = _dir.Sim.FindPath(pA, pB);
        Debug.Log($"[TensorRoadsCapture] SelfTest A* Path: found={pathRes.found} dist={pathRes.totalDist:F0}m segs={pathRes.segments.Count} reason={pathRes.reason}");

        // 玩家修路自测（井字路网 + 局部蓝图重算）
        var stamp = BlueprintSectorScheduler.BuildStampTemplate("hash", 900f, 900f, 15f, 260f, "major");
        var replan = _dir.Sim.AddPlayerRoads(stamp);
        Debug.Log($"[TensorRoadsCapture] SelfTest PlayerStamp: cancelled={replan.cancelledCount} portals={replan.portalCount} newSegs={replan.newBlueprintSegs}");

        // 战术核打击 + 弹坑自测
        var nuke = _dir.Sim.recon.ApplyTacticalNuke(_dir.Sim, -800f, -600f, 140f, 340f);
        Debug.Log($"[TensorRoadsCapture] SelfTest Nuke: removed={nuke.removedSegs} stubs={nuke.stubCount}");

        // 复原纯平原干净状态再截图
        _dir.Field.seed = 2026;
        _dir.Field.eraTerrainMode = "flat";
        _dir.ApplyPreset("era_evolution");
        _dir.RunOneShot();
    }

    void RenderAndSave(string name)
    {
        _dir.MapRenderer.MarkDirty();
        _dir.MapRenderer.RenderIfNeeded();

        var cam = _dir.MainCam;
        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        var prev = cam.targetTexture;
        cam.targetTexture = rt;
        cam.Render();

        RenderTexture.active = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply();
        RenderTexture.active = null;

        string path = Path.Combine(_outDir, name + ".png");
        File.WriteAllBytes(path, tex.EncodeToPNG());

        cam.targetTexture = prev;
        Destroy(tex);
        rt.Release();
        Destroy(rt);
        Debug.Log("[TensorRoadsCapture] saved " + path);
    }
}
#endif
