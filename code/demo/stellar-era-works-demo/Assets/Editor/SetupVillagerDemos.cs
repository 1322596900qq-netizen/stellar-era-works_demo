using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

/// <summary>
/// 生成「人物」大类的两个场景：
///   • Assets/Scenes/VillagerShowcase.unity —— 十位村民单株陈列（看外观）
///   • Assets/Scenes/VillagerWalk.unity     —— 十位村民绕圆环行走（看步态）
/// 批处理入口：Tuanjie.exe -batchmode -quit -executeMethod SetupVillagerDemos.RunBatch
/// 人物本身由 Director 在运行时从 Resources/Villagers 生成，场景里只放地面、灯光、相机与脚本。
/// </summary>
public static class SetupVillagerDemos
{
    const string ShowcaseScenePath = "Assets/Scenes/VillagerShowcase.unity";
    const string WalkScenePath = "Assets/Scenes/VillagerWalk.unity";

    const string HallGroundMatPath = "Assets/Materials/VillagerHallGround.mat";
    const string GrassGroundMatPath = "Assets/Materials/VillagerGrassGround.mat";
    const string PlinthMatPath = "Assets/Materials/VillagerPlinth.mat";
    const string MarkMatPath = "Assets/Materials/VillagerGroundMark.mat";

    [MenuItem("Stellar Era/Setup Villager Demo Scenes")]
    public static void Run()
    {
        BuildAll();
    }

    /// <summary>批处理入口：成功退出码 0，异常 1。</summary>
    public static void RunBatch()
    {
        try
        {
            BuildAll();
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupVillagerDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    static void BuildAll()
    {
        Material hallGround = LoadOrCreate(HallGroundMatPath, Shader.Find("Standard"),
            new Color(0.30f, 0.31f, 0.335f), 0.06f);
        Material grassGround = LoadOrCreate(GrassGroundMatPath, Shader.Find("Standard"),
            new Color(0.27f, 0.36f, 0.23f), 0.05f);
        Material plinth = LoadOrCreate(PlinthMatPath, Shader.Find("Standard"),
            new Color(0.62f, 0.64f, 0.67f), 0.18f);
        Material mark = LoadOrCreate(MarkMatPath, Shader.Find("Standard"),
            new Color(0.52f, 0.55f, 0.50f), 0.05f);

        BuildShowcase(hallGround, plinth);
        BuildWalk(grassGround, mark);

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupVillagerDemos] 两个场景已生成：" + ShowcaseScenePath + " / " + WalkScenePath);
    }

    static void BuildShowcase(Material groundMat, Material plinthMat)
    {
        Scene scene = NewBaseScene();

        // 地面：200×200 中性灰，像展厅地坪，衬托人物配色
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "Ground";
        ground.transform.position = Vector3.zero;
        ground.transform.localScale = new Vector3(20f, 1f, 20f);
        var groundRenderer = ground.GetComponent<MeshRenderer>();
        groundRenderer.sharedMaterial = groundMat;
        groundRenderer.shadowCastingMode = ShadowCastingMode.Off;

        Camera cam = BuildLightsAndCamera(out ShowcaseOrbitCamera orbit,
            new Vector3(0f, 0.92f, 0f), 14.5f, 0f, 7f, new Color(0.55f, 0.58f, 0.62f));

        var root = new GameObject("VillagerShowcase");
        var director = root.AddComponent<VillagerShowcaseDirector>();
        director.orbit = orbit;
        director.viewCamera = cam;
        director.plinthMaterial = plinthMat;

        var page = root.AddComponent<VillagerShowcasePage>();
        page.director = director;
        page.viewCamera = cam;

        FinishScene(scene, ShowcaseScenePath);
    }

    static void BuildWalk(Material groundMat, Material markMat)
    {
        Scene scene = NewBaseScene();

        // 地面：300×300 草地
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "Ground";
        ground.transform.position = Vector3.zero;
        ground.transform.localScale = new Vector3(30f, 1f, 30f);
        var groundRenderer = ground.GetComponent<MeshRenderer>();
        groundRenderer.sharedMaterial = groundMat;
        groundRenderer.shadowCastingMode = ShadowCastingMode.Off;

        // 地面点阵：5m 一个浅色小方块，给行走提供运动参照（否则空地上看不出在动）
        var marks = new GameObject("GroundMarks");
        for (int ix = -4; ix <= 4; ix++)
        {
            for (int iz = -4; iz <= 4; iz++)
            {
                var m = GameObject.CreatePrimitive(PrimitiveType.Cube);
                m.name = "Mark";
                m.transform.SetParent(marks.transform, false);
                m.transform.localPosition = new Vector3(ix * 5f, 0.005f, iz * 5f);
                m.transform.localScale = new Vector3(0.34f, 0.01f, 0.34f);
                UnityEngine.Object.DestroyImmediate(m.GetComponent<Collider>());
                var mr = m.GetComponent<MeshRenderer>();
                mr.sharedMaterial = markMat;
                mr.shadowCastingMode = ShadowCastingMode.Off;
            }
        }

        Camera cam = BuildLightsAndCamera(out ShowcaseOrbitCamera orbit,
            new Vector3(0f, 0.85f, 0f), 15f, 0f, 14f, new Color(0.54f, 0.58f, 0.56f));

        var root = new GameObject("VillagerWalk");
        var director = root.AddComponent<VillagerWalkDirector>();
        director.orbit = orbit;
        director.viewCamera = cam;
        director.formation = VillagerWalkFormation.Circle;
        director.speedMps = 0.95f;

        var page = root.AddComponent<VillagerWalkPage>();
        page.director = director;
        page.viewCamera = cam;

        FinishScene(scene, WalkScenePath);
    }

    /// <summary>新建一个干净场景（默认相机/灯全部清掉，再按展示需要重建）。</summary>
    static Scene NewBaseScene()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
        foreach (Light l in UnityEngine.Object.FindObjectsOfType<Light>())
            UnityEngine.Object.DestroyImmediate(l.gameObject);
        return scene;
    }

    /// <summary>暖阳 + 冷补光 + 轨道相机，人物哑光材质在两侧光下不会糊成黑块。</summary>
    static Camera BuildLightsAndCamera(out ShowcaseOrbitCamera orbit,
        Vector3 target, float distance, float yaw, float pitch, Color ambient)
    {
        var sun = new GameObject("Sun");
        var sunLight = sun.AddComponent<Light>();
        sunLight.type = LightType.Directional;
        sunLight.color = new Color(1f, 0.965f, 0.915f);
        sunLight.intensity = 1.05f;
        sunLight.shadows = LightShadows.Soft;
        sunLight.shadowStrength = 0.70f;
        sun.transform.rotation = Quaternion.Euler(38f, -34f, 0f);

        var fill = new GameObject("Fill");
        var fillLight = fill.AddComponent<Light>();
        fillLight.type = LightType.Directional;
        fillLight.color = new Color(0.66f, 0.77f, 0.96f);
        fillLight.intensity = 0.46f;
        fillLight.shadows = LightShadows.None;
        fill.transform.rotation = Quaternion.Euler(19f, 154f, 0f);

        Camera cam = Camera.main;
        if (cam == null)
        {
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            cam = camGo.AddComponent<Camera>();
            camGo.AddComponent<AudioListener>();
        }
        cam.transform.position = new Vector3(0f, 3f, -15f);
        cam.fieldOfView = 42f;
        cam.nearClipPlane = 0.15f;
        cam.farClipPlane = 600f;
        cam.clearFlags = CameraClearFlags.Skybox;

        orbit = cam.gameObject.GetComponent<ShowcaseOrbitCamera>();
        if (orbit == null) orbit = cam.gameObject.AddComponent<ShowcaseOrbitCamera>();
        orbit.minDistance = 1.5f;
        orbit.maxDistance = 120f;
        orbit.minPitch = 1f;
        orbit.target = target;
        orbit.distance = distance;
        orbit.yaw = yaw;
        orbit.pitch = pitch;
        orbit.Apply();

        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = ambient;
        RenderSettings.fog = false;
        // 注意：不要改 QualitySettings.shadowDistance —— 它是项目级设置，
        // 一改会影响树木展示（280m 阴影）等其它场景。人物只有 2m 高，用全局值即可。
        return cam;
    }

    static void FinishScene(Scene scene, string path)
    {
        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, path);
        Debug.Log("[SetupVillagerDemos] 场景已生成：" + path);
    }

    static Material LoadOrCreate(string path, Shader shader, Color color, float smoothness)
    {
        if (shader == null) throw new Exception("找不到着色器，材质无法创建：" + path);
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.shader = shader;
        if (mat.HasProperty("_Color")) mat.SetColor("_Color", color);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", smoothness);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0f);
        EditorUtility.SetDirty(mat);
        return mat;
    }
}
