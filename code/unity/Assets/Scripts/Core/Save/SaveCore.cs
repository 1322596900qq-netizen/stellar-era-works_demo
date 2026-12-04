using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

/// <summary>
/// Demo5 存档核心（Core 层）：把「地图数据层 + 玩家状态」写成 JSON 文件，或从文件读回并套用到场景。
///
/// 是什么：存档 DTO（Entity 层 SaveData）↔ JSON 文本的转换、校验、落盘与枚举的唯一实现，全部为静态方法。
/// 存档目录固定为 Application.persistentDataPath/saves（打包后与 exe 分离，重装不丢）。
/// 职责：Capture 生成快照、Write/WriteSerialized 写文件、List 枚举并解析摘要、TryLoad 读取校验、
///       ApplyMap/ApplyPlayer 把数据套回 Manager、Delete 删除单条存档。
/// 不做：不保存网格 / 贴图 / 场景对象（导入后由数据层重新生成星球），不画 UI、不开线程、不触发重建。
/// 依赖：Entity 层 SaveData；以及 Manager 层 PlanetManager / PlanetCameraManager 的公开字段与方法（快照与套用）。
/// 被谁调用：UI 层 Demo5SavePage / Demo5EntryPage 直接调用；SaveViewModel 落地后应由 VM 编排。
/// 约束：按规范 Core 层不得引用 UI/Manager，本类直接吃 Manager 属于重构中间态（后续改为 VM 组装快照）；
///       所有方法必须在主线程调用——JsonUtility 与 Manager 字段都只在主线程安全，
///       文件读写当前同步发生在调用线程，规范要求后续改投 ThreadService 后台执行。
/// 序列化：字段名即磁盘存档格式，只允许追加、不得改名；MapData.bodyType 必须保持 "ProceduralPlanet"。
/// </summary>
public static class SaveCore
{
    /// <summary>存档结构版本号（整数），当前 1；出现不兼容变更时递增，作为 SaveMeta.schemaVersion 的默认值。</summary>
    public const int SchemaVersion = 1;
    /// <summary>存档格式最后更新日期（yyyy-MM-dd 字符串），当前 2026-11-21；改字段时同步更新，UI 标题展示。</summary>
    public const string LastUpdated = "2026-11-21";
    /// <summary>存档文件名前缀（字符串），固定 "planet_"；WriteSerialized 生成新文件名时拼接时间戳。</summary>
    const string FilePrefix = "planet_";

    /// <summary>存档目录的绝对路径（persistentDataPath/saves），只读；由 WriteSerialized / List / Delete 使用。</summary>
    public static string SaveDir => Path.Combine(Application.persistentDataPath, "saves");

    /// <summary>抓取当前场景快照：地图数据层 + 玩家视角，生成待写出的存档数据。</summary>
    /// <param name="planet">星球数据源，可为 null；为 null 时 map 段保持默认值。</param>
    /// <param name="rig">相机 Rig，可为 null；为 null 时 player 段保持默认值。</param>
    /// <returns>新构造的 SaveData，meta.createdAt 已写为当前本地时间（yyyy-MM-dd HH:mm:ss）。</returns>
    public static SaveData Capture(PlanetManager planet, PlanetCameraManager rig)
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
    /// <param name="data">待写出的存档数据，可为 null；为 null 时直接返回 null。</param>
    /// <returns>写出的 .json 完整路径；序列化或写文件失败时返回 null（错误已 Debug.LogError）。</returns>
    public static string Write(SaveData data)
    {
        if (data == null) return null;
        return WriteSerialized(JsonUtility.ToJson(data, true));
    }

    /// <summary>把已序列化的 JSON 写入新存档文件（导出进度条分步用）。</summary>
    /// <param name="json">已序列化的 JSON 文本，不能为 null 或空串。</param>
    /// <returns>写出的 .json 完整路径；参数为空或写文件异常时返回 null（异常已 Debug.LogError）。</returns>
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
    /// <returns>存档列表项数组；目录不存在或读取失败时返回空数组（失败已 Debug.LogError）。</returns>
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
    /// <param name="path">存档文件的绝对路径，不能为 null；文件不存在时直接失败。</param>
    /// <param name="data">成功时输出反序列化后的存档数据，失败时为 null；缺失的段会补默认实例。</param>
    /// <param name="error">失败原因（文件不存在 / 空文件 / 缺少 map 段 / 异常信息），成功时为 null。</param>
    /// <returns>读取并校验通过返回 true；否则 false。</returns>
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
    /// <param name="m">存档中的地图数据层，可为 null；为 null 时不做任何事。</param>
    /// <param name="planet">目标星球 Manager，可为 null；为 null 时不做任何事。</param>
    /// <returns>void；会直接写入 planet 的半径、种子、水体、山地、植被等字段（含安全夹取），不触发重建。</returns>
    public static void ApplyMap(MapData m, PlanetManager planet)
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
    /// <param name="p">存档中的玩家状态，可为 null；为 null 时不做任何事。</param>
    /// <param name="rig">目标相机 Rig，可为 null；为 null 时不做任何事。</param>
    /// <returns>void；会先解析星球边界，再直接写入星球欧拉角与「缩放 t / 经度 / 纬度 / 偏航 / 用户俯仰」位姿。</returns>
    public static void ApplyPlayer(PlayerData p, PlanetCameraManager rig)
    {
        if (p == null || rig == null) return;
        rig.ResolvePlanetBounds();
        rig.SetPlanetEuler(new Vector3(p.planetEulerX, p.planetEulerY, p.planetEulerZ));
        rig.SetPoseImmediate(p.zoomT, p.focusLonDeg, p.focusLatDeg, p.yawDeg, p.pitchUserDeg);
    }

    /// <summary>删除指定存档文件（文件不存在时静默返回）。</summary>
    /// <param name="path">存档的绝对路径，可为 null；为 null 时不做任何事。</param>
    /// <returns>void；删除成功无输出，失败时 Debug.LogError，不抛异常。</returns>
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

    /// <summary>生成存档列表的一行摘要（种子 / 半径 / 细分 / 视角）。</summary>
    /// <param name="d">已反序列化且 map、player 非 null 的存档数据，不能为 null。</param>
    /// <returns>供 UI 展示的中文摘要字符串。</returns>
    static string Describe(SaveData d)
    {
        var m = d.map;
        var p = d.player;
        return string.Format("种子 {0} · 半径 {1:0}m · 细分 {2} · 视角 {3:0.00} / 经 {4:0}° 纬 {5:0}°",
            m.seed, m.radius, m.subdivisions, p.zoomT, p.focusLonDeg, p.focusLatDeg);
    }
}

/// <summary>
/// 存档列表项（展示用 DTO，随 SaveCore 定义在 Core 层文件内，仅 UI 使用、不参与序列化）。
/// 由 SaveCore.List 逐文件组装并返回，字段均为当前列表渲染所需的只读快照；不写入磁盘。
/// </summary>
public class SaveFileInfo
{
    /// <summary>存档文件的绝对路径（含文件名），List 写入；UI 用它执行读取/删除。</summary>
    public string path;
    /// <summary>存档文件名（含 .json），List 写入；UI 列表显示用。</summary>
    public string fileName;
    /// <summary>文件大小（字节），List 写入；UI 显示用。</summary>
    public long sizeBytes;
    /// <summary>文件最后修改时间（本地时间，yyyy-MM-dd HH:mm:ss），List 写入。</summary>
    public string modifiedLocal;
    /// <summary>存档内记录的本体导出时间（yyyy-MM-dd HH:mm:ss），解析成功时由 meta.createdAt 写入。</summary>
    public string savedAt;
    /// <summary>一行摘要（种子/半径/细分/视角）；解析失败时为「解析失败：原因」，由 List 写入。</summary>
    public string summary;
    /// <summary>是否成功解析为 SaveData，List 写入；false 表示文件损坏或格式不符。</summary>
    public bool valid;
}
