using System;

/// <summary>
/// Demo5 存档 DTO：只放可序列化字段，JsonUtility 直接读写。
/// 结构分四段：meta（文件自身信息）/ map（地图数据层）/ player（玩家交互状态）/ future（未来世界与轨道预留）。
/// 星球只导出数据层，导入后由数据层重新生成地形与场景，不保存任何网格/贴图。
/// </summary>
[Serializable]
public class SaveData
{
    public SaveMeta meta = new SaveMeta();
    public MapData map = new MapData();
    public PlayerData player = new PlayerData();
    public FutureData future = new FutureData();
}

/// <summary>文件自身信息：版本、创建/更新时间。新字段只能追加，旧字段不改语义。</summary>
[Serializable]
public class SaveMeta
{
    public int schemaVersion = SaveService.SchemaVersion;
    public string title = "Stellar Era Works 星球存档";
    public string gameVersion = "demo";
    /// <summary>本次导出时间（真实时间，yyyy-MM-dd HH:mm:ss）。</summary>
    public string createdAt = "";
    /// <summary>存档格式最后更新日期，Demo5 标题里展示。</summary>
    public string lastUpdated = SaveService.LastUpdated;
    public string generator = "Demo5";
}

/// <summary>地图数据层：能唯一重建一颗程序化星球的全部参数。</summary>
[Serializable]
public class MapData
{
    // ---- 世界 / 星系 / 天体定位（旧世界=太阳系，新世界=比邻星，后续按需扩展）----
    public string worldId = "old-world";
    public string systemId = "sol";
    public string bodyId = "earth";
    public string bodyType = "ProceduralPlanet";

    // ---- 与 CelestialBody 对齐 ----
    public float radius = 2000f;
    public int subdivisions = 8;
    public int seed = 20261119;
    public float waterLevel = -2.6f;
    public float waterFraction = 0.34f;

    // ---- 与 ProceduralPlanet 对齐 ----
    public float basinDepth = 4f;
    public int mountainCount = 2;
    public float mountainHeightMin = 34f;
    public float mountainHeightMax = 56f;
    public float mountainBaseRadiusMin = 90f;
    public float mountainBaseRadiusMax = 140f;
    public bool enableTrees = true;
    public int forestClusterCount = 80;
    public int treeCount = 12000;
    public float coastClearMeters = 110f;
}

/// <summary>玩家交互状态：当前所在世界/看哪颗星球，以及星球视角。</summary>
[Serializable]
public class PlayerData
{
    public string worldId = "old-world";
    public string systemId = "sol";
    public string bodyId = "earth";
    /// <summary>缩放系数 0（远）~1（贴地）。</summary>
    public float zoomT = 0.62f;
    public float focusLonDeg = 20f;
    public float focusLatDeg = 26f;
    public float yawDeg = 0f;
    public float pitchUserDeg = -10f;
    /// <summary>星球本体朝向 X（世界欧拉角，度）：右键世界拖拽 / 中键自转会改变它。</summary>
    public float planetEulerX = 0f;
    /// <summary>星球本体朝向 Y（世界欧拉角，度）。</summary>
    public float planetEulerY = 0f;
    /// <summary>星球本体朝向 Z（世界欧拉角，度）。</summary>
    public float planetEulerZ = 0f;
}

/// <summary>
/// 未来字段（本轮只占位，不参与渲染）：
/// 游戏时间、恒星光照角度、星球在星系中的轨道位置。字段一旦写入就保持兼容，只允许追加。
/// </summary>
[Serializable]
public class FutureData
{
    /// <summary>游戏内时间（真实 ISO 字符串，便于人读）。</summary>
    public string gameTimeIso = "";
    /// <summary>游戏内时间（秒，从纪元起算，便于计算）。</summary>
    public float gameTimeSeconds = 0f;

    /// <summary>恒星在球面坐标系中的方位角（度）。</summary>
    public float sunAzimuthDeg = 0f;
    /// <summary>恒星高度角（度），0=地平线，90=天顶。</summary>
    public float sunElevationDeg = 0f;

    public OrbitData orbit = new OrbitData();
}

/// <summary>轨道参数（公里 / 度 / 天）。</summary>
[Serializable]
public class OrbitData
{
    public float semiMajorAxisKm = 149600000f;
    public float eccentricity = 0.0167f;
    public float inclinationDeg = 0f;
    public float meanAnomalyDeg = 0f;
    public float orbitalPeriodDays = 365.25f;
}
