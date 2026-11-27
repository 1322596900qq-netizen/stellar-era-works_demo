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
        Vector3 _overviewFocus;
        GUIStyle _hud;

        const float FollowCamDistance = 5.0f;
        const float FollowCamHeight = 2.35f;
        const float FollowCamSide = 3.3f;

        public void BuildAll(string overrideLog = null)
        {
            if (!string.IsNullOrEmpty(overrideLog)) logPath = overrideLog;
            Bench = new BenchDriver120s(logPath, BenchDriver120s.DefaultSeed, workerThreads: 2);
            if (!Bench.BootAndSelfTest())
            {
                Debug.LogError("[PathV8] SELFTEST failed");
                Bench.Log.Flush();
                _ready = false;
                return;
            }

            int gw = Bench.Space.GridW;
            int focus = gw / 2;
            Bench.Mutator.FocusCx = focus;
            Bench.Mutator.FocusCy = focus;
            Bench.Mutator.FocusRadius = 6f;    // 环带必须落在 172m 机位视野内（±110m），否则山体/天堑变了看不见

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

            BuildLighting();
            BuildCameras();

            var terrainGo = new GameObject("Terrain25D");
            _terrain = terrainGo.AddComponent<PathV8TerrainMesh>();
            _terrain.Build(Bench.Space, HeightField);

            // 真实连续路带（双道 7.0m + 单道 3.5m），独立于 4m 土壤网格
            var roadGo = new GameObject("RoadRibbons_3_5m_7m");
            RoadRibbons = roadGo.AddComponent<PathV8RoadRibbonMesh>();
            RoadRibbons.Build(Bench.Space, HeightField);

            var bldGo = new GameObject("BuildingsV7");
            bldGo.AddComponent<PathV8BuildingSpawner>().Spawn(Bench.Town, HeightField);

            var villGo = new GameObject("VillagerView");
            Villagers = villGo.AddComponent<PathV8VillagerView>();
            Villagers.Build(Bench.Agents, Bench.Space, HeightField, RoadRibbons);

            float cs = PathV8VisualScale.ChunkMeters;
            Vector3 md = Villagers.Centroid();
            _overviewFocus = new Vector3(md.x, 0f, md.z);   // 对准人群密集处，而不是写死的城镇中心
            PlaceOverviewCamera();
            _ready = true;
        }

        void Start()
        {
            if (autoPlay && Bench == null) BuildAll();
        }

        void Update()
        {
            if (!_ready || _finished || Bench == null) return;
            StepFixed(Time.deltaTime);
        }

        public void StepFixed(float dt)
        {
            if (!_ready || _finished || Bench == null) return;
            float t0 = Bench.Time;
            Bench.Tick(dt);

            if (Bench.Time > t0)
            {
                if (JustHit(t0, Bench.Time, 50f) || JustHit(t0, Bench.Time, 80f) || JustHit(t0, Bench.Time, 110f))
                {
                    SyncRoadHeights();
                    _meshDirty = true;
                }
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
                : (OverviewCam != null ? OverviewCam.transform.position : _overviewFocus);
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

            if (Bench.Time >= BenchDriver120s.Duration)
            {
                Bench.Finish();
                _finished = true;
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

        static bool JustHit(float t0, float t1, float mark) => t0 < mark && t1 >= mark;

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

        void PlaceOverviewCamera()
        {
            Vector3 eye = _overviewFocus + new Vector3(-58f, 108f, -68f);   // ~140m：路网+山体+建筑全局，小人近景交给跟拍机位
            OverviewCam.transform.position = eye;
            OverviewCam.transform.LookAt(_overviewFocus + Vector3.up * 2f);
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
            Villagers.PickFollow(candidate);
            BeginFollow();
            _followActive = true;
            if (OverviewCam != null) OverviewCam.enabled = false;
            if (FollowCam != null) FollowCam.enabled = true;
        }

        void SwitchToOverview()
        {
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

        void OnGUI()
        {
            if (Bench == null || _hideHud) return;
            if (_hud == null)
            {
                _hud = new GUIStyle(GUI.skin.box) { fontSize = 13, alignment = TextAnchor.UpperLeft };
                _hud.normal.textColor = Color.white;
            }

            GUI.Box(new Rect(10, 10, 700, 56),
                string.Format("PathV8 2.5D  t={0:F1}s  hit200={1}%  cum={2}%  seed={3}  chunk={4}m  bld={5}\n真实路带: 双道7.0m / 单道3.5m（与4m土壤格解耦） | 坡度膜: <15°白 / 15-45°黄 / >45°红",
                    Bench.Time, Bench.Pipe.RecentHitRatePercent(), Bench.Pipe.CumHitRatePercent(),
                    Bench.Seed, PathV8VisualScale.ChunkMeters, Bench.Town.AllBuildings.Count), _hud);

            GUI.Box(new Rect(10, 70, 700, 34),
                string.Format("行人  bound={0}/{1}  attached={2}  walking={3}  speed={4:F0}x  视角={5}",
                    Villagers.BoundCount, Bench.Agents.Agents.Count, Villagers.AttachedCount,
                    Villagers.WalkingCount, Villagers.VisualSpeedScale,
                    _followActive && Villagers.FollowLogical != null ? "跟拍 #" + Villagers.FollowLogical.Id : "城镇鸟瞰"), _hud);

            float y = Screen.height - 44f;
            float x = 10f;
            if (GUI.Button(new Rect(x, y, 88, 32), _followActive ? "切回鸟瞰" : "跟拍小人"))
            {
                if (_followActive) SwitchToOverview();
                else SwitchToFollow();
            }
            x += 94f;
            if (GUI.Button(new Rect(x, y, 52, 32), "1x")) Villagers.VisualSpeedScale = 1f;
            x += 56f;
            if (GUI.Button(new Rect(x, y, 52, 32), "5x")) Villagers.VisualSpeedScale = 5f;
            x += 56f;
            if (GUI.Button(new Rect(x, y, 56, 32), "10x")) Villagers.VisualSpeedScale = 10f;
            x += 64f;
            if (GUI.Button(new Rect(x, y, 96, 32), _showPassOverlay ? "坡度膜: 开" : "坡度膜: 关"))
            {
                _showPassOverlay = !_showPassOverlay;
                if (_terrain != null) _terrain.SetShowPassOverlay(_showPassOverlay);
            }
            x += 102f;
            if (GUI.Button(new Rect(x, y, 96, 32), Villagers.ShowPathLines ? "路径线: 开" : "路径线: 关"))
                Villagers.ShowPathLines = !Villagers.ShowPathLines;
            x += 104f;
            if (GUI.Button(new Rect(x, y, 82, 32), "山体突变")) TriggerManualMutation(MutationMode.Mountain);
            x += 86f;
            if (GUI.Button(new Rect(x, y, 82, 32), "天堑突变")) TriggerManualMutation(MutationMode.Chasm);
            x += 86f;
            if (GUI.Button(new Rect(x, y, 82, 32), "道路变更")) TriggerManualMutation(MutationMode.Road);
        }
    }
}
