using UnityEngine;

/// <summary>
/// v3.12：树分布纯规则。
/// 密林中心距 ≈ 冠幅×0.2（冠层重叠、叶隙），缘区拉疏；散生用微簇亲和度。
/// </summary>
public static class TreeDistributionCore
{
    public const float HeightJitterMin = 0.65f;
    public const float HeightJitterMax = 1.25f;

    /// <summary>密区：中心距 / 冠幅。≈0.2 ⇒ 冠层重叠、只留叶隙。</summary>
    public const float DenseCenterToWidth = 0.20f;
    /// <summary>缘区：中心距 / 冠幅。</summary>
    public const float EdgeCenterToWidth = 2.6f;

    public struct SpacingRules
    {
        public float clusterAffinity; // 0=孤生 … 1=强簇
        public float canopyWidthOverHeight; // 冠幅 / 树高（估）
    }

    static readonly SpacingRules[] Rules =
    {
        /* PineOil          */ R(0.92f, 0.30f),
        /* Spruce           */ R(0.90f, 0.28f),
        /* Birch            */ R(0.62f, 0.36f),
        /* Oak              */ R(0.55f, 0.42f),
        /* Maple            */ R(0.40f, 0.40f),
        /* Poplar           */ R(0.35f, 0.28f),
        /* Willow           */ R(0.58f, 0.38f),
        /* EuphratesPoplar  */ R(0.08f, 0.34f),
        /* Acacia           */ R(0.18f, 0.48f),
        /* Ginkgo           */ R(0.30f, 0.40f),
    };

    static SpacingRules R(float affinity, float canopyFrac) =>
        new SpacingRules { clusterAffinity = affinity, canopyWidthOverHeight = canopyFrac };

    public static SpacingRules GetSpacing(TreeSpeciesId id) => Rules[(int)id];

    public static float SampleHeight(TreeSpeciesProfile profile, float u01)
    {
        float u = Mathf.Clamp01(u01);
        float jitter = Mathf.Lerp(HeightJitterMin, HeightJitterMax, u);
        float h = profile.BaseHeightM * jitter;
        return Mathf.Clamp(h, profile.MinHeightM, profile.MaxHeightM);
    }

    public static float SampleHeight(TreeSpeciesId id, float u01) =>
        SampleHeight(TreeSpeciesCatalog.Get(id), u01);

    public static float CanopyWidthM(TreeSpeciesId id, float heightM)
    {
        float frac = Rules[(int)id].canopyWidthOverHeight;
        return Mathf.Max(2.5f, heightM * frac);
    }

    /// <summary>
    /// 斑块内相对半径 u∈[0,1]（0=中心）→ 期望中心距。
    /// densFalloff：1 心密，0 缘疏。
    /// </summary>
    public static float SpacingForDensity(TreeSpeciesId id, float heightM, float dens01)
    {
        float w = CanopyWidthM(id, heightM);
        float dens = Mathf.Clamp01(dens01);
        float k = Mathf.Lerp(EdgeCenterToWidth, DenseCenterToWidth, dens * dens);
        return w * k;
    }

    /// <summary>心密缘疏的密度权重（同时用于接受概率）。</summary>
    public static float DensityWeight(float normalizedRadius)
    {
        float t = Mathf.Clamp01(normalizedRadius);
        // 中心满密到 ~0.45R，其后快速变疏
        float core = SmoothStep(0.55f, 0.05f, t); // 心部高
        float rim = SmoothStep(1.02f, 0.45f, t);  // 外缘衰减
        return Mathf.Clamp01(0.35f * rim + 0.65f * core);
    }

    static float SmoothStep(float edge0, float edge1, float x)
    {
        float t = Mathf.Clamp01((x - edge0) / (edge1 - edge0));
        return t * t * (3f - 2f * t);
    }

    public static TreeSpeciesId PickSpecies(TreeBiomeMask habitat, bool inCluster, float u01)
    {
        float u = Mathf.Clamp01(u01);
        switch (habitat)
        {
            case TreeBiomeMask.Mountain:
                if (inCluster)
                {
                    if (u < 0.42f) return TreeSpeciesId.PineOil;
                    if (u < 0.78f) return TreeSpeciesId.Spruce;
                    if (u < 0.92f) return TreeSpeciesId.Birch;
                    return TreeSpeciesId.Oak;
                }
                if (u < 0.35f) return TreeSpeciesId.Birch;
                if (u < 0.70f) return TreeSpeciesId.Oak;
                if (u < 0.88f) return TreeSpeciesId.PineOil;
                return TreeSpeciesId.Spruce;

            case TreeBiomeMask.Plain:
                if (u < 0.28f) return TreeSpeciesId.Oak;
                if (u < 0.48f) return TreeSpeciesId.Poplar;
                if (u < 0.66f) return TreeSpeciesId.Maple;
                if (u < 0.82f) return TreeSpeciesId.Ginkgo;
                if (u < 0.93f) return TreeSpeciesId.Birch;
                return TreeSpeciesId.Willow;

            case TreeBiomeMask.Riparian:
                if (u < 0.78f) return TreeSpeciesId.Willow;
                if (u < 0.93f) return TreeSpeciesId.Poplar;
                return TreeSpeciesId.Birch;

            case TreeBiomeMask.Desert:
                if (u < 0.62f) return TreeSpeciesId.EuphratesPoplar;
                return TreeSpeciesId.Acacia;

            default:
                return TreeSpeciesId.Oak;
        }
    }
}
