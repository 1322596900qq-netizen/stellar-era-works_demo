using System;

/// <summary>
/// isometric-city 城市数据（Demo7 P2）：由 code/demo/script/isometric-city/build_city_data.js 生成，
/// 字段名与 JSON 一致，供 Unity JsonUtility 反序列化。
/// 坐标：ENU（东、北），单位米，原点为 isometric-city 的区域 origin。
/// 职责：只做数据结构与常量；不做任何生成逻辑。
/// </summary>
[Serializable]
public class IsometricCityData
{
    /// <summary>数据版本（2 = 真实脚印；3 = 支持 multipolygon 内环洞 hl）。</summary>
    public int version;
    /// <summary>标题（界面显示用）。</summary>
    public string title;
    /// <summary>数据来源说明（ODbL 署名）。</summary>
    public string source;
    /// <summary>风格预设名（stuttgart / tel-aviv-yafo / bratislava / modern-city）。</summary>
    public string style;
    /// <summary>开场视野宽度（米），与 isometric-city 的 City.widthM 一致。</summary>
    public float widthM;
    /// <summary>相机朝向（罗盘方位角，度）。</summary>
    public float headingDeg;
    /// <summary>相机俯角（度），45° = 立面与屋顶等量。</summary>
    public float pitchDeg;
    /// <summary>投影原点 [lat, lon]。</summary>
    public float[] origin;
    /// <summary>城市默认视图中心（ENU，米）。</summary>
    public float[] center;
    /// <summary>公路（含步行道，c=7 表示非机动车道/步道）。</summary>
    public CityRoad[] roads;
    /// <summary>路口圆盘（道路节点被 2 条以上道路共用处）。</summary>
    public CityJunction[] junctions;
    /// <summary>铁路中心线。</summary>
    public CityRail[] rails;
    /// <summary>面状地物（土地利用、绿地、水系、广场…）。</summary>
    public CityArea[] areas;
    /// <summary>建筑（真实脚印 + 高度 + 屋顶形态）。</summary>
    public CityBuilding[] buildings;
}

/// <summary>一条道路：c 类别（0 高速…6 禁车道，7 步道）、w 路面宽（米）、o 单行、n 车道数、l 折线 [e,n,e,n…]。</summary>
[Serializable]
public class CityRoad
{
    public int c;
    public float w;
    public int o;
    public int n;
    public float[] l;
}

/// <summary>一个路口圆盘：x/z 为 ENU 坐标，w 为最大路宽。</summary>
[Serializable]
public class CityJunction
{
    public float x;
    public float z;
    public float w;
}

/// <summary>一段铁路：l 折线 [e,n,e,n…]。</summary>
[Serializable]
public class CityRail
{
    public float[] l;
}

/// <summary>一个二维闭合环（用于 JsonUtility 反序列化内环洞，规避 float[][] 不支持限制）。</summary>
[Serializable]
public class Ring2D
{
    public float[] p;
}

/// <summary>一个面：k 类型键，p 外环 [e,n,e,n…]，hl 可选内环洞列表（向后兼容旧 JSON）。</summary>
[Serializable]
public class CityArea
{
    public string k;
    public float[] p;
    public Ring2D[] hl;
}

/// <summary>
/// 一栋建筑：p 是 OSM 外脚印环 [e,n,e,n…]，hl 可选天井内环洞列表，h 檐口高度（米），
/// w 墙色索引，r 屋顶色索引，s 屋顶形态（0 平屋顶 / 1 四坡屋顶）。
/// </summary>
[Serializable]
public class CityBuilding
{
    public float[] p;
    public Ring2D[] hl;
    public float h;
    public int w;
    public int r;
    public int s;
}

/// <summary>城市清单（StreamingAssets/IsometricCity/manifest.json），顶部切换按钮用。</summary>
[Serializable]
public class CityManifest
{
    public int version;
    public CityEntry[] cities;
}

/// <summary>清单里的一条：id、标题、默认视野宽度与朝向。</summary>
[Serializable]
public class CityEntry
{
    public string id;
    public string title;
    public float widthM;
    public float headingDeg;
}
