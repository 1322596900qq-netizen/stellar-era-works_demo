using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Demo7「isometric-city 复刻」的城市构建器：读取 StreamingAssets/IsometricCity/&lt;city&gt;.json，
/// 用网格还原 isometric-city 的街道分布、地表配色与建筑体量。
/// 建筑不再是立方体：用 OSM 真实脚印挤出墙面，再按类型加盖平屋顶 / 四坡（脊）屋顶，
/// 对应 pipeline/page/renderer.ts `data.b` 的脚印挤出逻辑（LoD2 网格公开数据拿不到，只能近似）。
/// 职责：几何生成与材质设置；相机与切换 UI 由 IsometricCityCamera / IsometricCityUI 负责。
/// 线程：全部在主线程；构建可协程分帧，并回报进度。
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
    /// <summary>数据加载并构建完成后触发（相机用它复位视角）。</summary>
    public event Action<IsometricCityData> CityLoaded;
    /// <summary>数据缺失或解析失败时触发（UI 用它复位忙碌态，避免按钮死锁）。</summary>
    public event Action<string, string> CityBuildFailed;
    /// <summary>是否正在构建。</summary>
    public bool IsBuilding { get; private set; }

    /// <summary>地面基准色（isometric-city styled 的 STYLED_BASE）。</summary>
    static readonly Color BaseGreen = Hex("#a8c06c");
    /// <summary>路面 / 人行道 / 路缘墨线（page/ground.ts 的 STYLED_* 常量）。</summary>
    static readonly Color Asphalt = Hex("#5f636a");
    static readonly Color Sidewalk = Hex("#ede7d9");
    static readonly Color Ink = Hex("#3f4045");
    /// <summary>步道颜色（PATHS.path）。</summary>
    static readonly Color PathCream = Hex("#ebe5d6");

    /// <summary>面状地物调色板（FILL + STYLED_FILL）。</summary>
    static readonly Dictionary<string, Color> AreaColors = new Dictionary<string, Color>
    {
        { "residential", Hex("#a2bf62") }, { "commercial", Hex("#dfdbd2") }, { "industrial", Hex("#cfcbc2") },
        { "campus", Hex("#acc574") }, { "park", Hex("#8fc350") }, { "wood", Hex("#73a851") },
        { "meadow", Hex("#b6cf7e") }, { "scrub", Hex("#adbb7b") }, { "sand", Hex("#eedbab") },
        { "pitch", Hex("#6db35a") }, { "playground", Hex("#dccba1") }, { "parking", Hex("#a3a29f") },
        { "paving", Hex("#e6e0d4") }, { "water", Hex("#3f95c2") }, { "cemetery", Hex("#b2c798") },
        { "allotments", Hex("#a9c676") }, { "orchard", Hex("#b4cc7e") }, { "vineyard", Hex("#bfc27a") },
        { "farm", Hex("#c9cd8c") }, { "construction", Hex("#cdb894") }, { "dirt", Hex("#d2b98f") },
    };

    /// <summary>建筑墙色（renderer.ts WALLS_STR）。</summary>
    static readonly Color[] Walls =
    {
        Hex("#f2e8cf"), Hex("#f0d9ab"), Hex("#f0d6c7"), Hex("#f5f2eb"), Hex("#dededd"), Hex("#f5e8b8"),
    };

    /// <summary>建筑屋顶色（renderer.ts ROOFS_STR：红瓦、棕瓦、石板、砾石、铜绿、浅膜、绿屋顶、深膜）。</summary>
    static readonly Color[] Roofs =
    {
        Hex("#c25c40"), Hex("#9e5c42"), Hex("#80828c"), Hex("#dbd6c9"),
        Hex("#73b399"), Hex("#bdbdbd"), Hex("#8fad66"), Hex("#9ea1a6"),
    };

    /// <summary>
    /// P0 图层方案（与 Gemini 审定一致）：
    /// 所有扁平地表（地面/地块/道路/标线/铁路）全部落在 y = 0，ZWrite Off + ZTest LEqual，
    /// 靠 RenderQueue 与 Mesh 内部三角形写入顺序做纯画家算法覆盖；建筑最后画、ZWrite On。
    /// </summary>
    const int QueueGround = 2000;
    const int QueueAreas = 2010;
    const int QueueStreets = 2020;
    const int QueueMarkings = 2030;
    const int QueueRails = 2040;
    const int QueueBuildings = 2050;

    /// <summary>每批建筑数量：分帧构建，避免长时间卡死（也让进度条动起来）。</summary>
    const int BuildingsPerChunk = 1500;

    // 实例级运行时材质缓存：随组件生命周期在 OnDestroy 释放，避免静态泄漏
    readonly Material[] _layerMats = new Material[5];
    Material _buildingMat;

    void Start()
    {
        // UI 会驱动构建；场景里没有 UI 时（例如直接运行场景）兜底建初始城市
        if (!autoBuildOnStart) return;
        if (FindObjectOfType<IsometricCityUI>() == null && !IsBuilding)
            StartCoroutine(BuildCityRoutine(initialCity, null));
    }

    void OnDestroy()
    {
        Clear();
        ReleaseMaterials();
    }

    /// <summary>同步构建（编辑器出图/批处理用）：把协程一次性跑完。</summary>
    public void BuildImmediate(string cityId)
    {
        var e = BuildCityRoutine(cityId, null);
        while (e.MoveNext()) { }
    }

    /// <summary>对外入口：切换并构建城市，progress(0..1, 文案)。</summary>
    public void BuildCity(string cityId, Action<float, string> progress)
    {
        if (IsBuilding)
        {
            progress?.Invoke(1f, "正在构建，请稍候");
            return;
        }
        StartCoroutine(BuildCityRoutine(cityId, progress));
    }

    /// <summary>协程：读数据 → 地面 → 面 → 道路 → 标线/铁路 → 建筑（分批）。</summary>
    public IEnumerator BuildCityRoutine(string cityId, Action<float, string> progress)
    {
        IsBuilding = true;
        Clear();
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
        yield return null;

        progress?.Invoke(0.08f, "生成地面与街区");
        ApplySun(data.headingDeg);
        BuildGround();
        BuildAreas();
        yield return null;

        progress?.Invoke(0.18f, "铺设道路");
        BuildStreets();
        yield return null;

        progress?.Invoke(0.34f, "绘制标线与铁路");
        BuildMarkings();
        BuildRails();
        yield return null;

        progress?.Invoke(0.42f, "生成建筑");
        // 手动驱动子协程：BuildImmediate 在编辑器里是同步 MoveNext，不能依赖 Unity 的协程调度器
        var buildStep = BuildBuildingsRoutine(progress);
        while (buildStep.MoveNext()) yield return buildStep.Current;

        progress?.Invoke(1f, "完成");
        IsBuilding = false;
        CityLoaded?.Invoke(data);
        Debug.Log($"[IsometricCity] {data.title}：道路 {data.roads.Length}，路口 {data.junctions.Length}，" +
                  $"建筑 {data.buildings.Length}，面 {data.areas.Length}，铁路 {data.rails.Length}");
    }

    /// <summary>销毁上一次生成的网格（切城或退出场景时释放内存）。</summary>
    void Clear()
    {
        for (int i = transform.childCount - 1; i >= 0; i--)
        {
            var go = transform.GetChild(i).gameObject;
            var mf = go.GetComponent<MeshFilter>();
            if (mf != null && mf.sharedMesh != null)
            {
                if (Application.isPlaying) Destroy(mf.sharedMesh); else DestroyImmediate(mf.sharedMesh);
            }
            if (Application.isPlaying) Destroy(go); else DestroyImmediate(go);
        }
    }

    void ReleaseMaterials()
    {
        for (int i = 0; i < _layerMats.Length; i++)
        {
            if (_layerMats[i] != null)
            {
                if (Application.isPlaying) Destroy(_layerMats[i]); else DestroyImmediate(_layerMats[i]);
                _layerMats[i] = null;
            }
        }
        if (_buildingMat != null)
        {
            if (Application.isPlaying) Destroy(_buildingMat); else DestroyImmediate(_buildingMat);
            _buildingMat = null;
        }
    }

    /// <summary>读取城市数据：优先 StreamingAssets，打包/旧资源回退 Resources。</summary>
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
        Vector2 f = new Vector2(Mathf.Sin(h), Mathf.Cos(h));      // ENU 朝向
        Vector2 r = new Vector2(Mathf.Cos(h), -Mathf.Sin(h));     // ENU 屏幕右
        Vector3 sunEnu = new Vector3(-0.45f * f.x - 0.55f * r.x, -0.45f * f.y - 0.55f * r.y, 0.8f).normalized;
        // ENU(e,n,u) → Unity(x,y,z) = (e,u,n)
        Shader.SetGlobalVector("_IC_SunDir", new Vector4(sunEnu.x, sunEnu.z, sunEnu.y, 0f));
    }

    void BuildGround()
    {
        var mb = new MeshBuilder("IsometricCity_Ground");
        const float half = 30000f;
        mb.AddFlatQuad(new Vector2(-half, -half), new Vector2(half, -half), new Vector2(half, half), new Vector2(-half, half), 0f, BaseGreen);
        CreateObject("Ground", mb.Build(), GetLayerMaterial(0, QueueGround));
    }

    void BuildAreas()
    {
        // AREA_ORDER 已在数据端排好序：同一 Mesh 内按数组顺序写入 = 画家顺序（后写覆盖先写）
        var mb = new MeshBuilder("IsometricCity_Areas");
        foreach (var a in Data.areas)
        {
            if (a.p == null || a.p.Length < 6) continue;
            if (!AreaColors.TryGetValue(a.k, out var col)) col = BaseGreen;
            var pts = new List<Vector2>(a.p.Length / 2);
            for (int i = 0; i + 1 < a.p.Length; i += 2) pts.Add(new Vector2(a.p[i], a.p[i + 1]));
            mb.AddPolygon(pts, col, 0f);
        }
        CreateObject("Areas", mb.Build(), GetLayerMaterial(1, QueueAreas));
    }

    struct CachedRoad
    {
        public List<Vector2> pts;
        public float hw;
    }

    /// <summary>
    /// 街道四遍写入（步道 → 墨线 → 人行道 → 沥青）：
    /// 1) 步道（c==7）独立提前写入，避免与机动车道混排时随机压断柏油路；
    /// 2) 墨线 / 人行道 / 沥青各自独立顶点，消灭顶点色渐变；
    /// 3) 坐标只解析一次并缓存，消除 3 倍 List 临时分配。
    /// </summary>
    void BuildStreets()
    {
        var mb = new MeshBuilder("IsometricCity_Streets");
        var carRoads = new List<CachedRoad>(Data.roads.Length);
        var footPaths = new List<CachedRoad>(Data.roads.Length / 4 + 16);

        foreach (var r in Data.roads)
        {
            if (r.l == null || r.l.Length < 4) continue;
            var pts = ToPoints(r.l);
            if (pts.Count < 2) continue;
            var item = new CachedRoad { pts = pts, hw = r.w * 0.5f };
            if (r.c == 7) footPaths.Add(item);
            else carRoads.Add(item);
        }

        // 第零遍：公园与非机动步道（先画，绝不压断机动车道）
        foreach (var fp in footPaths)
        {
            mb.AddRibbon(fp.pts, fp.hw, PathCream, 0f, true);
        }

        // 第一遍：路缘墨线
        foreach (var cr in carRoads)
        {
            float hw = cr.hw, side = hw + 2.7f, ink = hw + 2.9f;
            float band = (ink - side) * 0.5f, off = (side + ink) * 0.5f;
            mb.AddRibbon(cr.pts, band, Ink, 0f, false, off);
            mb.AddRibbon(cr.pts, band, Ink, 0f, false, -off);
            mb.AddDisc(cr.pts[0], ink, 10, 0f, Ink);
            mb.AddDisc(cr.pts[cr.pts.Count - 1], ink, 10, 0f, Ink);
        }
        foreach (var j in Data.junctions)
        {
            if (j.w <= 0.5f) continue;
            mb.AddDisc(new Vector2(j.x, j.z), j.w * 0.5f + 2.9f, 16, 0f, Ink);
        }

        // 第二遍：人行道
        foreach (var cr in carRoads)
        {
            float hw = cr.hw, side = hw + 2.7f;
            float band = (side - hw) * 0.5f, off = (hw + side) * 0.5f;
            mb.AddRibbon(cr.pts, band, Sidewalk, 0f, false, off);
            mb.AddRibbon(cr.pts, band, Sidewalk, 0f, false, -off);
            mb.AddDisc(cr.pts[0], side, 10, 0f, Sidewalk);
            mb.AddDisc(cr.pts[cr.pts.Count - 1], side, 10, 0f, Sidewalk);
        }
        foreach (var j in Data.junctions)
        {
            if (j.w <= 0.5f) continue;
            mb.AddDisc(new Vector2(j.x, j.z), j.w * 0.5f + 2.7f, 16, 0f, Sidewalk);
        }

        // 第三遍：沥青与路口芯
        foreach (var cr in carRoads)
        {
            mb.AddRibbon(cr.pts, cr.hw, Asphalt, 0f, false);
            mb.AddDisc(cr.pts[0], cr.hw, 10, 0f, Asphalt);
            mb.AddDisc(cr.pts[cr.pts.Count - 1], cr.hw, 10, 0f, Asphalt);
        }
        foreach (var j in Data.junctions)
        {
            if (j.w <= 0.5f) continue;
            mb.AddDisc(new Vector2(j.x, j.z), j.w * 0.5f, 16, 0f, Asphalt);
        }

        CreateObject("Streets", mb.Build(), GetLayerMaterial(2, QueueStreets));
    }

    void BuildMarkings()
    {
        var mb = new MeshBuilder("IsometricCity_Markings");
        foreach (var r in Data.roads)
        {
            if (r.c > 4 || r.w < 7f || r.l == null || r.l.Length < 4) continue;
            var pts = ToPoints(r.l);
            if (PolyLength(pts) < 25f) continue;
            float hw = r.w * 0.5f;
            // 中线：虚线（4m 实 / 4m 空），isometric-city 的 MARK.line = 0.3m
            if (r.o == 0) mb.AddDashedLine(pts, 0f, 0.3f, 4f, 4f, 0f);
            int lanes = r.n > 0 ? r.n : Mathf.Max(1, Mathf.RoundToInt(r.w / 3.3f));
            if (r.o == 0 && lanes >= 2)
            {
                int per = Mathf.Max(1, lanes / 2);
                for (int k = 1; k < per; k++)
                {
                    float off = k * r.w / lanes;
                    mb.AddDashedLine(pts, off, 0.25f, 4f, 4f, 0f);
                    mb.AddDashedLine(pts, -off, 0.25f, 4f, 4f, 0f);
                }
            }
            // 高速/快速路边线（实线）：isometric-city 只给 kind=highway 画
            if (r.c == 0)
            {
                mb.AddRibbon(pts, 0.3f, Color.white, 0f, false, hw - 0.5f);
                mb.AddRibbon(pts, 0.3f, Color.white, 0f, false, -(hw - 0.5f));
            }
        }
        CreateObject("Markings", mb.Build(), GetLayerMaterial(3, QueueMarkings));
    }

    /// <summary>铁路四遍写入：外道砟 → 内道砟 → 暗轨基 → 亮轨面，全部 y=0。</summary>
    void BuildRails()
    {
        var mb = new MeshBuilder("IsometricCity_Rails");
        var railPts = new List<List<Vector2>>();
        foreach (var r in Data.rails)
        {
            if (r.l == null || r.l.Length < 4) continue;
            railPts.Add(ToPoints(r.l));
        }
        foreach (var pts in railPts) mb.AddRibbon(pts, 2.5f, Hex("#55565c"), 0f, false);
        foreach (var pts in railPts) mb.AddRibbon(pts, 2.2f, Hex("#cfcac0"), 0f, false);
        foreach (var pts in railPts)
        {
            mb.AddRibbon(pts, 0.48f, Hex("#26272b"), 0f, false, -0.85f);
            mb.AddRibbon(pts, 0.48f, Hex("#26272b"), 0f, false, 0.85f);
        }
        foreach (var pts in railPts)
        {
            mb.AddRibbon(pts, 0.23f, Color.white, 0f, false, -0.85f);
            mb.AddRibbon(pts, 0.23f, Color.white, 0f, false, 0.85f);
        }
        CreateObject("Rails", mb.Build(), GetLayerMaterial(4, QueueRails));
    }

    /// <summary>建筑分批生成：真实脚印挤出墙 + 平/坡屋顶。</summary>
    IEnumerator BuildBuildingsRoutine(Action<float, string> progress)
    {
        var list = Data.buildings;
        if (list == null || list.Length == 0) yield break;
        int total = list.Length;
        int chunkIndex = 0;
        for (int start = 0; start < total; start += BuildingsPerChunk)
        {
            int end = Mathf.Min(start + BuildingsPerChunk, total);
            var mb = new MeshBuilder("IsometricCity_Buildings_" + chunkIndex);
            for (int i = start; i < end; i++) AddBuilding(mb, list[i], i);
            CreateObject("Buildings_" + chunkIndex, mb.Build(), GetBuildingMaterial());
            chunkIndex++;
            float t = 0.42f + 0.56f * (end / (float)total);
            progress?.Invoke(t, $"生成建筑 {end}/{total}");
            yield return null;
        }
    }

    /// <summary>一栋建筑：脚印墙 + 屋顶（非凸或复杂脚印自动退回平屋顶，避免坡屋顶自交穿帮）。</summary>
    void AddBuilding(MeshBuilder mb, CityBuilding b, int index)
    {
        if (b.p == null || b.p.Length < 6) return;
        var ring = ToPoints(b.p);
        int n = ring.Count;
        if (n < 3) return;
        float h = Mathf.Max(3f, b.h);
        Color wall = Walls[Mathf.Clamp(b.w, 0, Walls.Length - 1)];
        Color roof = Roofs[Mathf.Clamp(b.r, 0, Roofs.Length - 1)];
        // 每栋轻微色差（isometric-city 的 per-building tint），让相邻建筑不糊成一片
        float j = Hash(index * 3.17f) - 0.5f;
        wall = new Color(wall.r * (1f + 0.05f * j), wall.g * (1f + 0.05f * j), wall.b * (1f + 0.05f * j), 1f);
        roof = new Color(roof.r * (1f + 0.08f * j), roof.g * (1f + 0.08f * j), roof.b * (1f + 0.08f * j), 1f);

        int sign = SignedArea(ring) > 0f ? 1 : -1;
        for (int i = 0; i < n; i++)
        {
            Vector2 a = ring[i], c = ring[(i + 1) % n];
            Vector2 d = c - a;
            if (d.sqrMagnitude < 1e-6f) continue;
            d.Normalize();
            // 逆时针环（面积>0）的外法线：(dz, -dx)
            Vector3 outward = new Vector3(d.y, 0f, -d.x) * sign;
            var a0 = new Vector3(a.x, 0f, a.y);
            var c0 = new Vector3(c.x, 0f, c.y);
            var c1 = new Vector3(c.x, h, c.y);
            var a1 = new Vector3(a.x, h, a.y);
            mb.AddQuadFacing(a0, c0, c1, a1, wall, outward);
        }

        // L/U/回字形或凹多边形脚印的质心可能落在体外，直接走平屋顶避免屋脊自交
        if (b.s == 0 || n > 6 || !IsConvex(ring))
        {
            mb.AddPolygon(ring, roof, h);
            return;
        }
        AddPitchedRoof(mb, ring, h, roof);
    }

    /// <summary>检测简单多边形是否为凸多边形（允许共线边）。</summary>
    static bool IsConvex(List<Vector2> ring)
    {
        int n = ring.Count;
        if (n < 3) return false;
        int expectedSign = 0;
        for (int i = 0; i < n; i++)
        {
            Vector2 a = ring[i];
            Vector2 b = ring[(i + 1) % n];
            Vector2 c = ring[(i + 2) % n];
            float cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            if (Mathf.Abs(cross) < 1e-5f) continue;
            int s = cross > 0f ? 1 : -1;
            if (expectedSign == 0) expectedSign = s;
            else if (s != expectedSign) return false;
        }
        return expectedSign != 0;
    }

    /// <summary>
    /// 坡屋顶近似：沿最长边方向留脊，垂直方向收窄；屋脊高度按垂直进深取，
    /// 对凸矩形/长条房屋生成标准双坡屋顶。
    /// </summary>
    static void AddPitchedRoof(MeshBuilder mb, List<Vector2> ring, float h, Color roof)
    {
        int n = ring.Count;
        // 最长边方向 u
        float best = 0f;
        Vector2 u = Vector2.right;
        for (int i = 0; i < n; i++)
        {
            Vector2 d = ring[(i + 1) % n] - ring[i];
            float L = d.sqrMagnitude;
            if (L > best) { best = L; u = d.normalized; }
        }
        Vector2 v = new Vector2(-u.y, u.x);
        Vector2 c = Centroid(ring);

        // 垂直方向的半宽（取各点到中轴的最大距离）
        float half = 0.5f;
        for (int i = 0; i < n; i++) half = Mathf.Max(half, Mathf.Abs(Vector2.Dot(ring[i] - c, v)));
        float roofH = Mathf.Clamp(half * 0.62f, 1.4f, 9f);
        const float keep = 0.22f; // 屋脊留一点宽度，避免退化三角形

        var inner = new List<Vector2>(n);
        for (int i = 0; i < n; i++)
        {
            Vector2 rel = ring[i] - c;
            float along = Vector2.Dot(rel, u);
            float across = Vector2.Dot(rel, v) * keep;
            inner.Add(c + u * along + v * across);
        }

        int sign = SignedArea(ring) > 0f ? 1 : -1;
        for (int i = 0; i < n; i++)
        {
            int k = (i + 1) % n;
            Vector2 a = ring[i], b = ring[k];
            Vector2 d = b - a;
            if (d.sqrMagnitude < 1e-6f) continue;
            d.Normalize();
            Vector3 outward = new Vector3(d.y, 0f, -d.x) * sign;
            var a0 = new Vector3(a.x, h, a.y);
            var b0 = new Vector3(b.x, h, b.y);
            var b1 = new Vector3(inner[k].x, h + roofH, inner[k].y);
            var a1 = new Vector3(inner[i].x, h + roofH, inner[i].y);
            Vector3 wanted = (outward * 0.85f + Vector3.up).normalized;
            mb.AddQuadFacing(a0, b0, b1, a1, roof, wanted);
        }
        mb.AddPolygon(inner, roof, h + roofH);
    }

    void CreateObject(string name, Mesh mesh, Material material)
    {
        var go = new GameObject(name);
        go.transform.SetParent(transform, false);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = material;
        mr.shadowCastingMode = ShadowCastingMode.Off;
        mr.receiveShadows = false;
    }

    /// <summary>扁平地表材质：FlatLayer 着色器（ZWrite Off）+ 指定 RenderQueue，按队列做画家算法。</summary>
    Material GetLayerMaterial(int index, int queue)
    {
        if (_layerMats[index] != null) return _layerMats[index];
        var asset = Resources.Load<Material>("IsometricCity/IsometricCityFlatLayer");
        var shader = asset != null ? asset.shader : Shader.Find("IsometricCity/FlatLayerVertex");
        var m = new Material(shader) { name = "IsometricCityLayer" + queue };
        m.SetFloat("_Ambient", 0.70f);
        m.renderQueue = queue;
        _layerMats[index] = m;
        return m;
    }

    /// <summary>建筑材质：Opaque 着色器（ZWrite On）+ 最高队列，压在所有地表之上。</summary>
    Material GetBuildingMaterial()
    {
        if (_buildingMat != null) return _buildingMat;
        var asset = Resources.Load<Material>("IsometricCity/IsometricCityFlat");
        var shader = asset != null ? asset.shader : Shader.Find("IsometricCity/FlatVertex");
        var m = new Material(shader) { name = "IsometricCityBuildings" };
        m.SetFloat("_Ambient", 0.70f);
        m.renderQueue = QueueBuildings;
        _buildingMat = m;
        return m;
    }

    static float Hash(float n)
    {
        float x = Mathf.Sin(n * 12.9898f) * 43758.5453f;
        return x - Mathf.Floor(x);
    }

    static float SignedArea(List<Vector2> ring)
    {
        float s = 0f;
        for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
            s += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
        return s * 0.5f;
    }

    static Vector2 Centroid(List<Vector2> ring)
    {
        float cx = 0f, cy = 0f, a = 0f;
        for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
        {
            float f = ring[j].x * ring[i].y - ring[i].x * ring[j].y;
            a += f; cx += (ring[j].x + ring[i].x) * f; cy += (ring[j].y + ring[i].y) * f;
        }
        if (Mathf.Abs(a) < 1e-6f)
        {
            Vector2 sum = Vector2.zero;
            for (int i = 0; i < ring.Count; i++) sum += ring[i];
            return sum / Mathf.Max(1, ring.Count);
        }
        return new Vector2(cx / (3f * a), cy / (3f * a));
    }

    static List<Vector2> ToPoints(float[] flat)
    {
        var list = new List<Vector2>(flat.Length / 2);
        for (int i = 0; i + 1 < flat.Length; i += 2) list.Add(new Vector2(flat[i], flat[i + 1]));
        return list;
    }

    static float PolyLength(List<Vector2> pts)
    {
        float s = 0f;
        for (int i = 1; i < pts.Count; i++) s += Vector2.Distance(pts[i - 1], pts[i]);
        return s;
    }

    /// <summary>#rrggbb → Color（工程为 Gamma 色彩空间，直接使用 sRGB 值）。</summary>
    public static Color Hex(string s)
    {
        return ColorUtility.TryParseHtmlString(s, out var c) ? c : Color.magenta;
    }

    /// <summary>
    /// 网格累加器：ENU 的 (x, y) 直接当作 Unity 的 (x, z)，高度沿 Unity y。
    /// 所有水平面都自动修正三角形绕序（保证法线朝上）。
    /// </summary>
    public class MeshBuilder
    {
        readonly List<Vector3> _v = new List<Vector3>(1 << 16);
        readonly List<Vector3> _n = new List<Vector3>(1 << 16);
        readonly List<Color> _c = new List<Color>(1 << 16);
        readonly List<int> _t = new List<int>(1 << 17);
        readonly string _name;

        public MeshBuilder(string name) { _name = name; }

        public Mesh Build()
        {
            var m = new Mesh { name = _name, indexFormat = IndexFormat.UInt32 };
            m.SetVertices(_v);
            m.SetNormals(_n);
            m.SetColors(_c);
            m.SetTriangles(_t, 0);
            m.RecalculateBounds();
            return m;
        }

        /// <summary>水平四边形（y 相同，法线朝上），自动修正绕序。</summary>
        public void AddFlatQuad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, float y, Color col)
        {
            int i0 = _v.Count;
            _v.Add(new Vector3(a.x, y, a.y));
            _v.Add(new Vector3(b.x, y, b.y));
            _v.Add(new Vector3(c.x, y, c.y));
            _v.Add(new Vector3(d.x, y, d.y));
            for (int k = 0; k < 4; k++) { _n.Add(Vector3.up); _c.Add(col); }
            // 三角形 (a,b,c) 的法线 y 分量决定绕序
            float crossY = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
            if (crossY <= 0f)
            {
                _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
                _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
            }
            else
            {
                _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 1);
                _t.Add(i0); _t.Add(i0 + 3); _t.Add(i0 + 2);
            }
        }

        /// <summary>平面三角形（法线朝上），自动修正绕序。</summary>
        public void AddTriUp(Vector2 a, Vector2 b, Vector2 c, float y, Color col)
        {
            int i0 = _v.Count;
            _v.Add(new Vector3(a.x, y, a.y));
            _v.Add(new Vector3(b.x, y, b.y));
            _v.Add(new Vector3(c.x, y, c.y));
            for (int k = 0; k < 3; k++) { _n.Add(Vector3.up); _c.Add(col); }
            float crossY = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
            if (crossY <= 0f) { _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2); }
            else { _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 1); }
        }

        /// <summary>
        /// 一层平带（可带侧向偏移）：步道、铁轨、边线、独立色带。
        /// P1 急弯斜切（Bevel）：缓弯走平滑斜接（miter），急弯（法线点积 &lt; 0.35）断开并用斜切桥接，
        /// 彻底消灭发卡弯与立交匝道的 2.5 倍尖刺与折返毛刺。
        /// </summary>
        public void AddRibbon(List<Vector2> pts, float hw, Color col, float y, bool round, float offset = 0f)
        {
            if (pts.Count < 2 || hw <= 0f) return;

            // 先过滤零长度重复点，避免退化法线
            var clean = new List<Vector2>(pts.Count);
            clean.Add(pts[0]);
            for (int i = 1; i < pts.Count; i++)
            {
                if ((pts[i] - clean[clean.Count - 1]).sqrMagnitude > 1e-6f)
                    clean.Add(pts[i]);
            }
            int n = clean.Count;
            if (n < 2) return;

            int segCount = n - 1;
            var segN = new Vector2[segCount];
            for (int i = 0; i < segCount; i++)
            {
                Vector2 d = (clean[i + 1] - clean[i]).normalized;
                segN[i] = new Vector2(-d.y, d.x);
            }

            // 预判每个内顶点走斜接还是急弯斜切
            const float miterCosLimit = 0.35f; // 约 70° 以上拐角改用斜切
            var isSharp = new bool[n];
            var miterVec = new Vector2[n];
            miterVec[0] = segN[0];
            miterVec[n - 1] = segN[segCount - 1];
            for (int i = 1; i < n - 1; i++)
            {
                float dot = Vector2.Dot(segN[i - 1], segN[i]);
                if (dot < miterCosLimit)
                {
                    isSharp[i] = true;
                }
                else
                {
                    Vector2 m = (segN[i - 1] + segN[i]).normalized;
                    float scale = 1f / Mathf.Max(0.5f, Vector2.Dot(m, segN[i - 1]));
                    miterVec[i] = m * scale;
                }
            }

            float leftDist = offset + hw;
            float rightDist = offset - hw;
            Vector2 prevEndL = Vector2.zero, prevEndR = Vector2.zero;

            for (int i = 0; i < segCount; i++)
            {
                Vector2 n0 = isSharp[i] ? segN[i] : miterVec[i];
                Vector2 n1 = isSharp[i + 1] ? segN[i] : miterVec[i + 1];

                Vector2 aL = clean[i] + n0 * leftDist;
                Vector2 aR = clean[i] + n0 * rightDist;
                Vector2 bL = clean[i + 1] + n1 * leftDist;
                Vector2 bR = clean[i + 1] + n1 * rightDist;

                // 急弯处补斜切连接，避免外侧出现缺口或尖刺
                if (i > 0 && isSharp[i])
                {
                    AddTriUp(prevEndL, prevEndR, aL, y, col);
                    AddTriUp(prevEndR, aR, aL, y, col);
                }

                AddFlatQuad(aL, aR, bR, bL, y, col);
                prevEndL = bL;
                prevEndR = bR;
            }

            if (round)
            {
                AddDisc(clean[0] + segN[0] * offset, hw, 8, y, col);
                AddDisc(clean[n - 1] + segN[segCount - 1] * offset, hw, 8, y, col);
            }
        }

        /// <summary>虚线：沿折线按「实/空」米数循环。</summary>
        public void AddDashedLine(List<Vector2> pts, float offset, float width, float on, float offLen, float y)
        {
            bool solid = true;
            float left = on;
            for (int i = 1; i < pts.Count; i++)
            {
                Vector2 a = pts[i - 1], b = pts[i];
                Vector2 dir = b - a;
                float len = dir.magnitude;
                if (len < 1e-4f) continue;
                dir /= len;
                Vector2 normal = new Vector2(-dir.y, dir.x);
                float t = 0f;
                while (t < len - 1e-4f)
                {
                    float step = Mathf.Min(left, len - t);
                    if (solid && step > 0.05f)
                    {
                        Vector2 p0 = a + dir * t + normal * (offset - width * 0.5f);
                        Vector2 p1 = a + dir * t + normal * (offset + width * 0.5f);
                        Vector2 p2 = a + dir * (t + step) + normal * (offset + width * 0.5f);
                        Vector2 p3 = a + dir * (t + step) + normal * (offset - width * 0.5f);
                        AddFlatQuad(p0, p1, p2, p3, y, Color.white);
                    }
                    t += step;
                    left -= step;
                    if (left <= 1e-4f) { solid = !solid; left = solid ? on : offLen; }
                }
            }
        }

        /// <summary>小圆盘（独立顶点）。</summary>
        public void AddDisc(Vector2 center, float r, int seg, float y, Color col)
        {
            for (int i = 0; i < seg; i++)
            {
                float a0 = i / (float)seg * Mathf.PI * 2f;
                float a1 = (i + 1) / (float)seg * Mathf.PI * 2f;
                Vector2 p0 = center + new Vector2(Mathf.Cos(a0), Mathf.Sin(a0)) * r;
                Vector2 p1 = center + new Vector2(Mathf.Cos(a1), Mathf.Sin(a1)) * r;
                AddTriUp(center, p0, p1, y, col);
            }
        }

        /// <summary>
        /// 四边形，法线尽量朝 wanted：用于墙面（朝外）与屋顶斜面（朝上+朝外）。
        /// 顶点顺序 a→b→c→d 应构成环；内部会按需要反转绕序。
        /// </summary>
        public void AddQuadFacing(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color col, Vector3 wanted)
        {
            Vector3 n = Vector3.Cross(b - a, c - a);
            if (Vector3.Dot(n, wanted) < 0f)
            {
                var tmp = b; b = d; d = tmp; n = -n;
            }
            if (n.sqrMagnitude < 1e-8f) return;
            n.Normalize();
            int i0 = _v.Count;
            _v.Add(a); _v.Add(b); _v.Add(c); _v.Add(d);
            for (int k = 0; k < 4; k++) { _n.Add(n); _c.Add(col); }
            _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
            _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
        }

        /// <summary>简单多边形三角化（耳切法，无洞；自动处理正反绕；P2 替换 Earcut）。</summary>
        public void AddPolygon(List<Vector2> ring, Color col, float y)
        {
            int n = ring.Count;
            if (n < 3) return;
            float area = 0f;
            for (int i = 0, j = n - 1; i < n; j = i++) area += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
            var pts = new List<Vector2>(ring);
            if (area < 0f) pts.Reverse();

            var idx = new List<int>(n);
            for (int i = 0; i < n; i++) idx.Add(i);
            int guard = 0;
            while (idx.Count > 3 && guard++ < n * n)
            {
                bool cut = false;
                for (int i = 0; i < idx.Count; i++)
                {
                    int ia = idx[(i + idx.Count - 1) % idx.Count];
                    int ib = idx[i];
                    int ic = idx[(i + 1) % idx.Count];
                    Vector2 a = pts[ia], b = pts[ib], c = pts[ic];
                    float cross = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
                    if (cross <= 0f) continue; // 凹角
                    bool inside = false;
                    for (int k = 0; k < idx.Count; k++)
                    {
                        int ip = idx[k];
                        if (ip == ia || ip == ib || ip == ic) continue;
                        if (PointInTri(pts[ip], a, b, c)) { inside = true; break; }
                    }
                    if (inside) continue;
                    AddTriUp(a, b, c, y, col);
                    idx.RemoveAt(i);
                    cut = true;
                    break;
                }
                if (!cut) break;
            }
            if (idx.Count == 3) AddTriUp(pts[idx[0]], pts[idx[1]], pts[idx[2]], y, col);
        }

        static bool PointInTri(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
        {
            float d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
            float d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y);
            float d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
            bool neg = d1 < 0 || d2 < 0 || d3 < 0;
            bool pos = d1 > 0 || d2 > 0 || d3 > 0;
            return !(neg && pos);
        }
    }
}
