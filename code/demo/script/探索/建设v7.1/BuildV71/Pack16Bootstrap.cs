// BuildV7.1 · 平原 Pack16 场景引导
using UnityEngine;

namespace BuildV71
{
    public class Pack16Bootstrap : MonoBehaviour
    {
        public bool autoPlay = true;

        void Awake()
        {
            var dir = gameObject.AddComponent<Pack16DemoDirector>();
            dir.autoPlay = autoPlay;
            dir.BuildAll();
        }
    }
}
