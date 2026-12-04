namespace PathfindingV8.Core
{
    /// <summary>线程独立的 A* 暂存区，禁止跨线程共享。</summary>
    public sealed class PathfinderWorkspace
    {
        public readonly int Capacity;
        public readonly uint[] Gen;
        public readonly float[] G;
        public readonly int[] Parent;
        public readonly uint[] Closed;
        public readonly int[] HeapIds;
        public readonly float[] HeapF;
        public readonly int[] ScratchPath;
        public readonly int[] MacroCorridor;
        public readonly int[] NeighborIds;
        public readonly float[] NeighborMul;
        public readonly int[] OutPathBuf;
        public uint SearchGen;

        public PathfinderWorkspace(int capacity)
        {
            Capacity = capacity;
            Gen = new uint[capacity];
            G = new float[capacity];
            Parent = new int[capacity];
            Closed = new uint[capacity];
            HeapIds = new int[capacity + 8];
            HeapF = new float[capacity + 8];
            ScratchPath = new int[capacity];
            MacroCorridor = new int[capacity];
            NeighborIds = new int[8];
            NeighborMul = new float[8];
            OutPathBuf = new int[capacity];
            SearchGen = 1;
        }

        public void NextGen()
        {
            SearchGen++;
            if (SearchGen == 0)
            {
                System.Array.Clear(Gen, 0, Gen.Length);
                System.Array.Clear(Closed, 0, Closed.Length);
                SearchGen = 1;
            }
        }
    }

    public sealed class PathfinderWorkspacePool
    {
        readonly System.Collections.Generic.Stack<PathfinderWorkspace> _pool =
            new System.Collections.Generic.Stack<PathfinderWorkspace>();
        readonly int _capacity;
        readonly object _lock = new object();

        public PathfinderWorkspacePool(int capacity, int prewarm = 2)
        {
            _capacity = capacity;
            for (int i = 0; i < prewarm; i++)
                _pool.Push(new PathfinderWorkspace(capacity));
        }

        public PathfinderWorkspace Rent()
        {
            lock (_lock)
            {
                if (_pool.Count > 0) return _pool.Pop();
            }
            return new PathfinderWorkspace(_capacity);
        }

        public void Return(PathfinderWorkspace ws)
        {
            if (ws == null) return;
            lock (_lock) _pool.Push(ws);
        }
    }
}
