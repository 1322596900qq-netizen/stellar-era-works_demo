// BuildV7 · 场景引导（挂到空场景的一个空物体即可运行完整 Demo）
using UnityEngine;

namespace BuildV7
{
    public class BuildV7Bootstrap : MonoBehaviour
    {
        public bool autoPlay = true;

        void Awake()
        {
            var dir = gameObject.AddComponent<BuildV7DemoDirector>();
            dir.autoPlay = autoPlay;
            dir.BuildAll();
        }
    }
}
