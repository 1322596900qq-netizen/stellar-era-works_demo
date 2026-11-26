namespace PathfindingV8.Core
{
    public sealed class TerrainVersionService : ITerrainVersionService
    {
        readonly INavigationSpace _space;
        public TerrainVersionService(INavigationSpace space) => _space = space;
        public void Bump(int nodeId) => _space.BumpVersion(nodeId);
        public int GetVersion(int nodeId) => _space.GetVersion(nodeId);
    }
}
