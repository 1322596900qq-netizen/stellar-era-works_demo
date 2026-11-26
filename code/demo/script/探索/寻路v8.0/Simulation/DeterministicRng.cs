namespace PathfindingV8.Simulation
{
    /// <summary>固定种子可复现 RNG（xorshift32）。</summary>
    public sealed class DeterministicRng
    {
        uint _state;
        public int Seed { get; }

        public DeterministicRng(int seed)
        {
            Seed = seed;
            _state = seed == 0 ? 0xA341316Cu : (uint)seed;
        }

        public uint NextU32()
        {
            uint x = _state;
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            _state = x;
            return x;
        }

        public float NextFloat() => (NextU32() & 0xFFFFFF) / 16777216f;

        public float Range(float a, float b) => a + NextFloat() * (b - a);

        public int RangeInt(int a, int bExclusive)
        {
            if (bExclusive <= a) return a;
            return a + (int)(NextU32() % (uint)(bExclusive - a));
        }
    }
}
