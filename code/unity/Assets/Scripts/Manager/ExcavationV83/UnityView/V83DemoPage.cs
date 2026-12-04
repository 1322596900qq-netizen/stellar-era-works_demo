using ExcavationV83.Simulation;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ExcavationV83.UnityView
{
    /// <summary>
    /// 「水流以及刚体岩石山挖掘」交互 Demo 页：
    /// 运行时装配 V83Director（SDF 山体 + 浅水 + 车队），提供投放水球 / 开工挖穿 / 倍速 / 模式车队切换 / 相机操控，Esc 回主菜单。
    /// </summary>
    public sealed class V83DemoPage : MonoBehaviour
    {
        public V83Director Director { get; private set; }

        V83DigMode _mode = V83DigMode.HardRock;
        V83FleetMode _fleet = V83FleetMode.Mix;

        bool _paused;
        bool _digging;
        bool _autoSlowed;

        // 自由相机（预设有过渡，用户一动鼠标就切到手动轨道控制）
        bool _userCam;
        Vector3 _focus;
        float _yaw, _pitch, _dist = 120f;

        bool _dragValid;
        Vector2 _lastMouse;

        float _fpsAcc;
        int _fpsFrames;
        float _fps;
        GUIStyle _title, _text, _hint, _btn;
        bool _stylesReady;

        const float PanelW = 320f;

        void Start()
        {
            Director = gameObject.AddComponent<V83Director>();
            Director.Boot(_mode, _fleet);
            Director.SetOverlay(false);
            Director.Sim.Speed = 1f;
            Director.Sim.ExcEnabled = false;
            Director.SetCameraPreset(0, true);
        }

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                SceneManager.LoadScene("MainMenu");
                return;
            }
            if (Director == null || Director.Sim == null) return;

            var sim = Director.Sim;
            if (Input.GetKeyDown(KeyCode.Space)) _paused = !_paused;

            HandleCamera(Time.deltaTime);

            _fpsAcc += Time.unscaledDeltaTime;
            _fpsFrames++;
            if (_fpsAcc >= 0.5f)
            {
                _fps = _fpsFrames / _fpsAcc;
                _fpsAcc = 0f;
                _fpsFrames = 0;
            }

            if (_paused) return;
            float dt = Mathf.Min(Time.deltaTime, 0.05f);
            Director.Simulate(dt);

            // 挖通后自动降回 1x，方便观察洞底泄流与水面回落
            if (_digging && !_autoSlowed && sim.Finished)
            {
                _autoSlowed = true;
                sim.Speed = 1f;
            }
        }

        // =========================================================
        // 相机：右键旋转 / 中键平移 / 滚轮缩放；预设按钮带过渡
        // =========================================================
        void InitOrbitFromCamera()
        {
            Vector3 target = Director.CameraTarget;
            Vector3 d = Director.Cam.transform.position - target;
            _focus = target;
            _dist = Mathf.Max(6f, d.magnitude);
            _yaw = Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg;
            _pitch = Mathf.Asin(Mathf.Clamp(d.y / _dist, -1f, 1f)) * Mathf.Rad2Deg;
        }

        void ApplyUserCamera()
        {
            float yaw = _yaw * Mathf.Deg2Rad;
            float pitch = _pitch * Mathf.Deg2Rad;
            Vector3 dir = new Vector3(
                Mathf.Sin(yaw) * Mathf.Cos(pitch),
                Mathf.Sin(pitch),
                Mathf.Cos(yaw) * Mathf.Cos(pitch));
            Director.SetCameraDirect(_focus + dir * _dist, _focus);
        }

        bool OverPanel()
        {
            Vector2 mp = Input.mousePosition;
            return mp.x < PanelW + 20f && mp.y > Screen.height - 620f;
        }

        void HandleCamera(float dt)
        {
            if (!_userCam)
            {
                Director.TickCamera(dt);
                bool wantsControl = !OverPanel()
                    && (Input.GetMouseButton(1) || Input.GetMouseButton(2) || Mathf.Abs(Input.mouseScrollDelta.y) > 0.01f);
                if (!Director.CameraBlending && wantsControl)
                {
                    InitOrbitFromCamera();
                    _userCam = true;
                }
                return;
            }

            if (Input.GetMouseButtonDown(1) || Input.GetMouseButtonDown(2))
            {
                _lastMouse = Input.mousePosition;
                _dragValid = true;
            }
            if (!Input.GetMouseButton(1) && !Input.GetMouseButton(2)) _dragValid = false;

            bool changed = false;
            Vector2 mp = Input.mousePosition;
            if (_dragValid)
            {
                Vector2 d = mp - _lastMouse;
                _lastMouse = mp;
                if (d.sqrMagnitude > 1e-6f)
                {
                    if (Input.GetMouseButton(1))
                    {
                        _yaw += d.x * 0.28f;
                        _pitch = Mathf.Clamp(_pitch - d.y * 0.22f, 6f, 86f);
                        changed = true;
                    }
                    else
                    {
                        Transform t = Director.Cam.transform;
                        Vector3 right = t.right; right.y = 0f; right.Normalize();
                        Vector3 fwd = t.forward; fwd.y = 0f; fwd.Normalize();
                        float worldPerPixel = 2f * _dist
                            * Mathf.Tan(Director.Cam.fieldOfView * 0.5f * Mathf.Deg2Rad) / Mathf.Max(1f, Screen.height);
                        _focus -= (right * d.x + fwd * d.y) * worldPerPixel;
                        changed = true;
                    }
                }
            }

            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f)
            {
                _dist = Mathf.Clamp(_dist * Mathf.Pow(0.86f, scroll), 6f, 420f);
                changed = true;
            }
            if (changed) ApplyUserCamera();
        }

        void UsePreset(int idx)
        {
            _userCam = false;
            Director.SetCameraPreset(idx, false);
        }

        // =========================================================
        // HUD
        // =========================================================
        void EnsureStyles()
        {
            if (_stylesReady) return;
            _title = new GUIStyle(GUI.skin.label)
            {
                fontSize = 17, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.95f, 0.97f, 1f) }
            };
            _text = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12,
                normal = { textColor = new Color(0.80f, 0.86f, 0.92f) }
            };
            _hint = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11, wordWrap = true,
                normal = { textColor = new Color(0.62f, 0.70f, 0.80f) }
            };
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 12 };
            _stylesReady = true;
        }

        static void Bar(Rect r, float p01)
        {
            Color old = GUI.color;
            GUI.color = new Color(0f, 0f, 0f, 0.55f);
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = new Color(0.28f, 0.72f, 0.92f, 0.95f);
            GUI.DrawTexture(new Rect(r.x + 1f, r.y + 1f, Mathf.Max(0f, (r.width - 2f) * Mathf.Clamp01(p01)), r.height - 2f),
                Texture2D.whiteTexture);
            GUI.color = old;
        }

        void OnGUI()
        {
            if (Director == null || Director.Sim == null) return;
            EnsureStyles();

            var sim = Director.Sim;
            float panelH = Mathf.Min(Screen.height - 20f, 620f);
            GUI.Box(new Rect(10f, 10f, PanelW, panelH), GUIContent.none);
            float x = 22f;
            float y = 18f;
            float bw = PanelW - 24f;

            GUI.Label(new Rect(x, y, bw, 24f),
                _mode == V83DigMode.HardRock ? "挖山放水 · 硬岩山" : "挖山放水 · 软土山", _title);
            y += 22f;
            GUI.Label(new Rect(x, y, bw, 16f), "v8.3 · SDF 连续山体 + 浅水 + 刚体车队", _hint);
            y += 20f;

            GUI.Label(new Rect(x, y, bw, 18f), string.Format("挖穿进度 {0:F1}%", sim.Progress01 * 100f), _text);
            y += 19f;
            Bar(new Rect(x, y, bw, 14f), sim.Progress01);
            y += 20f;

            string state = sim.Finished ? "已挖通 · 观察泄流"
                : (!sim.ExcEnabled ? "待开工" : (_paused ? "已暂停" : "挖掘中"));
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "{0} · {1} · {2} · {3:F0}x", _mode == V83DigMode.HardRock ? "硬岩" : "软土",
                _fleet == V83FleetMode.Pickup ? "皮卡" : _fleet == V83FleetMode.Mix ? "混合" : "巨型",
                state, sim.Speed), _text);
            y += 17f;

            int trips = 0;
            for (int i = 0; i < sim.Trucks.Count; i++) trips += sim.Trucks[i].trips;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "已挖 {0:F0} / {1:F0} m³ · 已堆 {2:F0} m³", sim.DugVolume, sim.TotalInitialDigVol, sim.DumpedVolume), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "车队 {0} 台 · 运次 {1} · 最大车体倾角 {2:F1}°", sim.Trucks.Count, trips, sim.MaxTruckPitchDeg), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "注入水量 {0:F0} m³ · 审计水量 {1:F0} m³", sim.Water.TotalInjectedVol, sim.WaterLandPlusOcean), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "单帧模拟 {0:F2} ms · FPS {1:F0}", sim.AvgSimMs, _fps), _text);
            y += 24f;

            // —— 流程 ——
            if (GUI.Button(new Rect(x, y, bw, 28f), sim.BallState == V83BallState.Hover ? "投放水球（注水）" : "水球投放中…", _btn))
            {
                if (sim.BallState == V83BallState.Hover) sim.DropBallNow();
            }
            y += 30f;
            if (GUI.Button(new Rect(x, y, bw * 0.5f - 3f, 28f), "开工挖掘", _btn))
            {
                sim.ExcEnabled = true;
                sim.Speed = 30f;
                _digging = true;
                _autoSlowed = false;
            }
            if (GUI.Button(new Rect(x + bw * 0.5f + 3f, y, bw * 0.5f - 3f, 28f), _paused ? "继续" : "暂停", _btn))
                _paused = !_paused;
            y += 30f;

            GUI.Label(new Rect(x, y, bw, 18f), "倍速", _text);
            y += 19f;
            float sw = bw / 3f;
            if (GUI.Button(new Rect(x, y, sw - 3f, 22f), "1x", _btn)) sim.Speed = 1f;
            if (GUI.Button(new Rect(x + sw, y, sw - 3f, 22f), "5x", _btn)) sim.Speed = 5f;
            if (GUI.Button(new Rect(x + sw * 2f + 3f, y, sw - 3f, 22f), "30x", _btn)) sim.Speed = 30f;
            y += 26f;

            // —— 模式 / 车队 ——
            if (GUI.Button(new Rect(x, y, bw * 0.5f - 3f, 24f), "地形 " + (_mode == V83DigMode.HardRock ? "硬岩" : "软土"), _btn))
                Reconfigure(_mode == V83DigMode.HardRock ? V83DigMode.SoftSoil : V83DigMode.HardRock, _fleet);
            if (GUI.Button(new Rect(x + bw * 0.5f + 3f, y, bw * 0.5f - 3f, 24f),
                "车队 " + (_fleet == V83FleetMode.Pickup ? "皮卡" : _fleet == V83FleetMode.Mix ? "混合" : "巨型"), _btn))
            {
                V83FleetMode next = _fleet == V83FleetMode.Pickup ? V83FleetMode.Mix
                    : _fleet == V83FleetMode.Mix ? V83FleetMode.Mega : V83FleetMode.Pickup;
                Reconfigure(_mode, next);
            }
            y += 26f;

            if (GUI.Button(new Rect(x, y, bw, 24f), "坡度图层：" + (sim.ShowOverlay ? "开" : "关"), _btn))
                Director.SetOverlay(!sim.ShowOverlay);
            y += 26f;

            GUI.Label(new Rect(x, y, bw, 18f), "相机预设", _text);
            y += 19f;
            float cw = bw / 4f;
            for (int i = 0; i < 4; i++)
            {
                if (GUI.Button(new Rect(x + cw * i, y, cw - 3f, 22f), (i + 1).ToString(), _btn)) UsePreset(i);
            }
            y += 24f;
            if (GUI.Button(new Rect(x, y, bw, 22f), "重开本轮", _btn)) Reconfigure(_mode, _fleet);
            y += 26f;

            GUI.Label(new Rect(x, panelH + 2f - 74f, bw, 72f),
                "右键拖拽旋转 · 中键平移 · 滚轮缩放\n空格暂停 · Esc 退出\n顺序：投放水球 → 开工挖掘(30x) → 挖通后自动 1x 看泄流", _hint);
        }

        void Reconfigure(V83DigMode mode, V83FleetMode fleet)
        {
            _mode = mode;
            _fleet = fleet;
            _paused = false;
            _digging = false;
            _autoSlowed = false;
            _userCam = false;
            Director.ApplyMode(mode, fleet);
            Director.Sim.Speed = 1f;
        }
    }
}
