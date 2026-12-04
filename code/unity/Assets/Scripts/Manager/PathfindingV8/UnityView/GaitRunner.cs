using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// 离屏步态演示：单个小人沿 +Z 匀速直走，步态相位由真实位移推进，
    /// 相机固定正侧面，用来录一段可以逐帧检查「左右腿是否各越过一个步幅」的视频。
    /// 只在验收截图时由导演创建，正常游玩不会出现。
    /// </summary>
    public sealed class GaitRunner : MonoBehaviour
    {
        public float speed = 0.95f;
        public float phase;
        public float stride = 0.6f;

        /// <summary>正侧方跟拍相机（可选）：保持小人在画面中心。</summary>
        public Transform sideCam;
        public float camSideX = 7.2f;
        public float camHeight = 1.15f;
        public float camTargetHeight = 1.0f;
        /// <summary>模型包围盒中心相对脚底的水平偏移（用于把小人摆正到画面中央）。</summary>
        public Vector3 camTargetOffset;

        VillagerGaitRig _rig;
        VillagerGaitParams _p;

        public void Init(VillagerGaitRig rig, VillagerGaitParams p, float strideMeters, float startPhase)
        {
            _rig = rig;
            _p = p;
            stride = Mathf.Max(0.20f, strideMeters);
            phase = startPhase;
            if (_rig != null && _rig.Bound)
                _rig.Apply(_p, transform.right, Vector3.up, phase, 1f);
        }

        void Update()
        {
            if (_rig == null || !_rig.Bound) return;
            float d = speed * Time.deltaTime;
            transform.position += Vector3.forward * d;
            phase = Mathf.Repeat(phase + d / stride, 1f);
            _rig.Apply(_p, transform.right, Vector3.up, phase, 1f);

            if (sideCam != null)
            {
                Vector3 focus = transform.position + camTargetOffset + Vector3.up * camTargetHeight;
                sideCam.position = new Vector3(focus.x + camSideX, focus.y + (camHeight - camTargetHeight), focus.z);
                sideCam.LookAt(focus);
            }
        }
    }
}
