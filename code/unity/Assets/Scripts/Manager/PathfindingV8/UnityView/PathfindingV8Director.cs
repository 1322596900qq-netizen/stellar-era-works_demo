using PathfindingV8.Core;
using PathfindingV8.Simulation;
using UnityEngine;

namespace PathfindingV8.UnityView
{
    public sealed class PathfindingV8Director : MonoBehaviour
    {
        public bool autoPlay = true;
        public string logPath = "D:/gitcode/stellar-era-works/art/探索/寻路v8.0/pathfinding_v8_bench.log";

        public BenchDriver120s Bench { get; private set; }
        public Camera OverviewCam { get; private set; }
        public Camera FollowCam { get; private set; }
        public Camera Cam => OverviewCam;

        public PathV8HeightField HeightField { get; private set; }
        public PathV8VillagerView Villagers { get; private set; }
        public PathV8RoadRibbonMesh RoadRibbons { get; private set; }

        PathV8TerrainMesh _terrain;
        bool _ready, _finished, _hideHud;
        bool _followActive;
        bool _showPassOverlay = true;
        float _diagAcc;
        float _meshDirtyAcc;
        bool _meshDirty;
        GUIStyle _hud;

        // —— 播放控制：倍速档位 + 暂停 ——
        public static readonly float[] SpeedOptions = { 0.5f, 1f, 2f, 4f, 8f };
        public int SpeedIndex = 1;
        public bool Paused;
        public float TimeScale => SpeedOptions[Mathf.Clamp(SpeedIndex, 0, SpeedOptions.Length - 1)];

        // —— 鸟瞰相机：聚焦点 + 距离 + 偏航/俯仰（支持平移/缩放/旋转）——
        Vector3 _focus;
        float _camDistance = DefaultCamDistance;
        float _camYawDeg = 40.5f;
        float _camPitchDeg = 50.4f;
        const float DefaultCamDistance = 380f;   // 默认框住中心城区（核心 30 栋 + 商业环 + 环路）
        const float MinCamDistance = 10f;
        const float MaxCamDistance = 1200f;
        bool _dragValid;
        Vector2 _lastDragPos;
        int _lastMutationCount;

        const float FollowCamDistance = 5.0f;
        const float FollowCamHeight = 2.35f;
        const float FollowCamSide = 3.3f;

        // —— 初始化加载页（与星球 Demo 同款：转圈 + 阶段名 + 百分比进度条）——
        bool _building;
        bool _initFailed;
        float _initProgress;
        float _initShown;
        string _initStage = "准备中…";
        float _initStartTime;
        const float IntroMinSeconds = 1.2f;   // 构建很快时也保证加载页可见，避免一闪而过
        Texture2D _spinner;
        GUIStyle _loadTitle, _loadStage, _loadPercent;

        public bool Building => _building;

        /// <summary>同步一次性构建（批处理截图用，不带加载页）。</summary>
        public void BuildAll(string overrideLog = null)
        {
            if (!string.IsNullOrEmpty(overrideLog)) logPath = overrideLog;
            if (!StepCreateBench()) return;
            StepHeightField();
            StepCameras();
            StepTerrain();
            StepPropsAndVillagers();
            StepFocus();
            _initProgress = 1f;
            _initShown = 100f;
            _ready = true;
        }

        /// <summary>核心自检 + 城镇街区生成（构造 BenchDriver120s 时会跑自检与七个分区布局）。</summary>
        bool StepCreateBench()
        {
            Bench = new BenchDriver120s(logPath, BenchDriver120s.DefaultSeed, workerThreads: 2);
            if (!Bench.BootAndSelfTest())
            {
                Debug.LogError("[PathV8] SELFTEST failed");
                Bench.Log.Flush();
                _initFailed = true;
                _ready = false;
                return false;
            }

            int gw = Bench.Space.GridW;
            int focus = gw / 2;
            Bench.Mutator.FocusCx = focus;
            Bench.Mutator.FocusCy = focus;
            Bench.Mutator.FocusRadius = 6f;    // 环带必须落在 172m 机位视野内（±110m），否则山体/天堑变了看不见
            return true;
        }

        void StepHeightField()
        {
            HeightField = new PathV8HeightField(Bench.Space);
            HeightField.RebuildAll(Bench.Seed);

            Bench.Mutator.OnRedVisualTag = (id, isPeak) =>
            {
                if (isPeak) HeightField.TagPeak(id);
                else HeightField.TagChasm(id);
                _meshDirty = true;
            };
            Bench.Mutator.OnSlopeRaised = id =>
            {
                HeightField.TagSlope(id);
                _meshDirty = true;
            };
        }

        void StepCameras()
        {
            BuildLighting();
            BuildCameras();
        }

        void StepTerrain()
        {
            var terrainGo = new GameObject("Terrain25D");
            _terrain = terrainGo.AddComponent<PathV8TerrainMesh>();
            _terrain.Build(Bench.Space, HeightField);

            // 真实连续路带（双道 7.0m + 单道 3.5m），独立于 4m 土壤网格
            var roadGo = new GameObject("RoadRibbons_3_5m_7m");
            RoadRibbons = roadGo.AddComponent<PathV8RoadRibbonMesh>();
            RoadRibbons.Build(Bench.Space, HeightField);
        }

        void StepPropsAndVillagers()
        {
            var bldGo = new GameObject("BuildingsV7");
            bldGo.AddComponent<PathV8BuildingSpawner>().Spawn(Bench.Town, HeightField);

            var villGo = new GameObject("VillagerView");
            Villagers = villGo.AddComponent<PathV8VillagerView>();
            Villagers.Build(Bench.Agents, Bench.Space, HeightField, RoadRibbons);
        }

        void StepFocus()
        {
            // 对准中心城区：城镇核心/商业/住宅环都在地图正中，行人中位数可能落在没有建筑的外围
            _focus = TownCenterWorld();
            ApplyOverviewCamera();
        }

        /// <summary>地图正中的城镇中心（世界坐标）。</summary>
        Vector3 TownCenterWorld()
        {
            float half = (Bench != null ? Bench.Space.GridW : 250) * 0.5f * PathV8VisualScale.ChunkMeters;
            return new Vector3(half, HeightField != null ? HeightField.SampleWorld(half, half) : 0f, half);
        }

        /// <summary>分帧构建：每帧推进一个阶段并刷新加载页百分比，避免进场景黑屏长时间无反馈。</summary>
        System.Collections.IEnumerator BuildAllAsync()
        {
            _building = true;
            SetInitStage(0f, "准备中…");
            yield return null;

            SetInitStage(0.04f, "核心自检 + 城镇街区生成…");
            yield return null;
            if (!StepCreateBench()) { _building = false; yield break; }

            SetInitStage(0.24f, "生成连续高度场（山峰 / 天堑 / 缓坡）…");
            yield return null;
            StepHeightField();

            SetInitStage(0.45f, "光照与相机…");
            yield return null;
            StepCameras();

            SetInitStage(0.55f, "构建地形网格与真实路带…");
            yield return null;
            StepTerrain();

            SetInitStage(0.76f, "生成建筑与 100 名行人…");
            yield return null;
            StepPropsAndVillagers();

            SetInitStage(0.94f, "相机对焦…");
            yield return null;
            StepFocus();

            SetInitStage(1f, "完成");
            yield return null;
            _building = false;
            _ready = true;
        }

        void SetInitStage(float p, string stage)
        {
            _initProgress = Mathf.Clamp01(p);
            _initStage = stage;
        }

        void Start()
        {
            if (!autoPlay || Bench != null) return;
            _initStartTime = Time.realtimeSinceStartup;
            StartCoroutine(BuildAllAsync());
        }

        /// <summary>加载页是否应该盖住画面：构建中，或构建太快也要保证至少显示一小会儿。</summary>
        bool IntroVisible =>
            !_initFailed && _initStartTime > 0f
            && (_building || _initShown < 99.5f || (Time.realtimeSinceStartup - _initStartTime) < IntroMinSeconds);

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                UnityEngine.SceneManagement.SceneManager.LoadScene("MainMenu");
                return;
            }

            // 加载页进度平滑追赶；构建结束后快速收尾到 100%
            _initShown = Mathf.MoveTowards(_initShown, _initProgress * 100f,
                Time.unscaledDeltaTime * (_building ? 120f : 400f));

            if (IntroVisible) return;
            if (!_ready || Bench == null) return;

            HandleCameraInput();
            HandleClickPick();

            if (Input.GetKeyDown(KeyCode.Tab))
            {
                if (_followActive) CycleFollow(1);
                else SwitchToFollow();
            }
            if (Input.GetKeyDown(KeyCode.Space)) Paused = !Paused;
            if (_finished || Paused) return;

            // 倍速只作用于推进步长，StepFixed 本身仍是「推进 dt 秒」，批处理截图逻辑不受影响
            float dt = Time.deltaTime * TimeScale;
            if (dt > 0.35f) dt = 0.35f;   // 卡帧时避免一次性跳过多个突变事件
            StepFixed(dt);
        }

        public void StepFixed(float dt)
        {
            if (!_ready || _finished || Bench == null) return;
            Bench.Tick(dt);

            // 突变档期按 120s 无限循环，用突变计数判断（不再依赖固定时间点）：
            // 任何一次突变都把地形标脏，道路变更需重新把路格压平。
            if (Bench.MutationCount != _lastMutationCount)
            {
                _lastMutationCount = Bench.MutationCount;
                SyncRoadHeights();
                _meshDirty = true;
            }

            _meshDirtyAcc += dt;
            if (_meshDirty && _meshDirtyAcc > 0.15f)
            {
                _meshDirty = false;
                _meshDirtyAcc = 0f;
                HeightField.SmoothPublic(1);
                _terrain.Rebuild();
                if (RoadRibbons != null) RoadRibbons.Rebuild();
            }

            Vector3 activeCamPos = (_followActive && FollowCam != null)
                ? FollowCam.transform.position
                : (OverviewCam != null ? OverviewCam.transform.position : _focus);
            Villagers.Tick(dt, activeCamPos, animCullDist: 360f, isFollowMode: _followActive);
            UpdateFollowCamera(dt);

            _diagAcc += dt;
            if (_diagAcc >= 2f)
            {
                _diagAcc = 0f;
                Debug.Log(string.Format("[PathV8Diag] t={0:F1} pathAgents={1} attached={2} walking={3} resync={4} bound={5} a0={6}",
                    Bench.Time, Villagers.PathAgentCount, Villagers.AttachedCount, Villagers.WalkingCount,
                    Villagers.ResyncCount, Villagers.BoundCount, Villagers.ActorPos(0))
                    + " hf=" + HeightField.DebugStats());
            }
        }

        void TriggerManualMutation(MutationMode mode)
        {
            if (Bench == null) return;
            Bench.Mutator.Mutate10Percent(mode, Bench.Agents);
            if (mode == MutationMode.Road) SyncRoadHeights();
            HeightField.SmoothPublic(1);
            _terrain.Rebuild();
            if (RoadRibbons != null) RoadRibbons.Rebuild();
        }

        void SyncRoadHeights()
        {
            for (int i = 0; i < Bench.Space.NodeCount; i++)
            {
                var t = Bench.Space.GetTerrain(i);
                if (t == TerrainType.Road) HeightField.TagRoad(i);
                else if (t == TerrainType.Green && HeightField.Morphs[i] == PathV8HeightField.Morph.None
                         && HeightField.Height[i] > 0.1f && HeightField.Height[i] < 4f)
                    HeightField.TagFlat(i);
            }
        }

        static string FormatRunTime(float seconds)
        {
            if (seconds < 0f) seconds = 0f;
            int total = Mathf.FloorToInt(seconds);
            return string.Format("{0:00}:{1:00}.{2}", total / 60, total % 60, Mathf.FloorToInt((seconds - total) * 10f));
        }

        void BuildLighting()
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.65f, 0.69f, 0.72f);
            RenderSettings.ambientEquatorColor = new Color(0.50f, 0.52f, 0.47f);
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.35f, 0.28f);
            var sun = new GameObject("Sun");
            var light = sun.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = new Color(1f, 0.96f, 0.88f);
            light.intensity = 0.88f;
            light.shadows = LightShadows.Soft;
            sun.transform.rotation = Quaternion.Euler(46f, -35f, 0f);
        }

        void BuildCameras()
        {
            var ovGo = new GameObject("PathV8_OverviewCam");
            OverviewCam = ovGo.AddComponent<Camera>();
            OverviewCam.nearClipPlane = 0.5f;
            OverviewCam.farClipPlane = 3000f;
            OverviewCam.fieldOfView = 42f;
            OverviewCam.clearFlags = CameraClearFlags.SolidColor;
            OverviewCam.backgroundColor = new Color(0.62f, 0.78f, 0.91f);
            ovGo.AddComponent<AudioListener>();

            var flGo = new GameObject("PathV8_FollowCam");
            FollowCam = flGo.AddComponent<Camera>();
            FollowCam.nearClipPlane = 0.2f;
            FollowCam.farClipPlane = 1800f;
            FollowCam.fieldOfView = 42f;
            FollowCam.clearFlags = CameraClearFlags.SolidColor;
            FollowCam.backgroundColor = new Color(0.62f, 0.78f, 0.91f);
            FollowCam.enabled = false;
        }

        /// <summary>按「聚焦点 + 距离 + 偏航/俯仰」重新摆放鸟瞰机位。</summary>
        void ApplyOverviewCamera()
        {
            if (OverviewCam == null) return;
            _camDistance = Mathf.Clamp(_camDistance, MinCamDistance, MaxCamDistance);
            _camPitchDeg = Mathf.Clamp(_camPitchDeg, 8f, 88f);

            float yaw = _camYawDeg * Mathf.Deg2Rad;
            float pitch = _camPitchDeg * Mathf.Deg2Rad;
            Vector3 dir = new Vector3(
                -Mathf.Sin(yaw) * Mathf.Cos(pitch),
                Mathf.Sin(pitch),
                -Mathf.Cos(yaw) * Mathf.Cos(pitch));
            Vector3 eye = _focus + dir * _camDistance;
            if (eye.y < _focus.y + 1.5f) eye.y = _focus.y + 1.5f;

            OverviewCam.transform.position = eye;
            OverviewCam.transform.LookAt(_focus + Vector3.up * 2f);
        }

        /// <summary>恢复默认鸟瞰视角（R 键 / 重置视角按钮）。</summary>
        public void ResetOverviewView()
        {
            if (Bench != null && HeightField != null) _focus = TownCenterWorld();
            _camDistance = DefaultCamDistance;
            _camYawDeg = 40.5f;
            _camPitchDeg = 50.4f;
            ApplyOverviewCamera();
        }

        void ClampFocus()
        {
            float max = (Bench != null ? Bench.Space.GridW : 250) * PathV8VisualScale.ChunkMeters;
            _focus.x = Mathf.Clamp(_focus.x, 0f, max);
            _focus.z = Mathf.Clamp(_focus.z, 0f, max);
            _focus.y = HeightField != null ? HeightField.SampleWorld(_focus.x, _focus.z) : 0f;
        }

        /// <summary>鸟瞰相机操作：WASD/方向键平移、右键拖拽平移、滚轮缩放、中键拖拽旋转、R 重置。跟拍时不响应。</summary>
        void HandleCameraInput()
        {
            if (OverviewCam == null) return;
            if (Input.GetKeyDown(KeyCode.R)) ResetOverviewView();
            if (_followActive) return;

            Transform cam = OverviewCam.transform;
            Vector3 fwd = cam.forward;
            fwd.y = 0f;
            if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.forward; else fwd.Normalize();
            Vector3 right = cam.right;
            right.y = 0f;
            if (right.sqrMagnitude < 1e-4f) right = Vector3.right; else right.Normalize();

            // 1) 键盘平移（速度随缩放距离等比，近景慢、远景快）
            Vector3 move = Vector3.zero;
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) move += fwd;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) move -= fwd;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) move += right;
            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) move -= right;
            if (move.sqrMagnitude > 1e-4f)
            {
                float panSpeed = Mathf.Clamp(_camDistance * 1.1f, 25f, 600f);
                _focus += move.normalized * panSpeed * Time.unscaledDeltaTime;
                ClampFocus();
                ApplyOverviewCamera();
            }

            // 2) 滚轮缩放（绕聚焦点推拉）
            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f)
            {
                _camDistance = Mathf.Clamp(_camDistance * Mathf.Pow(0.86f, scroll), MinCamDistance, MaxCamDistance);
                ApplyOverviewCamera();
            }

            // 3) 右键拖拽平移 / 中键拖拽旋转
            if (Input.GetMouseButtonDown(1) || Input.GetMouseButtonDown(2))
            {
                _lastDragPos = Input.mousePosition;
                _dragValid = true;
            }
            if (!Input.GetMouseButton(1) && !Input.GetMouseButton(2)) _dragValid = false;

            if (!_dragValid) return;
            Vector2 cur = Input.mousePosition;
            Vector2 d = cur - _lastDragPos;
            _lastDragPos = cur;
            if (d.sqrMagnitude < 1e-6f) return;

            if (Input.GetMouseButton(1))
            {
                // 像素级跟手：把屏幕像素换算成聚焦点所在深度的世界距离
                float worldPerPixel = 2f * _camDistance
                    * Mathf.Tan(OverviewCam.fieldOfView * 0.5f * Mathf.Deg2Rad)
                    / Mathf.Max(1f, Screen.height);
                _focus -= (right * d.x + fwd * d.y) * worldPerPixel;
                ClampFocus();
            }
            else if (Input.GetMouseButton(2))
            {
                _camYawDeg += d.x * 0.28f;
                _camPitchDeg = Mathf.Clamp(_camPitchDeg - d.y * 0.22f, 8f, 88f);
            }
            ApplyOverviewCamera();
        }

        /// <summary>鸟瞰视角左键点小人 → 直接跟拍该人（HUD 按钮与 Tab 键可循环切换）。</summary>
        void HandleClickPick()
        {
            if (_followActive || Villagers == null || OverviewCam == null) return;
            if (!Input.GetMouseButtonDown(0)) return;

            Vector2 mp = Input.mousePosition;
            if (mp.y < 130f) return;                       // 底部按钮条
            if (mp.y > Screen.height - 150f) return;       // 顶部进度/信息条

            var ag = Villagers.PickNearestToScreen(mp, OverviewCam, 55f);
            if (ag != null) FollowAgent(ag);
        }

        public void FollowAgent(NavAgent ag)
        {
            if (ag == null) return;
            Villagers.PickFollow(ag);
            BeginFollow();
            _followActive = true;
            if (OverviewCam != null) OverviewCam.enabled = false;
            if (FollowCam != null) FollowCam.enabled = true;
            Debug.Log("[PathV8] follow agent #" + ag.Id);
        }

        void CycleFollow(int dir)
        {
            var ag = Villagers.PickNext(dir, Villagers.FollowLogical);
            if (ag != null) FollowAgent(ag);
        }

        Vector3 DesiredFollowEye(Vector3 target)
        {
            Vector3 fwd = Villagers != null ? Villagers.FollowForward : Vector3.forward;
            fwd.y = 0f;
            if (fwd.sqrMagnitude < 0.01f) fwd = Vector3.forward;
            fwd.Normalize();
            Vector3 side = Vector3.Cross(Vector3.up, fwd).normalized;
            return target - fwd * FollowCamDistance + side * FollowCamSide + Vector3.up * FollowCamHeight;
        }

        public void BeginFollow()
        {
            if (Villagers.FollowLogical == null)
            {
                var candidate = Villagers.PickActiveVisualMover(Bench.Agents.PickActiveMover());
                Villagers.PickFollow(candidate);
            }
            Vector3 target = Villagers.FollowWorldPos;
            FollowCam.transform.position = DesiredFollowEye(target);
            FollowCam.transform.LookAt(target + Vector3.up * 0.58f);
        }

        void SwitchToFollow()
        {
            var candidate = Villagers.PickActiveVisualMover(Bench.Agents.PickActiveMover());
            FollowAgent(candidate);
        }

        void SwitchToOverview()
        {
            // 回到鸟瞰时把聚焦点留在刚跟拍的人身上，避免「一按切回就找不到人」
            if (Villagers != null && Villagers.FollowLogical != null)
            {
                Vector3 wp = Villagers.FollowWorldPos;
                _focus = new Vector3(wp.x, wp.y, wp.z);
                ApplyOverviewCamera();
            }
            _followActive = false;
            if (OverviewCam != null) OverviewCam.enabled = true;
            if (FollowCam != null) FollowCam.enabled = false;
        }

        void UpdateFollowCamera(float dt)
        {
            if (FollowCam == null || Villagers.FollowLogical == null) return;
            Vector3 target = Villagers.FollowWorldPos;
            Vector3 look = target + Vector3.up * 0.58f;
            Vector3 eye = DesiredFollowEye(target);

            float camGround = HeightField.SampleWorld(eye.x, eye.z) + 0.35f;
            if (eye.y < camGround) eye.y = camGround;

            Vector3 toEye = eye - look;
            if (toEye.magnitude < 2.4f)
                eye = look + (toEye.sqrMagnitude > 1e-4f ? toEye.normalized : Vector3.back) * 2.4f;

            FollowCam.transform.position = Vector3.Lerp(FollowCam.transform.position, eye, 1f - Mathf.Exp(-8f * dt));
            Vector3 dir = look - FollowCam.transform.position;
            if (dir.sqrMagnitude > 0.001f)
            {
                var rot = Quaternion.LookRotation(dir.normalized, Vector3.up);
                FollowCam.transform.rotation = Quaternion.Slerp(FollowCam.transform.rotation, rot, 1f - Mathf.Exp(-9f * dt));
            }
        }

        void OnCaptureAction(string action)
        {
            if (action == "follow")
            {
                SwitchToFollow();
                Debug.Log("[PathV8] follow action, agent=" + (Villagers.FollowLogical != null ? Villagers.FollowLogical.Id : -1)
                          + " bound=" + Villagers.BoundCount + " walking=" + Villagers.WalkingCount);
            }
            else if (action == "overview")
            {
                SwitchToOverview();
            }
            else if (action == "gait")
            {
                BuildGaitStripScene();
            }
            else if (action == "gaitrun")
            {
                BuildGaitRunnerScene();
            }
        }

        void BuildGaitRunnerScene()
        {
            _finished = true;
            _hideHud = true;
            if (OverviewCam != null) OverviewCam.enabled = false;
            if (FollowCam != null) FollowCam.enabled = false;

            var runner = Villagers.BuildGaitRunner(new Vector3(0f, 260f, -1.2f), 0.95f);
            var go = new GameObject("GaitRunCam");
            var cam = go.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.16f, 0.19f, 0.24f);
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 400f;
            cam.fieldOfView = 30f;
            cam.transform.position = new Vector3(7.2f, 260.9f, 0f);
            cam.transform.LookAt(new Vector3(0f, 260.9f, 0f));
            go.AddComponent<AudioListener>();

            if (runner != null)
            {
                runner.sideCam = cam.transform;
                runner.camSideX = 7.2f;
                runner.camHeight = 1.15f;
                runner.camTargetHeight = 1.0f;
            }

            var fillGo = new GameObject("GaitFillLight");
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = new Color(1f, 0.97f, 0.92f);
            fill.intensity = 0.85f;
            fillGo.transform.rotation = Quaternion.Euler(16f, 120f, 0f);
        }

        void BuildGaitStripScene()
        {
            _finished = true;
            _hideHud = true;
            if (OverviewCam != null) OverviewCam.enabled = false;
            if (FollowCam != null) FollowCam.enabled = false;

            const int count = 8;
            const float spacing = 0.98f;
            var origin = new Vector3(0f, 260f, -count * spacing * 0.5f);
            Villagers.BuildGaitStrip(origin, spacing, count);

            var go = new GameObject("GaitStripCam");
            var cam = go.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.16f, 0.19f, 0.24f);
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 400f;
            cam.fieldOfView = 32f;
            Vector3 center = origin + new Vector3(0f, 0f, (count - 1) * spacing * 0.5f);
            cam.transform.position = center + new Vector3(7.6f, 1.35f, -4.4f);
            cam.transform.LookAt(center + Vector3.up * 0.52f);

            var fillGo = new GameObject("GaitFillLight");
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = new Color(1f, 0.97f, 0.92f);
            fill.intensity = 0.75f;
            fillGo.transform.rotation = Quaternion.Euler(18f, 128f, 0f);

            go.AddComponent<AudioListener>();
            Debug.Log("[PathV8] gait strip built, bound=" + Villagers.BoundCount);
        }

        void EnsureHudStyles()
        {
            if (_hud == null)
            {
                _hud = new GUIStyle(GUI.skin.box)
                {
                    fontSize = 12,
                    alignment = TextAnchor.MiddleLeft,
                    padding = new RectOffset(8, 6, 2, 2)
                };
                _hud.normal.textColor = Color.white;
            }
            if (_loadTitle == null)
            {
                _loadTitle = new GUIStyle(GUI.skin.label)
                {
                    fontSize = 24,
                    alignment = TextAnchor.MiddleCenter
                };
                _loadTitle.normal.textColor = new Color(0.92f, 0.96f, 1f);
            }
            if (_loadStage == null)
            {
                _loadStage = new GUIStyle(GUI.skin.label)
                {
                    fontSize = 14,
                    alignment = TextAnchor.MiddleCenter
                };
                _loadStage.normal.textColor = new Color(0.62f, 0.72f, 0.84f);
            }
            if (_loadPercent == null)
            {
                _loadPercent = new GUIStyle(GUI.skin.label)
                {
                    fontSize = 12,
                    fontStyle = FontStyle.Bold,
                    alignment = TextAnchor.MiddleCenter
                };
                _loadPercent.normal.textColor = Color.white;
            }
        }

        static void DrawRect(Rect r, Color c)
        {
            Color old = GUI.color;
            GUI.color = c;
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = old;
        }

        /// <summary>跟随 Demo4 星球加载页的做法：整屏底色 + 转圈 + 阶段名 + 百分比进度条。</summary>
        void DrawLoadingPage()
        {
            EnsureHudStyles();
            float w = Screen.width;
            float h = Screen.height;
            float cx = w * 0.5f;
            float cy = h * 0.5f;

            DrawRect(new Rect(0f, 0f, w, h), new Color(0.018f, 0.026f, 0.045f, 1f));

            if (_spinner == null) _spinner = BuildSpinnerTexture();
            const float spinSize = 46f;
            float spinY = cy - 96f;
            GUIUtility.RotateAroundPivot(Time.unscaledTime * -160f, new Vector2(cx, spinY));
            GUI.DrawTexture(new Rect(cx - spinSize * 0.5f, spinY - spinSize * 0.5f, spinSize, spinSize), _spinner);
            GUI.matrix = Matrix4x4.identity;

            GUI.Label(new Rect(cx - 300f, cy - 44f, 600f, 38f), "正在生成寻路场景…", _loadTitle);
            GUI.Label(new Rect(cx - 300f, cy - 4f, 600f, 22f), _initStage, _loadStage);

            float bw = Mathf.Min(520f, w * 0.46f);
            const float bh = 16f;
            float bx = cx - bw * 0.5f;
            float by = cy + 34f;
            DrawRect(new Rect(bx, by, bw, bh), new Color(1f, 1f, 1f, 0.09f));
            DrawRect(new Rect(bx, by, bw * Mathf.Clamp01(_initShown / 100f), bh), new Color(0.32f, 0.76f, 0.92f, 0.92f));
            GUI.Label(new Rect(bx, by, bw, bh), Mathf.RoundToInt(_initShown) + "%", _loadPercent);
            GUI.Label(new Rect(cx - 280f, by + bh + 16f, 560f, 20f), "250×250 街区 · 100 名行人 · 首次进入需要几秒", _loadStage);
        }

        static Texture2D BuildSpinnerTexture()
        {
            const int S = 64;
            const float radius = 23f;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[S * S];
            for (int y = 0; y < S; y++)
            {
                for (int x = 0; x < S; x++)
                {
                    float dx = x + 0.5f - S * 0.5f;
                    float dy = y + 0.5f - S * 0.5f;
                    float r = Mathf.Sqrt(dx * dx + dy * dy);
                    float ring = Mathf.Clamp01(1f - Mathf.Abs(r - radius) / 3.2f);
                    float deg = Mathf.Repeat(Mathf.Atan2(dy, dx) * Mathf.Rad2Deg + 30f, 360f);
                    float arc = deg < 150f ? Mathf.Pow(1f - deg / 150f, 1.6f) : 0f;
                    px[y * S + x] = new Color32(120, 220, 245, (byte)(ring * arc * 255f));
                }
            }
            tex.SetPixels32(px);
            tex.Apply();
            return tex;
        }

        void OnDestroy()
        {
            if (_spinner != null) Destroy(_spinner);
        }

        void OnGUI()
        {
            if (_hideHud) return;

            // 初始化期间铺满全屏加载页（星球 Demo 同款），不让用户对着黑屏干等
            if (IntroVisible)
            {
                DrawLoadingPage();
                return;
            }
            if (Bench == null || Villagers == null)
            {
                EnsureHudStyles();
                GUI.Box(new Rect(10, 10, 620, 30), _initFailed
                    ? "PathV8 自检失败，详见 Console / 日志"
                    : "PathV8 初始化中…");
                return;
            }

            EnsureHudStyles();

            float barW = Mathf.Min(780f, Screen.width - 20f);
            string view = _followActive && Villagers.FollowLogical != null
                ? "跟拍 #" + Villagers.FollowLogical.Id
                : "城镇鸟瞰";
            GUI.Box(new Rect(10, 10, barW, 26), string.Format(
                "PathV8 2.5D · 运行 {0} · {1:F1}x · {2} · 突变轮次 {3} · 视角 {4}",
                FormatRunTime(Bench.Time), TimeScale, Paused ? "已暂停" : "运行中",
                Bench.MutationCount / 3 + 1, view), _hud);

            GUI.Box(new Rect(10, 42, barW, 38), string.Format(
                "seed={0} · chunk={1}m · 建筑={2} · 命中率 近200={3}% 累计={4}%\n真实路带 双道7.0m / 单道3.5m（与4m土壤格解耦） · 坡度膜 <15°白 / 15-45°黄 / >45°红",
                Bench.Seed, PathV8VisualScale.ChunkMeters, Bench.Town.AllBuildings.Count,
                Bench.Pipe.RecentHitRatePercent(), Bench.Pipe.CumHitRatePercent()), _hud);

            GUI.Box(new Rect(10, 86, barW, 26), string.Format(
                "行人 绑定={0}/{1} 行走={2} · 寻路队列={3} · 无时长上限（突变每 120s 循环一轮）",
                Villagers.BoundCount, Bench.Agents.Agents.Count, Villagers.WalkingCount,
                Bench.Pipe.QueueLength), _hud);

            // 操作提示（贴在按钮条上方）
            GUI.Box(new Rect(10f, Screen.height - 118f, Mathf.Min(980f, Screen.width - 20f), 24f),
                "左键点小人=跟拍 · Tab=换目标 · 右键拖拽/WASD=平移 · 滚轮=缩放 · 中键拖拽=旋转 · 空格=暂停 · R=重置视角 · Esc=退出", _hud);

            // —— 按钮条 A：播放控制 + 跟拍 ——
            float y = Screen.height - 44f;
            float x = 10f;
            if (GUI.Button(new Rect(x, y, 86, 32), Paused ? "继续播放" : "暂停")) Paused = !Paused;
            x += 92f;
            for (int i = 0; i < SpeedOptions.Length; i++)
            {
                string label = SpeedOptions[i].ToString("0.#") + "x" + (SpeedIndex == i ? " *" : "");
                if (GUI.Button(new Rect(x, y, 48, 32), label)) SpeedIndex = i;
                x += 52f;
            }
            x += 4f;
            if (GUI.Button(new Rect(x, y, 88, 32), _followActive ? "切回鸟瞰" : "跟拍小人"))
            {
                if (_followActive) SwitchToOverview();
                else SwitchToFollow();
            }
            x += 94f;
            if (GUI.Button(new Rect(x, y, 58, 32), "上一个")) CycleFollow(-1);
            x += 62f;
            if (GUI.Button(new Rect(x, y, 58, 32), "下一个")) CycleFollow(1);

            // —— 按钮条 B：显示开关 + 手动突变 ——
            y = Screen.height - 82f;
            x = 10f;
            if (GUI.Button(new Rect(x, y, 100, 32), _showPassOverlay ? "坡度膜: 开" : "坡度膜: 关"))
            {
                _showPassOverlay = !_showPassOverlay;
                if (_terrain != null) _terrain.SetShowPassOverlay(_showPassOverlay);
            }
            x += 106f;
            if (GUI.Button(new Rect(x, y, 100, 32), Villagers.ShowPathLines ? "路径线: 开" : "路径线: 关"))
                Villagers.ShowPathLines = !Villagers.ShowPathLines;
            x += 106f;
            if (GUI.Button(new Rect(x, y, 86, 32), "山体突变")) TriggerManualMutation(MutationMode.Mountain);
            x += 92f;
            if (GUI.Button(new Rect(x, y, 86, 32), "天堑突变")) TriggerManualMutation(MutationMode.Chasm);
            x += 92f;
            if (GUI.Button(new Rect(x, y, 86, 32), "道路变更")) TriggerManualMutation(MutationMode.Road);
            x += 92f;
            if (GUI.Button(new Rect(x, y, 86, 32), "重置视角")) ResetOverviewView();
        }
    }
}
