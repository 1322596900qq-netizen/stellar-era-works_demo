// BuildV7.1 · 平原 16 栋同屏：蓝图 → 同步建造 → 开门 → 小人进屋
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using BuildV7;

namespace BuildV71
{
    public class Pack16DemoDirector : MonoBehaviour
    {
        public float blueprintDuration = 5f;
        public float buildDuration = 18f;
        public float doorDelay = 0.8f;
        public float walkDuration = 5f;
        public float totalDuration = 32f;
        public bool autoPlay = true;

        public Camera Cam { get; private set; }
        public float Elapsed { get; private set; }
        public float Progress { get; private set; }
        public bool BlueprintEnabled { get; private set; } = true;

        readonly List<MedievalBuilding> _buildings = new List<MedievalBuilding>();
        readonly List<VillagerDemoActor> _villagers = new List<VillagerDemoActor>();
        bool _doorTriggered, _walkTriggered, _completed;

        // 4×4 平原排布间距
        const float CellX = 16f, CellZ = 14f;

        public IReadOnlyList<MedievalBuilding> Buildings => _buildings;

        public void BuildAll()
        {
            BuildV7Palette.ClearCache();
            ClearOld();
            BuildEnvironment();
            BuildCamera();
            PlaceBuildings();
            PlaceVillagers();
            ApplyState(0f, true);
        }

        void ClearOld()
        {
            for (int i = transform.childCount - 1; i >= 0; i--)
                DestroyImmediate(transform.GetChild(i).gameObject);
            _buildings.Clear();
            _villagers.Clear();
            _doorTriggered = _walkTriggered = _completed = false;
        }

        void BuildEnvironment()
        {
            var ground = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            ground.name = "GrassPlain";
            DestroyImmediate(ground.GetComponent<Collider>());
            ground.transform.SetParent(transform, false);
            ground.transform.localPosition = new Vector3(0f, -0.25f, 0f);
            ground.transform.localScale = new Vector3(160f, 0.25f, 160f);
            var gmr = ground.GetComponent<MeshRenderer>();
            gmr.sharedMaterial = BuildV7Palette.Get("grass");
            gmr.shadowCastingMode = ShadowCastingMode.Off;

            // 1:1 色值校准：明亮三向环境光 + 淡天蓝雾（对齐 calibrated JS）
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.55f, 0.54f, 0.51f);
            RenderSettings.ambientEquatorColor = new Color(0.46f, 0.48f, 0.45f);
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.38f, 0.28f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogColor = new Color(0.64f, 0.78f, 0.85f);
            RenderSettings.fogDensity = 0.0035f;

            var sunGo = new GameObject("Sun");
            sunGo.transform.SetParent(transform, false);
            sunGo.transform.rotation = Quaternion.Euler(42f, -35f, 0f);
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.96f, 0.88f);
            sun.intensity = 0.72f;
            sun.shadows = LightShadows.Soft;
            RenderSettings.sun = sun;
        }

        void BuildCamera()
        {
            var camGo = new GameObject("Pack16Cam");
            camGo.transform.SetParent(transform, false);
            Cam = camGo.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.64f, 0.78f, 0.85f); // #a3c6d4
            Cam.fieldOfView = 40f;
            Cam.nearClipPlane = 0.3f;
            Cam.farClipPlane = 400f;
            camGo.AddComponent<BuildV7ToneMapper>();
            PoseOverview();
        }

        public void PoseOverview()
        {
            if (Cam == null) return;
            Cam.transform.position = new Vector3(8f, 48f, -62f);
            Cam.transform.rotation = Quaternion.LookRotation(new Vector3(0f, 4f, 0f) - Cam.transform.position, Vector3.up);
            Cam.fieldOfView = 42f;
        }

        public void PoseCloseup(int index)
        {
            if (Cam == null || index < 0 || index >= _buildings.Count) return;
            var b = _buildings[index];
            // 略抬视角、斜前方拉开，保证整栋轮廓入画（含烟囱/侧梯）
            float span = Mathf.Max(b.footprintW, b.footprintD);
            float dist = Mathf.Max(14f, span * 2.1f);
            Vector3 c = b.transform.position + Vector3.up * (b.totalHeight * 0.42f);
            Vector3 pos = c + new Vector3(dist * 0.42f, Mathf.Max(4.5f, b.totalHeight * 0.72f), -dist);
            Cam.transform.position = pos;
            Cam.transform.rotation = Quaternion.LookRotation(c - pos, Vector3.up);
            Cam.fieldOfView = 32f;
        }

        void PlaceBuildings()
        {
            for (int i = 0; i < MedievalCatalog.All.Length; i++)
            {
                int row = i / 4, col = i % 4;
                float x = (col - 1.5f) * CellX;
                float z = (1.5f - row) * CellZ;
                var go = new GameObject(MedievalCatalog.All[i].name);
                go.transform.SetParent(transform, false);
                go.transform.localPosition = new Vector3(x, 0f, z);
                var b = go.AddComponent<MedievalBuilding>();
                b.assetIndex = i;
                b.Build();
                _buildings.Add(b);
            }
        }

        void PlaceVillagers()
        {
            for (int i = 0; i < _buildings.Count; i++)
            {
                var b = _buildings[i];
                var vGo = new GameObject("Villager_" + i);
                vGo.transform.SetParent(transform, false);
                var v = vGo.AddComponent<VillagerDemoActor>();
                v.EnsureLoaded();
                Vector3 door = b.DoorWorldPos();
                Vector3 outP = door + b.transform.forward * 3.2f + b.transform.right * 0.4f;
                outP.y = 0f;
                Vector3 doorFront = door + b.transform.forward * 0.6f; doorFront.y = 0f;
                Vector3 inside = door - b.transform.forward * 1.6f; inside.y = 0f;
                v.PlaceAt(outP, Quaternion.LookRotation((doorFront - outP).normalized, Vector3.up).eulerAngles.y);
                v.SetPath(outP, doorFront, inside);
                _villagers.Add(v);
            }
        }

        public void Step(float dt)
        {
            if (!autoPlay && dt <= 0f) return;
            Elapsed += dt;
            float t = Elapsed;
            float buildStart = blueprintDuration;
            float buildEnd = buildStart + buildDuration;
            float doorT = buildEnd + doorDelay;
            float walkT = doorT + 0.4f;

            if (t < buildStart)
            {
                Progress = 0f;
                ApplyState(0f, BlueprintEnabled);
            }
            else if (t < buildEnd)
            {
                float u = (t - buildStart) / buildDuration;
                Progress = Mathf.Clamp01(u) * 100f;
                ApplyState(Progress, BlueprintEnabled && Progress < 100f);
            }
            else
            {
                Progress = 100f;
                ApplyState(100f, false);
                if (!_doorTriggered && t >= doorT)
                {
                    _doorTriggered = true;
                    for (int i = 0; i < _buildings.Count; i++) _buildings[i].SetDoorsOpen(true);
                }
                if (!_walkTriggered && t >= walkT)
                {
                    _walkTriggered = true;
                    for (int i = 0; i < _villagers.Count; i++) _villagers[i].BeginWalk();
                }
                _completed = true;
            }

            for (int i = 0; i < _buildings.Count; i++)
                _buildings[i].TickDynamics(dt, Elapsed);
            for (int i = 0; i < _villagers.Count; i++)
                _villagers[i].Tick(dt, Elapsed, walkDuration);
        }

        void ApplyState(float pct, bool blueprint)
        {
            for (int i = 0; i < _buildings.Count; i++)
                _buildings[i].UpdateBuildState(pct, blueprint);
        }

        void Update()
        {
            if (autoPlay) Step(Time.deltaTime);
        }
    }
}
