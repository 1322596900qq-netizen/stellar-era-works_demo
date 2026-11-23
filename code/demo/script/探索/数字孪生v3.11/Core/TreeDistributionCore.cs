using UnityEngine;

/// <summary>
/// v3.11：树分布纯规则（高度抖动、生境选种、聚集/间距）。
/// PlanetManager 只负责球面候选与海岸/草地过滤，种与高度一律走这里。
/// </summary>
public static class TreeDistributionCore
{
    public const float HeightJitterMin = 0.65f;
    public const float HeightJitterMax = 1.25f;

    public struct SpacingRules
    {
        public float clusterAffinity; // 0=孤生 … 1=强簇
        public float spacingM;        // 同种期望间距（米）
    }

    static readonly SpacingRules[] Rules =
    {
        /* PineOil          */ R(0.92f, 12f),
        /* Spruce           */ R(0.90f, 13f),
        /* Birch            */ R(0.62f, 17f),
        /* Oak              */ R(0.48f, 22f),
        /* Maple            */ R(0.28f, 36f),
        /* Poplar           */ R(0.32f, 28f),
        /* Willow           */ R(0.55f, 20f),
        /* EuphratesPoplar  */ R(0.08f, 80f),
        /* Acacia           */ R(0.18f, 65f),
        /* Ginkgo           */ R(0.22f, 40f),
    };

    static SpacingRules R(float affinity, float spacing) =>
        new SpacingRules { clusterAffinity = affinity, spacingM = spacing };

    public static SpacingRules GetSpacing(TreeSpeciesId id) => Rules[(int)id];

    /// <summary>基准高 × U(0.65,1.25)，再夹到品种 Min~Max。</summary>
    public static float SampleHeight(TreeSpeciesProfile profile, float u01)
    {
        float u = Mathf.Clamp01(u01);
        float jitter = Mathf.Lerp(HeightJitterMin, HeightJitterMax, u);
        float h = profile.BaseHeightM * jitter;
        return Mathf.Clamp(h, profile.MinHeightM, profile.MaxHeightM);
    }

    public static float SampleHeight(TreeSpeciesId id, float u01) =>
        SampleHeight(TreeSpeciesCatalog.Get(id), u01);

    /// <summary>
    /// 按生境挑品种。inCluster=true 时偏向高聚集亲和度树种。
    /// </summary>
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

    /// <summary>
    /// 局部分类：河畔窗优先 → 荒漠 → 山丘林（成林噪声高）→ 平原。
    /// forestNoise / aridVal 已归一到调用方噪声场。
    /// </summary>
    public static TreeBiomeMask ClassifyHabitat(
        float elevM,
        float shoreDistM,
        float aridVal,
        float aridCut,
        float forestNoise,
        float coastClearM,
        bool grassGround)
    {
        // 河畔：离水不太远也不贴水
        if (shoreDistM >= 18f && shoreDistM <= 95f && elevM >= -0.5f)
            return TreeBiomeMask.Riparian;

        bool desert = aridVal > aridCut + 0.01f;
        if (desert)
            return TreeBiomeMask.Desert;

        if (!grassGround)
            return TreeBiomeMask.None;

        if (shoreDistM < coastClearM)
            return TreeBiomeMask.None;

        if (forestNoise >= 0.44f && elevM <= 18f)
            return TreeBiomeMask.Mountain;

        if (elevM <= 14f)
            return TreeBiomeMask.Plain;

        return TreeBiomeMask.None;
    }
}
