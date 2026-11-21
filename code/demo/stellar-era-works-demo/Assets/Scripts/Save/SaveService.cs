using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

/// <summary>
/// Demo5 存档服务：把「地图数据层 + 玩家状态」写成 JSON 文件，或从文件读回并套用到场景。
/// 存档目录固定为 Application.persistentDataPath/saves（打包后与 exe 分离，重装不丢）。
/// 只做数据层，不保存网格 / 贴图 / 场景对象；导入后由数据层重新生成星球。
/// </summary>
public static class SaveService
{
    public const int SchemaVersion = 1;
    public const string LastUpdated = "2026-11-21";
    const string FilePrefix = "planet_";

    public static string SaveDir => Path.Combine(Application.persistentDataPath, "saves");

    /// <summary>当前场景 → 存档数据（地图数据层 + 玩家视角）。</summary>
    public static SaveData Capture(ProceduralPlanet planet, PlanetCameraRig rig)
    {
        var data = new SaveData();
        data.meta.createdAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");

        if (planet != null)
        {
            var m = data.map;
            m.radius = planet.radius;
            m.subdivisions = planet.subdivisions;
            m.seed = planet.seed;
            m.waterLevel = planet.waterLevel;
            m.waterFraction = planet.waterFraction;
            m.basinDepth = planet.basinDepth;
            m.mountainCount = planet.mountainCount;
            m.mountainHeightMin = planet.mountainHeight.x;
            m.mountainHeightMax = planet.mountainHeight.y;
            m.mountainBaseRadiusMin = planet.mountainBaseRadius.x;
            m.mountainBaseRadiusMax = planet.mountainBaseRadius.y;
            m.enableTrees = planet.enableTrees;
            m.forestClusterCount = planet.forestClusterCount;
            m.treeCount = planet.treeCount;
            m.coastClearMeters = planet.coastClearMeters;
        }

        if (rig != null)
        {
            var p = data.player;
            p.zoomT = rig.zoomT;
            p.focusLonDeg = rig.focusLonDeg;
            p.focusLatDeg = rig.focusLatDeg;
            p.yawDeg = rig.yawDeg;
            p.pitchUserDeg = rig.pitchUserDeg;
            Vector3 planetEuler = rig.PlanetEuler;
            p.planetEulerX = planetEuler.x;
            p.planetEulerY = planetEuler.y;
            p.planetEulerZ = planetEuler.z;
        }

        return data;
    }

    /// <summary>序列化并写入，返回完整路径；失败返回 null。</summary>
    public static string Write(SaveData data)
    {
        if (data == null) return null;
        return WriteSerialized(JsonUtility.ToJson(data, true));
    }

    /// <summary>把已序列化的 JSON 写入新存档文件（导出进度条分步用）。</summary>
    public static string WriteSerialized(string json)
    {
        if (string.IsNullOrEmpty(json)) return null;
        try
        {
            Directory.CreateDirectory(SaveDir);
            string baseName = FilePrefix + DateTime.Now.ToString("yyyyMMdd_HHmmss");
            string path = Path.Combine(SaveDir, baseName + ".json");
            for (int i = 2; File.Exists(path); i++)
                path = Path.Combine(SaveDir, baseName + "_" + i + ".json");

            File.WriteAllText(path, json, new UTF8Encoding(false));
            Debug.Log("[Save] 已导出 " + path);
            return path;
        }
        catch (Exception e)
        {
            Debug.LogError("[Save] 导出失败：" + e);
            return null;
        }
    }

    /// <summary>枚举存档目录下的全部 .json，按修改时间倒序。</summary>
    public static SaveFileInfo[] List()
    {
        var result = new List<SaveFileInfo>();
        if (!Directory.Exists(SaveDir)) return result.ToArray();

        var files = new List<FileInfo>();
        try
        {
            foreach (var f in Directory.GetFiles(SaveDir, "*.json"))
                files.Add(new FileInfo(f));
        }
        catch (Exception e)
        {
            Debug.LogError("[Save] 读取存档目录失败：" + e);
            return result.ToArray();
        }
        files.Sort((a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));

        foreach (var f in files)
        {
            var info = new SaveFileInfo
            {
                path = f.FullName,
                fileName = f.Name,
                sizeBytes = f.Length,
                modifiedLocal = f.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"),
                summary = "无法解析",
                valid = false,
            };
            SaveData d;
            string err;
            if (TryLoad(f.FullName, out d, out err))
            {
                info.valid = true;
                info.savedAt = d.meta != null ? d.meta.createdAt : "";
                info.summary = Describe(d);
            }
            else
            {
                info.summary = "解析失败：" + err;
            }
            result.Add(info);
        }
        return result.ToArray();
    }

    /// <summary>读取并反序列化一个存档。</summary>
    public static bool TryLoad(string path, out SaveData data, out string error)
    {
        data = null;
        error = null;
        try
        {
            if (!File.Exists(path)) { error = "文件不存在"; return false; }
            string json = File.ReadAllText(path, Encoding.UTF8);
            if (string.IsNullOrWhiteSpace(json)) { error = "空文件"; return false; }
            data = JsonUtility.FromJson<SaveData>(json);
            if (data == null || data.map == null) { error = "缺少 map 段"; return false; }
            if (data.player == null) data.player = new PlayerData();
            if (data.meta == null) data.meta = new SaveMeta();
            if (data.future == null) data.future = new FutureData();
            if (data.meta.schemaVersion <= 0) data.meta.schemaVersion = SchemaVersion;
            return true;
        }
        catch (Exception e)
        {
            error = e.Message;
            return false;
        }
    }

    /// <summary>把地图数据层套用到星球（不负责重建，调用方随后执行 RebuildAsync）。</summary>
    public static void ApplyMap(MapData m, ProceduralPlanet planet)
    {
        if (m == null || planet == null) return;

        planet.radius = Mathf.Clamp(m.radius > 1f ? m.radius : 2000f, 10f, 20000f);
        planet.subdivisions = Mathf.Clamp(m.subdivisions, 4, 8);
        planet.seed = m.seed != 0 ? m.seed : 20261119;
        planet.waterLevel = m.waterLevel;
        planet.waterFraction = Mathf.Clamp(m.waterFraction, 0.05f, 0.6f);
        planet.basinDepth = m.basinDepth;
        planet.mountainCount = Mathf.Max(0, m.mountainCount);
        planet.mountainHeight = new Vector2(m.mountainHeightMin, m.mountainHeightMax);
        planet.mountainBaseRadius = new Vector2(m.mountainBaseRadiusMin, m.mountainBaseRadiusMax);
        planet.enableTrees = m.enableTrees;
        planet.forestClusterCount = Mathf.Max(0, m.forestClusterCount);
        planet.treeCount = Mathf.Max(0, m.treeCount);
        planet.coastClearMeters = Mathf.Max(0f, m.coastClearMeters);
    }

    /// <summary>把玩家状态套用到相机（会立即生效，不做平滑）。</summary>
    public static void ApplyPlayer(PlayerData p, PlanetCameraRig rig)
    {
        if (p == null || rig == null) return;
        rig.ResolvePlanetBounds();
        rig.SetPlanetEuler(new Vector3(p.planetEulerX, p.planetEulerY, p.planetEulerZ));
        rig.SetPoseImmediate(p.zoomT, p.focusLonDeg, p.focusLatDeg, p.yawDeg, p.pitchUserDeg);
    }

    public static void Delete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (Exception e)
        {
            Debug.LogError("[Save] 删除失败：" + e);
        }
    }

    static string Describe(SaveData d)
    {
        var m = d.map;
        var p = d.player;
        return string.Format("种子 {0} · 半径 {1:0}m · 细分 {2} · 视角 {3:0.00} / 经 {4:0}° 纬 {5:0}°",
            m.seed, m.radius, m.subdivisions, p.zoomT, p.focusLonDeg, p.focusLatDeg);
    }
}

/// <summary>存档列表项（仅 UI 用，不参与序列化）。</summary>
public class SaveFileInfo
{
    public string path;
    public string fileName;
    public long sizeBytes;
    public string modifiedLocal;
    public string savedAt;
    public string summary;
    public bool valid;
}
