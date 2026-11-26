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
        /// <summary>独立全景相机（15~45s 全程稳定鸟瞰，绝不中途跳切到跟随视角）。</summary>
        public Camera OverviewCam { get; private set; }
        /// <summary>独立跟随相机（30~60s 全程平滑第三人称跟随同一名活跃小人）。</summary>
        public Camera FollowCam { get; private set; }
        /// <summary>兼容旧引用，默认指向 OverviewCam。</summary>
        public Camera Cam => OverviewCam;

        public PathV8HeightField HeightField { get; private set; }
        public PathV8VillagerView Villagers { get; private set; }

        PathV8TerrainMesh _terrain;
        bool _ready, _finished;
        float _meshDirtyAcc;
        bool _meshDirty;
        Vector3 _overviewFocus;
        GUIStyle _hud;

        // 跟随相机偏移：距小人约 7.7m，便于清晰验收双腿迈步、交替摆臂与脚底贴地效果
        static readonly Vector3 FollowCamOffset = new Vector3(-4.8f, 2.8f, -5.4f);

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
            Bench.Mutator.FocusRadius = 52f;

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

            // 2.5D terrain mesh with built-in medieval dirt road + 30% slope passability projection
            // (<15° White, 15°~45° Yellow, >45° Red) & anti-aliased 4m surface grid.
            var terrainGo = new GameObject("Terrain25D");
            _terrain = terrainGo.AddComponent<PathV8TerrainMesh>();
            _terrain.Build(Bench.Space, HeightField);

            var bldGo = new GameObject("BuildingsV7");
            bldGo.AddComponent<PathV8BuildingSpawner>().Spawn(Bench.Town, HeightField);

            var villGo = new GameObject("VillagerView");
            Villagers = villGo.AddComponent<PathV8VillagerView>();
            Villagers.Build(Bench.Agents, Bench.Space, HeightField);

            float cs = PathV8VisualScale.ChunkMeters;
            _overviewFocus = new Vector3(focus * cs, 4f, (focus + 10) * cs);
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
            }

            Vector3 activeCamPos = (Villagers.FollowLogical != null && FollowCam != null)
                ? FollowCam.transform.position
                : (OverviewCam != null ? OverviewCam.transform.position : _overviewFocus);
            Villagers.Tick(dt, activeCamPos, animCullDist: 95f);
            UpdateFollowCamera(dt);

            if (Bench.Time >= BenchDriver120s.Duration)
            {
                Bench.Finish();
                _finished = true;
            }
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
            RenderSettings.ambientSkyColor = new Color(0.58f, 0.62f, 0.66f);
            RenderSettings.ambientEquatorColor = new Color(0.45f, 0.47f, 0.42f);
            RenderSettings.ambientGroundColor = new Color(0.28f, 0.30f, 0.24f);
            var sun = new GameObject("Sun");
            var light = sun.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = new Color(1f, 0.96f, 0.88f);
            light.intensity = 0.90f;
            light.shadows = LightShadows.Soft;
            sun.transform.rotation = Quaternion.Euler(44f, -35f, 0f);
        }

        void BuildCameras()
        {
            var ovGo = new GameObject("PathV8_OverviewCam");
            OverviewCam = ovGo.AddComponent<Camera>();
            OverviewCam.nearClipPlane = 0.5f;
            OverviewCam.farClipPlane = 2500f;
            OverviewCam.fieldOfView = 40f;
            OverviewCam.clearFlags = CameraClearFlags.SolidColor;
            OverviewCam.backgroundColor = new Color(0.55f, 0.72f, 0.88f);
            ovGo.AddComponent<AudioListener>();

            var flGo = new GameObject("PathV8_FollowCam");
            FollowCam = flGo.AddComponent<Camera>();
            FollowCam.nearClipPlane = 0.2f;
            FollowCam.farClipPlane = 1800f;
            FollowCam.fieldOfView = 42f;
            FollowCam.clearFlags = CameraClearFlags.SolidColor;
            FollowCam.backgroundColor = new Color(0.55f, 0.72f, 0.88f);
            FollowCam.enabled = false; // Rendered explicitly on-demand during capture
        }

        void PlaceOverviewCamera()
        {
            Vector3 eye = _overviewFocus + new Vector3(-125f, 100f, -145f);
            OverviewCam.transform.position = eye;
            OverviewCam.transform.LookAt(_overviewFocus + Vector3.up * 6f);
        }

        public void BeginFollow()
        {
            if (Villagers.FollowLogical == null)
            {
                var candidate = Villagers.PickActiveVisualMover(Bench.Agents.PickActiveMover());
                Villagers.PickFollow(candidate);
            }
            // Snap FollowCam cleanly once at t=30s so it starts right behind the villager (no fly-in jump!)
            Vector3 target = Villagers.FollowWorldPos;
            FollowCam.transform.position = target + FollowCamOffset;
            FollowCam.transform.LookAt(target + Vector3.up * 1.15f);
        }

        void UpdateFollowCamera(float dt)
        {
            if (FollowCam == null || Villagers.FollowLogical == null) return;
            Vector3 target = Villagers.FollowWorldPos;
            Vector3 eye = target + FollowCamOffset;
            // Keep camera safely above local terrain surface
            float camGround = HeightField.SampleWorld(eye.x, eye.z) + 1.5f;
            if (eye.y < camGround) eye.y = camGround;
            FollowCam.transform.position = Vector3.Lerp(FollowCam.transform.position, eye, 1f - Mathf.Exp(-6f * dt));
            Vector3 look = target + Vector3.up * 1.1f;
            Vector3 dir = look - FollowCam.transform.position;
            if (dir.sqrMagnitude > 0.001f)
            {
                var rot = Quaternion.LookRotation(dir.normalized, Vector3.up);
                FollowCam.transform.rotation = Quaternion.Slerp(FollowCam.transform.rotation, rot, 1f - Mathf.Exp(-7f * dt));
            }
        }

        void OnGUI()
        {
            if (Bench == null) return;
            if (_hud == null)
            {
                _hud = new GUIStyle(GUI.skin.box) { fontSize = 13, alignment = TextAnchor.UpperLeft };
                _hud.normal.textColor = Color.white;
            }
            GUI.Box(new Rect(10, 10, 660, 56),
                string.Format("PathV8 2.5D  t={0:F1}s  hit200={1}%  cum={2}%  seed={3}  chunk={4}m\nSlope 30% Overlay: <15deg White | 15-45deg Yellow | >45deg Red (4m surface grid)",
                    Bench.Time, Bench.Pipe.RecentHitRatePercent(), Bench.Pipe.CumHitRatePercent(),
                    Bench.Seed, PathV8VisualScale.ChunkMeters), _hud);
        }
    }
}
