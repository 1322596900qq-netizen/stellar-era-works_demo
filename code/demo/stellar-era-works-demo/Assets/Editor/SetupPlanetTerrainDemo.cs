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
    const string GridScene = "Assets/Scenes/Demo3PlanetGrid.unity";
    const string ConfigPath = "Assets/Settings/PlanetCameraConfig.asset";
    const string MaterialDir = "Assets/Materials";
    const string GrassMatPath = "Assets/Materials/GrassBlade.mat";

    /// <summary>Demo4 = v3.0：4km 星球 + 球面草地 + 连续大气。菜单与批处理入口都按 v3.0 搭场景。</summary>
    [MenuItem("Stellar Era/Setup Demo4 Planet Terrain Scene")]
    public static void Run()
    {
        Setup(false, 2000f, 8, true);
    }

    public static void RunBatch()
    {
        Setup(true, 2000f, 8, true);
    }

    /// <summary>v3.0 别名（出图管线沿用 RunBatchV3 入口）。</summary>
    [MenuItem("Stellar Era/Setup Demo4 Planet Grass (v3.0)")]
    public static void RunV3()
    {
        Run();
    }

    public static void RunBatchV3()
    {
        RunBatch();
    }

    /// <summary>
    /// Demo4 统一使用 4km 星球（半径 2000m）、8 级细分（顶点间距 ≈8.2m）与星球草地。
    /// </summary>
    static void Setup(bool exitWhenDone, float planetRadius = 2000f, int planetSubdiv = 8, bool withGrass = true)
    {
        try
        {
            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory(MaterialDir);

            var landMat = LoadOrCreateVertexColorMaterial("PlanetTerrainLand.mat", 0.12f);
            var treeMat = LoadOrCreateTreeMaterial("PlanetTerrainTrees.mat");
            EditorUtility.SetDirty(treeMat);
            var waterMat = LoadOrCreateWaterMaterial("PlanetTerrainWater.mat");

            var config = AssetDatabase.LoadAssetAtPath<PlanetCameraConfig>(ConfigPath);
            if (config == null)
            {
                config = ScriptableObject.CreateInstance<PlanetCameraConfig>();
                AssetDatabase.CreateAsset(config, ConfigPath);
            }
            config.planetRadius = planetRadius;
            config.fieldOfView = 35f;
            EditorUtility.SetDirty(config);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var l in Object.FindObjectsOfType<Light>())
                Object.DestroyImmediate(l.gameObject);

            var root = new GameObject("PlanetTerrainDemo");
            root.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);

            var planet = root.AddComponent<PlanetManager>();
            planet.radius = planetRadius;
            planet.subdivisions = planetSubdiv;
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

            // v3.0：地表着色器按孪生烘焙的“离岸距离”做窄沙滩 → 鲜绿草地渐变
            landMat.SetFloat("_Radius", planet.radius);
            landMat.SetFloat("_WaterLevel", planet.waterLevel);
            landMat.SetFloat("_SandWidth", 8f);
            landMat.SetColor("_SandColor", new Color(0.96f, 0.90f, 0.70f, 1f));
            landMat.SetFloat("_RimStrength", 1f);
            landMat.SetFloat("_MicroRelief", 1f);   // v2.3：地表近景开启 5~10cm 伪微起伏
            EditorUtility.SetDirty(landMat);

            // v1.2：岸线泡沫带
            waterMat.SetColor("_FoamColor", new Color(0.90f, 0.97f, 0.98f));
            waterMat.SetFloat("_FoamStrength", 0.50f);
            waterMat.SetFloat("_FoamWidth", 0.15f);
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

            var rig = cam.gameObject.GetComponent<PlanetCameraManager>();
            if (rig == null) rig = cam.gameObject.AddComponent<PlanetCameraManager>();
            rig.config = config;
            rig.planetRoot = root.transform;
            rig.body = planet;
            rig.targetCamera = cam;
            rig.zoomT = 0.62f;
            rig.focusLonDeg = 20f;
            rig.focusLatDeg = 26f;
            rig.yawDeg = 0f;
            rig.pitchUserDeg = -10f;
            rig.ForceSnapApply();

            PlaceLights();

            // v3.0：球面草地——草场跟着相机走，只长在草地生物群系上
            if (withGrass)
            {
                var grassMat = AssetDatabase.LoadAssetAtPath<Material>(GrassMatPath);
                if (grassMat == null)
                {
                    var grassShader = Shader.Find("LittlePlanet/GrassBlade");
                    if (grassShader == null) throw new System.Exception("shader not found: LittlePlanet/GrassBlade");
                    grassMat = new Material(grassShader);
                    AssetDatabase.CreateAsset(grassMat, GrassMatPath);
                }
                var grassGo = new GameObject("GrassManager");
                grassGo.transform.SetParent(root.transform, false);
                var grass = grassGo.AddComponent<GrassManager>();
                grass.planetMode = true;
                grass.planet = planet;
                grass.followTarget = cam.transform;
                grass.grassMaterial = grassMat;   // 资源引用，避免独立播放器剔除着色器
                grass.patchTextureSize = 160;
                grass.heightMin = 0.18f;
                grass.heightMax = 0.34f;
                grass.widthRatio = 0.060f;
                // 与场景主光同步，草叶受光方向才不会和地表相反
                var sunTr = GameObject.Find("Sun");
                if (sunTr != null) grass.sunDirection = -sunTr.transform.forward;
                grass.sunColor = new Color(1f, 0.97f, 0.88f);
                grass.ambientColor = new Color(0.40f, 0.46f, 0.46f);
            }

            // v2.1：大气层是独立组件，与星球本体解耦；月球这类无大气星体不挂即可
            var atmo = root.GetComponent<AtmosphereManager>();
            if (atmo == null) atmo = root.AddComponent<AtmosphereManager>();
            atmo.body = planet;
            // 参数显式写进场景，避免代码默认值改动后场景仍是旧值
            // v3.0.1：唯一连续大气——同一套光学厚度公式同时给出太空边缘蓝环与地面蓝天
            atmo.glowWidth = 0.09f;            // 0.09R：亮芯保持，外层 65% 用来渐隐进太空
            atmo.densityScaleHeight = 0.20f;   // 标高 36m，亮芯宽度与 0.06R 版本一致
            atmo.intensity = 1.0f;
            atmo.zenithColor = new Color(0.13f, 0.40f, 0.88f);
            atmo.horizonColor = new Color(0.68f, 0.87f, 1.0f);
            atmo.nightColor = new Color(0.03f, 0.10f, 0.34f);
            atmo.sunsetColor = new Color(1.0f, 0.70f, 0.42f);
            atmo.Build();

            if (cam.gameObject.GetComponent<PlanetCameraInputController>() == null)
                cam.gameObject.AddComponent<PlanetCameraInputController>();
            var hud = cam.gameObject.GetComponent<Demo4PlanetPage>();
            if (hud == null) hud = cam.gameObject.AddComponent<Demo4PlanetPage>();
            hud.planet = planet;
            hud.rig = rig;

            // v3.0：总曝光控制在 ~1.0，避免高光被裁切成发白的“死色”
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.28f, 0.34f, 0.42f);

            // 纵深：轻雾与背景同色，避免“贴图球”观感
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.00004f;
            RenderSettings.fogColor = new Color(0.58f, 0.72f, 0.86f);

            // 4km 星球：六视图相机距地表约 3600m，阴影距离按半径 3.2R 覆盖
            QualitySettings.shadows = ShadowQuality.All;
            QualitySettings.shadowDistance = planet.radius * 3.2f;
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

    /// <summary>树木专用：行星径向昼夜，避免 Standard 网格法线在夜侧偷光。</summary>
    static Material LoadOrCreateTreeMaterial(string fileName)
    {
        string path = Path.Combine(MaterialDir, fileName);
        var shader = Shader.Find("LittlePlanet/PlanetTrees");
        if (shader == null) throw new System.Exception("shader not found: LittlePlanet/PlanetTrees");
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(shader);
            AssetDatabase.CreateAsset(mat, path);
        }
        mat.shader = shader;
        mat.SetFloat("_UseVertexColor", 1f);
        mat.SetFloat("_LeafWrap", 0.35f);
        // 径向光照后不再需要 ×2 提亮；略高于 1 保持针叶可读
        mat.SetColor("_Color", new Color(1.15f, 1.15f, 1.15f, 1f));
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
        // v2.4.1：海水回到“半透明青蓝”，深蓝只留一点点；亮蓝交给大气，不再由海水承担。
        // 浅水色偏蓝而不是偏绿，否则透出暖沙底会变成薄荷绿。
        mat.SetColor("_Color", new Color(0.12f, 0.78f, 0.92f, 1f));
        mat.SetColor("_DeepColor", new Color(0.14f, 0.50f, 0.74f, 1f));
        mat.SetFloat("_MinAlpha", 0.36f);
        mat.SetFloat("_MaxAlpha", 0.82f);
        mat.SetFloat("_ShelfDepth", 2f);
        mat.SetFloat("_DepthFade", 36f);
        mat.SetColor("_RimColor", new Color(0.55f, 0.95f, 0.90f, 1f));
        mat.SetFloat("_RimBand", 0.40f);
        mat.SetFloat("_FresnelPower", 3.5f);
        mat.SetFloat("_FresnelBoost", 0.12f);
        mat.SetFloat("_SpecPower", 120f);
        mat.SetFloat("_SpecStrength", 0.55f);
        mat.SetFloat("_Ripple", 0.28f);
        mat.SetFloat("_WaveScale", 0.032f);
        mat.SetFloat("_WaveSpeed", 0.11f);
        EditorUtility.SetDirty(mat);
        return mat;
    }

    static void PlaceLights()
    {
        // 固定世界方向的主光 + 补光，保证六个视角都能看清地形
        // v3.0：更亮的暖白阳光 + 天蓝环境光，做出戴森球那种明快、通透的户外感
        var sunGo = new GameObject("Sun");
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.97f, 0.88f);
        sun.intensity = 0.85f;
        sun.shadows = LightShadows.Soft;
        sun.shadowStrength = 0.55f;
        sunGo.transform.rotation = Quaternion.LookRotation(new Vector3(0.34f, -0.48f, -0.81f));

        var fillGo = new GameObject("Fill");
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.72f, 0.86f, 1f);
        fill.intensity = 0.32f;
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
        Add(GridScene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}




















