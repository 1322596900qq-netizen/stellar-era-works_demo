using System;

namespace PathfindingV8.Core
{
    public sealed class MedievalPedestrianCostProvider : ITraversalCostProvider
    {
        public int ProfileId => NavProfiles.MedievalPedestrian;
        public float HeuristicScale => 0.24f;

        public float StepCost(INavigationSpace space, int nodeId)
        {
            var t = space.GetTerrain(nodeId);
            switch (t)
            {
                case TerrainType.Road:
                    return 0.24f + Math.Min(0.60f, space.GetTraffic(nodeId) * 0.08f);
                case TerrainType.Yellow:
                    return 1.9f;
                case TerrainType.Red:
                    return float.PositiveInfinity;
                default:
                    return 1.0f;
            }
        }
    }
}
