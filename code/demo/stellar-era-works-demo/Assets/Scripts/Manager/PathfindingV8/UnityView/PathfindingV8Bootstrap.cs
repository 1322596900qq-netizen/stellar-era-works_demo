using UnityEngine;

namespace PathfindingV8.UnityView
{
    public sealed class PathfindingV8Bootstrap : MonoBehaviour
    {
        void Start()
        {
            if (FindObjectOfType<PathfindingV8Director>() == null)
            {
                var go = new GameObject("PathfindingV8_Director");
                go.AddComponent<PathfindingV8Director>();
            }
        }
    }
}
