using C4Blast.Core;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace C4Blast.UnityView
{
    /// <summary>
    /// 「C4 爆破穿山隧道」demo 页面：左面板控制场景/倍速/自动流程，右面板显示体积守恒与机械状态。
    /// Esc 返回主菜单；右键旋转、中键平移、滚轮缩放；平原场景左键可指定下一个爆破点。
    /// </summary>
    public sealed class C4DemoPage : MonoBehaviour
    {
        public enum PageScene { HardRock, SoftSoil, Plain }

        public C4Simulation Sim { get; private set; }
        public C4Director Director { get; private set; }

        PageScene _page = PageScene.HardRock;
        bool _intro = true;
        float _introTimer;

        Vector3 _focus;
        float _yaw, _pitch, _dist;
        bool _manualCam;
        const float MinDist = 22f, MaxDist = 320f;

        float _fps, _fpsAccum;
        int _fpsFrames;

        void Start()
        {
            Sim = new C4Simulation
            {
                Telemetry = new C4Telemetry(System.IO.Path.Combine(Application.persistentDataPath, "c4_blast_telemetry.log"))
            };
            Sim.Reset(C4SceneType.HardRock);
            Sim.Speed = 1f;
            Director = gameObject.AddComponent<C4Director>();
            Director.Boot(Sim);
            // 页面自带 IMGUI 数据面板，关掉相机内嵌 3D HUD，避免两层文字叠在一起
            if (Director.Hud != null) Director.Hud.gameObject.SetActive(false);
            InitOrbitFromCamera();
        }

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                SceneManager.LoadScene("MainMenu");
                return;
            }
            if (_intro)
            {
                _introTimer += Time.unscaledDeltaTime;
                if (_introTimer > 0.01f) _intro = false;
            }

            float dt = Mathf.Min(Time.deltaTime, 0.05f);
            Director.Simulate(dt);
            HandleCamera(dt);

            _fpsAccum += Time.unscaledDeltaTime;
            _fpsFrames++;
            if (_fpsAccum >= 0.4f)
            {
                _fps = _fpsFrames / _fpsAccum;
                _fpsAccum = 0f;
                _fpsFrames = 0;
            }
        }

        void InitOrbitFromCamera()
        {
            var cam = Director.Cam;
            if (cam == null) return;
            _focus = Director.CamFocus;
            var off = cam.transform.position - _focus;
            _dist = Mathf.Clamp(off.magnitude, MinDist, MaxDist);
            _yaw = Mathf.Atan2(off.x, off.z);
            _pitch = Mathf.Asin(Mathf.Clamp(off.y / Mathf.Max(0.01f, off.magnitude), -0.99f, 0.99f));
            _manualCam = false;
        }

        void HandleCamera(float dt)
        {
            bool overUi = Input.mousePosition.x < 320f || Input.mousePosition.x > Screen.width - 350f;
            if (!overUi)
            {
                if (Input.GetMouseButtonDown(0) && Sim.Scene == C4SceneType.Plain)
                {
                    var plane = new Plane(Vector3.up, new Vector3(0f, C4Config.BaseY, 0f));
                    var ray = Director.Cam.ScreenPointToRay(Input.mousePosition);
                    if (plane.Raycast(ray, out float enter))
                    {
                        var p = ray.GetPoint(enter);
                        Sim.PlantAt(p.x, p.z);
                    }
                }
                if (Input.GetMouseButton(1))
                {
                    if (!_manualCam) EnterManual();
                    _yaw += Input.GetAxis("Mouse X") * 4.0f;
                    _pitch = Mathf.Clamp(_pitch - Input.GetAxis("Mouse Y") * 3.0f, 0.12f, 1.35f);
                }
                if (Input.GetMouseButton(2))
                {
                    if (!_manualCam) EnterManual();
                    float k = _dist * 0.0016f;
                    var right = Director.Cam.transform.right;
                    var fwd = Vector3.ProjectOnPlane(Director.Cam.transform.forward, Vector3.up).normalized;
                    _focus += (-right * Input.GetAxis("Mouse X") - fwd * Input.GetAxis("Mouse Y")) * k * 10f;
                }
                float scroll = Input.GetAxis("Mouse ScrollWheel");
                if (Mathf.Abs(scroll) > 0.001f)
                {
                    if (!_manualCam) EnterManual();
                    _dist = Mathf.Clamp(_dist * (1f - scroll * 0.18f), MinDist, MaxDist);
                }
            }

            if (_manualCam)
            {
                var dir = new Vector3(Mathf.Sin(_yaw) * Mathf.Cos(_pitch), Mathf.Sin(_pitch), Mathf.Cos(_yaw) * Mathf.Cos(_pitch));
                Director.SetCameraDirect(_focus + dir * _dist, _focus);
            }
            else if (!Director.CameraBlending)
            {
                InitOrbitFromCamera();
            }
        }

        void EnterManual()
        {
            InitOrbitFromCamera();
            _manualCam = true;
        }

        void SetPage(PageScene page)
        {
            _page = page;
            var t = page == PageScene.HardRock ? C4SceneType.HardRock
                : page == PageScene.SoftSoil ? C4SceneType.SoftSoil : C4SceneType.Plain;
            Sim.Reset(t);
            Sim.AutoMode = true;
            Sim.ExcEnabled = true;
            Sim.Speed = 1f;
            Director.ApplySceneType(t);
            Sim.Telemetry?.Log("PAGE_SWITCH " + t);
            InitOrbitFromCamera();
        }

        void OnGUI()
        {
            if (_intro) return;
            GuiStyleInit();
            float px = 10f, py = 10f, pw = 300f;
            GUI.Box(new Rect(px, py, pw, 628f), "");
            GUILayout.BeginArea(new Rect(px + 12f, py + 10f, pw - 24f, 608f));
            GUILayout.Label("C4 爆破 · 穿山隧道 · 体积守恒", _title);
            GUILayout.Space(4f);
            GUILayout.Label("场景", _label);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("硬岩隧道", _btn)) SetPage(PageScene.HardRock);
            if (GUILayout.Button("软土塌方", _btn)) SetPage(PageScene.SoftSoil);
            if (GUILayout.Button("平原弹坑", _btn)) SetPage(PageScene.Plain);
            GUILayout.EndHorizontal();
            GUILayout.Label("倍速", _label);
            GUILayout.BeginHorizontal();
            SpeedBtn(1f, "1×"); SpeedBtn(5f, "5×"); SpeedBtn(10f, "10×"); SpeedBtn(20f, "20×"); SpeedBtn(30f, "30×");
            GUILayout.EndHorizontal();
            GUILayout.Space(2f);
            if (GUILayout.Button(Sim.AutoMode ? "自动流程：开（空格切换）" : "自动流程：关（空格切换）", _btn))
                Sim.AutoMode = !Sim.AutoMode;
            if (GUILayout.Button(Sim.ExcEnabled ? "挖掘机：作业中（E 切换）" : "挖掘机：已暂停（E 切换）", _btn))
                Sim.ExcEnabled = !Sim.ExcEnabled;
            if (GUILayout.Button("重开当前场景（R）", _btn)) SetPage(_page);
            GUILayout.Space(4f);
            GUILayout.Label("相机预设", _label);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("全场", _small)) Director.SetCameraPreset(0, false);
            if (GUILayout.Button("隧道口", _small)) Director.SetCameraPreset(1, false);
            if (GUILayout.Button("弹坑", _small)) Director.SetCameraPreset(2, false);
            if (GUILayout.Button("天平", _small)) Director.SetCameraPreset(3, false);
            if (GUILayout.Button("俯瞰", _small)) Director.SetCameraPreset(4, false);
            GUILayout.EndHorizontal();
            GUILayout.Space(4f);
            GUILayout.Label(Sim.Scene == C4SceneType.Plain
                ? "左键指定下一个爆破点：同一坑会反复加深，直到炸到坑底"
                : "隧道段自动推进 8 段；爆破前挖掘机自动撤到 27m 外", _tip);
            GUILayout.Label("右键旋转 · 中键平移 · 滚轮缩放 · Esc 退出", _tip);
            GUILayout.EndArea();

            float rx = Screen.width - 344f;
            GUI.Box(new Rect(rx, 10f, 334f, 236f), "");
            GUILayout.BeginArea(new Rect(rx + 12f, 20f, 312f, 220f));
            GUILayout.Label("体积守恒 / 状态", _title);
            GUILayout.Label("已爆破：" + Sim.BlastedTotal.ToString("F1") + " m³", _stat);
            GUILayout.Label("地面砂石：" + Sim.GroundRubble.ToString("F1") + " m³", _stat);
            GUILayout.Label("铲斗内：" + Sim.BucketVol.ToString("F1") + " m³", _stat);
            GUILayout.Label("天平称重：" + Sim.WeighedVol.ToString("F1") + " m³ / " + Sim.WeighedTons.ToString("F1") + " t", _stat);
            GUILayout.Label("守恒率：" + Sim.ConservationPct.ToString("F2") + " %", _stat);
            GUILayout.Label("爆破段：" + Sim.StageIdx + " / " + Sim.StageCount
                + (Sim.Finished ? "  ✔ 完成" : ""), _stat);
            GUILayout.Label("爆破手：" + Sim.BomberLabel, _stat);
            GUILayout.Label("挖掘机：" + Sim.ExcLabel, _stat);
            GUILayout.Label("FPS " + Mathf.RoundToInt(_fps) + " · 模拟 " + Sim.AvgSimMs.ToString("F2") + "ms · " + Sim.Speed.ToString("0") + "×", _stat);
            GUILayout.EndArea();

            HandleHotkeys();
        }

        void HandleHotkeys()
        {
            var e = Event.current;
            if (e == null || e.type != EventType.KeyDown) return;
            if (e.keyCode == KeyCode.Space) { Sim.AutoMode = !Sim.AutoMode; e.Use(); }
            if (e.keyCode == KeyCode.E) { Sim.ExcEnabled = !Sim.ExcEnabled; e.Use(); }
            if (e.keyCode == KeyCode.R) { SetPage(_page); e.Use(); }
            if (e.keyCode == KeyCode.Alpha1) { Sim.Speed = 1f; e.Use(); }
            if (e.keyCode == KeyCode.Alpha2) { Sim.Speed = 5f; e.Use(); }
            if (e.keyCode == KeyCode.Alpha3) { Sim.Speed = 10f; e.Use(); }
            if (e.keyCode == KeyCode.Alpha4) { Sim.Speed = 20f; e.Use(); }
            if (e.keyCode == KeyCode.Alpha5) { Sim.Speed = 30f; e.Use(); }
        }

        void SpeedBtn(float speed, string label)
        {
            bool on = Mathf.Abs(Sim.Speed - speed) < 0.01f;
            var old = GUI.backgroundColor;
            GUI.backgroundColor = on ? new Color(0.32f, 0.85f, 0.62f) : Color.white;
            if (GUILayout.Button(label, _small)) Sim.Speed = speed;
            GUI.backgroundColor = old;
        }

        GUIStyle _title, _label, _stat, _tip, _btn, _small;

        void GuiStyleInit()
        {
            if (_title != null) return;
            _title = new GUIStyle(GUI.skin.label) { fontSize = 16, fontStyle = FontStyle.Bold, wordWrap = true };
            _title.normal.textColor = new Color(0.62f, 0.92f, 1f);
            _label = new GUIStyle(GUI.skin.label) { fontSize = 13, fontStyle = FontStyle.Bold };
            _label.normal.textColor = new Color(0.85f, 0.88f, 0.92f);
            _stat = new GUIStyle(GUI.skin.label) { fontSize = 13 };
            _stat.normal.textColor = Color.white;
            _tip = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true };
            _tip.normal.textColor = new Color(0.78f, 0.82f, 0.86f);
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 13, fixedHeight = 26f };
            _small = new GUIStyle(GUI.skin.button) { fontSize = 12, fixedHeight = 24f };
        }
    }
}
