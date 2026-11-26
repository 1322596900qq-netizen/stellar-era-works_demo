namespace PathfindingV8.Core
{
    public interface ITraversalCostProvider
    {
        int ProfileId { get; }
        float StepCost(INavigationSpace space, int nodeId);
        float HeuristicScale { get; }
    }
}
