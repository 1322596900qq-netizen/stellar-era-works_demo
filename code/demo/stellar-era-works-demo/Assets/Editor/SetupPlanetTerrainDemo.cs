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
    const string GrassMatPath = "Assets/Materials/GrassBlade.mat";

    [MenuItem("Stellar Era/Setup Demo4 Planet Terrain Scene")]
    public static void Run()
    {
        Setup(false);
    }

    public static void RunBatch()
    {
        Setup(true);
    }

    /// <summary>v3.0：4km 直径星球 + 球面草地（草只长在草地生物群系），供星球级草地出图。</summary>
    [MenuItem("Stellar Era/Setup Demo4 Planet Grass (v3.0)")]
    public static void RunV3()
    {
        Setup(false, 2000f, 8, true);
    }

    public static void RunBatchV3()
    {
        Setup(true, 2000f, 8, true);
    }

    static void Setup(bool exitWhenDone, float planetRadius = 1000f, int planetSubdiv = 7, bool withGrass = false)
    {
        try
        {
            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory(MaterialDir);

            var landMat = LoadOrCreateVertexColorMaterial("PlanetTerrainLand.mat", 0.12f);
            var treeMat = LoadOrCreateVertexColorMaterial("PlanetTerrainTrees.mat", 0.06f);
            // 树冠多为背光斜面，只吃环境光会发黑；用材质色微提亮，接近戴森球的明亮针叶林
            treeMat.SetColor("_Color", new Color(2.0f, 2.0f, 2.0f, 1f));
            // 树的尺寸小、轮廓占比高，开大气边缘光会整棵发蓝，这里关掉
            treeMat.SetFloat("_RimStrength", 0f);
            treeMat.SetFloat("_MicroRelief", 0f);   // v2.3：微起伏只作用于地表，别把树冠弄成噪点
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

            var planet = root.AddComponent<ProceduralPlanet>();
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
                var grassGo = new GameObject("GrassField");
                grassGo.transform.SetParent(root.transform, false);
                var grass = grassGo.AddComponent<GrassField>();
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
            var atmo = root.GetComponent<PlanetAtmosphere>();
            if (atmo == null) atmo = root.AddComponent<PlanetAtmosphere>();
            atmo.body = planet;
            // 参数显式写进场景，避免代码默认值改动后场景仍是旧值
            // v3.0：戴森球式大气——贴边亮青窄芯 + 饱和蓝宽尾，厚度按半径比例（0.38R）
            atmo.shellIntensity = 1.18f;
            atmo.glowWidth = 0.38f;
            atmo.glowPower = 1.55f;
            atmo.dayColor = new Color(0.10f, 0.42f, 1.0f);
            atmo.rimColor = new Color(0.60f, 0.86f, 1.0f);
            atmo.nightColor = new Color(0.03f, 0.10f, 0.34f);
            atmo.zenithColor = new Color(0.13f, 0.40f, 0.88f);
            atmo.horizonColor = new Color(0.68f, 0.87f, 1.0f);
            atmo.hazeColor = new Color(0.80f, 0.90f, 0.97f);
            atmo.skyHeight = planet.radius * 0.6f;
            atmo.Build();

            if (cam.gameObject.GetComponent<PlanetCameraInput>() == null)
                cam.gameObject.AddComponent<PlanetCameraInput>();
            var hud = cam.gameObject.GetComponent<PlanetTerrainHud>();
            if (hud == null) hud = cam.gameObject.AddComponent<PlanetTerrainHud>();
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
        Add(PreviewScene);
        Add(OrbitScene);
        Add(GridScene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}




















