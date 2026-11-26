using System.Collections.Generic;
using ExcavationV82.Core;
using ExcavationV82.Simulation;
using UnityEngine;

namespace ExcavationV82.UnityView
{
    public sealed class ExcavationV82Director : MonoBehaviour
    {
        public ExcavationSimulation Sim { get; private set; }
        public Camera Cam { get; private set; }
        public ExcavationTerrainView TerrainView { get; private set; }
        public float MaxObservedTruckPitchDeg { get; private set; }

        VehicleView _excView;
        readonly List<VehicleView> _truckViews = new List<VehicleView>();
        float _meshAcc;
        bool _ready;

        public void Build(DigMode mode, FleetMode fleet, float speed = 20f)
        {
            Sim = new ExcavationSimulation();
            Sim.Reset(mode, fleet);
            Sim.Speed = speed;
            Sim.ShowOverlay = true;
            MaxObservedTruckPitchDeg = 0f;

            BuildLighting();
            BuildCamera();

            var terrainGo = new GameObject("Terrain");
            TerrainView = terrainGo.AddComponent<ExcavationTerrainView>();
            TerrainView.Build(Sim);
            TerrainView.SetOverlay(true);

            var vehRoot = new GameObject("Vehicles").transform;
            _excView = ProceduralMiningVehicles.SpawnFbx(vehRoot, "Excavator_Heavy_LOD0");
            _truckViews.Clear();
            foreach (var tr in Sim.Trucks)
            {
                var v = ProceduralMiningVehicles.SpawnFbx(vehRoot, tr.IsMega ? "Truck_Mega797F_LOD0" : "Truck_PickupDump_LOD0");
                if (v?.Root != null) v.Root.name = tr.Name;
                _truckViews.Add(v);
            }

            PlaceCamera();
            _ready = true;
        }

        void BuildLighting()
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.55f, 0.58f, 0.62f);
            RenderSettings.ambientEquatorColor = new Color(0.45f, 0.42f, 0.35f);
            RenderSettings.ambientGroundColor = new Color(0.28f, 0.25f, 0.2f);
            var sun = new GameObject("Sun");
            var light = sun.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = new Color(1f, 0.96f, 0.88f);
            light.intensity = 0.95f;
            sun.transform.rotation = Quaternion.Euler(42f, -28f, 0f);
        }

        void BuildCamera()
        {
            var go = new GameObject("ExcavationCam");
            Cam = go.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.55f, 0.72f, 0.88f);
            Cam.nearClipPlane = 0.3f;
            Cam.farClipPlane = 500f;
            Cam.fieldOfView = 45f;
            go.AddComponent<AudioListener>();
        }

        void PlaceCamera()
        {
            // Mid-close: dig front + dump pile
            // 山体中心 (13,19) 与倾倒区同框，保证整座山入画
            Vector3 mountain = new Vector3(ExcavationConstants.GridToWorldX(13), 6f, ExcavationConstants.GridToWorldZ(19));
            Vector3 dump = new Vector3(ExcavationConstants.GridToWorldX(28), 4f, ExcavationConstants.GridToWorldZ(20));
            Vector3 focus = (mountain + dump) * 0.5f;
            Cam.transform.position = focus + new Vector3(-78f, 62f, -88f);
            Cam.transform.LookAt(focus);
            Cam.fieldOfView = 48f;
        }

        public void StepFixed(float dt)
        {
            if (!_ready || Sim == null) return;
            Sim.Step(dt);
            if (_excView != null) ProceduralMiningVehicles.SyncExcavator(_excView, Sim.Excavator, Sim.Terrain);
            for (int i = 0; i < _truckViews.Count && i < Sim.Trucks.Count; i++)
            {
                if (_truckViews[i] == null) continue;
                ProceduralMiningVehicles.SyncTruck(_truckViews[i], Sim.Trucks[i], Sim.Terrain);
                float absPitch = Mathf.Abs(_truckViews[i].LastPitchDeg);
                if (absPitch > MaxObservedTruckPitchDeg) MaxObservedTruckPitchDeg = absPitch;
            }

            _meshAcc += dt;
            if (_meshAcc >= 0.08f)
            {
                _meshAcc = 0;
                TerrainView.Rebuild();
                TerrainView.SetOverlay(Sim.ShowOverlay);
            }
            PlaceCamera();
        }
    }
}
