using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Demo3：戴森球计划（DSP）式星球建造网格（Core 层，可实例化的网格生成逻辑）。
///
/// 是什么：按经纬分带规则为单颗程序化星球生成「球体 + 细/中/大三级网格线」的构建器，
/// 以 MonoBehaviour 形式挂在 Demo3 场景物体上，便于在 Inspector 调参与右键菜单重建。
///
/// 依据 docs/可行性方案/星球网格/戴森球计划星球网格研究.md：
///   - 经纬方格，纬度行等高（行高 = 赤道细格宽），低纬整片同一分区；
///   - 环向列数按纬度分带、逐带减半：nLon(φ) = N / 2^k，
///     k = 满足 cos(φ) &lt; 0.5^k 的最小非负整数，分带边界（tropic）在 60°、75.5°、82.8°…
///   - 三级格子：细格 / 中格 5×5 / 大格 20×20，都来自同一套经纬线取子集；
///   - tropic 纬线、赤道、每 45° 主经线常显；中格与细格按相机离地高度开关。
///
/// 职责：只生成一个球体 + 网格线，并维护供 HUD 显示的运行时统计（fineCellSize / bandCount / totalCells 等）；
///       按主相机离地高度开关细格、中格显隐。
/// 不做：不含地形高程与建造/编辑逻辑，不读写存档，不处理输入与 UI 绘制。
/// 依赖：仅 UnityEngine（Mesh / GameObject / Material / Shader）；不引用 UI 层与 Manager 层。
/// 被谁调用：由 Demo3 场景直接挂载，Awake 自动 Build，Inspector 右键菜单可重建；
///           PlanetGridPage（UI 层）只读其公开字段做参数展示。
/// 约束：按规范 Core 层不得引用 UI/Manager，本类保留 MonoBehaviour 形态属于重构中间态（保持场景引用不变）；
///       Mesh / GameObject / Material 只能在主线程创建与访问，因此所有 Build 方法与 Update 都必须在主线程调用。
/// </summary>
[DisallowMultipleComponent]
public class PlanetGridCore : MonoBehaviour
{
    /// <summary>星球半径（米），默认 1000（即直径 2 km）；由 Inspector 写入，Build 时决定球体尺度与赤道细格宽。</summary>
    [Header("Scale")]
    public float radius = 1000f;                 // 2km 直径
    /// <summary>赤道细格环向列数（个），默认 512，须为 2 的幂（分带逐带减半才严格对齐）；由 Inspector 写入。</summary>
    public int equatorLongitudeCount = 512;      // 赤道细格列数（2 的幂，分带减半才严格对齐）
    /// <summary>每半球纬度行数（行），默认 128；由 Inspector 写入，行高 = 90 / 该值（度）。</summary>
    public int rowsPerHemisphere = 128;          // 每半球纬度行数（行高 = 赤道格宽）
    /// <summary>极区最少环向列数（列），默认 8（8 个扇形）；由 Inspector 写入，防止高纬列数减半到 0。</summary>
    public int minLongitudeCount = 8;            // 极区最少列数（8 个扇形）

    /// <summary>中格边长（细格数），默认 4 即中格 4×4；由 Inspector 写入，BuildGrid 据此决定中格经线/纬线步长。</summary>
    [Header("Subdivision (fine cells per block)")]
    public int blockSize = 4;                    // 中格 4×4
    /// <summary>大格边长（细格数），默认 16 即大格 16×16；由 Inspector 写入，BuildGrid 据此决定大格经线/纬线步长。</summary>
    public int superBlockSize = 16;              // 大格 16×16

    /// <summary>细格网格线相对球面的抬升高度（米），默认 1.2；由 Inspector 写入，避免线与球面 Z-fighting。</summary>
    [Header("Line lift (m)")]
    public float fineLineLift = 1.2f;
    /// <summary>中格网格线相对球面的抬升高度（米），默认 1.5；由 Inspector 写入，须大于细格抬升以免共面。</summary>
    public float midLineLift = 1.5f;
    /// <summary>大格网格线相对球面的抬升高度（米），默认 1.8；由 Inspector 写入，须大于中格抬升以免共面。</summary>
    public float bigLineLift = 1.8f;

    /// <summary>细格网格线可见的最大相机离地高度（米），默认 380；由 Inspector 写入，Update 每帧读取判定。</summary>
    [Header("LOD (camera altitude, m)")]
    public float fineVisibleAltitude = 380f;
    /// <summary>中格网格线可见的最大相机离地高度（米），默认 1600；由 Inspector 写入，Update 每帧读取判定。</summary>
    public float midVisibleAltitude = 1600f;

    /// <summary>球体材质，可为 null；由 Inspector 写入，为 null 时 BuildBody 回退到运行时生成的标准材质。</summary>
    [Header("Rendering")]
    public Material bodyMaterial;
    /// <summary>细格线材质，可为 null；由 Inspector 写入，为 null 时 BuildGrid 回退到运行时生成线材质。</summary>
    public Material fineLineMaterial;
    /// <summary>中格线材质，可为 null；由 Inspector 写入，为 null 时 BuildGrid 回退到运行时生成线材质。</summary>
    public Material midLineMaterial;
    /// <summary>大格线材质，可为 null；由 Inspector 写入，为 null 时 BuildGrid 回退到运行时生成线材质。</summary>
    public Material bigLineMaterial;
    /// <summary>是否在 Awake 时自动 Build，默认 true；由 Inspector 写入，关闭后需手动调用 Build（右键菜单）。</summary>
    public bool buildOnAwake = true;

    /// <summary>赤道细格宽（米），运行时由 Build 写入；PlanetGridPage 只读，用于显示格宽与中/大格尺寸。</summary>
    [Header("Stats (runtime)")]
    public float fineCellSize;        // 赤道细格宽（米）
    /// <summary>单半球纬带数（条，tropic 分段数），运行时由 BuildBands 写入，供 HUD 只读显示。</summary>
    public int bandCount;             // 单半球纬带数（tropic 分段）
    /// <summary>全球纬度行数（行，= 每半球行数 × 2），运行时由 BuildBands 写入，供 HUD 只读显示。</summary>
    public int totalLatitudeRows;     // 全球纬度行数
    /// <summary>全球细格总数（格，含南北两半球），运行时由 BuildBands 写入，供 HUD 只读显示。</summary>
    public int totalCells;            // 全球细格数
    /// <summary>各纬带「纬度范围:列数」说明文本，运行时由 BuildBands 写入，供 HUD 只读显示。</summary>
    public string bandSummary;        // 各纬带列数说明

    /// <summary>球体 Mesh 的经向分段数（段），固定 96；仅 BuildSphereMesh 使用，属渲染精度常量。</summary>
    const int BodyLonSegments = 96;
    /// <summary>球体 Mesh 的纬向分段数（段），固定 64；仅 BuildSphereMesh 使用，属渲染精度常量。</summary>
    const int BodyLatSegments = 64;
    /// <summary>单个线网格块的顶点上限（个），固定 55000；LineWriter 触发分块的阈值（该引擎无 32 位索引，单 mesh 顶点需 &lt; 65535）。</summary>
    const int MaxVertsPerBlock = 55000;   // 该引擎无 32 位索引，单 mesh 顶点需 < 65535

    /// <summary>本次 Build 生成的所有 GameObject（球体、网格根节点、各线网格块），由 Build/BuildGrid/LineWriter.Flush 追加、ClearGenerated 清空并销毁。</summary>
    readonly List<GameObject> _generated = new List<GameObject>();
    /// <summary>细格线网格的父节点，由 BuildGrid 创建并写入，Update 读取以切换显隐。</summary>
    Transform _fineRoot;
    /// <summary>中格线网格的父节点，由 BuildGrid 创建并写入，Update 读取以切换显隐。</summary>
    Transform _midRoot;
    /// <summary>大格线网格的父节点，由 BuildGrid 创建并写入；大格始终显示，不受 Update 控制。</summary>
    Transform _bigRoot;
    /// <summary>是否已完成至少一次 Build；由 Build 置 true、ClearGenerated 不清除，Update 用它跳过未构建状态。</summary>
    bool _built;

    /// <summary>一个纬带的划分结果（单半球连续若干纬度行，环向列数相同），由 BuildBands 生成、BuildGrid 使用。</summary>
    struct RowBand
    {
        /// <summary>该带起始纬度行下标（行，0 = 赤道；当前半球内），由 BuildBands 写入。</summary>
        public int rowStart;      // 起始行（0 = 赤道）
        /// <summary>该带结束纬度行下标（行，不含），由 BuildBands 写入。</summary>
        public int rowEnd;        // 结束行（不含）
        /// <summary>该带环向列数（列），由 BuildBands 写入，决定该带经线数量与步长。</summary>
        public int lonCount;      // 该带环向列数
    }

    /// <summary>
    /// Unity 生命周期：加载时按 buildOnAwake 决定是否立即 Build。
    /// </summary>
    /// <returns>void；为 true 时会创建球体与网格线 GameObject 并写入运行时统计。</returns>
    void Awake()
    {
        if (buildOnAwake) Build();
    }

    /// <summary>清空上一次生成的物体后重建球体与三级网格，并刷新运行时统计。</summary>
    /// <returns>void；会销毁 _generated 中的旧 GameObject、创建新 GameObject/Mesh，并写入 fineCellSize、bandCount、totalCells 等字段。</returns>
    [ContextMenu("Rebuild Planet Grid")]
    public void Build()
    {
        ClearGenerated();
        _built = true;

        fineCellSize = Mathf.PI * 2f * radius / equatorLongitudeCount;
        var bands = BuildBands();

        BuildBody();
        BuildGrid(bands);
    }

    /// <summary>销毁本次生成的全部 GameObject 并清空登记表。</summary>
    /// <returns>void；会 Destroy _generated 中的物体并清空该列表（_built 不变）。</returns>
    void ClearGenerated()
    {
        for (int i = 0; i < _generated.Count; i++)
        {
            if (_generated[i] != null) Destroy(_generated[i]);
        }
        _generated.Clear();
    }

    /// <summary>每帧按主相机离地高度切换细格、中格网格线的显隐。</summary>
    /// <returns>void；会改变 _fineRoot / _midRoot 的 activeSelf；未 Build 或无 Camera.main 时不做任何事。</returns>
    void Update()
    {
        if (!_built) return;

        Camera cam = Camera.main;
        if (cam == null) return;

        float altitude = Vector3.Distance(cam.transform.position, transform.position) - radius;
        SetActiveSafe(_fineRoot, altitude <= fineVisibleAltitude);
        SetActiveSafe(_midRoot, altitude <= midVisibleAltitude);
    }

    /// <summary>安全切换节点的激活状态（判空、判是否已处于目标状态）。</summary>
    /// <param name="t">目标节点，可为 null；为 null 时直接返回。</param>
    /// <param name="active">目标激活状态，true = 显示。</param>
    /// <returns>void；仅当节点存在且状态不同才调用 SetActive，避免每帧重复设置。</returns>
    static void SetActiveSafe(Transform t, bool active)
    {
        if (t != null && t.gameObject.activeSelf != active) t.gameObject.SetActive(active);
    }

    // ---------------- 纬带划分 ----------------

    /// <summary>单行纬度跨度（度），= 90 / rowsPerHemisphere（至少按 1 行算，避免除零）。</summary>
    float RowDeg { get { return 90f / Mathf.Max(1, rowsPerHemisphere); } }

    /// <summary>
    /// 单半球分带：行等高，列数按 cos(φ) 减半。
    /// k = 满足 cos(φ) &lt; 0.5^k 的最小非负整数 → 分带边界 60°、75.5°、82.8°…
    /// 同时写入 bandCount、totalCells、totalLatitudeRows、bandSummary 四个运行时统计字段。
    /// </summary>
    /// <returns>按纬度行连续划分的纬带列表，每项含起始行、结束行与该带环向列数；顺序由赤道向极点。</returns>
    List<RowBand> BuildBands()
    {
        int rows = Mathf.Max(1, rowsPerHemisphere);
        float rowDeg = 90f / rows;

        var rowLon = new int[rows];
        totalCells = 0;
        for (int r = 0; r < rows; r++)
        {
            float latMid = (r + 0.5f) * rowDeg;
            rowLon[r] = LongitudeCountAt(latMid, equatorLongitudeCount, minLongitudeCount);
            totalCells += rowLon[r] * 2;
        }
        totalLatitudeRows = rows * 2;

        var bands = new List<RowBand>();
        int start = 0;
        for (int r = 1; r <= rows; r++)
        {
            if (r == rows || rowLon[r] != rowLon[start])
            {
                bands.Add(new RowBand { rowStart = start, rowEnd = r, lonCount = rowLon[start] });
                start = r;
            }
        }

        bandCount = bands.Count;
        var sb = new System.Text.StringBuilder();
        for (int i = 0; i < bands.Count; i++)
        {
            if (i > 0) sb.Append(" / ");
            sb.Append(string.Format("{0:0.#}-{1:0.#}°:{2}列",
                bands[i].rowStart * rowDeg, bands[i].rowEnd * rowDeg, bands[i].lonCount));
        }
        bandSummary = sb.ToString();
        return bands;
    }

    /// <summary>该纬度列数：cos 每减半一次，列数减半（DSP tropic 规则）。</summary>
    /// <param name="latDeg">纬度绝对值（度，0 = 赤道，90 = 极点）。</param>
    /// <param name="equatorCount">赤道细格列数（个），一般为 2 的幂。</param>
    /// <param name="minCount">极区最少列数（个），下限保护。</param>
    /// <returns>该纬度环向列数（个），为 equatorCount 右移 k 位后与 minCount 取较大者。</returns>
    static int LongitudeCountAt(float latDeg, int equatorCount, int minCount)
    {
        float cos = Mathf.Cos(latDeg * Mathf.Deg2Rad);
        int k = 0;
        while (k < 16 && cos < Mathf.Pow(0.5f, k + 1)) k++;
        return Mathf.Max(minCount, equatorCount >> k);
    }

    /// <summary>大格列步长：取能整除该带列数的 2 的幂（保证大格线首尾对齐、不留窄格）。</summary>
    /// <param name="lonCount">该纬带的环向列数（个），须大于 0。</param>
    /// <returns>大格经线的列步长（列），至少 1，且能整除 lonCount。</returns>
    static int BigStepFor(int lonCount)
    {
        int step = 1;
        int target = Mathf.Max(1, lonCount / 25);
        while (step * 2 <= target && (lonCount % (step * 2)) == 0) step *= 2;
        return step;
    }

    /// <summary>中格列步长：取大格步长的 1/4，并保证至少 1 且不超过该带列数。</summary>
    /// <param name="lonCount">该纬带的环向列数（个），须大于 0。</param>
    /// <returns>中格经线的列步长（列），取值范围 1~lonCount。</returns>
    static int MidStepFor(int lonCount)
    {
        int big = BigStepFor(lonCount);
        int mid = Mathf.Max(1, big / 4);
        return mid >= lonCount ? 1 : mid;
    }

    // ---------------- 球体 ----------------

    /// <summary>创建球体子物体（MeshFilter + MeshRenderer），并挂上 bodyMaterial 或运行时回退材质。</summary>
    /// <returns>void；会创建 GameObject 并登记到 _generated，同时生成一张球体 Mesh。</returns>
    void BuildBody()
    {
        var go = new GameObject("PlanetBody");
        go.transform.SetParent(transform, false);
        _generated.Add(go);

        var mesh = BuildSphereMesh(radius);
        mesh.name = "PlanetBodyMesh";

        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = bodyMaterial != null ? bodyMaterial : CreateFallbackBodyMaterial();
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        mr.receiveShadows = true;
    }

    /// <summary>按固定经纬分段生成一颗 UV 球体 Mesh（极点所在行为退化三角形）。</summary>
    /// <param name="r">球体半径（米），须大于 0。</param>
    /// <returns>新建的球体 Mesh；顶点数约 (BodyLonSegments+1)×(BodyLatSegments+1)，UV 覆盖 0~1。</returns>
    static Mesh BuildSphereMesh(float r)
    {
        var verts = new List<Vector3>((BodyLonSegments + 1) * (BodyLatSegments + 1));
        var normals = new List<Vector3>(verts.Capacity);
        var uvs = new List<Vector2>(verts.Capacity);
        var tris = new List<int>(BodyLonSegments * BodyLatSegments * 6);

        for (int i = 0; i <= BodyLatSegments; i++)
        {
            float v = (float)i / BodyLatSegments;
            float theta = Mathf.PI * v;
            float y = Mathf.Cos(theta);
            float ring = Mathf.Sin(theta);
            for (int j = 0; j <= BodyLonSegments; j++)
            {
                float u = (float)j / BodyLonSegments;
                float phi = Mathf.PI * 2f * u;
                var dir = new Vector3(ring * Mathf.Cos(phi), y, ring * Mathf.Sin(phi));
                verts.Add(dir * r);
                normals.Add(dir);
                uvs.Add(new Vector2(u, 1f - v));
            }
        }

        int row = BodyLonSegments + 1;
        for (int i = 0; i < BodyLatSegments; i++)
        {
            for (int j = 0; j < BodyLonSegments; j++)
            {
                int a = i * row + j;
                int b = a + 1;
                int c = a + row;
                int d = c + 1;
                tris.Add(a); tris.Add(b); tris.Add(c);
                tris.Add(b); tris.Add(d); tris.Add(c);
            }
        }

        var mesh = new Mesh();
        mesh.SetVertices(verts);
        mesh.SetNormals(normals);
        mesh.SetUVs(0, uvs);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateBounds();
        return mesh;
    }

    /// <summary>创建运行时球体回退材质（Standard/Diffuse，深蓝灰底色）；仅在未指定 bodyMaterial 时调用。</summary>
    /// <returns>运行时 new 出的 Material，未被缓存，随场景卸载回收；调用方需在主线程使用。</returns>
    static Material CreateFallbackBodyMaterial()
    {
        var shader = Shader.Find("Standard");
        var mat = new Material(shader != null ? shader : Shader.Find("Diffuse"));
        mat.name = "PlanetGridBody_Runtime";
        mat.color = new Color(0.055f, 0.085f, 0.11f, 1f);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.18f);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.05f);
        return mat;
    }

    // ---------------- 网格 ----------------

    /// <summary>按纬带生成细/中/大三级经纬网格线，并写入 _bigRoot/_midRoot/_fineRoot 供 LOD 切换。</summary>
    /// <param name="bands">BuildBands 产出的单半球纬带列表，不能为 null。</param>
    /// <returns>void；会创建网格根节点与多个线网格块（登记到 _generated），并写入三个级根节点字段。</returns>
    void BuildGrid(List<RowBand> bands)
    {
        var gridRoot = new GameObject("Grid");
        gridRoot.transform.SetParent(transform, false);
        _generated.Add(gridRoot);

        _bigRoot = NewChild(gridRoot.transform, "GridBig");
        _midRoot = NewChild(gridRoot.transform, "GridMid");
        _fineRoot = NewChild(gridRoot.transform, "GridFine");

        var bigMat = bigLineMaterial != null ? bigLineMaterial : CreateFallbackLineMaterial(0.56f, 1f, 0.72f, 1f);
        var midMat = midLineMaterial != null ? midLineMaterial : CreateFallbackLineMaterial(0.42f, 1f, 0.6f, 0.8f);
        var fineMat = fineLineMaterial != null ? fineLineMaterial : CreateFallbackLineMaterial(0.36f, 1f, 0.56f, 0.55f);

        var big = new LineWriter(_bigRoot, bigMat, _generated);
        var mid = new LineWriter(_midRoot, midMat, _generated);
        var fine = new LineWriter(_fineRoot, fineMat, _generated);

        int rows = Mathf.Max(1, rowsPerHemisphere);
        float rowDeg = RowDeg;

        for (int hemi = 0; hemi < 2; hemi++)
        {
            float sign = hemi == 0 ? 1f : -1f;

            // —— 纬线（纬度圆）——
            for (int r = 0; r < rows; r++)
            {
                float lat = r * rowDeg;
                if (lat >= 89.999f) continue;
                if (hemi == 1 && r == 0) continue;   // 赤道南北共用，最后统一画一次

                bool isTropic = IsBandBoundary(bands, r);
                bool isSuper = (r % Mathf.Max(1, superBlockSize)) == 0;
                bool isBlock = (r % Mathf.Max(1, blockSize)) == 0;

                if (isTropic || isSuper)
                    AddLatitudeCircle(big, sign * lat, radius + bigLineLift);
                else if (isBlock)
                    AddLatitudeCircle(mid, sign * lat, radius + midLineLift);
                else
                    AddLatitudeCircle(fine, sign * lat, radius + fineLineLift);
            }

            // 赤道单独在 big 层画（半径为 0 的极点圆跳过）
            // —— 经线（按带分段，跨带不合并）——
            for (int b = 0; b < bands.Count; b++)
            {
                var band = bands[b];
                float lat0 = sign * band.rowStart * rowDeg;
                float lat1 = sign * band.rowEnd * rowDeg;
                if (Mathf.Abs(lat1 - lat0) < 1e-4f) continue;

                int lonCount = band.lonCount;
                int bigStep = BigStepFor(lonCount);
                int midStep = MidStepFor(lonCount);

                for (int j = 0; j < lonCount; j++)
                {
                    float lon = j * 360f / lonCount;
                    if (j % bigStep == 0)
                        AddMeridianArc(big, lon, lat0, lat1, radius + bigLineLift);
                    else if (j % midStep == 0)
                        AddMeridianArc(mid, lon, lat0, lat1, radius + midLineLift);
                    else
                        AddMeridianArc(fine, lon, lat0, lat1, radius + fineLineLift);
                }
            }
        }

        // 赤道（南北共用一条）
        AddLatitudeCircle(big, 0f, radius + bigLineLift);

        // 说明：不再额外画 45°/90° 主经线——列数取 2 的幂后，每带的 0°/45°/90° 本来
        // 就落在单元格边界上，各带的大格经线已经自然对齐；额外补线只会在
        // 除不尽时与已有经线错开半格，形成“很窄的格子”。

        big.Flush();
        mid.Flush();
        fine.Flush();
    }

    /// <summary>创建一个子 GameObject 并挂到指定父节点下（世界变换随父节点）。</summary>
    /// <param name="parent">父节点，不能为 null，通常为 Grid 根节点。</param>
    /// <param name="name">新物体的名字（GridBig / GridMid / GridFine）。</param>
    /// <returns>新建物体的 Transform；该方法不登记到 _generated，由调用方负责登记。</returns>
    static Transform NewChild(Transform parent, string name)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        return go.transform;
    }

    /// <summary>判断某纬度行是否为纬带分界（tropic）。</summary>
    /// <param name="bands">BuildBands 产出的纬带列表，不能为 null。</param>
    /// <param name="row">单半球内的纬度行下标（行，0 = 赤道）。</param>
    /// <returns>该行是任一带的起始行（跳过首带）返回 true；否则 false。</returns>
    static bool IsBandBoundary(List<RowBand> bands, int row)
    {
        for (int i = 1; i < bands.Count; i++)
        {
            if (bands[i].rowStart == row) return true;
        }
        return false;
    }

    /// <summary>整圈纬线：按 2° 弦段细分，避免弦线切进球体。</summary>
    /// <param name="w">接收线段的写入器，不能为 null。</param>
    /// <param name="latDeg">纬线所在纬度（度，正 = 北半球，负 = 南半球）。</param>
    /// <param name="r">该纬线圆相对球心的半径（米），= 星球半径 + 对应级抬升。</param>
    /// <returns>void；只向 LineWriter 追加线段，不创建 Unity 对象（真正建 Mesh 在 Flush）。</returns>
    void AddLatitudeCircle(LineWriter w, float latDeg, float r)
    {
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        float y = Mathf.Sin(lat) * r;
        float ring = cosLat * r;
        const int Steps = 180;
        Vector3 prev = new Vector3(ring, y, 0f);
        for (int s = 1; s <= Steps; s++)
        {
            float lon = Mathf.PI * 2f * s / Steps;
            var cur = new Vector3(ring * Mathf.Cos(lon), y, ring * Mathf.Sin(lon));
            w.Segment(prev, cur);
            prev = cur;
        }
    }

    /// <summary>经线弧：每段不超过 2°。</summary>
    /// <param name="w">接收线段的写入器，不能为 null。</param>
    /// <param name="lonDeg">经线所在经度（度，0~360）。</param>
    /// <param name="lat0Deg">弧起点纬度（度，正负表示南北半球）。</param>
    /// <param name="lat1Deg">弧终点纬度（度，与 lat0Deg 同号）。</param>
    /// <param name="r">弧所在球面半径（米），= 星球半径 + 对应级抬升。</param>
    /// <returns>void；只向 LineWriter 追加线段，不创建 Unity 对象。</returns>
    void AddMeridianArc(LineWriter w, float lonDeg, float lat0Deg, float lat1Deg, float r)
    {
        float lon = lonDeg * Mathf.Deg2Rad;
        float cosLon = Mathf.Cos(lon);
        float sinLon = Mathf.Sin(lon);
        int steps = Mathf.Max(1, Mathf.CeilToInt(Mathf.Abs(lat1Deg - lat0Deg) / 2f));

        Vector3 prev = Dir(lat0Deg, cosLon, sinLon) * r;
        for (int s = 1; s <= steps; s++)
        {
            float lat = Mathf.Lerp(lat0Deg, lat1Deg, (float)s / steps);
            var cur = Dir(lat, cosLon, sinLon) * r;
            w.Segment(prev, cur);
            prev = cur;
        }
    }

    /// <summary>把「纬度 + 预先算好的经度 cos/sin」换算成单位球面方向向量。</summary>
    /// <param name="latDeg">纬度（度）。</param>
    /// <param name="cosLon">该经度的余弦，由调用方预先计算以复用。</param>
    /// <param name="sinLon">该经度的正弦，由调用方预先计算以复用。</param>
    /// <returns>单位向量（y 轴为极轴），乘以半径即得球面点。</returns>
    static Vector3 Dir(float latDeg, float cosLon, float sinLon)
    {
        float lat = latDeg * Mathf.Deg2Rad;
        float cosLat = Mathf.Cos(lat);
        return new Vector3(cosLat * cosLon, Mathf.Sin(lat), cosLat * sinLon);
    }

    /// <summary>创建运行时线材质（优先专用 Shader，缺失时回退 Sprites/Default）；仅在未指定对应线材质时调用。</summary>
    /// <param name="cr">颜色 R 分量，0~1。</param>
    /// <param name="cg">颜色 G 分量，0~1。</param>
    /// <param name="cb">颜色 B 分量，0~1。</param>
    /// <param name="alpha">不透明度，0（全透明）~1（不透明）；细/中/大三级依次降低以求层次。</param>
    /// <returns>运行时 new 出的 Material；调用方需在主线程使用，未缓存。</returns>
    static Material CreateFallbackLineMaterial(float cr, float cg, float cb, float alpha)
    {
        var shader = Shader.Find("StellarEra/PlanetGridLine");
        if (shader == null) shader = Shader.Find("Sprites/Default");
        return new Material(shader) { color = new Color(cr, cg, cb, alpha) };
    }

    /// <summary>
    /// 网格线写入器（内部辅助类）：累积线段，超过顶点上限时切块生成一张 Line 拓扑 Mesh。
    /// 仅由 BuildGrid 在构建期使用，不做跨帧复用，也不持有生命周期；所有 Unity 对象操作必须在主线程。
    /// </summary>
    class LineWriter
    {
        /// <summary>本写入器的父节点（GridBig/GridMid/GridFine 之一），由构造函数写入，Flush 时作为新物体的父级。</summary>
        readonly Transform _parent;
        /// <summary>所有线网格块共用的材质，由构造函数写入，Flush 时赋给 MeshRenderer。</summary>
        readonly Material _material;
        /// <summary>外部登记表（PlanetGridCore._generated），由构造函数写入，Flush 生成新物体时追加。</summary>
        readonly List<GameObject> _registry;
        /// <summary>待写出的顶点缓存（世界坐标，米），由 Segment 追加、Flush 清空。</summary>
        readonly List<Vector3> _verts = new List<Vector3>();
        /// <summary>与 _verts 一一对应的顶点色缓存（当前恒为白色），由 Segment 追加、Flush 清空。</summary>
        readonly List<Color> _colors = new List<Color>();
        /// <summary>线段索引缓存（每两个顶点一条线），由 Segment 追加、Flush 清空。</summary>
        readonly List<int> _idx = new List<int>();
        /// <summary>已生成的网格块序号（块），Flush 每生成一块自增，用于命名 Block00、Block01…</summary>
        int _block;

        /// <summary>创建写入器并绑定父节点、材质与登记表。</summary>
        /// <param name="parent">线网格块的父节点，不能为 null。</param>
        /// <param name="material">线网格块共享材质，不能为 null（调用方已保证回退）。</param>
        /// <param name="registry">外层生成物登记表，不能为 null，用于统一销毁。</param>
        /// <returns>构造函数无返回值；只保存引用，不创建 Unity 对象。</returns>
        public LineWriter(Transform parent, Material material, List<GameObject> registry)
        {
            _parent = parent;
            _material = material;
            _registry = registry;
        }

        /// <summary>追加一条线段；若追加后将超过顶点上限，先 Flush 当前块再继续。</summary>
        /// <param name="a">线段起点（世界坐标，米）。</param>
        /// <param name="b">线段终点（世界坐标，米）。</param>
        /// <returns>void；写入顶点/色/索引缓存，可能触发一次 Flush（创建 Mesh 与 GameObject）。</returns>
        public void Segment(Vector3 a, Vector3 b)
        {
            if (_verts.Count + 2 > MaxVertsPerBlock) Flush();
            int s = _verts.Count;
            _verts.Add(a);
            _verts.Add(b);
            _colors.Add(Color.white);
            _colors.Add(Color.white);
            _idx.Add(s);
            _idx.Add(s + 1);
        }

        /// <summary>把当前缓存的线段生成为一个 Line 拓扑网格块（MeshFilter + MeshRenderer）并清空缓存。</summary>
        /// <returns>void；会创建 GameObject/Mesh 并追加到 _registry；缓存为空时直接返回。</returns>
        public void Flush()
        {
            if (_verts.Count == 0) return;

            string name = string.Format("{0}_Block{1:00}", _parent.name, _block++);
            var go = new GameObject(name);
            go.transform.SetParent(_parent, false);

            var mesh = new Mesh();
            mesh.name = name + "Mesh";
            mesh.SetVertices(_verts);
            mesh.SetColors(_colors);
            mesh.SetIndices(_idx.ToArray(), MeshTopology.Lines, 0);
            mesh.RecalculateBounds();

            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = _material;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;

            _registry.Add(go);
            _verts.Clear();
            _colors.Clear();
            _idx.Clear();
        }
    }

    /// <summary>当前配置下的球面积（平方米），= 4πR²；供 HUD 或后续建造统计只读引用。</summary>
    public float SurfaceArea { get { return 4f * Mathf.PI * radius * radius; } }
}
