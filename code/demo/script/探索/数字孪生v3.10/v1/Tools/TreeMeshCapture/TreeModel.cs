using System.Numerics;

namespace TreeMeshCapture;

enum TreeSeason { SpringSummer, Autumn, Winter }

enum TreeSpeciesId
{
    PineOil, Spruce, Birch, Oak, Maple, Poplar, Willow, EuphratesPoplar, Acacia, Ginkgo
}

sealed class TreeSpeciesProfile
{
    public TreeSpeciesId Id;
    public string NameZh = "";
    public string BiomeLabel = "";
    public string Topology = "";
    public float BaseHeightM;
    public float MinHeightM;
    public float MaxHeightM;
    public float TrunkRadiusNorm;
    public bool Evergreen;
    public Vector3 SpringLeaf;
    public Vector3 AutumnLeaf;
    public Vector3 Trunk;
}

struct TreeBuildParams
{
    public float HeightScale;
    public float AbsoluteHeightM;
    public float TrunkRadiusScale;
    public float CanopyScale;
    public Vector3 LeafColor;
    public bool OverrideLeaf;
    public float FoliageAmount;
    public TreeSeason Season;
    public int Seed;

    public static TreeBuildParams Default(TreeSeason season, int seed) => new()
    {
        HeightScale = 1f,
        AbsoluteHeightM = 0f,
        TrunkRadiusScale = 1f,
        CanopyScale = 1f,
        OverrideLeaf = false,
        FoliageAmount = 1f,
        Season = season,
        Seed = seed,
    };
}

static class TreeSpeciesCatalog
{
    public static readonly TreeSpeciesProfile[] All =
    {
        P(TreeSpeciesId.PineOil, "油松", "山地", "pineLayers", 20, 15, 25, 0.028f, true, V(0.22f,0.42f,0.20f), V(0.22f,0.42f,0.20f), V(0.35f,0.22f,0.12f)),
        P(TreeSpeciesId.Spruce, "云杉", "山地", "spruce", 28, 20, 35, 0.030f, true, V(0.18f,0.38f,0.28f), V(0.18f,0.38f,0.28f), V(0.32f,0.24f,0.16f)),
        P(TreeSpeciesId.Birch, "白桦", "山地/平原", "birch", 20, 15, 25, 0.018f, false, V(0.45f,0.62f,0.28f), V(0.78f,0.62f,0.18f), V(0.85f,0.85f,0.82f)),
        P(TreeSpeciesId.Oak, "蒙古栎", "平原/丘陵", "oak", 20, 15, 25, 0.032f, false, V(0.28f,0.48f,0.18f), V(0.55f,0.32f,0.10f), V(0.28f,0.18f,0.10f)),
        P(TreeSpeciesId.Maple, "元宝枫", "平原", "maple", 12, 8, 15, 0.024f, false, V(0.30f,0.55f,0.22f), V(0.78f,0.18f,0.12f), V(0.30f,0.18f,0.10f)),
        P(TreeSpeciesId.Poplar, "毛白杨", "平原", "poplar", 25, 20, 30, 0.026f, false, V(0.40f,0.58f,0.25f), V(0.72f,0.55f,0.15f), V(0.55f,0.48f,0.40f)),
        P(TreeSpeciesId.Willow, "垂柳", "河岸/平原", "willow", 14, 10, 18, 0.022f, false, V(0.42f,0.60f,0.22f), V(0.65f,0.48f,0.12f), V(0.35f,0.25f,0.14f)),
        P(TreeSpeciesId.EuphratesPoplar, "胡杨", "沙漠绿洲", "twisted", 15, 10, 20, 0.030f, false, V(0.48f,0.58f,0.22f), V(0.70f,0.45f,0.12f), V(0.42f,0.30f,0.18f)),
        P(TreeSpeciesId.Acacia, "金合欢", "沙漠边缘", "flatTop", 12, 8, 15, 0.025f, true, V(0.40f,0.55f,0.18f), V(0.40f,0.55f,0.18f), V(0.38f,0.28f,0.14f)),
        P(TreeSpeciesId.Ginkgo, "银杏", "平原", "ginkgo", 25, 20, 30, 0.028f, false, V(0.35f,0.55f,0.20f), V(0.90f,0.72f,0.12f), V(0.40f,0.32f,0.22f)),
    };

    public static TreeSpeciesProfile Get(TreeSpeciesId id) => All[(int)id];
    static Vector3 V(float x, float y, float z) => new(x, y, z);
    static TreeSpeciesProfile P(TreeSpeciesId id, string zh, string biome, string topo, float b, float min, float max, float tr, bool eg, Vector3 s, Vector3 a, Vector3 t) => new()
    {
        Id = id, NameZh = zh, BiomeLabel = biome, Topology = topo, BaseHeightM = b, MinHeightM = min, MaxHeightM = max,
        TrunkRadiusNorm = tr, Evergreen = eg, SpringLeaf = s, AutumnLeaf = a, Trunk = t
    };
}

sealed class MeshData
{
    public readonly List<Vector3> V = new(4096);
    public readonly List<Vector3> C = new(4096);
    public readonly List<int> T = new(8192);
}
