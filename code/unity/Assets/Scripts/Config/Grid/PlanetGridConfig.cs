using UnityEngine;

/// <summary>
/// 星球网格配置（可序列化，跨星球复用）：只存"比例"与"目标格宽"，不写死任何米数。
/// 审核定稿版：支持自适应分带、极心等面积 6/8 三角、垂直 1m 挖层与 4m 立体块规格。
/// </summary>
[System.Serializable]
public class PlanetGridConfig
{
    [Header("星球尺度（米）")]
    [Tooltip("星球基准半径：默认 3000 = 直径 6km")]
    public float planetRadius = 3000f;

    [Tooltip("目标地表最小格子边长（米）：赤道格宽按它反算列数")]
    public float targetCellSize = 4f;

    [Header("分块（Chunk）与纬度分带")]
    [Tooltip("单个瓦块的格子数：16 表示 16×16 格")]
    public int chunkSize = 16;

    [Tooltip("单半球纬度分层数（含极区）：南北对称，总带数 = 该值 × 2；自适应模式下推荐 7 层")]
    [Range(1, 8)] public int hemisphereBandCount = 7;

    [Tooltip("启用自适应非均匀纬度分带：低纬宽、高纬窄，抑制 60°~84° 高纬度形变")]
    public bool useAdaptiveLatitudeBands = true;

    [Tooltip("极区起始纬度（度）：该纬度以上切换为「最内圈等面积三角 + 外圈逐环 4m 方格」")]
    [Range(75f, 88f)] public float polarCapStartLat = 84f;

    [Tooltip("极点最内圈等面积扇形三角数量（推荐 8 或 6），每块面积精确等于 targetCellSize²")]
    [Range(4, 12)] public int polarSectorCount = 8;

    [Header("可建造空间（按星球半径比例，不写死米）")]
    [Tooltip("上空间：从地表向上占半径的比例，0.10 = +10% R（堆积/建造上限）")]
    [Range(0.001f, 0.5f)] public float upperSpaceRatio = 0.10f;

    [Tooltip("下空间：从地表向下占半径的比例，0.10 = -10% R（挖掘/基岩底限）")]
    [Range(0.001f, 0.5f)] public float lowerSpaceRatio = 0.10f;

    [Tooltip("壳层绝对厚度上限（米）：>0 时对超大星球封顶；0 = 不限制")]
    public float maxShellThickness = 0f;

    [Header("垂直分层规范（米）")]
    [Tooltip("底层挖掘/堆填单层步高（推荐 1m，便于修 14°/26.5° 缓坡）")]
    public float digLayerHeight = 1f;

    [Tooltip("上下空间立体建造块高度（推荐 4m = 4 层挖土）")]
    public float voxelCubeHeight = 4f;

    [Header("派生值（Rebuild 后只读）")]
    public int equatorLongitudeCount;
    public float equatorCellWidth;

    public float UpperThickness
    {
        get
        {
            float t = planetRadius * Mathf.Max(0.0001f, upperSpaceRatio);
            return maxShellThickness > 0.01f ? Mathf.Min(t, maxShellThickness) : t;
        }
    }

    public float LowerThickness
    {
        get
        {
            float t = planetRadius * Mathf.Max(0.0001f, lowerSpaceRatio);
            return maxShellThickness > 0.01f ? Mathf.Min(t, maxShellThickness) : t;
        }
    }

    public float UpperRadius { get { return planetRadius + UpperThickness; } }
    public float LowerRadius { get { return planetRadius - LowerThickness; } }
    public float ChunkEdgeMeters { get { return equatorCellWidth * Mathf.Max(1, chunkSize); } }

    /// <summary>
    /// 最内圈 N 个等面积极心三角的外圆半径（米）：
    /// 由 (π * r0^2) / N = targetCellSize^2 反算，4m 格 + 8 三角时 r0 ≈ 6.38m。
    /// </summary>
    public float PolarCoreRadiusMeters
    {
        get { return Mathf.Sqrt(Mathf.Max(4, polarSectorCount) * targetCellSize * targetCellSize / Mathf.PI); }
    }

    public void Rebuild()
    {
        planetRadius = Mathf.Max(1f, planetRadius);
        targetCellSize = Mathf.Clamp(targetCellSize, 0.1f, planetRadius * 0.25f);
        chunkSize = Mathf.Clamp(chunkSize, 4, 64);
        hemisphereBandCount = Mathf.Clamp(hemisphereBandCount, 1, 8);
        polarCapStartLat = Mathf.Clamp(polarCapStartLat, 75f, 88f);
        polarSectorCount = Mathf.Clamp(polarSectorCount, 4, 12);
        digLayerHeight = Mathf.Max(0.25f, digLayerHeight);
        voxelCubeHeight = Mathf.Max(digLayerHeight, voxelCubeHeight);

        int alignUnit = Mathf.Max(4, chunkSize) * 4;
        float raw = Mathf.PI * 2f * planetRadius / targetCellSize;
        int aligned = Mathf.RoundToInt(raw / alignUnit) * alignUnit;
        equatorLongitudeCount = Mathf.Max(alignUnit, aligned);
        equatorCellWidth = Mathf.PI * 2f * planetRadius / equatorLongitudeCount;
    }

    public PlanetGridConfig CloneForRadius(float radius)
    {
        var c = new PlanetGridConfig
        {
            planetRadius = radius,
            targetCellSize = targetCellSize,
            chunkSize = chunkSize,
            hemisphereBandCount = hemisphereBandCount,
            useAdaptiveLatitudeBands = useAdaptiveLatitudeBands,
            polarCapStartLat = polarCapStartLat,
            polarSectorCount = polarSectorCount,
            upperSpaceRatio = upperSpaceRatio,
            lowerSpaceRatio = lowerSpaceRatio,
            maxShellThickness = maxShellThickness,
            digLayerHeight = digLayerHeight,
            voxelCubeHeight = voxelCubeHeight,
        };
        c.Rebuild();
        return c;
    }
}
