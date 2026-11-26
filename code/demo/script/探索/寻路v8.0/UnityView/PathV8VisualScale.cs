namespace PathfindingV8.UnityView
{
    /// <summary>表现层尺度：逻辑 Chunk 不变，视觉 1 Chunk = 18m；4m 立方体格。</summary>
    public static class PathV8VisualScale
    {
        public const float ChunkMeters = 18f;
        public const float CellMeters = 4f;
        public const float UpperSpaceM = 40f;
        public const float LowerSpaceM = 40f;
        public const float WalkSpeedMps = 2.0f;
        public const float WalkSpeedMin = 1.2f;
        public const float WalkSpeedMax = 2.5f;

        public static float ChunkToWorld(int cx) => (cx + 0.5f) * ChunkMeters;
        public static float ChunkToWorldCenter(float cx) => cx * ChunkMeters;
    }
}
