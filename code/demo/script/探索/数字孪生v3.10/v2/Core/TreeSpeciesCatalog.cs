using UnityEngine;

/// <summary>10 个锁定树种的只读目录。</summary>
public static class TreeSpeciesCatalog
{
    static readonly TreeSpeciesProfile[] Profiles =
    {
        P(TreeSpeciesId.PineOil, "油松", "Pinus tabuliformis", 20f, 15f, 25f, 0.028f, true,
            // Foundation 夏日：针叶偏黄绿顶、深绿体；阔叶更饱和
            TreeBiomeMask.Mountain, C(0.34f, 0.55f, 0.22f), C(0.34f, 0.55f, 0.22f), C(0.32f, 0.20f, 0.10f), "pineLayers"),
        P(TreeSpeciesId.Spruce, "云杉", "Picea asperata", 28f, 20f, 35f, 0.030f, true,
            TreeBiomeMask.Mountain, C(0.28f, 0.48f, 0.30f), C(0.28f, 0.48f, 0.30f), C(0.30f, 0.22f, 0.14f), "spruce"),
        P(TreeSpeciesId.Birch, "白桦", "Betula platyphylla", 20f, 15f, 25f, 0.018f, false,
            TreeBiomeMask.Mountain | TreeBiomeMask.Plain, C(0.48f, 0.68f, 0.28f), C(0.78f, 0.62f, 0.18f), C(0.85f, 0.85f, 0.82f), "birch"),
        P(TreeSpeciesId.Oak, "蒙古栎", "Quercus mongolica", 20f, 15f, 25f, 0.032f, false,
            TreeBiomeMask.Plain | TreeBiomeMask.Mountain, C(0.32f, 0.58f, 0.20f), C(0.55f, 0.32f, 0.10f), C(0.28f, 0.18f, 0.10f), "oak"),
        P(TreeSpeciesId.Maple, "元宝枫", "Acer truncatum", 12f, 8f, 15f, 0.024f, false,
            TreeBiomeMask.Plain, C(0.36f, 0.62f, 0.24f), C(0.78f, 0.18f, 0.12f), C(0.30f, 0.18f, 0.10f), "maple"),
        P(TreeSpeciesId.Poplar, "毛白杨", "Populus tomentosa", 25f, 20f, 30f, 0.026f, false,
            TreeBiomeMask.Plain, C(0.44f, 0.66f, 0.26f), C(0.72f, 0.55f, 0.15f), C(0.55f, 0.48f, 0.40f), "poplar"),
        P(TreeSpeciesId.Willow, "垂柳", "Salix babylonica", 14f, 10f, 18f, 0.022f, false,
            TreeBiomeMask.Riparian | TreeBiomeMask.Plain, C(0.46f, 0.68f, 0.24f), C(0.65f, 0.48f, 0.12f), C(0.35f, 0.25f, 0.14f), "willow"),
        P(TreeSpeciesId.EuphratesPoplar, "胡杨", "Populus euphratica", 15f, 10f, 20f, 0.030f, false,
            TreeBiomeMask.Desert, C(0.52f, 0.64f, 0.24f), C(0.70f, 0.45f, 0.12f), C(0.42f, 0.30f, 0.18f), "twisted"),
        P(TreeSpeciesId.Acacia, "金合欢", "Acacia spp.", 12f, 8f, 15f, 0.025f, true,
            TreeBiomeMask.Desert, C(0.46f, 0.62f, 0.20f), C(0.46f, 0.62f, 0.20f), C(0.38f, 0.28f, 0.14f), "flatTop"),
        P(TreeSpeciesId.Ginkgo, "银杏", "Ginkgo biloba", 25f, 20f, 30f, 0.028f, false,
            TreeBiomeMask.Plain, C(0.40f, 0.62f, 0.22f), C(0.90f, 0.72f, 0.12f), C(0.40f, 0.32f, 0.22f), "ginkgo"),
    };

    public static int Count => Profiles.Length;

    public static TreeSpeciesProfile Get(TreeSpeciesId id) => Profiles[(int)id];

    public static TreeSpeciesProfile[] All() => Profiles;

    static Color C(float r, float g, float b) => new Color(r, g, b, 1f);

    static TreeSpeciesProfile P(
        TreeSpeciesId id, string zh, string latin,
        float baseH, float minH, float maxH, float trunkR, bool evergreen,
        TreeBiomeMask biomes, Color spring, Color autumn, Color trunk, string topo)
    {
        return new TreeSpeciesProfile
        {
            Id = id,
            DisplayNameZh = zh,
            LatinName = latin,
            BaseHeightM = baseH,
            MinHeightM = minH,
            MaxHeightM = maxH,
            TrunkRadiusNorm = trunkR,
            Evergreen = evergreen,
            Biomes = biomes,
            SpringSummerLeaf = spring,
            AutumnLeaf = autumn,
            TrunkColor = trunk,
            CanopyTopology = topo,
        };
    }
}
