using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 创建 Demo4 动态星球地形场景：程序化星球 + 相机 + 光照 + HUD，并注册到 Build Settings。
/// 菜单：Stellar Era/Setup Demo4 Planet Terrain Scene
/// 批处理：-executeMethod SetupPlanetTerrainDemo.RunBatch
/// </summary>
public static class SetupPlanetTerrainDemo
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const string MenuScene = "Assets/Scenes/MainMenu.unity";
    const string PreviewScene = "Assets/Scenes/PlanetPreview.unity";
    const string OrbitScene = "Assets/Scenes/PlanetOrbitCamera.unity";
    const string GridScene = "Assets/Scenes/Demo3PlanetGrid.unity";
    const string ConfigPath = "Assets/Settings/PlanetCameraConfig.asset";
    const string MaterialDir = "Assets/Materials";

    [MenuItem("Stellar Era/Setup Demo4 Planet Terrain Scene")]
    public static void Run()
    {
        Setup(false);
    }

    public static void RunBatch()
    {
        Setup(true);
    }

    static void Setup(bool exitWhenDone)
    {
        try
        {
            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory(MaterialDir);

            var landMat = LoadOrCreateVertexColorMaterial("PlanetTerrainLand.mat", 0.12f);
            var treeMat = LoadOrCreateVertexColorMaterial("PlanetTerrainTrees.mat", 0.06f);
            var waterMat = LoadOrCreateWaterMaterial("PlanetTerrainWater.mat");

            var config = AssetDatabase.LoadAssetAtPath<PlanetCameraConfig>(ConfigPath);
            if (config == null)
            {
                config = ScriptableObject.CreateInstance<PlanetCameraConfig>();
                AssetDatabase.CreateAsset(config, ConfigPath);
            }
            config.planetRadius = 1000f;
            config.fieldOfView = 35f;
            EditorUtility.SetDirty(config);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var l in Object.FindObjectsOfType<Light>())
                Object.DestroyImmediate(l.gameObject);

            var root = new GameObject("PlanetTerrainDemo");
            root.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);

            var planet = root.AddComponent<ProceduralPlanet>();
            planet.radius = 1000f;
            planet.subdivisions = 7;
            planet.seed = 20261119;
            planet.buildOnAwake = true;
            planet.waterLevel = -2.6f;
            planet.basinDepth = 4.0f;
            planet.waterFraction = 0.34f;
            planet.mountainCount = 2;
            planet.mountainHeight = new Vector2(34f, 56f);
            planet.mountainBaseRadius = new Vector2(90f, 140f);
            planet.enableTrees = true;
            planet.forestClusterCount = 80;
            planet.treeCount = 12000;
            planet.coastClearMeters = 110f;
            planet.landMaterial = landMat;
            planet.waterMaterial = waterMat;
            planet.treeMaterial = treeMat;

            // v1.2：地表着色器逐像素算岸线，需要球半径与水面高度；沙滩/浅水色与 C# 调色板一致
            landMat.SetFloat("_Radius", planet.radius);
            landMat.SetFloat("_WaterLevel", planet.waterLevel);
            landMat.SetFloat("_ShoreWidth", 2.6f);
            landMat.SetFloat("_ShoreWarp", 1.0f);
            landMat.SetColor("_SandColor", new Color(0.72f, 0.66f, 0.52f, 1f));
            landMat.SetColor("_ShallowColor", new Color(0.50f, 0.68f, 0.66f));
            EditorUtility.SetDirty(landMat);

            // v1.2：岸线泡沫带
            waterMat.SetColor("_FoamColor", new Color(0.82f, 0.94f, 0.95f));
            waterMat.SetFloat("_FoamStrength", 0.10f);
            waterMat.SetFloat("_FoamWidth", 1.8f);
            EditorUtility.SetDirty(waterMat);

            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                cam = go.AddComponent<Camera>();
                go.tag = "MainCamera";
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.015f, 0.03f, 0.075f);
            cam.fieldOfView = 35f;
            cam.nearClipPlane = 0.5f;
            cam.farClipPlane = 160000f;

            var rig = cam.gameObject.GetComponent<PlanetCameraRig>();
            if (rig == null) rig = cam.gameObject.AddComponent<PlanetCameraRig>();
            rig.config = config;
            rig.planetRoot = root.transform;
            rig.targetCamera = cam;
            rig.zoomT = 0.62f;
            rig.focusLonDeg = 20f;
            rig.focusLatDeg = 26f;
            rig.yawDeg = 0f;
            rig.pitchUserDeg = -10f;
            rig.ForceSnapApply();

            PlaceLights();

            if (cam.gameObject.GetComponent<PlanetCameraInput>() == null)
                cam.gameObject.AddComponent<PlanetCameraInput>();
            var hud = cam.gameObject.GetComponent<PlanetTerrainHud>();
            if (hud == null) hud = cam.gameObject.AddComponent<PlanetTerrainHud>();
            hud.planet = planet;
            hud.rig = rig;

            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.38f, 0.40f, 0.44f);

            // 纵深：轻雾与背景同色，避免“贴图球”观感
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.00012f;
            RenderSettings.fogColor = new Color(0.43f, 0.45f, 0.47f);

            // 2km 星球：六视图相机距地表约 1800m，阴影距离必须覆盖到
            QualitySettings.shadows = ShadowQuality.All;
            QualitySettings.shadowDistance = 3200f;
            QualitySettings.shadowCascades = 4;
            QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EnsureBuildSettings();
            AssetDatabase.SaveAssets();
            Debug.Log("[PlanetTerrain] scene ready: " + ScenePath);
            if (exitWhenDone) EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetTerrain] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
            throw;
        }
    }

    static Material LoadOrCreateVertexColorMaterial(string fileName, float smoothness)
    {
        string path = Path.Combine(MaterialDir, fileName);
        var shader = Shader.Find("LittlePlanet/VertexColorLit");
        if (shader == null) throw new System.Exception("shader not found: LittlePlanet/VertexColorLit");
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.shader = shader;
        mat.SetFloat("_UseVertexColor", 1f);
        mat.SetFloat("_Glossiness", smoothness);
        mat.SetFloat("_Metallic", 0f);
        EditorUtility.SetDirty(mat);
        return mat;
    }

    static Material LoadOrCreateWaterMaterial(string fileName)
    {
        string path = Path.Combine(MaterialDir, fileName);
        var shader = Shader.Find("LittlePlanet/PlanetWater");
        if (shader == null) throw new System.Exception("shader not found: LittlePlanet/PlanetWater");
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.shader = shader;
        mat.SetFloat("_UseVertexColor", 0f);
        // 热带青蓝：浅处可见底，深处变蓝变浊（v2.0 由厚度吸收驱动）
        mat.SetColor("_Color", new Color(0.06f, 0.56f, 0.60f, 1f));
        mat.SetColor("_DeepColor", new Color(0.02f, 0.24f, 0.46f, 1f));
        mat.SetVector("_Absorb", new Vector4(0.022f, 0.009f, 0.006f, 0f));
        mat.SetFloat("_Glossiness", 0.94f);
        mat.SetFloat("_FresnelPower", 3.5f);
        mat.SetFloat("_FresnelBoost", 0.12f);
        mat.SetFloat("_MinAlpha", 0.20f);
        mat.SetFloat("_MaxAlpha", 0.80f);
        mat.SetFloat("_DepthFade", 26f);
        mat.SetFloat("_Ripple", 0.55f);
        mat.SetFloat("_SunSpec", 0.9f);
        EditorUtility.SetDirty(mat);
        return mat;
    }

    static void PlaceLights()
    {
        // 固定世界方向的主光 + 补光，保证六个视角都能看清地形
        var sunGo = new GameObject("Sun");
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.97f, 0.92f);
        sun.intensity = 1.05f;
        sun.shadows = LightShadows.Soft;
        sunGo.transform.rotation = Quaternion.LookRotation(new Vector3(-0.28f, -0.90f, -0.34f));

        var fillGo = new GameObject("Fill");
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.72f, 0.82f, 1f);
        fill.intensity = 0.12f;
        fill.shadows = LightShadows.None;
        fillGo.transform.rotation = Quaternion.LookRotation(new Vector3(0.55f, -0.18f, 0.62f));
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
        Add(GridScene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}











