using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 搭建 Demo3（星球网格建造）场景：只放一个 2km 球体 + 戴森球式建造网格 + 轨道相机。
/// 菜单：StellarEra/Setup Demo3 Planet Grid Scene
/// 批处理：-executeMethod SetupPlanetGridDemo.RunBatch
/// </summary>
public static class SetupPlanetGridDemo
{
    const string ScenePath = "Assets/Scenes/Demo3PlanetGrid.unity";
    const string MenuScene = "Assets/Scenes/MainMenu.unity";
    const string PreviewScene = "Assets/Scenes/PlanetPreview.unity";
    const string OrbitScene = "Assets/Scenes/PlanetOrbitCamera.unity";
    const string ConfigPath = "Assets/Settings/PlanetCameraConfig.asset";
    const string MaterialDir = "Assets/Materials";
    const string GridShaderPath = "Assets/Shaders/PlanetGridLine.shader";

    [MenuItem("StellarEra/Setup Demo3 Planet Grid Scene")]
    public static void RunMenu() => Run(false);

    public static void RunBatch() => Run(true);

    static void Run(bool exitWhenDone)
    {
        try
        {
            AssetDatabase.ImportAsset(GridShaderPath, ImportAssetOptions.ForceSynchronousImport);
            var gridShader = Shader.Find("StellarEra/PlanetGridLine");
            if (gridShader == null)
                throw new System.Exception("shader not found: StellarEra/PlanetGridLine");

            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory(MaterialDir);

            var bodyMat = LoadOrCreateBodyMaterial();
            var minorMat = LoadOrCreateLineMaterial("PlanetGridMinor.mat", gridShader,
                new Color(0.30f, 0.88f, 0.50f, 0.26f), 1f, 900f, 1600f);
            var mediumMat = LoadOrCreateLineMaterial("PlanetGridMedium.mat", gridShader,
                new Color(0.42f, 1f, 0.62f, 0.62f), 1.3f, 3200f, 6000f);
            var majorMat = LoadOrCreateLineMaterial("PlanetGridMajor.mat", gridShader,
                new Color(0.72f, 1f, 0.84f, 1f), 1.9f, 20000f, 40000f);

            var config = AssetDatabase.LoadAssetAtPath<PlanetCameraConfig>(ConfigPath);
            if (config == null)
            {
                config = ScriptableObject.CreateInstance<PlanetCameraConfig>();
                AssetDatabase.CreateAsset(config, ConfigPath);
            }
            config.planetRadius = 1000f;

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var l in Object.FindObjectsOfType<Light>())
                Object.DestroyImmediate(l.gameObject);

            var root = new GameObject("PlanetGridDemo");
            root.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);

            var builder = root.AddComponent<PlanetGridBuilder>();
            builder.radius = 1000f;
            builder.equatorLongitudeCount = 512;
            builder.rowsPerHemisphere = 128;
            builder.minLongitudeCount = 8;
            builder.blockSize = 4;
            builder.superBlockSize = 16;
            builder.fineLineLift = 1.2f;
            builder.midLineLift = 1.5f;
            builder.bigLineLift = 1.8f;
            builder.fineVisibleAltitude = 260f;
            builder.midVisibleAltitude = 1400f;
            builder.bodyMaterial = bodyMat;
            builder.fineLineMaterial = minorMat;
            builder.midLineMaterial = mediumMat;
            builder.bigLineMaterial = majorMat;
            builder.buildOnAwake = true;

            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                cam = go.AddComponent<Camera>();
                go.tag = "MainCamera";
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.005f, 0.01f, 0.02f);
            cam.fieldOfView = 35f;
            cam.nearClipPlane = 0.5f;
            cam.farClipPlane = 160000f;

            var rig = cam.gameObject.GetComponent<PlanetCameraRig>();
            if (rig == null) rig = cam.gameObject.AddComponent<PlanetCameraRig>();
            rig.config = config;
            rig.planetRoot = root.transform;
            rig.targetCamera = cam;
            rig.zoomT = 0.55f;
            rig.focusLonDeg = 28f;
            rig.focusLatDeg = 38f;
            rig.yawDeg = 0f;
            rig.pitchUserDeg = -18f;
            rig.ForceSnapApply();
            PlaceLights(cam);

            if (cam.gameObject.GetComponent<PlanetCameraInput>() == null)
                cam.gameObject.AddComponent<PlanetCameraInput>();
            var hud = cam.gameObject.GetComponent<PlanetGridHud>();
            if (hud == null) hud = cam.gameObject.AddComponent<PlanetGridHud>();
            hud.rig = rig;
            hud.grid = builder;

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.20f, 0.24f, 0.28f);

            EditorSceneManager.SaveScene(scene, ScenePath);
            EnsureBuildSettings();
            AssetDatabase.SaveAssets();
            Debug.Log("[PlanetGrid] scene ready: " + ScenePath);
            if (exitWhenDone) EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetGrid] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
            throw;
        }
    }

    static Material LoadOrCreateBodyMaterial()
    {
        string path = Path.Combine(MaterialDir, "PlanetGridBody.mat");
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            var shader = Shader.Find("Standard");
            if (shader == null) shader = Shader.Find("Diffuse");
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.name = "PlanetGridBody";
        mat.color = new Color(0.22f, 0.28f, 0.27f, 1f);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.28f);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.04f);
        EditorUtility.SetDirty(mat);
        return mat;
    }

    static Material LoadOrCreateLineMaterial(string fileName, Shader shader, Color color,
        float intensity, float fadeStart, float fadeEnd)
    {
        string path = Path.Combine(MaterialDir, fileName);
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.shader = shader;
        mat.SetColor("_Color", color);
        mat.SetFloat("_Intensity", intensity);
        mat.SetFloat("_FadeStart", fadeStart);
        mat.SetFloat("_FadeEnd", fadeEnd);
        EditorUtility.SetDirty(mat);
        return mat;
    }

    static void PlaceLights(Camera cam)
    {
        // 以相机视线为基准略偏一点布置太阳，保证进入 Demo3 时看到的球面是受光的
        Vector3 sunFwd = Quaternion.Euler(-14f, -22f, 0f) * cam.transform.forward;
        var sunGo = new GameObject("Sun");
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.97f, 0.92f);
        sun.intensity = 1.35f;
        sun.shadows = LightShadows.Soft;
        sunGo.transform.rotation = Quaternion.LookRotation(sunFwd, cam.transform.up);

        var fillGo = new GameObject("Fill");
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.55f, 0.72f, 1f);
        fill.intensity = 0.2f;
        fill.shadows = LightShadows.None;
        fillGo.transform.rotation = Quaternion.LookRotation(
            Quaternion.Euler(8f, 150f, 0f) * cam.transform.forward, cam.transform.up);
    }

    static void EnsureBuildSettings()
    {
        var list = new List<EditorBuildSettingsScene>();
        void Add(string path)
        {
            if (AssetDatabase.LoadAssetAtPath<Object>(path) != null)
                list.Add(new EditorBuildSettingsScene(path, true));
        }
        Add(MenuScene);
        Add(PreviewScene);
        Add(OrbitScene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}
