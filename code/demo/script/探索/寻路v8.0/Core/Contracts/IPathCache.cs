namespace PathfindingV8.Core
{
    public sealed class CachedPath
    {
        public int[] Path;
        public uint[] Versions;
    }

    public interface IPathCache
    {
        int Capacity { get; }
        int Count { get; }
        int StaleInvalidations { get; }

        CachedPath TryGet(PathCacheKey key, INavigationSpace space);
        void Put(PathCacheKey key, int[] path, INavigationSpace space);
        void Clear();
    }
}
