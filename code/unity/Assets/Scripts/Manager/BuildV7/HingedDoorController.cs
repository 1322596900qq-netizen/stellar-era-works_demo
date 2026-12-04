// BuildV7 · 可开关铰链木门（以左侧门框内沿为轴，向外平顺开启 105°）
using UnityEngine;

namespace BuildV7
{
    public class HingedDoorController : MonoBehaviour
    {
        public float openAngle = -105f;   // 负号 = 向外（+Z）开启，避免穿前墙
        public float smoothSpeed = 6f;
        public bool IsOpen { get; private set; }
        public float CurrentAngle { get; private set; }

        Quaternion _closedRot;
        float _targetAngle;

        void Awake()
        {
            _closedRot = transform.localRotation;
        }

        void EnsureInit()
        {
            // 四元数默认值 (0,0,0,0) 非法；编辑模式（未走 Awake/Start）时需补初始化
            if (Mathf.Abs(_closedRot.x) + Mathf.Abs(_closedRot.y) + Mathf.Abs(_closedRot.z) +
                Mathf.Abs(_closedRot.w) < 0.001f)
                _closedRot = transform.localRotation;
        }

        public void SetOpen(bool open)
        {
            EnsureInit();
            IsOpen = open;
            _targetAngle = open ? openAngle : 0f;
        }

        /// <summary>确定性推进（录制用），dt 由外部给定。</summary>
        public void Tick(float dt)
        {
            EnsureInit();
            CurrentAngle = Mathf.Lerp(CurrentAngle, _targetAngle, Mathf.Clamp01(dt * smoothSpeed));
            if (Mathf.Abs(CurrentAngle - _targetAngle) < 0.03f) CurrentAngle = _targetAngle;
            transform.localRotation = _closedRot * Quaternion.Euler(0f, CurrentAngle, 0f);
        }

        void Update()
        {
            Tick(Time.deltaTime);
        }
    }
}
