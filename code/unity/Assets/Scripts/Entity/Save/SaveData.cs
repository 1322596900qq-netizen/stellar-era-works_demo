using System;

/// <summary>
/// Demo5 存档 DTO（Entity 层，纯数据）：只放可序列化字段，JsonUtility 直接读写。
/// 结构分四段：meta（文件自身信息）/ map（地图数据层）/ player（玩家交互状态）/ future（未来世界与轨道预留）。
/// 星球只导出数据层，导入后由数据层重新生成地形与场景，不保存任何网格/贴图。
///
/// 职责：定义磁盘存档的字段结构与默认值（新存档初值）。
/// 不做：不含方法/校验/IO，不引用 UnityEngine 运行时对象，不决定何时读写。
/// 依赖：无（仅 System）；被 SaveCore 序列化/反序列化，被 UI 只读展示。
/// 序列化约束：字段名即磁盘存档格式，发布后禁止改名/删除，只允许在末尾追加；
/// MapData.bodyType 必须保持字符串 "ProceduralPlanet"；默认值只影响新存档，读档时以文件中的值为准。
/// 线程：纯 POCO，可跨线程传递，但通常只在主线程由 SaveCore 读写。
/// </summary>
[Serializable]
public class SaveData
{
    /// <summary>文件自身信息段（版本、标题、创建/更新时间），由 SaveCore.Capture 写入，读档缺失时补默认实例。</summary>
    public SaveMeta meta = new SaveMeta();
    /// <summary>地图数据层（唯一重建星球所需的全部参数），由 SaveCore.Capture 写入，读档时必须存在。</summary>
    public MapData map = new MapData();
    /// <summary>玩家交互状态（当前世界与星球视角），由 SaveCore.Capture 写入，读档缺失时补默认实例。</summary>
    public PlayerData player = new PlayerData();
    /// <summary>未来字段占位（游戏时间、恒星光照、轨道），本轮不参与渲染，读档缺失时补默认实例。</summary>
    public FutureData future = new FutureData();
}

/// <summary>
/// 文件自身信息（Entity 层纯数据）：版本、标题、生成器与创建/更新时间。
/// 职责：记录存档格式版本与来源，便于 UI 展示和后续兼容处理；新字段只能追加，旧字段不改语义。
/// 不做：不含逻辑、不做版本迁移（迁移由 SaveCore 负责）。
/// 依赖：无；被 SaveCore 读写，被存档列表 UI 展示。
/// 序列化约束：字段名即磁盘格式，发布后禁止改名；schemaVersion 与 SaveCore.SchemaVersion 对应。
/// </summary>
[Serializable]
public class SaveMeta
{
    /// <summary>存档结构版本号（整数），默认取 SaveCore.SchemaVersion（当前 1）；写新存档时写入，读档时用于兼容判断。</summary>
    public int schemaVersion = SaveCore.SchemaVersion;
    /// <summary>存档标题（字符串），默认 "Stellar Era Works 星球存档"；仅 UI 展示，不参与逻辑。</summary>
    public string title = "Stellar Era Works 星球存档";
    /// <summary>生成该存档的游戏版本标识（字符串），默认 "demo"；由 SaveCore.Capture 沿用默认值，仅展示/排障用。</summary>
    public string gameVersion = "demo";
    /// <summary>本次导出时间（真实时间，yyyy-MM-dd HH:mm:ss），由 SaveCore.Capture 写入，列表展示用。</summary>
    public string createdAt = "";
    /// <summary>存档格式最后更新日期（yyyy-MM-dd 字符串），默认 SaveCore.LastUpdated；Demo5 标题里展示。</summary>
    public string lastUpdated = SaveCore.LastUpdated;
    /// <summary>生成器标识（字符串），默认 "Demo5"；用于区分不同 Demo 产出的存档。</summary>
    public string generator = "Demo5";
}

/// <summary>
/// 地图数据层（Entity 层纯数据）：能唯一重建一颗程序化星球的全部参数。
/// 职责：承载世界/星系/天体定位与地形、水体、山地、植被的生成参数，供导入后重建星球。
/// 不做：不含地形计算与网格生成（由 PlanetManager / TerrainCore 负责），不引用 Unity 对象。
/// 依赖：无；被 SaveCore.Capture 写入、ApplyMap 套用到 PlanetManager。
/// 序列化约束：字段名即磁盘格式，发布后禁止改名，只允许追加；bodyType 必须保持 "ProceduralPlanet"。
/// </summary>
[Serializable]
public class MapData
{
    // ---- 世界 / 星系 / 天体定位（旧世界=太阳系，新世界=比邻星，后续按需扩展）----
    /// <summary>世界标识（字符串），默认 "old-world"（旧世界 = 太阳系）；后续新世界按需扩展，不改旧值。</summary>
    public string worldId = "old-world";
    /// <summary>星系标识（字符串），默认 "sol"（太阳系）；新世界为比邻星等。</summary>
    public string systemId = "sol";
    /// <summary>天体标识（字符串），默认 "earth"；在星系内唯一定位一颗星球。</summary>
    public string bodyId = "earth";
    /// <summary>天体类型（字符串），必须保持 "ProceduralPlanet"；程序化星球生成器据此识别存档，改名会导致导入失败。</summary>
    public string bodyType = "ProceduralPlanet";

    // ---- 与 CelestialBody 对齐 ----
    /// <summary>星球半径（米），默认 2000；由 SaveCore.Capture 写入，ApplyMap 时夹取到 10~20000。</summary>
    public float radius = 2000f;
    /// <summary>地形细分等级（整数），默认 8；由 Capture 写入，ApplyMap 时夹取到 4~8。</summary>
    public int subdivisions = 8;
    /// <summary>程序化生成种子（整数），默认 20261119；0 会被 ApplyMap 替换为默认种子。</summary>
    public int seed = 20261119;
    /// <summary>水位高度（米，相对基准球面），默认 -2.6；负值表示水面低于基准球面。</summary>
    public float waterLevel = -2.6f;
    /// <summary>水体覆盖比例（0~1），默认 0.34；ApplyMap 时夹取到 0.05~0.6。</summary>
    public float waterFraction = 0.34f;

    // ---- 与 CelestialBody 对齐 ----
    /// <summary>海盆下凹深度（米），默认 4；决定海洋区域相对基准球面的下沉量。</summary>
    public float basinDepth = 4f;
    /// <summary>山脉数量（座），默认 2；ApplyMap 时负数按 0 处理。</summary>
    public int mountainCount = 2;
    /// <summary>山脉高度下限（米），默认 34；与上限一起构成高程随机区间。</summary>
    public float mountainHeightMin = 34f;
    /// <summary>山脉高度上限（米），默认 56；需不小于下限。</summary>
    public float mountainHeightMax = 56f;
    /// <summary>山体底面半径下限（米），默认 90；与上限一起构成山坡宽度随机区间。</summary>
    public float mountainBaseRadiusMin = 90f;
    /// <summary>山体底面半径上限（米），默认 140；需不小于下限。</summary>
    public float mountainBaseRadiusMax = 140f;
    /// <summary>是否生成树木（布尔），默认 true；由 Capture 写入，ApplyMap 直接套用。</summary>
    public bool enableTrees = true;
    /// <summary>森林簇数量（簇），默认 80；ApplyMap 时负数按 0 处理。</summary>
    public int forestClusterCount = 80;
    /// <summary>树木总数量（棵），默认 12000；ApplyMap 时负数按 0 处理。</summary>
    public int treeCount = 12000;
    /// <summary>海岸线留白宽度（米），默认 110；沿岸该范围内不生成植被，负数按 0 处理。</summary>
    public float coastClearMeters = 110f;
}

/// <summary>
/// 玩家交互状态（Entity 层纯数据）：当前所在世界/看哪颗星球，以及星球视角。
/// 职责：记录世界定位与相机位姿（缩放、焦点经纬、偏航、用户俯仰、星球欧拉角），供导入后一键恢复视角。
/// 不做：不含位姿计算与平滑（由 PlanetCameraManager 负责），不引用 Unity 对象。
/// 依赖：无；被 SaveCore.Capture 写入、ApplyPlayer 套用到 PlanetCameraManager。
/// 序列化约束：字段名即磁盘格式，发布后禁止改名，只允许追加。
/// </summary>
[Serializable]
public class PlayerData
{
    /// <summary>当前所在世界标识（字符串），默认 "old-world"；与 MapData.worldId 对应。</summary>
    public string worldId = "old-world";
    /// <summary>当前所在星系标识（字符串），默认 "sol"。</summary>
    public string systemId = "sol";
    /// <summary>当前所在天体标识（字符串），默认 "earth"。</summary>
    public string bodyId = "earth";
    /// <summary>缩放系数（0~1，0 = 最近贴地、1 = 最远整星），默认 1（地轴对齐的星球级）；由 PlanetCameraManager.zoomT 捕获。</summary>
    public float zoomT = 1f;
    /// <summary>焦点经度（度，0~360），默认 0；由相机 Rig 捕获，导入时直接套用。</summary>
    public float focusLonDeg = 0f;
    /// <summary>焦点纬度（度，-89.5~89.5），默认 0（赤道，地轴竖直时北极在上）；由相机 Rig 捕获，导入时平滑时夹到纬度上限。</summary>
    public float focusLatDeg = 0f;
    /// <summary>相机偏航角（度，绕当地竖直方向），默认 0；由相机 Rig 捕获。</summary>
    public float yawDeg = 0f;
    /// <summary>用户附加俯仰角（度，与默认倾角相加，正值更俯视），默认 0；接管时按 ZoomProfileCore.PitchUserMax 夹取。</summary>
    public float pitchUserDeg = 0f;
    /// <summary>星球本体朝向 X（世界欧拉角，度）：右键世界拖拽 / 中键自转会改变它，由 Rig 捕获。</summary>
    public float planetEulerX = 0f;
    /// <summary>星球本体朝向 Y（世界欧拉角，度）：由 Rig 捕获，导入时写回 planetRoot.eulerAngles。</summary>
    public float planetEulerY = 0f;
    /// <summary>星球本体朝向 Z（世界欧拉角，度）：由 Rig 捕获，导入时写回 planetRoot.eulerAngles。</summary>
    public float planetEulerZ = 0f;
}

/// <summary>
/// 未来字段占位（Entity 层纯数据，本轮只占位，不参与渲染）：
/// 游戏时间、恒星光照角度、星球在星系中的轨道位置。
/// 职责：提前固定未来世界的存档结构，保证旧存档升级后仍可读。
/// 不做：本轮不参与任何计算与渲染，不会被 SaveCore 写入真实值（保持默认）。
/// 依赖：无；被 SaveCore 读写（仅透传），暂无消费方。
/// 序列化约束：字段一旦写入就保持兼容，只允许追加、不得改名或删除语义。
/// </summary>
[Serializable]
public class FutureData
{
    /// <summary>游戏内时间（ISO 8601 字符串，便于人读），默认空串；预留字段，本轮无写入方。</summary>
    public string gameTimeIso = "";
    /// <summary>游戏内时间（秒，从纪元起算，便于计算），默认 0；预留字段，本轮无写入方。</summary>
    public float gameTimeSeconds = 0f;

    /// <summary>恒星在球面坐标系中的方位角（度，0~360），默认 0；预留字段，本轮无写入方。</summary>
    public float sunAzimuthDeg = 0f;
    /// <summary>恒星高度角（度，0 = 地平线，90 = 天顶），默认 0；预留字段，本轮无写入方。</summary>
    public float sunElevationDeg = 0f;

    /// <summary>轨道参数段，默认空实例；预留字段，读档缺失时由 SaveCore 补默认实例。</summary>
    public OrbitData orbit = new OrbitData();
}

/// <summary>
/// 轨道参数（Entity 层纯数据，单位：公里 / 度 / 天）。
/// 职责：记录星球绕恒星的轨道六参数子集，供未来星系玩法使用。
/// 不做：本轮不参与渲染与运动计算，无写入方。
/// 依赖：无；被 FutureData 持有、由 SaveCore 透传。
/// 序列化约束：字段名即磁盘格式，发布后禁止改名，只允许追加。
/// </summary>
[Serializable]
public class OrbitData
{
    /// <summary>轨道半长轴（公里），默认 149600000（约 1 AU）；预留字段，本轮无写入方。</summary>
    public float semiMajorAxisKm = 149600000f;
    /// <summary>轨道偏心率（无量纲，0 = 正圆，0~1），默认 0.0167；预留字段，本轮无写入方。</summary>
    public float eccentricity = 0.0167f;
    /// <summary>轨道倾角（度），默认 0；预留字段，本轮无写入方。</summary>
    public float inclinationDeg = 0f;
    /// <summary>平近点角（度，0~360），默认 0；预留字段，本轮无写入方。</summary>
    public float meanAnomalyDeg = 0f;
    /// <summary>公转周期（天），默认 365.25；预留字段，本轮无写入方。</summary>
    public float orbitalPeriodDays = 365.25f;
}
