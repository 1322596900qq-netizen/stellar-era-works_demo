using UnityEngine;
using UnityEngine.Rendering;
using BuildV7;

/// <summary>
/// 建筑大类 ① 小木屋建设：蓝图 → 六阶段逐步建造 → 关门验房 → 村民进屋/出屋循环。
/// 建筑本体直接用 BuildV7 的 ProceduralWoodenHouse（与已验收的 v7.0 同一套构件与落位动画）。
/// </summary>
public class CabinBuildDirector : BuildShowcaseBase
{
    [Header("时间线（秒）")]
    public float blueprintDuration = 3f;
    public float buildDuration = 14f;
    public float doorDelay = 1.1f;

    [Header("蓝图")]
    public bool blueprintEnabled = true;

    public ProceduralWoodenHouse House { get; private set; }
    public BuildingResourceConfig Resources { get; private set; }
    public BuildingVisitor Visitor { get; private set; }

    Transform _content;

    public override string Title { get { return "小木屋建设"; } }
    public override string Subtitle { get { return "蓝图 · 六阶段逐步建造 · 开门 · 村民进出"; } }
    public override float BuildProgress { get { return House != null ? House.buildProgress : 0f; } }
    public override bool BlueprintOn { get { return blueprintEnabled; } }
    public override int BuildingCount { get { return 1; } }
    public override int VisitorCount { get { return Visitor != null ? 1 : 0; } }

    public override string StageLine
    {
        get
        {
            if (Resources == null || Resources.stages.Count == 0) return "";
            int i = Resources.StageIndexAt(BuildProgress);
            var s = Resources.stages[Mathf.Clamp(i, 0, Resources.stages.Count - 1)];
            return "进度 " + Mathf.RoundToInt(BuildProgress) + "%  ·  " + s.title;
        }
    }

    public override string StatsLine
    {
        get
        {
            if (!BuildComplete) return "占地 4.6 × 6.2 m  ·  墙高 2.5 m  ·  屋脊 5.3 m";
            if (Visitor != null && Visitor.Inside) return "村民已进屋  ·  屋内停留后原路走出";
            return "村民在门口  ·  开门 → 进屋 → 关门 → 再开门出屋";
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
        var root = new GameObject("CabinBuildContent");
        root.transform.SetParent(transform, false);
        _content = root.transform;

        BuildV7Palette.ClearCache();
        BuildHouse(_content);
        BuildEnvironment(_content);
        BuildVisitor(_content);

        if (viewCamera != null)
        {
            viewCamera.fieldOfView = 40f;
            viewCamera.clearFlags = CameraClearFlags.SolidColor;
            viewCamera.backgroundColor = new Color(0.64f, 0.78f, 0.85f);
        }
        if (orbit != null) orbit.Frame(new Vector3(0f, 1.85f, 0f), 14.6f, 180f, 11f);

        ApplyBuild(0f, true);
    }

    void BuildHouse(Transform parent)
    {
        var go = new GameObject("House");
        go.transform.SetParent(parent, false);
        House = go.AddComponent<ProceduralWoodenHouse>();
        House.roofStyle = RoofStyle.Shingle;
        House.Build();

        Resources = GetComponent<BuildingResourceConfig>();
        if (Resources == null) Resources = gameObject.AddComponent<BuildingResourceConfig>();
        Resources.ResetToDefault();

        var label = BuildV7Fonts.Label(parent, "小木屋 · 4.6 × 6.2 m",
            new Vector3(0f, 6.15f, 3.05f), 0.024f,
            new Color(0.98f, 0.95f, 0.86f), TextAnchor.MiddleCenter);
        var bb = label.gameObject.AddComponent<ShowcaseBillboard>();
        bb.cam = viewCamera;
    }

    void BuildVisitor(Transform parent)
    {
        float hd = House.depth * 0.5f;
        float dx = House.DoorCenterX;

        Vector3 outside = new Vector3(dx + 1.35f, 0f, hd + 3.7f);
        Vector3 doorFront = new Vector3(dx, 0f, hd + 0.8f);
        Vector3 inside = new Vector3(dx, 0f, hd - 1.55f);

        GameObject host = VillagerRoster.Spawn(0, parent, outside, 180f, out _, out _);
        if (host == null) return;

        var gait = host.AddComponent<VillagerGaitView>();
        gait.phaseOffset = 0.12f;

        Visitor = host.AddComponent<BuildingVisitor>();
        Visitor.Setup(new[] { outside, doorFront, inside }, House.Door, 0);
    }

    /// <summary>平地、松林与暖阳：与 v7.0 原场景一致的取景，但只保留展示必需的部分。</summary>
    void BuildEnvironment(Transform parent)
    {
        var ground = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        ground.name = "GrassPlain";
        DestroyImmediate(ground.GetComponent<Collider>());
        ground.transform.SetParent(parent, false);
        ground.transform.localPosition = new Vector3(0f, -0.22f, 0f);
        ground.transform.localScale = new Vector3(62f, 0.22f, 62f);
        var gmr = ground.GetComponent<MeshRenderer>();
        gmr.sharedMaterial = BuildV7Palette.Get("grass");
        gmr.shadowCastingMode = ShadowCastingMode.Off;
        gmr.receiveShadows = true;

        // 门前踩实的小块土地，让村民站位有落点
        var yard = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        yard.name = "DoorYard";
        DestroyImmediate(yard.GetComponent<Collider>());
        yard.transform.SetParent(parent, false);
        yard.transform.localPosition = new Vector3(House != null ? House.DoorCenterX : 0f, -0.205f, 5.1f);
        yard.transform.localScale = new Vector3(3.6f, 0.02f, 3.0f);
        var ymr = yard.GetComponent<MeshRenderer>();
        ymr.sharedMaterial = BuildV7Palette.Get("dirt");
        ymr.shadowCastingMode = ShadowCastingMode.Off;

        var pineTrunk = BuildV7Palette.Get("pineTrunk");
        var pineLeaf = BuildV7Palette.Get("pineLeaf");
        float[,] pines =
        {
            { -16f, -12f, 1.15f }, { -11f, -15f, 1.30f }, { -4f, -16f, 1.05f },
            { 6f, -16.5f, 1.25f }, { 13f, -13f, 1.20f }, { 17f, -7f, 1.35f },
            { -18f, 3f, 1.10f }, { 18f, 4.5f, 1.15f }
        };
        for (int i = 0; i < pines.GetLength(0); i++)
        {
            var g = new GameObject("Pine" + i);
            g.transform.SetParent(parent, false);
            g.transform.localPosition = new Vector3(pines[i, 0], 0f, pines[i, 1]);
            g.transform.localScale = Vector3.one * pines[i, 2];

            var trunk = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            DestroyImmediate(trunk.GetComponent<Collider>());
            trunk.transform.SetParent(g.transform, false);
            trunk.transform.localPosition = new Vector3(0f, 0.6f, 0f);
            trunk.transform.localScale = new Vector3(0.4f, 0.6f, 0.4f);
            BuildV7Primitives.SetMat(trunk, pineTrunk);

            BuildV7Primitives.ConeObject("CanopyLow", g.transform, new Vector3(0f, 2.0f, 0f), 1.1f, 2.2f, pineLeaf);
            BuildV7Primitives.ConeObject("CanopyHigh", g.transform, new Vector3(0f, 3.2f, 0f), 0.85f, 1.8f, pineLeaf);

            foreach (var r in g.GetComponentsInChildren<MeshRenderer>())
            {
                r.shadowCastingMode = ShadowCastingMode.On;
                r.receiveShadows = true;
            }
        }

        var sunGo = new GameObject("Sun");
        sunGo.transform.SetParent(parent, false);
        sunGo.transform.localRotation = Quaternion.LookRotation(new Vector3(-14f, -22f, -12f).normalized);
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.96f, 0.88f);
        sun.intensity = 0.78f;
        sun.shadows = LightShadows.Soft;
        sun.shadowStrength = 0.72f;
        sun.shadowBias = 0.03f;

        var fillGo = new GameObject("Fill");
        fillGo.transform.SetParent(parent, false);
        fillGo.transform.localRotation = Quaternion.Euler(58f, 140f, 0f);
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.72f, 0.82f, 0.93f);
        fill.intensity = 0.28f;
        fill.shadows = LightShadows.None;

        var porchGo = new GameObject("PorchFill");
        porchGo.transform.SetParent(parent, false);
        porchGo.transform.localPosition = new Vector3(-0.4f, 2.3f, 7.4f);
        var porch = porchGo.AddComponent<Light>();
        porch.type = LightType.Point;
        porch.range = 13f;
        porch.intensity = 1.2f;
        porch.color = new Color(1f, 0.88f, 0.72f);
        porch.shadows = LightShadows.None;

        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.55f, 0.54f, 0.51f);
        RenderSettings.ambientEquatorColor = new Color(0.46f, 0.48f, 0.45f);
        RenderSettings.ambientGroundColor = new Color(0.32f, 0.38f, 0.28f);
        RenderSettings.fog = true;
        RenderSettings.fogMode = FogMode.ExponentialSquared;
        RenderSettings.fogDensity = 0.0032f;
        RenderSettings.fogColor = new Color(0.64f, 0.78f, 0.85f);
    }

    protected override void Step(float dt)
    {
        Elapsed += dt;
        float t = Elapsed;
        float buildEnd = blueprintDuration + buildDuration;

        if (t < blueprintDuration)
        {
            ApplyBuild(0f, blueprintEnabled);
        }
        else if (t < buildEnd)
        {
            float u = (t - blueprintDuration) / Mathf.Max(0.01f, buildDuration);
            ApplyBuild(u * 100f, blueprintEnabled && u < 1f);
        }
        else
        {
            if (!BuildComplete)
            {
                ApplyBuild(100f, false);
                if (House != null) House.FinalizeAndCombineStaticMeshes();
                BuildComplete = true;
            }
            if (Visitor != null && t >= buildEnd + doorDelay) Visitor.Begin();
        }

        if (House != null)
        {
            House.TickDust(dt);
            if (House.BlueprintGrid != null && viewCamera != null)
                House.BlueprintGrid.FaceCamera(viewCamera.transform);
        }
        if (Visitor != null) Visitor.Tick(dt);
    }

    void ApplyBuild(float pct, bool blueprint)
    {
        if (House != null) House.UpdateBuildState(pct, blueprint);
    }

    public override void ToggleBlueprint()
    {
        if (BuildComplete) return;
        blueprintEnabled = !blueprintEnabled;
        ApplyBuild(BuildProgress, blueprintEnabled);
    }

    public override void FastForward()
    {
        Elapsed = blueprintDuration + buildDuration + doorDelay + 0.3f;
        Step(0.001f);
    }
}
