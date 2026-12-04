using System.Collections.Generic;

namespace PathfindingV8.Core
{
    public sealed class VersionedLruPathCache : IPathCache
    {
        readonly int _capacity;
        readonly LinkedList<PathCacheKey> _order = new LinkedList<PathCacheKey>();
        readonly Dictionary<PathCacheKey, (CachedPath entry, LinkedListNode<PathCacheKey> node)> _map =
            new Dictionary<PathCacheKey, (CachedPath, LinkedListNode<PathCacheKey>)>();

        public int Capacity => _capacity;
        public int Count => _map.Count;
        public int StaleInvalidations { get; private set; }

        public VersionedLruPathCache(int capacity = 512) => _capacity = capacity;

        public CachedPath TryGet(PathCacheKey key, INavigationSpace space)
        {
            if (!_map.TryGetValue(key, out var pair)) return null;
            if (!IsValid(pair.entry, space))
            {
                _order.Remove(pair.node);
                _map.Remove(key);
                StaleInvalidations++;
                return null;
            }
            _order.Remove(pair.node);
            var fresh = _order.AddLast(key);
            _map[key] = (pair.entry, fresh);
            return pair.entry;
        }

        public void Put(PathCacheKey key, int[] path, INavigationSpace space)
        {
            var versions = new uint[path.Length];
            for (int i = 0; i < path.Length; i++)
                versions[i] = (uint)space.GetVersion(path[i]);
            var entry = new CachedPath { Path = (int[])path.Clone(), Versions = versions };

            if (_map.TryGetValue(key, out var old))
            {
                _order.Remove(old.node);
                _map.Remove(key);
            }
            var node = _order.AddLast(key);
            _map[key] = (entry, node);
            while (_map.Count > _capacity)
            {
                var first = _order.First;
                _order.RemoveFirst();
                _map.Remove(first.Value);
            }
        }

        public void Clear()
        {
            _map.Clear();
            _order.Clear();
        }

        static bool IsValid(CachedPath entry, INavigationSpace space)
        {
            for (int i = 0; i < entry.Path.Length; i++)
                if ((uint)space.GetVersion(entry.Path[i]) != entry.Versions[i]) return false;
            return true;
        }
    }
}
