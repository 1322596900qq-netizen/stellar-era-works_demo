using System;

namespace PathfindingV8.Core
{
    public readonly struct PathCacheKey : IEquatable<PathCacheKey>
    {
        public readonly int ProfileId;
        public readonly int StartNode;
        public readonly int GoalNode;

        public PathCacheKey(int profileId, int startNode, int goalNode)
        {
            ProfileId = profileId;
            StartNode = startNode;
            GoalNode = goalNode;
        }

        public bool Equals(PathCacheKey other) =>
            ProfileId == other.ProfileId && StartNode == other.StartNode && GoalNode == other.GoalNode;

        public override bool Equals(object obj) => obj is PathCacheKey k && Equals(k);

        public override int GetHashCode()
        {
            unchecked
            {
                return (ProfileId * 397) ^ (StartNode * 31) ^ GoalNode;
            }
        }

        public override string ToString() => ProfileId + ":" + StartNode + "_" + GoalNode;
    }
}
