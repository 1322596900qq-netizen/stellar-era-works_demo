using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 平面森林里的一棵树：世界 xz 位置、树种、高度、朝向与微倾。
/// 只描述「数据层」，不含任何 GameObject / 渲染信息。
/// </summary>
public struct ForestTreeInstance
{
    /// <summary>世界坐标 xz（y 由场景地面决定，平面为 0）。</summary>
    public Vector2 pos;
    /// <summary>树种。</summary>
    public TreeSpeciesId species;
    /// <summary>树高（米），来自 TreeDistributionCore.SampleHeight。</summary>
    public float heightM;
    /// <summary>绕 Y 轴朝向（度）。</summary>
    public float yawDeg;
    /// <summary>沿 X 的微倾（度，±1.6）。</summary>
    public float leanDegX;
    /// <summary>沿 Z 的微倾（度，±1.6）。</summary>
    public float leanDegZ;
    /// <summary>个体整体缩放微扰（0.85~1.15）。</summary>
    public float scale;
    /// <summary>所属群落下标；-1 = 林外孤树。</summary>
    public int community;
}

/// <summary>
/// 平面版森林分布：把 Demo6「4 大陆 6km 星球」的森林链路
/// （群落表 → 林斑选址 → 成林势场 → 树种团 + 冠幅间距去重）搬到平地，用于树木展示 Demo。
///
/// 与星球版的差异：
/// 1) 球面方向换成平面 xz，最近顶点海拔采样换成 2D 噪声海拔场；
/// 2) 纬度带换成「湿度带」，湿度 = 大尺度噪声 + 近河加成（河岸林靠这个贴水）；
/// 3) 只保留森林相关部分，地表/海洋/大气不参与；
/// 4) 增加 forestSeed 参数：只换森林、不动地形（星球版做不到这一点）。
///
/// 算法口径（与 PlanetManager 对齐）：
/// - 成林势 pot = strength × (1−u)^exp，边界再用 Fbm 啃成犬牙；
/// - 撒树接受概率 hash > pot×1.6 即拒；
/// - 树种团：每 6~14 棵同种成团，贴近真实林分的团块状分布；
/// - 间距 = 冠幅 × Lerp(2.6, 0.55, √pot)，中心密、林缘疏；
/// - 空间哈希近邻去重，避免树干重叠。
/// </summary>
public sealed class ForestDistributionPlane
{
    /// <summary>群落数量（与 Communities 表对齐）。</summary>
    public const int CommunityCount = 6;

    /// <summary>一个森林群落：树种构成、林分密度、适宜湿度/海拔、斑块半径。</summary>
    struct Community
    {
        public string name;
        public TreeSpeciesId[] species;
        public float[] weights;
        /// <summary>林分密度（株/m²），真实林分折算值。</summary>
        public float density;
        public float moistureMin, moistureMax;
        /// <summary>适宜海拔上限（米）。</summary>
        public float elevationMax;
        /// <summary>是否河岸群落（必须贴河）。</summary>
        public bool riparian;
        /// <summary>斑块自然半径范围（米）。</summary>
        public float radiusMin, radiusMax;
    }

    /// <summary>
    /// 六个群落：构成/密度沿用 Demo6 的实测林分口径（docs/代码设计/21-森林与树种分布v5.1.md）。
    /// </summary>
    static readonly Community[] Communities =
    {
        new Community
        {
            name = "云杉暗针叶林",
            species = new[] { TreeSpeciesId.Spruce, TreeSpeciesId.Birch, TreeSpeciesId.PineOil },
            weights = new[] { 0.65f, 0.25f, 0.10f },
            density = 0.0070f, moistureMin = 0.55f, moistureMax = 1.00f, elevationMax = 26f,
            riparian = false, radiusMin = 55f, radiusMax = 95f,
        },
        new Community
        {
            name = "油松针阔混交林",
            species = new[] { TreeSpeciesId.PineOil, TreeSpeciesId.Oak, TreeSpeciesId.Birch },
            weights = new[] { 0.50f, 0.30f, 0.20f },
            density = 0.0060f, moistureMin = 0.38f, moistureMax = 0.75f, elevationMax = 24f,
            riparian = false, radiusMin = 50f, radiusMax = 90f,
        },
        new Community
        {
            name = "蒙古栎阔叶林",
            species = new[] { TreeSpeciesId.Oak, TreeSpeciesId.Maple, TreeSpeciesId.Ginkgo },
            weights = new[] { 0.55f, 0.30f, 0.15f },
            density = 0.0045f, moistureMin = 0.30f, moistureMax = 0.62f, elevationMax = 20f,
            riparian = false, radiusMin = 48f, radiusMax = 85f,
        },
        new Community
        {
            name = "杨桦次生林",
            species = new[] { TreeSpeciesId.Birch, TreeSpeciesId.Poplar },
            weights = new[] { 0.50f, 0.50f },
            density = 0.0050f, moistureMin = 0.42f, moistureMax = 0.80f, elevationMax = 22f,
            riparian = false, radiusMin = 50f, radiusMax = 88f,
        },
        new Community
        {
            name = "河谷柳杨林",
            species = new[] { TreeSpeciesId.Willow, TreeSpeciesId.Poplar },
            weights = new[] { 0.65f, 0.35f },
            density = 0.0028f, moistureMin = 0.70f, moistureMax = 1.00f, elevationMax = 12f,
            riparian = true, radiusMin = 30f, radiusMax = 55f,
        },
        new Community
        {
            name = "荒漠河岸林",
            species = new[] { TreeSpeciesId.EuphratesPoplar, TreeSpeciesId.Acacia },
            weights = new[] { 0.75f, 0.25f },
            density = 0.0012f, moistureMin = 0.00f, moistureMax = 0.22f, elevationMax = 18f,
            riparian = false, radiusMin = 35f, radiusMax = 65f,
        },
    };

    /// <summary>一个林斑：椭圆（可旋转），strength/exp 决定成林势的强度与衰减。</summary>
    struct Site
    {
        public Vector2 center;
        public float rx, rz;
        public float angleRad;
        public float strength;
        public float exp;
        public int community;
        public bool riverBank;
    }

    /// <summary>空地半边长（米）：场地为 2×HalfExtent 的正方形。</summary>
    public float HalfExtent { get; private set; }
    /// <summary>本次森林种子（只影响森林，不影响地形）。</summary>
    public int Seed { get; private set; }
    /// <summary>树实例列表。</summary>
    public IReadOnlyList<ForestTreeInstance> Trees => _trees;
    /// <summary>各群落落位株数（下标与 Communities 对齐）。</summary>
    public IReadOnlyList<int> CommunityTreeCounts => _communityCounts;
    /// <summary>各群落名称。</summary>
    public IReadOnlyList<string> CommunityNames => _communityNames;
    /// <summary>林斑数量。</summary>
    public int SiteCount => _sites.Count;
    /// <summary>落位树量。</summary>
    public int TreeCount => _trees.Count;

    const int MaxTrees = 5200;
    /// <summary>林分密度倍率：真实林分 0.006 株/m² 在这个尺度下偏疏，演示取 4.5 倍。</summary>
    const float DensityScale = 4.5f;

    readonly List<ForestTreeInstance> _trees = new List<ForestTreeInstance>();
    readonly List<Site> _sites = new List<Site>();
    readonly int[] _communityCounts = new int[CommunityCount];
    readonly string[] _communityNames = new string[CommunityCount];

    public ForestDistributionPlane(float halfExtent = 210f)
    {
        HalfExtent = halfExtent;
        for (int i = 0; i < CommunityCount; i++) _communityNames[i] = Communities[i].name;
    }

    // ---------------- 地形场（平面版） ----------------

    /// <summary>河道中心线：x 随 z 缓慢摆动（米）。</summary>
    public float RiverCenterX(float z)
    {
        return 74f * Mathf.Sin(z * 0.0078f) + 24f * Mathf.Sin(z * 0.017f + 1.7f);
    }

    /// <summary>到河道中心线的近似距离（米）；忽略河道斜率，足够做湿度分层。</summary>
    public float DistanceToRiver(Vector2 p)
    {
        return Mathf.Abs(p.x - RiverCenterX(p.y));
    }

    /// <summary>湿度场 0~1：大尺度噪声 + 近河加成。</summary>
    float Moisture(Vector2 p)
    {
        float baseM = Fbm(p.x * 0.0042f, p.y * 0.0042f, 11);
        float river = Mathf.Clamp01(1f - DistanceToRiver(p) / 130f);
        return Mathf.Clamp01(baseM * 0.84f + river * 0.30f);
    }

    /// <summary>海拔场 0~26m（只用于群落分层，不生成几何）。</summary>
    float Elevation(Vector2 p)
    {
        return Fbm(p.x * 0.0060f, p.y * 0.0060f, 77) * 26f;
    }

    // ---------------- 生成入口 ----------------

    /// <summary>按种子重新生成整片森林（清空旧数据）。</summary>
    public void Generate(int seed)
    {
        Seed = seed;
        _trees.Clear();
        _sites.Clear();
        for (int i = 0; i < CommunityCount; i++) _communityCounts[i] = 0;

        var rng = new System.Random(seed);
        BuildSites(rng);
        ScatterInSites(rng);
        ScatterLoneTrees(rng);
    }

    /// <summary>按群落适宜度给林斑选群落；河岸带强制河谷柳杨林。</summary>
    int PickCommunity(Vector2 c, bool riverBank, System.Random rng)
    {
        if (riverBank) return 4;

        float m = Moisture(c);
        float e = Elevation(c);
        int best = 1;
        float bestScore = float.MaxValue;
        for (int i = 0; i < CommunityCount; i++)
        {
            Community com = Communities[i];
            if (com.riparian) continue;

            float dm = 0f;
            if (m < com.moistureMin) dm = com.moistureMin - m;
            else if (m > com.moistureMax) dm = m - com.moistureMax;

            float de = Mathf.Max(0f, e - com.elevationMax) / 26f;
            float score = dm * 2.2f + de * 1.4f + (float)rng.NextDouble() * 0.05f;
            if (score < bestScore) { bestScore = score; best = i; }
        }
        return best;
    }

    void AddSite(Vector2 center, float rx, float rz, float angleDeg, float strength, float exp, bool riverBank)
    {
        rx = Mathf.Max(6f, rx);
        rz = Mathf.Max(6f, rz);
        _sites.Add(new Site
        {
            center = center,
            rx = rx,
            rz = rz,
            angleRad = angleDeg * Mathf.Deg2Rad,
            strength = strength,
            exp = exp,
            community = PickCommunity(center, riverBank, new System.Random(Seed + _sites.Count * 977)),
            riverBank = riverBank,
        });
    }

    /// <summary>林斑选址：1 林海 + 2 内陆带 + 4 斑块 + 2 河岸带 + 6 碎斑（对齐 Demo6 的形态规则）。</summary>
    void BuildSites(System.Random rng)
    {
        float H = HalfExtent;

        // 1) 林海：离河远、靠近场地中心
        {
            Vector2 c = RandomPoint(rng, H * 0.55f);
            for (int guard = 0; guard < 24 && DistanceToRiver(c) < 95f; guard++)
                c = RandomPoint(rng, H * 0.55f);
            AddSite(c, Range(rng, 100f, 135f), Range(rng, 86f, 116f),
                Range(rng, 0f, 180f), 1.00f, 1.55f, false);
        }

        // 2) 内陆带：细长椭圆，随机取向
        for (int i = 0; i < 2; i++)
        {
            Vector2 c = RandomPoint(rng, H * 0.62f);
            AddSite(c, Range(rng, 96f, 132f), Range(rng, 26f, 40f),
                Range(rng, 0f, 180f), 0.92f, 1.80f, false);
        }

        // 3) 斑块：中等圆形
        for (int i = 0; i < 4; i++)
        {
            Vector2 c = RandomPoint(rng, H * 0.72f);
            float r = Range(rng, 42f, 70f);
            AddSite(c, r, r * Range(rng, 0.82f, 1.18f),
                Range(rng, 0f, 180f), 0.86f, 1.70f, false);
        }

        // 4) 河岸带：贴河、沿 z 拉长
        for (int i = 0; i < 2; i++)
        {
            float z = Range(rng, -H * 0.72f, H * 0.72f);
            float x = RiverCenterX(z) + Range(rng, -10f, 10f);
            AddSite(new Vector2(x, z), Range(rng, 22f, 32f), Range(rng, 64f, 98f),
                Range(rng, -8f, 8f), 0.80f, 1.90f, true);
        }

        // 5) 碎斑：林外零散小树林
        for (int i = 0; i < 6; i++)
        {
            Vector2 c = RandomPoint(rng, H * 0.80f);
            float r = Range(rng, 13f, 25f);
            AddSite(c, r, r * Range(rng, 0.75f, 1.25f),
                Range(rng, 0f, 180f), 0.72f, 2.10f, false);
        }
    }

    /// <summary>
    /// 成林势场：所有林斑取最大，中心接近 strength，边缘被 Fbm 噪声啃成犬牙。
    /// 林外再用低频噪声给一层极稀疏的「碎树」势，避免场地大片死板空地。
    /// </summary>
    public float FieldAt(Vector2 p)
    {
        float best = 0f;
        for (int i = 0; i < _sites.Count; i++)
        {
            Site s = _sites[i];
            float dx = p.x - s.center.x;
            float dz = p.y - s.center.y;
            float ca = Mathf.Cos(s.angleRad);
            float sa = Mathf.Sin(s.angleRad);
            float lx = dx * ca + dz * sa;
            float lz = -dx * sa + dz * ca;
            float u = Mathf.Sqrt((lx * lx) / (s.rx * s.rx) + (lz * lz) / (s.rz * s.rz));
            if (u >= 1f) continue;

            float core = Mathf.Pow(1f - u, s.exp) * s.strength;
            float edge = 0.72f + 0.56f * Fbm(p.x * 0.045f, p.y * 0.045f, 901);
            float v = core * edge;
            if (v > best) best = v;
        }

        float scatter = Fbm(p.x * 0.018f, p.y * 0.018f, 404);
        float grove = Mathf.Max(0f, scatter - 0.60f) * 1.4f * 0.16f;
        if (grove > best) best = grove;
        return best;
    }

    /// <summary>主撒树：按林斑面积分配尝试预算，接受概率 + 树种团 + 冠幅间距去重。</summary>
    void ScatterInSites(System.Random rng)
    {
        var grid = new SpatialHash(12f);

        for (int si = 0; si < _sites.Count; si++)
        {
            Site site = _sites[si];
            Community com = Communities[site.community];
            float area = Mathf.PI * site.rx * site.rz;
            float density = com.density * DensityScale;
            int trials = Mathf.Clamp(Mathf.CeilToInt(area * density * 6.0f), 200, 16000);

            float ca = Mathf.Cos(site.angleRad);
            float sa = Mathf.Sin(site.angleRad);

            TreeSpeciesId clumpSpecies = com.species[0];
            int clumpLeft = 0;

            for (int t = 0; t < trials; t++)
            {
                if (_trees.Count >= MaxTrees) return;

                // 椭圆内均匀采样
                float ang = (float)rng.NextDouble() * Mathf.PI * 2f;
                float rad = Mathf.Sqrt((float)rng.NextDouble());
                float lx = rad * site.rx * Mathf.Cos(ang);
                float lz = rad * site.rz * Mathf.Sin(ang);
                var p = new Vector2(
                    site.center.x + lx * ca - lz * sa,
                    site.center.y + lx * sa + lz * ca);

                if (Mathf.Abs(p.x) > HalfExtent || Mathf.Abs(p.y) > HalfExtent) continue;

                float pot = FieldAt(p);
                if (pot < 0.05f) continue;
                if ((float)rng.NextDouble() > pot * 1.6f) continue;

                // 树种团：每 6~14 棵同种，形成可辨认的团块
                if (clumpLeft <= 0)
                {
                    clumpSpecies = PickSpecies(com, (float)rng.NextDouble());
                    clumpLeft = 6 + rng.Next(9);
                }
                clumpLeft--;

                float h = TreeDistributionCore.SampleHeight(clumpSpecies, (float)rng.NextDouble());
                float canopy = TreeDistributionCore.CanopyWidthM(clumpSpecies, h);
                float spacing = canopy * Mathf.Lerp(2.6f, 0.55f, Mathf.Sqrt(pot));
                if (grid.HasNeighbor(p, spacing)) continue;

                grid.Add(p);
                _trees.Add(new ForestTreeInstance
                {
                    pos = p,
                    species = clumpSpecies,
                    heightM = h,
                    yawDeg = (float)rng.NextDouble() * 360f,
                    leanDegX = Range(rng, -1.6f, 1.6f),
                    leanDegZ = Range(rng, -1.6f, 1.6f),
                    scale = Range(rng, 0.85f, 1.15f),
                    community = site.community,
                });
                _communityCounts[site.community]++;
            }
        }
    }

    /// <summary>林外孤树：成林势很低的地方按小概率补单株，间距放宽到 9~15m。</summary>
    void ScatterLoneTrees(System.Random rng)
    {
        if (_trees.Count >= MaxTrees) return;
        var grid = new SpatialHash(12f);
        for (int i = 0; i < _trees.Count; i++) grid.Add(_trees[i].pos);

        int lone = 0;
        int target = 260;
        for (int t = 0; t < 24000 && lone < target && _trees.Count < MaxTrees; t++)
        {
            var p = new Vector2(
                Range(rng, -HalfExtent * 0.96f, HalfExtent * 0.96f),
                Range(rng, -HalfExtent * 0.96f, HalfExtent * 0.96f));

            float pot = FieldAt(p);
            if (pot > 0.12f) continue;                      // 林内交给主撒树
            if ((float)rng.NextDouble() > 0.30f) continue;   // 林外也要稀疏

            float spacing = Range(rng, 9f, 15f);
            if (grid.HasNeighbor(p, spacing)) continue;

            // 孤树：平原用阔叶/松，近河用柳
            int community = DistanceToRiver(p) < 40f ? 4 : (rng.Next(2) == 0 ? 1 : 3);
            Community com = Communities[community];
            TreeSpeciesId sp = PickSpecies(com, (float)rng.NextDouble());
            float h = TreeDistributionCore.SampleHeight(sp, (float)rng.NextDouble());

            grid.Add(p);
            _trees.Add(new ForestTreeInstance
            {
                pos = p,
                species = sp,
                heightM = h,
                yawDeg = (float)rng.NextDouble() * 360f,
                leanDegX = Range(rng, -1.6f, 1.6f),
                leanDegZ = Range(rng, -1.6f, 1.6f),
                scale = Range(rng, 0.85f, 1.15f),
                community = -1,
            });
            lone++;
        }
    }

    static TreeSpeciesId PickSpecies(Community com, float u01)
    {
        float sum = 0f;
        for (int i = 0; i < com.weights.Length; i++) sum += com.weights[i];
        float r = Mathf.Clamp01(u01) * sum;
        float acc = 0f;
        for (int i = 0; i < com.species.Length; i++)
        {
            acc += com.weights[i];
            if (r <= acc) return com.species[i];
        }
        return com.species[com.species.Length - 1];
    }

    // ---------------- 工具 ----------------

    Vector2 RandomPoint(System.Random rng, float half)
    {
        return new Vector2(Range(rng, -half, half), Range(rng, -half, half));
    }

    static float Range(System.Random rng, float min, float max)
    {
        return min + (float)rng.NextDouble() * (max - min);
    }

    /// <summary>值噪声。</summary>
    static float ValueNoise(float x, float y, int salt)
    {
        int ix = Mathf.FloorToInt(x);
        int iy = Mathf.FloorToInt(y);
        float fx = x - ix;
        float fy = y - iy;
        fx = fx * fx * (3f - 2f * fx);
        fy = fy * fy * (3f - 2f * fy);
        float a = Hash2(ix, iy, salt);
        float b = Hash2(ix + 1, iy, salt);
        float c = Hash2(ix, iy + 1, salt);
        float d = Hash2(ix + 1, iy + 1, salt);
        return Mathf.Lerp(Mathf.Lerp(a, b, fx), Mathf.Lerp(c, d, fx), fy);
    }

    /// <summary>四层分形噪声。</summary>
    static float Fbm(float x, float y, int salt)
    {
        float v = 0f, amp = 0.5f, f = 1f;
        for (int i = 0; i < 4; i++)
        {
            v += amp * ValueNoise(x * f, y * f, salt + i * 37);
            f *= 2.03f;
            amp *= 0.5f;
        }
        return v;
    }

    static float Hash2(int x, int y, int salt)
    {
        float n = Mathf.Sin(x * 12.9898f + y * 78.233f + salt * 0.618034f) * 43758.5453f;
        return n - Mathf.Floor(n);
    }

    /// <summary>空间哈希：按 12m 网格分桶做近邻去重（对齐 Demo6 TreeSpaceGrid 的思路）。</summary>
    sealed class SpatialHash
    {
        readonly float _cell;
        readonly Dictionary<long, List<Vector2>> _cells = new Dictionary<long, List<Vector2>>();

        public SpatialHash(float cell) { _cell = cell; }

        static long Key(int x, int z)
        {
            return ((long)x << 32) ^ (uint)z;
        }

        public bool HasNeighbor(Vector2 p, float minDist)
        {
            int cx = Mathf.FloorToInt(p.x / _cell);
            int cz = Mathf.FloorToInt(p.y / _cell);
            int range = Mathf.CeilToInt(minDist / _cell);
            float sqr = minDist * minDist;
            for (int dx = -range; dx <= range; dx++)
            {
                for (int dz = -range; dz <= range; dz++)
                {
                    if (!_cells.TryGetValue(Key(cx + dx, cz + dz), out List<Vector2> list)) continue;
                    for (int i = 0; i < list.Count; i++)
                    {
                        if ((list[i] - p).sqrMagnitude < sqr) return true;
                    }
                }
            }
            return false;
        }

        public void Add(Vector2 p)
        {
            long k = Key(Mathf.FloorToInt(p.x / _cell), Mathf.FloorToInt(p.y / _cell));
            if (!_cells.TryGetValue(k, out List<Vector2> list))
            {
                list = new List<Vector2>(8);
                _cells[k] = list;
            }
            list.Add(p);
        }
    }
}
