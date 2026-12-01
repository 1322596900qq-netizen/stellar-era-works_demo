using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

/// <summary>
/// Demo7「isometric-city 复刻」总控构建器（P2 模块化重构版）：
/// 职责收束为：JSON 加载、主题解析（IsometricCityTheme）、材质生命周期管理、
/// 分帧调度 IsometricCityChunkManager 生成空间分块网格与事件通知。
/// 几何构造与三角化已全部拆入 IsometricCityMeshBuilder / IsometricCityEarcut / IsometricCityChunkManager。
/// </summary>
public class IsometricCityBuilder : MonoBehaviour
{
    /// <summary>开场城市（UI 启动时用它）。</summary>
    public string initialCity = "stuttgart";
    /// <summary>没有 UI 时是否在 Start 自动构建（编辑器批处理出图时置 false）。</summary>
    public bool autoBuildOnStart = true;

    /// <summary>当前城市数据（相机也用它的朝向/中心/宽度）。</summary>
    public IsometricCityData Data { get; private set; }
    /// <summary>当前城市 id。</summary>
    public string CurrentCity { get; private set; }
    /// <summary>当前生效的主题色板。</summary>
    public IsometricCityTheme Theme { get; private set; }
    /// <summary>空间分块管理器（供后续现代城市动态局部重建 Chunk）。</summary>
    public IsometricCityChunkManager ChunkManager { get; private set; }

    /// <summary>数据加载并构建完成后触发（相机用它复位视角）。</summary>
    public event Action<IsometricCityData> CityLoaded;
    /// <summary>数据缺失或解析失败时触发（UI 用它复位忙碌态，避免按钮死锁）。</summary>
    public event Action<string, string> CityBuildFailed;
    /// <summary>是否正在构建。</summary>
    public bool IsBuilding { get; private set; }

    readonly Dictionary<int, Material> _flatMats = new Dictionary<int, Material>();
    Material _buildingMat;

    void Awake()
    {
        EnsureChunkManager();
    }

    void Start()
    {
        if (!autoBuildOnStart) return;
        if (FindObjectOfType<IsometricCityUI>() == null && !IsBuilding)
            StartCoroutine(BuildCityRoutine(initialCity, null));
    }

    void OnDestroy()
    {
        ChunkManager?.ClearAll();
        ReleaseMaterials();
    }

    void EnsureChunkManager()
    {
        if (ChunkManager == null)
            ChunkManager = new IsometricCityChunkManager(transform, GetFlatLayerMaterial, GetBuildingMaterial);
    }

    /// <summary>同步构建（编辑器出图/批处理用）：把协程一次性跑完。</summary>
    public void BuildImmediate(string cityId)
    {
        EnsureChunkManager();
        var e = BuildCityRoutine(cityId, null);
        while (e.MoveNext()) { }
    }

    /// <summary>对外入口：切换并构建城市，progress(0..1, 文案)。</summary>
    public void BuildCity(string cityId, Action<float, string> progress)
    {
        EnsureChunkManager();
        if (IsBuilding)
        {
            progress?.Invoke(1f, "正在构建，请稍候");
            return;
        }
        StartCoroutine(BuildCityRoutine(cityId, progress));
    }

    /// <summary>协程：读数据 → 选主题 → 空间分桶 → 地面/地块 → 分块路网与建筑。</summary>
    public IEnumerator BuildCityRoutine(string cityId, Action<float, string> progress)
    {
        EnsureChunkManager();
        IsBuilding = true;
        ChunkManager.ClearAll();
        yield return null;

        progress?.Invoke(0.02f, "读取 " + cityId);
        string json = LoadJson(cityId);
        if (string.IsNullOrEmpty(json))
        {
            string msg = "缺少数据：" + cityId;
            Debug.LogError("[IsometricCity] 找不到城市数据：" + cityId);
            progress?.Invoke(1f, msg);
            IsBuilding = false;
            CityBuildFailed?.Invoke(cityId, msg);
            yield break;
        }

        var data = JsonUtility.FromJson<IsometricCityData>(json);
        if (data == null)
        {
            string msg = "数据解析失败：" + cityId;
            Debug.LogError("[IsometricCity] JSON 解析失败：" + cityId);
            progress?.Invoke(1f, msg);
            IsBuilding = false;
            CityBuildFailed?.Invoke(cityId, msg);
            yield break;
        }

        Data = data;
        CurrentCity = cityId;
        Theme = IsometricCityTheme.Resolve(data.style, cityId);
        ApplyThemeAmbient(Theme.Ambient);
        yield return null;

        progress?.Invoke(0.06f, $"加载主题 [{Theme.Name}] 并分块");
        ApplySun(data.headingDeg);
        ChunkManager.Ingest(data, Theme);
        yield return null;

        progress?.Invoke(0.10f, "生成地面与带洞地块");
        ChunkManager.BuildGlobalGroundAndAreas(data);
        yield return null;

        // 手动驱动子协程：保证编辑器 BuildImmediate 同步 MoveNext 也能完整执行
        var chunkStep = ChunkManager.BuildAllChunksRoutine(progress);
        while (chunkStep.MoveNext()) yield return chunkStep.Current;

        progress?.Invoke(1f, "完成");
        IsBuilding = false;
        CityLoaded?.Invoke(data);
        Debug.Log($"[IsometricCity] {data.title}（主题 {Theme.Name}，{ChunkManager.ChunkCount} 个空间分块）：" +
                  $"道路 {data.roads?.Length ?? 0}，路口 {data.junctions?.Length ?? 0}，" +
                  $"建筑 {data.buildings?.Length ?? 0}，面 {data.areas?.Length ?? 0}，铁路 {data.rails?.Length ?? 0}");
    }

    static string LoadJson(string cityId)
    {
        try
        {
            string p = Path.Combine(Application.streamingAssetsPath, "IsometricCity", cityId + ".json");
            if (File.Exists(p)) return File.ReadAllText(p);
        }
        catch (Exception e)
        {
            Debug.LogWarning("[IsometricCity] StreamingAssets 读取失败：" + e.Message);
        }
        var asset = Resources.Load<TextAsset>("IsometricCity/" + cityId);
        return asset != null ? asset.text : null;
    }

    /// <summary>太阳方向与 isometric-city styled 一致：从观察者左后方照来（ENU → Unity），随城市朝向旋转。</summary>
    public static void ApplySun(float headingDeg)
    {
        float h = headingDeg * Mathf.Deg2Rad;
        Vector2 f = new Vector2(Mathf.Sin(h), Mathf.Cos(h));
        Vector2 r = new Vector2(Mathf.Cos(h), -Mathf.Sin(h));
        Vector3 sunEnu = new Vector3(-0.45f * f.x - 0.55f * r.x, -0.45f * f.y - 0.55f * r.y, 0.8f).normalized;
        Shader.SetGlobalVector("_IC_SunDir", new Vector4(sunEnu.x, sunEnu.z, sunEnu.y, 0f));
    }

    /// <summary>#rrggbb → Color（兼容现有脚本静态调用）。</summary>
    public static Color Hex(string s) => IsometricCityTheme.Hex(s);

    Material GetFlatLayerMaterial(int queue)
    {
        if (_flatMats.TryGetValue(queue, out var existing) && existing != null) return existing;
        var asset = Resources.Load<Material>("IsometricCity/IsometricCityFlatLayer");
        var shader = asset != null ? asset.shader : Shader.Find("IsometricCity/FlatLayerVertex");
        var m = new Material(shader) { name = "IsometricCityFlatLayer_" + queue };
        m.SetFloat("_Ambient", Theme != null ? Theme.Ambient : 0.70f);
        m.renderQueue = queue;
        _flatMats[queue] = m;
        return m;
    }

    Material GetBuildingMaterial()
    {
        if (_buildingMat != null) return _buildingMat;
        var asset = Resources.Load<Material>("IsometricCity/IsometricCityFlat");
        var shader = asset != null ? asset.shader : Shader.Find("IsometricCity/FlatVertex");
        var m = new Material(shader) { name = "IsometricCityBuildings" };
        m.SetFloat("_Ambient", Theme != null ? Theme.Ambient : 0.70f);
        m.renderQueue = IsometricCityChunkManager.QueueBuildings;
        _buildingMat = m;
        return m;
    }

    void ApplyThemeAmbient(float ambient)
    {
        foreach (var kv in _flatMats)
            if (kv.Value != null) kv.Value.SetFloat("_Ambient", ambient);
        if (_buildingMat != null) _buildingMat.SetFloat("_Ambient", ambient);
    }

    void ReleaseMaterials()
    {
        foreach (var kv in _flatMats)
        {
            if (kv.Value == null) continue;
            if (Application.isPlaying) Destroy(kv.Value); else DestroyImmediate(kv.Value);
        }
        _flatMats.Clear();
        if (_buildingMat != null)
        {
            if (Application.isPlaying) Destroy(_buildingMat); else DestroyImmediate(_buildingMat);
            _buildingMat = null;
        }
    }
}
