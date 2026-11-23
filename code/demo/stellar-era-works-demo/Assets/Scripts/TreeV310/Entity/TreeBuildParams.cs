using UnityEngine;

/// <summary>单次建树可调参数；叶色 a≤0 表示使用品种季节默认色。</summary>
public struct TreeBuildParams
{
    /// <summary>相对品种基准高度倍率；与 absoluteHeightM 二选一优先绝对高度。</summary>
    public float heightScale;
    /// <summary>绝对树高（米）；≤0 则用基准 × heightScale。</summary>
    public float absoluteHeightM;
    /// <summary>树干半径倍率。</summary>
    public float trunkRadiusScale;
    /// <summary>树冠半径倍率。</summary>
    public float canopyScale;
    /// <summary>覆盖叶色；a≤0 用季节默认。</summary>
    public Color leafColor;
    /// <summary>叶片量 0=秃 1=满；常绿种冬季会被抬到下限。</summary>
    public float foliageAmount;
    /// <summary>季节。</summary>
    public TreeSeason season;
    /// <summary>同种个体微扰种子。</summary>
    public int seed;
    /// <summary>true = 输出单位高度（1m）网格，供星球实例按 heightM 缩放。</summary>
    public bool unitNormalized;

    /// <summary>春夏满叶默认参数。</summary>
    public static TreeBuildParams DefaultSpringSummer(int seed = 0)
    {
        return new TreeBuildParams
        {
            heightScale = 1f,
            absoluteHeightM = 0f,
            trunkRadiusScale = 1f,
            canopyScale = 1f,
            leafColor = new Color(0f, 0f, 0f, 0f),
            foliageAmount = 1f,
            season = TreeSeason.SpringSummer,
            seed = seed,
            unitNormalized = false,
        };
    }
}
