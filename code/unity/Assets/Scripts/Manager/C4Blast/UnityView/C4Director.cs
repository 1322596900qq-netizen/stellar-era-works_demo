using C4Blast.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>C4 demo 视图总控：程序化生成地形/山体/天平/演员/特效，并负责网格重建节流。</summary>
    public sealed class C4Director : MonoBehaviour
    {
        public C4Simulation Sim { get; private set; }
        public Camera Cam { get; private set; }
        public Light Sun { get; private set; }

        public C4TerrainView TerrainView { get; private set; }
        public C4ScaleView ScaleView { get; private set; }
        public C4ActorViews Actors { get; private set; }
        public C4Hud3D Hud { get; private set; }

        static readonly Vector3[] CamPos =
        {
            new Vector3(58f, 52f, 92f),
            new Vector3(34f, 24f, 62f),
            new Vector3(42f, 30f, 56f),
            new Vector3(57f, 15f, 35f),
            new Vector3(-6f, 36f, 58f)
        };
        static readonly Vector3[] CamLook =
        {
            new Vector3(-2f, 8f, 0f),
            new Vector3(-8f, 11f, 28f),
            new Vector3(0f, 8f, 24f),
            new Vector3(38f, 8f, 18f),
            new Vector3(-8f, 12f, 8f)
        };

        Vector3 _camPos, _camLook;
        Vector3 _camPosFrom, _camLookFrom, _camPosTo, _camLookTo;
        float _camBlend, _camBlendSpeed = 1.4f;
        bool _camBlending;
        float _meshTimer;

        public const float DefaultCamDistance = 112f;
        public float UserCamDistance = DefaultCamDistance;

        public void Boot(C4Simulation sim)
        {
            Sim = sim;
            BuildScene();
        }

        void BuildScene()
        {
            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.72f, 0.82f);
            RenderSettings.ambientEquatorColor = new Color(0.50f, 0.52f, 0.48f);
            RenderSettings.ambientGroundColor = new Color(0.28f, 0.28f, 0.24f);
            RenderSettings.fog = false;

            var camGo = new GameObject("C4_Camera");
            Cam = camGo.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.53f, 0.70f, 0.86f);
            Cam.fieldOfView = 46f;
            Cam.nearClipPlane = 0.3f;
            Cam.farClipPlane = 900f;
            camGo.AddComponent<AudioListener>();

            var sunGo = new GameObject("C4_Sun");
            Sun = sunGo.AddComponent<Light>();
            Sun.type = LightType.Directional;
            Sun.color = new Color(1f, 0.96f, 0.88f);
            Sun.intensity = 1.18f;
            Sun.shadows = LightShadows.Soft;
            sunGo.transform.rotation = Quaternion.Euler(46f, 145f, 0f);

            var terrainGo = new GameObject("C4_TerrainRoot");
            terrainGo.transform.SetParent(transform, false);
            TerrainView = terrainGo.AddComponent<C4TerrainView>();
            TerrainView.Build(Sim);
            TerrainView.SetSceneType(Sim.Scene);

            var scaleGo = new GameObject("C4_ScaleRoot");
            scaleGo.transform.SetParent(transform, false);
            ScaleView = scaleGo.AddComponent<C4ScaleView>();
            ScaleView.Build();

            var actorGo = new GameObject("C4_ActorRoot");
            actorGo.transform.SetParent(transform, false);
            Actors = actorGo.AddComponent<C4ActorViews>();
            Actors.Build(Sim);

            Hud = C4Hud3D.Create(Cam);

            SetCameraPreset(0, true);
            Actors.Sync(0f);
            ScaleView.UpdateView(Sim, Cam);
        }

        public void ApplySceneType(C4SceneType scene)
        {
            TerrainView.SetSceneType(scene);
            TerrainView.RebuildAll(true);
            SetCameraPreset(0, true);
        }

        /// <summary>推进一帧：逻辑 → 网格节流重建 → 演员/天平同步。</summary>
        public void Simulate(float dt)
        {
            Sim.StepFrame(dt);
            _meshTimer += Mathf.Min(0.05f, dt);
            if (_meshTimer >= 0.08f)
            {
                _meshTimer = 0f;
                TerrainView.RebuildAll(false);
            }
            Actors.Sync(Mathf.Min(0.05f, dt));
            ScaleView.UpdateView(Sim, Cam);
            if (Hud != null) Hud.Refresh(Sim, Mathf.Min(0.05f, dt));
            UpdateCamera(dt);
        }

        public void Render()
        {
            if (Cam != null) Cam.Render();
        }

        // =========================================================
        // 相机
        // =========================================================
        public void SetCameraPreset(int idx, bool instant)
        {
            idx = Mathf.Clamp(idx, 0, CamPos.Length - 1);
            _camPosTo = CamPos[idx];
            _camLookTo = CamLook[idx];
            if (instant)
            {
                _camPos = _camPosTo;
                _camLook = _camLookTo;
                _camBlending = false;
                ApplyCameraTransform();
            }
            else
            {
                _camPosFrom = _camPos;
                _camLookFrom = _camLook;
                _camBlend = 0f;
                _camBlending = true;
            }
        }

        public void SetCameraDirect(Vector3 pos, Vector3 look)
        {
            _camBlending = false;
            _camPos = pos;
            _camLook = look;
            ApplyCameraTransform();
        }

        public bool CameraBlending => _camBlending;
        public Vector3 CameraTarget => _camLook;

        void UpdateCamera(float dt)
        {
            if (!_camBlending) return;
            _camBlend += dt * _camBlendSpeed;
            float p = Mathf.Clamp01(_camBlend);
            float e = p * p * (3f - 2f * p);
            _camPos = Vector3.Lerp(_camPosFrom, _camPosTo, e);
            _camLook = Vector3.Lerp(_camLookFrom, _camLookTo, e);
            ApplyCameraTransform();
            if (p >= 1f) _camBlending = false;
        }

        void ApplyCameraTransform()
        {
            if (Cam == null) return;
            Cam.transform.position = _camPos;
            Cam.transform.LookAt(_camLook, Vector3.up);
        }

        public Vector3 CamFocus => _camLook;
    }
}
