using System.Collections.Generic;
using ExcavationV82.Core;
using ExcavationV82.Simulation;
using ExcavationV82.UnityView;
using UnityEngine;

/// <summary>
/// 挖掘展示导演：复用 v8.2 的高度场挖掘模拟（切坡/基坑、挖掘机装车、卡车运土、堆土整形、导航重规划），
/// 只把原来写死的压测机位换成可环绕的展示相机，并补上重播 / 模式 / 车队 / 倍速 / 坡度图层控制。
/// </summary>
public sealed class ExcavationShowcaseDirector : MonoBehaviour
{
    public DigMode mode = DigMode.Cut;
    public FleetMode fleet = FleetMode.Mix;
    public float speed = 8f;
    public bool paused;
    public bool autoOrbit = true;
    // 任务书要求验收时默认开启红黄通路膜：<15° 不上色、15~45° 黄、>45° 红
    public bool showOverlay = true;

    public ExcavationSimulation Sim { get; private set; }
    public Camera Cam { get; private set; }
    public ExcavationTerrainView TerrainView { get; private set; }
    public float MaxObservedTruckPitchDeg { get; private set; }
    public int Restarts { get; private set; }

    Transform _worldRoot;
    VehicleView _excavatorView;
    readonly List<VehicleView> _truckViews = new List<VehicleView>();
    ShowcaseOrbitCamera _orbit;
    float _meshAcc;
    bool _built;

    public float Progress01 => Sim != null ? Sim.Progress01 : 0f;
    public float DugVolume => Sim != null ? Sim.DugVolume : 0f;
    public float DumpedVolume => Sim != null ? Sim.DumpedVolume : 0f;
    public int ReplanCount => Sim != null ? Sim.Terrain.ReplanCount : 0;
    public bool Finished => Sim != null && Sim.Finished;

    public int Trips
    {
        get
        {
            if (Sim == null) return 0;
            int n = 0;
            for (int i = 0; i < Sim.Trucks.Count; i++) n += Sim.Trucks[i].Trips;
            return n;
        }
    }

    public string ModeName => mode == DigMode.Cut ? "切坡开挖" : "分层基坑";
    public string FleetName
    {
        get
        {
            if (fleet == FleetMode.Pickup) return "小自卸 ×4";
            if (fleet == FleetMode.Mega) return "巨型 797F ×2";
            return "混合车队 ×4";
        }
    }

    public string StageLine
    {
        get
        {
            if (Sim == null) return "";
            if (Sim.Finished) return "开挖完成 · 点「重新开挖」重播";
            switch (Sim.Excavator.State)
            {
                case ExcState.MoveToDig: return "挖掘机前往开挖面（沿导航路径）";
                case ExcState.Digging: return "挖掘机下铲 · 土体按 60° 边坡即时塌落";
                case ExcState.WaitTruck: return "等待卡车进入机械臂作业半径";
                case ExcState.Pouring: return "装车中 · 土方转入车斗";
                case ExcState.Done: return "开挖面已完成 · 等待最后一车卸土";
                default: return "";
            }
        }
    }

    void Awake()
    {
        Build();
    }

    void Build()
    {
        if (_built) return;
        _built = true;
        BuildEnvironment();
        BuildCamera();
        ResetSim(false);
    }

    void BuildEnvironment()
    {
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.56f, 0.60f, 0.66f);
        RenderSettings.ambientEquatorColor = new Color(0.44f, 0.42f, 0.35f);
        RenderSettings.ambientGroundColor = new Color(0.26f, 0.24f, 0.19f);
        RenderSettings.fog = true;
        RenderSettings.fogMode = FogMode.Linear;
        RenderSettings.fogColor = new Color(0.55f, 0.72f, 0.88f);
        RenderSettings.fogStartDistance = 190f;
        RenderSettings.fogEndDistance = 460f;

        var sun = new GameObject("ExcavationSun");
        var light = sun.AddComponent<Light>();
        light.type = LightType.Directional;
        light.color = new Color(1f, 0.96f, 0.88f);
        light.intensity = 1.0f;
        light.shadows = LightShadows.Soft;
        light.shadowStrength = 0.70f;
        sun.transform.rotation = Quaternion.Euler(44f, -30f, 0f);
    }

    void BuildCamera()
    {
        var go = new GameObject("ExcavationCamera");
        Cam = go.AddComponent<Camera>();
        Cam.tag = "MainCamera";
        Cam.clearFlags = CameraClearFlags.SolidColor;
        Cam.backgroundColor = new Color(0.55f, 0.72f, 0.88f);
        Cam.nearClipPlane = 0.3f;
        Cam.farClipPlane = 600f;
        Cam.fieldOfView = 45f;
        go.AddComponent<AudioListener>();

        _orbit = go.AddComponent<ShowcaseOrbitCamera>();
        _orbit.minDistance = 24f;
        _orbit.maxDistance = 260f;
        _orbit.minPitch = 12f;
        _orbit.maxPitch = 80f;
        _orbit.uiBlockRect = new Rect(24f, 22f, 500f, 500f);
        FrameCamera();
    }

    void FrameCamera()
    {
        if (_orbit == null) return;
        if (mode == DigMode.Cut)
        {
            // 工程全景：山体（中心 -28,-4，底径 44m）+ 倾倒区（x8..36, z-12..16）必须同框，
            // 否则「卡车爬坡卸土、堆土长高」这些证据全在画面外（上一版的致命错误）。
            // 目标点左移 15m，让内容包围盒落在左侧面板右边的 677..1719px，不被 HUD 盖住。
            Vector3 focus = new Vector3(-16f, 0f, 11f);
            _orbit.Frame(focus, 66f, 41.5f, 31f);
        }
        else
        {
            // 基坑：坑区 x-40..-12 / z20..48，三层台阶最深 6.9m。上一版机位从北侧看，
            // 山体横在相机和基坑之间、把坑底挡掉一半；改成南侧 yaw138.5 俯视，
            // 坑在近景，山体与土场退到背景，四要素互不遮挡。
            Vector3 pit = new Vector3(-24f, 2f, 30f);
            _orbit.Frame(pit, 70f, 138.5f, 41f);
        }
    }

    void ResetSim(bool countRestart)
    {
        if (countRestart) Restarts++;

        if (_worldRoot != null) Destroy(_worldRoot.gameObject);
        _worldRoot = new GameObject("ExcavationWorld_" + Restarts).transform;
        _worldRoot.SetParent(transform, false);

        Sim = new ExcavationSimulation();
        Sim.Reset(mode, fleet);
        Sim.Speed = speed;
        Sim.ShowOverlay = showOverlay;

        var terrainGo = new GameObject("Terrain");
        terrainGo.transform.SetParent(_worldRoot, false);
        TerrainView = terrainGo.AddComponent<ExcavationTerrainView>();
        TerrainView.Build(Sim);
        TerrainView.SetOverlay(showOverlay);

        var vehRoot = new GameObject("Vehicles").transform;
        vehRoot.SetParent(_worldRoot, false);
        _excavatorView = ProceduralMiningVehicles.SpawnFbx(vehRoot, "Excavator_Heavy_LOD0");
        _truckViews.Clear();
        for (int i = 0; i < Sim.Trucks.Count; i++)
        {
            TruckUnit tr = Sim.Trucks[i];
            var v = ProceduralMiningVehicles.SpawnFbx(vehRoot, tr.IsMega ? "Truck_Mega797F_LOD0" : "Truck_PickupDump_LOD0");
            if (v != null && v.Root != null) v.Root.name = tr.Name;
            _truckViews.Add(v);
        }

        MaxObservedTruckPitchDeg = 0f;
        _meshAcc = 0f;
        paused = false;
    }

    public void Replay()
    {
        ResetSim(true);
        FrameCamera();
    }

    public void SetMode(DigMode m)
    {
        mode = m;
        ResetSim(true);
        FrameCamera();
    }

    public void ToggleMode()
    {
        SetMode(mode == DigMode.Cut ? DigMode.Pit : DigMode.Cut);
    }

    public void SetFleet(FleetMode f)
    {
        fleet = f;
        ResetSim(true);
    }

    public void CycleFleet()
    {
        if (fleet == FleetMode.Mix) fleet = FleetMode.Pickup;
        else if (fleet == FleetMode.Pickup) fleet = FleetMode.Mega;
        else fleet = FleetMode.Mix;
        ResetSim(true);
    }

    public void SetSpeed(float s)
    {
        speed = Mathf.Clamp(s, 1f, 20f);
        if (Sim != null) Sim.Speed = speed;
    }

    void Update()
    {
        if (Sim == null) return;
        float dt = Mathf.Min(Time.deltaTime, 0.05f);

        if (!paused && !Sim.Finished)
        {
            Sim.Speed = speed;
            Sim.Step(dt);
            SyncVehicles();
            _meshAcc += dt;
            if (_meshAcc >= 0.08f)
            {
                _meshAcc = 0f;
                TerrainView.Rebuild();
                TerrainView.SetOverlay(showOverlay);
            }
        }

        if (_orbit != null && _orbit.IsUserInteracting) autoOrbit = false;
        if (autoOrbit && _orbit != null) _orbit.yaw += dt * 2.2f;
    }

    void SyncVehicles()
    {
        if (_excavatorView != null)
            ProceduralMiningVehicles.SyncExcavator(_excavatorView, Sim.Excavator, Sim.Terrain);

        for (int i = 0; i < _truckViews.Count && i < Sim.Trucks.Count; i++)
        {
            if (_truckViews[i] == null) continue;
            ProceduralMiningVehicles.SyncTruck(_truckViews[i], Sim.Trucks[i], Sim.Terrain);
            float pitch = Mathf.Abs(_truckViews[i].LastPitchDeg);
            if (pitch > MaxObservedTruckPitchDeg) MaxObservedTruckPitchDeg = pitch;
        }
    }

    public void SetOverlay(bool on)
    {
        showOverlay = on;
        if (TerrainView != null) TerrainView.SetOverlay(on);
    }

    /// <summary>无人值守验收：把整轮开挖快进到结束（仅截图/视频用，正常播放不走这里）。</summary>
    public void FastForward()
    {
        if (Sim == null) return;
        float oldSpeed = Sim.Speed;
        Sim.Speed = 1f;
        // 0.1s 步长、最多 8000 步 = 800 秒模拟时间，足够跑完整轮开挖与最后一车卸土
        for (int i = 0; i < 8000 && !Sim.Finished; i++) Sim.Step(0.1f);
        Sim.Speed = oldSpeed;
        SyncVehicles();
        TerrainView.Rebuild();
        TerrainView.SetOverlay(showOverlay);
        paused = true;
    }

    /// <summary>无人值守验收：快进到指定进度（0~1），用来抓「开挖中」的台阶形态。</summary>
    public void FastForwardTo(float progress01)
    {
        if (Sim == null) return;
        float oldSpeed = Sim.Speed;
        Sim.Speed = 1f;
        // 0.1s 步长最多 24000 步 = 2400 秒模拟时间（分层基坑总方量约 3400m³，按实际挖掘速度需要约 1500 秒）
        for (int i = 0; i < 24000 && !Sim.Finished && Sim.Progress01 < progress01; i++) Sim.Step(0.1f);
        Sim.Speed = oldSpeed;
        SyncVehicles();
        TerrainView.Rebuild();
        TerrainView.SetOverlay(showOverlay);
        _meshAcc = 0f;
    }
}
