using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 从零生成「树木展示」场景（Assets/Scenes/TreeShowcase.unity）。
/// 批处理入口：Tuanjie.exe -batchmode -quit -executeMethod SetupTreeShowcase.RunBatch
/// 结构：Ground(420×420) + Sun + Main Camera(轨道相机) + TreeShowcase(Director + Page)。
/// 河流由 TreeShowcaseDirector 运行时按 ForestDistributionPlane.RiverCenterX 生成，保证与分布算法同源。
/// </summary>
public static class SetupTreeShowcase
{
    const string ScenePath = "Assets/Scenes/TreeShowcase.unity";
    const string TreeMatPath = "Assets/Materials/TreeShowcaseTree.mat";
    const string GroundMatPath = "Assets/Materials/TreeShowcaseGround.mat";
    const string RiverMatPath = "Assets/Materials/TreeShowcaseRiver.mat";

    [MenuItem("Stellar Era/Setup Tree Showcase Scene")]
    public static void Run()
    {
        Build();
    }

    /// <summary>批处理入口：成功退出码 0，异常 1。</summary>
    public static void RunBatch()
    {
        try
        {
            Build();
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupTreeShowcase] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    static void Build()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);

        // 默认平行光重建为暖阳，默认相机保留为展示相机
        foreach (Light l in UnityEngine.Object.FindObjectsOfType<Light>())
            UnityEngine.Object.DestroyImmediate(l.gameObject);

        Material treeMat = LoadOrCreate(TreeMatPath, Shader.Find("LittlePlanet/TreeVertexColor"),
            new Color(1f, 1f, 1f), 0.08f);
        Material groundMat = LoadOrCreate(GroundMatPath, Shader.Find("Standard"),
            new Color(0.24f, 0.35f, 0.20f), 0.06f);
        Material riverMat = LoadOrCreate(RiverMatPath, Shader.Find("Standard"),
            new Color(0.11f, 0.28f, 0.44f), 0.82f);

        // 地面：2000×2000（森林只在 ±210 内撒树，外圈留视觉延伸，避免露出地平线硬边）
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "Ground";
        ground.transform.position = Vector3.zero;
        ground.transform.localScale = new Vector3(200f, 1f, 200f);
        var groundRenderer = ground.GetComponent<MeshRenderer>();
        groundRenderer.sharedMaterial = groundMat;
        groundRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

        // 阳光
        var sun = new GameObject("Sun");
        var sunLight = sun.AddComponent<Light>();
        sunLight.type = LightType.Directional;
        sunLight.color = new Color(1f, 0.96f, 0.90f);
        sunLight.intensity = 1.15f;
        sunLight.shadows = LightShadows.Soft;
        sunLight.shadowStrength = 0.72f;
        sun.transform.rotation = Quaternion.Euler(42f, -38f, 0f);

        var fill = new GameObject("Fill");
        var fillLight = fill.AddComponent<Light>();
        fillLight.type = LightType.Directional;
        fillLight.color = new Color(0.62f, 0.74f, 0.95f);
        fillLight.intensity = 0.30f;
        fillLight.shadows = LightShadows.None;
        fill.transform.rotation = Quaternion.Euler(24f, 152f, 0f);

        // 相机
        Camera cam = Camera.main;
        if (cam == null)
        {
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            cam = camGo.AddComponent<Camera>();
            camGo.AddComponent<AudioListener>();
        }
        cam.transform.position = new Vector3(0f, 30f, -80f);
        cam.transform.rotation = Quaternion.Euler(10f, 0f, 0f);
        cam.fieldOfView = 45f;
        cam.nearClipPlane = 0.3f;
        cam.farClipPlane = 1500f;
        cam.clearFlags = CameraClearFlags.Skybox;

        var orbit = cam.gameObject.AddComponent<ShowcaseOrbitCamera>();
        orbit.target = new Vector3(0f, 10f, 14f);
        orbit.distance = 92f;
        orbit.yaw = 0f;
        orbit.pitch = 13f;
        orbit.Apply();

        // 导演
        var root = new GameObject("TreeShowcase");
        var director = root.AddComponent<TreeShowcaseDirector>();
        director.treeMaterial = treeMat;
        director.riverMaterial = riverMat;
        director.orbit = orbit;
        director.viewCamera = cam;

        // 页面
        var page = root.AddComponent<TreeShowcasePage>();
        page.director = director;
        page.viewCamera = cam;

        // 环境
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.42f, 0.47f, 0.54f);
        RenderSettings.fog = false;
        QualitySettings.shadowDistance = 280f;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, ScenePath);
        EnsureMenuScenes();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupTreeShowcase] 场景已生成：" + ScenePath);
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

    /// <summary>
    /// 主菜单能点到的场景全部注册进 Build Settings（enabled=true）：
    /// 先清掉已被删除的条目，再补缺失的，最后把 MainMenu 置顶为首场景。
    /// 主菜单用 Application.CanStreamedLevelBeLoaded 判断，未注册会直接拒绝加载。
    /// </summary>
    static void EnsureMenuScenes()
    {
        string[] menuScenes =
        {
            "Assets/Scenes/MainMenu.unity",
            "Assets/Scenes/Demo4PlanetTerrain.unity",
            "Assets/Scenes/Demo6PlanetTerrain.unity",
            "Assets/Scenes/GrassLab.unity",
            "Assets/Scenes/TreeShowcase.unity",
            "Assets/Scenes/BuildV7Demo.unity",
            "Assets/Scenes/Demo5Entry.unity",
            "Assets/Scenes/Demo5SaveLoad.unity",
            "Assets/Scenes/Pack16Demo.unity",
            "Assets/Scenes/PathfindingV8Bench.unity",
        };

        var list = new System.Collections.Generic.List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
        // 清掉磁盘上已不存在的场景（例如删掉的 Demo3）
        list.RemoveAll(s => string.IsNullOrEmpty(s.path) || !System.IO.File.Exists(s.path));

        foreach (string path in menuScenes)
        {
            if (!System.IO.File.Exists(path)) continue;
            int idx = list.FindIndex(s => s.path == path);
            if (idx >= 0) list[idx] = new EditorBuildSettingsScene(path, true);
            else list.Add(new EditorBuildSettingsScene(path, true));
        }

        // MainMenu 必须是第一个场景
        int menuIndex = list.FindIndex(s => s.path.EndsWith("MainMenu.unity"));
        if (menuIndex > 0)
        {
            EditorBuildSettingsScene menu = list[menuIndex];
            list.RemoveAt(menuIndex);
            list.Insert(0, menu);
        }

        EditorBuildSettings.scenes = list.ToArray();
    }
}
