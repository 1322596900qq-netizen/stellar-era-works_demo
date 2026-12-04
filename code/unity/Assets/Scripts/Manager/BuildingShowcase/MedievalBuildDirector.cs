using UnityEngine;
using UnityEngine.Rendering;
using BuildV7;
using BuildV71;

/// <summary>
/// 建筑大类 ② 中世纪 16 建筑：16 栋石木建筑按 4×4 街区排布，
/// 支持「逐步」（一栋接一栋）与「同步」两种建造节奏；每栋完工后村民开门进屋、停留再出屋。
/// 建筑几何来自 BuildV7.1 的 MedievalBuilding（与 Pack16 已验收资产同一套）。
/// </summary>
public class MedievalBuildDirector : BuildShowcaseBase
{
    public enum BuildMode { Sequential = 0, Simultaneous = 1 }

    [Header("时间线（秒）")]
    public BuildMode mode = BuildMode.Sequential;
    public float blueprintDuration = 3f;
    public float perBuildingDuration = 4.2f;
    public float sequentialStep = 1.05f;
    public float simultaneousDuration = 14f;

    [Header("蓝图")]
    public bool blueprintEnabled = true;

    public const int Count = 16;
    const float CellX = 16f;
    const float CellZ = 14f;

    readonly MedievalBuilding[] _buildings = new MedievalBuilding[Count];
    readonly BuildingVisitor[] _visitors = new BuildingVisitor[Count];
    readonly bool[] _begun = new bool[Count];

    Transform _content;

    public override string Title { get { return "中世纪 16 建筑"; } }
    public override string Subtitle { get { return "16 款石木建筑逐步落成 · 每栋完工即有村民进出"; } }
    public override bool BlueprintOn { get { return blueprintEnabled; } }
    public override int BuildingCount { get { return Count; } }

    public override int VisitorCount
    {
        get
        {
            int n = 0;
            for (int i = 0; i < _visitors.Length; i++) if (_visitors[i] != null) n++;
            return n;
        }
    }

    public override float BuildProgress
    {
        get
        {
            float sum = 0f;
            int n = 0;
            for (int i = 0; i < _buildings.Length; i++)
                if (_buildings[i] != null) { sum += _buildings[i].buildProgress; n++; }
            return n > 0 ? sum / n : 0f;
        }
    }

    public float TotalDuration
    {
        get
        {
            return mode == BuildMode.Sequential
                ? blueprintDuration + (Count - 1) * sequentialStep + perBuildingDuration
                : blueprintDuration + simultaneousDuration;
        }
    }

    public override string ModeButtonLabel
    {
        get { return mode == BuildMode.Sequential ? "切换：同步建造" : "切换：逐步建造"; }
    }

    public override string StageLine
    {
        get
        {
            if (Elapsed < blueprintDuration) return "等待开工 · 16 栋蓝图已就位";

            int building = 0, done = 0;
            for (int i = 0; i < _buildings.Length; i++)
            {
                if (_buildings[i] == null) continue;
                float p = _buildings[i].buildProgress;
                if (p >= 100f) done++;
                else if (p > 0f) building = i;
            }

            if (done >= Count) return "16 栋全部完工 · 村民进出中";

            if (mode == BuildMode.Sequential)
            {
                if (_buildings[building] == null) return "";
                var info = MedievalCatalog.All[building];
                return "第 " + (building + 1) + "/16 栋 · " + info.name +
                       " · " + Mathf.RoundToInt(_buildings[building].buildProgress) + "%";
            }
            return "同步建造 · 平均 " + Mathf.RoundToInt(BuildProgress) + "%";
        }
    }

    public override string StatsLine
    {
        get
        {
            int done = 0;
            for (int i = 0; i < _buildings.Length; i++)
                if (_buildings[i] != null && _buildings[i].buildProgress >= 100f) done++;
            return "已完工 " + done + "/16  ·  在场村民 " + VisitorCount +
                   "  ·  模式 " + (mode == BuildMode.Sequential ? "逐步" : "同步");
        }
    }

    protected override void Start()
    {
        Rebuild();
    }

    public override void Replay()
    {
        Rebuild();
    }

    void Rebuild()
    {
        Elapsed = 0f;
        BuildComplete = false;

        if (_content != null) Destroy(_content.gameObject);
        for (int i = 0; i < Count; i++)
        {
            _buildings[i] = null;
            _visitors[i] = null;
            _begun[i] = false;
        }

        var root = new GameObject("MedievalBuildContent");
        root.transform.SetParent(transform, false);
        _content = root.transform;

        BuildV7Palette.ClearCache();
        BuildEnvironment(_content);
        PlaceBuildings();
        PlaceVisitors();

        if (viewCamera != null)
        {
            viewCamera.fieldOfView = 40f;
            viewCamera.clearFlags = CameraClearFlags.SolidColor;
            viewCamera.backgroundColor = new Color(0.64f, 0.78f, 0.85f);
        }
        if (orbit != null) orbit.Frame(new Vector3(0f, 2.2f, 0f), 76f, 200f, 19f);

        ApplyAll(0f, true);
    }

    void BuildEnvironment(Transform parent)
    {
        var ground = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        ground.name = "GrassPlain";
        DestroyImmediate(ground.GetComponent<Collider>());
        ground.transform.SetParent(parent, false);
        ground.transform.localPosition = new Vector3(0f, -0.25f, 0f);
        ground.transform.localScale = new Vector3(160f, 0.25f, 160f);
        var gmr = ground.GetComponent<MeshRenderer>();
        gmr.sharedMaterial = BuildV7Palette.Get("grass");
        gmr.shadowCastingMode = ShadowCastingMode.Off;
        gmr.receiveShadows = true;

        var sunGo = new GameObject("Sun");
        sunGo.transform.SetParent(parent, false);
        sunGo.transform.rotation = Quaternion.Euler(42f, -35f, 0f);
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.96f, 0.88f);
        sun.intensity = 0.82f;
        sun.shadows = LightShadows.Soft;
        sun.shadowStrength = 0.70f;
        RenderSettings.sun = sun;

        var fillGo = new GameObject("Fill");
        fillGo.transform.SetParent(parent, false);
        fillGo.transform.rotation = Quaternion.Euler(24f, 148f, 0f);
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.70f, 0.80f, 0.95f);
        fill.intensity = 0.34f;
        fill.shadows = LightShadows.None;

        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.55f, 0.54f, 0.51f);
        RenderSettings.ambientEquatorColor = new Color(0.46f, 0.48f, 0.45f);
        RenderSettings.ambientGroundColor = new Color(0.32f, 0.38f, 0.28f);
        RenderSettings.fog = true;
        RenderSettings.fogMode = FogMode.ExponentialSquared;
        RenderSettings.fogColor = new Color(0.64f, 0.78f, 0.85f);
        RenderSettings.fogDensity = 0.0028f;
    }

    void PlaceBuildings()
    {
        for (int i = 0; i < Count; i++)
        {
            int row = i / 4, col = i % 4;
            float x = (col - 1.5f) * CellX;
            float z = (1.5f - row) * CellZ;

            var go = new GameObject(MedievalCatalog.All[i].name);
            go.transform.SetParent(_content, false);
            go.transform.localPosition = new Vector3(x, 0f, z);

            var b = go.AddComponent<MedievalBuilding>();
            b.assetIndex = i;
            b.Build();
            _buildings[i] = b;
        }
    }

    void PlaceVisitors()
    {
        for (int i = 0; i < Count; i++)
        {
            MedievalBuilding b = _buildings[i];
            if (b == null) continue;

            Vector3 door = b.DoorWorldPos();
            Vector3 center = b.transform.position;
            Vector3 outward = door - center;
            outward.y = 0f;
            if (outward.sqrMagnitude < 1e-4f) outward = b.transform.forward;
            outward.Normalize();

            Vector3 tangent = Vector3.Cross(Vector3.up, outward).normalized;
            float half = Mathf.Abs(outward.x) > Mathf.Abs(outward.z) ? b.footprintW * 0.5f : b.footprintD * 0.5f;
            float lateral = Vector3.Dot(door - center, tangent);
            Vector3 doorCenter = center + tangent * lateral + outward * half;
            doorCenter.y = 0f;

            Vector3 away = doorCenter + outward * 3.5f + tangent * 0.6f;
            Vector3[] path = BuildVisitorPath(b, doorCenter, outward, away);

            GameObject host = VillagerRoster.Spawn(i, _content, away, 0f, out _, out _);
            if (host == null) continue;

            Vector3 look = doorCenter - away;
            look.y = 0f;
            if (look.sqrMagnitude > 1e-4f)
                host.transform.rotation = Quaternion.LookRotation(look.normalized, Vector3.up);

            var gait = host.AddComponent<VillagerGaitView>();
            gait.phaseOffset = (i * 0.37f) % 1f;

            var v = host.AddComponent<BuildingVisitor>();
            v.Setup(path, b.doors.Count > 0 ? b.doors[0] : null, i);
            _visitors[i] = v;
        }
    }

    /// <summary>
    /// 普通建筑：屋外 → 门前 → 屋内。
    /// 09 号侧梯建筑的唯一门在二层，需要沿外挂楼梯真的走上去。
    /// </summary>
    static Vector3[] BuildVisitorPath(MedievalBuilding b, Vector3 doorCenter, Vector3 outward, Vector3 away)
    {
        Vector3 door = b.DoorWorldPos();
        if (door.y <= 1.2f)
            return new[] { away, doorCenter + outward * 0.85f, doorCenter - outward * 1.55f };

        Transform stairs = FindDeep(b.transform, "Stairs");
        if (stairs == null)
            return new[] { away, doorCenter + outward * 0.85f, doorCenter - outward * 1.55f };

        float y = door.y;
        Vector3 top = stairs.position + Vector3.up * y;
        Vector3 foot = stairs.position + stairs.forward * (y * 1.12f + 0.7f);
        foot.y = 0f;
        Vector3 approach = foot + stairs.forward * 2.2f;
        Vector3 atDoor = doorCenter + outward * 0.1f + Vector3.up * y;
        Vector3 inside = doorCenter - outward * 1.5f + Vector3.up * y;
        return new[] { approach, foot, top, atDoor, inside };
    }

    static Transform FindDeep(Transform root, string name)
    {
        Transform[] all = root.GetComponentsInChildren<Transform>(true);
        for (int i = 0; i < all.Length; i++)
            if (all[i].name == name) return all[i];
        return null;
    }

    protected override void Step(float dt)
    {
        Elapsed += dt;
        float t = Elapsed;
        bool allDone = true;

        for (int i = 0; i < Count; i++)
        {
            MedievalBuilding b = _buildings[i];
            if (b == null) continue;

            float p = ProgressFor(i, t);
            bool blueprint = blueprintEnabled && p < 100f;
            b.UpdateBuildState(p, blueprint);
            b.TickDynamics(dt, Elapsed);

            if (p < 100f) allDone = false;

            if (!_begun[i] && p >= 100f)
            {
                _begun[i] = true;
                if (_visitors[i] != null) _visitors[i].Begin();
            }
        }

        for (int i = 0; i < _visitors.Length; i++)
            if (_visitors[i] != null) _visitors[i].Tick(dt);

        BuildComplete = allDone;
    }

    float ProgressFor(int index, float t)
    {
        float start, duration;
        if (mode == BuildMode.Sequential)
        {
            start = blueprintDuration + index * sequentialStep;
            duration = perBuildingDuration;
        }
        else
        {
            start = blueprintDuration;
            duration = simultaneousDuration;
        }

        if (t <= start) return 0f;
        return Mathf.Clamp01((t - start) / Mathf.Max(0.05f, duration)) * 100f;
    }

    void ApplyAll(float pct, bool blueprint)
    {
        for (int i = 0; i < Count; i++)
            if (_buildings[i] != null) _buildings[i].UpdateBuildState(pct, blueprint);
    }

    public override void ToggleBlueprint()
    {
        if (BuildComplete) return;
        blueprintEnabled = !blueprintEnabled;
        for (int i = 0; i < Count; i++)
        {
            if (_buildings[i] == null) continue;
            _buildings[i].UpdateBuildState(_buildings[i].buildProgress, blueprintEnabled);
        }
    }

    public override void ToggleMode()
    {
        mode = mode == BuildMode.Sequential ? BuildMode.Simultaneous : BuildMode.Sequential;
        Rebuild();
    }

    public override void FastForward()
    {
        Elapsed = TotalDuration + 3f;
        Step(0.001f);
    }
}
