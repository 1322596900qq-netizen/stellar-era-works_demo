using UnityEngine;

/// <summary>品种只读档案：高度、冠形拓扑、常绿、四季叶色、生境。</summary>
public sealed class TreeSpeciesProfile
{
    public TreeSpeciesId Id;
    public string DisplayNameZh;
    public string LatinName;
    public float BaseHeightM;
    public float MinHeightM;
    public float MaxHeightM;
    public float TrunkRadiusNorm;
    public bool Evergreen;
    public TreeBiomeMask Biomes;
    public Color SpringSummerLeaf;
    public Color AutumnLeaf;
    public Color TrunkColor;
    /// <summary>冠形拓扑标签：pineLayers / spruce / birch / oak / maple / poplar / willow / twisted / flatTop / ginkgo。</summary>
    public string CanopyTopology;
}
