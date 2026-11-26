using UnityEngine;

namespace ExcavationV82.UnityView
{
    public sealed class ExcavationV82Bootstrap : MonoBehaviour
    {
        void Start()
        {
            // Capture drives Build explicitly; Play Mode defaults to Mix Cut @1x for manual preview.
            if (GetComponent<ExcavationV82Director>() == null)
            {
                var d = gameObject.AddComponent<ExcavationV82Director>();
                d.Build(Core.DigMode.Cut, Core.FleetMode.Mix, 1f);
            }
        }
    }
}
