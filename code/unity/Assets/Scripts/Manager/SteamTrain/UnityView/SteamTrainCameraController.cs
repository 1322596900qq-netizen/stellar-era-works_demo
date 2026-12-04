using UnityEngine;
using SteamTrain.Core;

namespace SteamTrain.UnityView
{
    /// <summary>
    /// 严格遵循星球 Demo 全局相机键位约定：
    /// 右键拖拽 = 平移地面 1:1 | 中键拖拽 = 旋转视角 (0.22 deg/px) | 滚轮 = 缩放 | 左键 = 铺轨/交互。
    /// </summary>
    public sealed class SteamTrainCameraController : MonoBehaviour
    {
        public Vector3 Target = new Vector3(0f, 2.4f, 8f);
        public float YawDeg = 0f;
        public float PitchDeg = 49f;
        public float Distance = 225f;
        public bool IsTopDown { get; private set; }

        public Rect UiBlockRectRight;
        public Rect UiBlockRectTop;
        public Rect UiBlockRectBottom;

        Vector3 _desiredTarget;
        float _desiredDist;
        float _desiredPitch;

        bool _panning;
        bool _rotating;
        Vector3 _lastMouse;
        SteamTrainManager _trainMgr;

        public void Bind(SteamTrainManager trainMgr)
        {
            _trainMgr = trainMgr;
            _desiredTarget = Target;
            _desiredDist = Distance;
            _desiredPitch = PitchDeg;
            ApplyTransform(1f);
        }

        public bool IsPointerOverUi()
        {
            Vector2 gui = new Vector2(Input.mousePosition.x, Screen.height - Input.mousePosition.y);
            if (UiBlockRectRight.width > 0f && UiBlockRectRight.Contains(gui)) return true;
            if (UiBlockRectTop.width > 0f && UiBlockRectTop.Contains(gui)) return true;
            if (UiBlockRectBottom.width > 0f && UiBlockRectBottom.Contains(gui)) return true;
            return false;
        }

        public void FocusOn(float x, float z, float dist = 105f)
        {
            if (_trainMgr != null) _trainMgr.FollowTrainId = null;
            _desiredTarget = new Vector3(x, SteamTrainConfig.StationPadHeight, z);
            _desiredDist = dist;
        }

        public bool ToggleTopDown()
        {
            IsTopDown = !IsTopDown;
            _desiredPitch = IsTopDown ? 82f : 48f;
            return IsTopDown;
        }

        void LateUpdate()
        {
            bool overUi = IsPointerOverUi();

            // 右键 (MouseButton 1) = 平移世界
            if (!overUi && Input.GetMouseButtonDown(1))
            {
                _panning = true;
                _lastMouse = Input.mousePosition;
                if (_trainMgr != null) _trainMgr.FollowTrainId = null;
            }
            if (Input.GetMouseButtonUp(1)) _panning = false;

            // 中键 (MouseButton 2) = 旋转相机
            if (!overUi && Input.GetMouseButtonDown(2))
            {
                _rotating = true;
                _lastMouse = Input.mousePosition;
            }
            if (Input.GetMouseButtonUp(2)) _rotating = false;

            if (_panning && Input.GetMouseButton(1))
            {
                Vector3 d = Input.mousePosition - _lastMouse;
                _lastMouse = Input.mousePosition;
                float scale = Distance * 0.00145f;
                float rad = YawDeg * Mathf.Deg2Rad;
                float s = Mathf.Sin(rad), c = Mathf.Cos(rad);
                // 屏幕右与屏幕前映射到 XZ 平面
                _desiredTarget.x -= (d.x * c + d.y * s) * scale;
                _desiredTarget.z -= (-d.x * s + d.y * c) * scale;
                _desiredTarget.x = Mathf.Clamp(_desiredTarget.x, -215f, 215f);
                _desiredTarget.z = Mathf.Clamp(_desiredTarget.z, -215f, 215f);
            }

            if (_rotating && Input.GetMouseButton(2))
            {
                Vector3 d = Input.mousePosition - _lastMouse;
                _lastMouse = Input.mousePosition;
                YawDeg += d.x * 0.22f;
                _desiredPitch = Mathf.Clamp(_desiredPitch - d.y * 0.22f, 18f, 84f);
            }

            if (!overUi)
            {
                float scroll = Input.mouseScrollDelta.y;
                if (Mathf.Abs(scroll) > 0.01f)
                {
                    float factor = scroll < 0f ? 1.1f : 0.91f;
                    _desiredDist = Mathf.Clamp(_desiredDist * factor, 38f, 390f);
                }
            }

            if (_trainMgr != null && !string.IsNullOrEmpty(_trainMgr.FollowTrainId))
            {
                var tr = _trainMgr.Trains.Find(t => t.Id == _trainMgr.FollowTrainId);
                if (tr != null)
                {
                    _desiredTarget = Vector3.Lerp(_desiredTarget, tr.CurrentPos, Mathf.Min(1f, Time.unscaledDeltaTime * 6f));
                    _desiredDist = Mathf.Min(_desiredDist, 72f);
                }
            }

            ApplyTransform(Mathf.Min(1f, Time.unscaledDeltaTime * 10f));
        }

        void ApplyTransform(float lerp)
        {
            Target = Vector3.Lerp(Target, _desiredTarget, lerp);
            Distance = Mathf.Lerp(Distance, _desiredDist, lerp);
            PitchDeg = Mathf.Lerp(PitchDeg, _desiredPitch, lerp);

            float pRad = PitchDeg * Mathf.Deg2Rad;
            float yRad = YawDeg * Mathf.Deg2Rad;
            float horiz = Mathf.Cos(pRad) * Distance;
            float vert  = Mathf.Sin(pRad) * Distance;

            transform.position = new Vector3(
                Target.x + Mathf.Sin(yRad) * horiz,
                Target.y + vert,
                Target.z + Mathf.Cos(yRad) * horiz
            );
            transform.LookAt(Target);
        }
    }
}
