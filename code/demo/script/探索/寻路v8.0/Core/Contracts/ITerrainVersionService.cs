namespace PathfindingV8.Core
{
    public interface ITerrainVersionService
    {
        void Bump(int nodeId);
        int GetVersion(int nodeId);
    }
}
