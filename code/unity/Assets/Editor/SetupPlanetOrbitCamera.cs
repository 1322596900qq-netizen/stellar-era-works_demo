using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 搭建 PlanetOrbitCamera 场景、同步 FBX、写入 Build Settings。
/// </summary>
public static class SetupPlanetOrbitCamera
{
    const string FbxAsset = "Assets/Models/m0_little_planet_r1000.fbx";
    const string ScenePath = "Assets/Scenes/PlanetOrbitCamera.unity";
    const string MenuScene = "Assets/Scenes/MainMenu.unity";
    const string PreviewScene = "Assets/Scenes/PlanetPreview.unity";
    const string ConfigPath = "Assets/Settings/PlanetCameraConfig.asset";

    [MenuItem("StellarEra/Setup Planet Orbit Camera Scene")]
    public static void RunMenu() => Run(exitWhenDone: false);

    public static void RunBatch() => Run(exitWhenDone: true);

    static void Run(bool exitWhenDone)
    {
        try
        {
            SyncFbxFromResource();
            ConfigureFbxImporter(FbxAsset);
            AssetDatabase.ImportAsset("Assets/Shaders", ImportAssetOptions.ImportRecursive);
            AssetDatabase.ImportAsset("Assets/Scripts", ImportAssetOptions.ImportRecursive);
            AssetDatabase.Refresh();

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(FbxAsset);
            if (prefab == null)
                throw new System.Exception("missing FBX " + FbxAsset);

            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory("Assets/Settings");

            var config = AssetDatabase.LoadAssetAtPath<PlanetCameraConfig>(ConfigPath);
            if (config == null)
            {
                config = ScriptableObject.CreateInstance<PlanetCameraConfig>();
                AssetDatabase.CreateAsset(config, ConfigPath);
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var l in Object.FindObjectsOfType<Light>())
                Object.DestroyImmediate(l.gameObject);

            var planet = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            if (planet == null) planet = Object.Instantiate(prefab);
            planet.name = "LittlePlanet";
            planet.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);

            foreach (var bakedCam in planet.GetComponentsInChildren<Camera>(true))
                bakedCam.gameObject.SetActive(false);
            foreach (var bakedLight in planet.GetComponentsInChildren<Light>(true))
                bakedLight.gameObject.SetActive(false);

            var report = new StringBuilder();
            HideStarsAndGlowShells(planet, report);
            StyleTerrainWater(planet, report);
            report.AppendLine("atm=" + ApplyThinAtmosphere(planet));
            Debug.Log("[PlanetOrbit] " + report.ToString().Replace("\n", " | "));

            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                cam = go.AddComponent<Camera>();
                go.tag = "MainCamera";
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.01f, 0.015f, 0.04f);
            cam.fieldOfView = 35f;
            cam.nearClipPlane = 2f;
            cam.farClipPlane = 160000f;

            PlaceLights(cam);

            var rigGo = cam.gameObject;
            var rig = rigGo.GetComponent<PlanetCameraManager>();
            if (rig == null) rig = rigGo.AddComponent<PlanetCameraManager>();
            rig.config = config;
            rig.planetRoot = planet.transform;
            rig.targetCamera = cam;
            rig.zoomT = 0.85f;
            rig.focusLonDeg = 25f;
            rig.focusLatDeg = 12f;
            rig.yawDeg = 0f;
            rig.pitchUserDeg = 0f;
            rig.ForceSnapApply();

            if (rigGo.GetComponent<PlanetCameraInputController>() == null)
                rigGo.AddComponent<PlanetCameraInputController>();
            if (rigGo.GetComponent<PlanetOrbitPage>() == null)
                rigGo.AddComponent<PlanetOrbitPage>();

            EditorSceneManager.SaveScene(scene, ScenePath);
            EnsureBuildSettings();
            AssetDatabase.SaveAssets();
            Debug.Log("[PlanetOrbit] scene ready: " + ScenePath);
            if (exitWhenDone) EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetOrbit] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
            throw;
        }
    }

    static void EnsureBuildSettings()
    {
        var list = new List<EditorBuildSettingsScene>();
        void Add(string path)
        {
            if (File.Exists(Path.GetFullPath(path)) || AssetDatabase.LoadAssetAtPath<Object>(path) != null)
                list.Add(new EditorBuildSettingsScene(path, true));
        }
        Add(MenuScene);
        Add(PreviewScene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }

    static string RepoRoot()
    {
        // Project: .../code/demo/stellar-era-works-demo
        return Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
    }

    static void SyncFbxFromResource()
    {
        string explore = Path.Combine(RepoRoot(), "resource", "探索");
        string src = Path.Combine(explore, "m0_little_planet_r1000.fbx");
        if (!File.Exists(src))
        {
            // fallback: any fbx under resource
            if (Directory.Exists(Path.Combine(RepoRoot(), "resource")))
            {
                var hits = Directory.GetFiles(Path.Combine(RepoRoot(), "resource"), "m0_little_planet_r1000.fbx", SearchOption.AllDirectories);
                if (hits.Length > 0) src = hits[0];
            }
        }
        if (!File.Exists(src))
        {
            if (File.Exists(FbxAsset)) return;
            throw new System.Exception("FBX not found under resource/探索");
        }
        Directory.CreateDirectory("Assets/Models");
        File.Copy(src, FbxAsset, true);
        AssetDatabase.ImportAsset(FbxAsset, ImportAssetOptions.ForceSynchronousImport);
        Debug.Log("[PlanetOrbit] synced FBX from " + src);
    }

    static void PlaceLights(Camera cam)
    {
        Vector3 sunFwd = new Vector3(-0.42992f, -0.60631f, 0.66900f).normalized; // blender-ish
        var sunGo = new GameObject("Sun");
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, 0.97f, 0.92f);
        sun.intensity = 1.35f;
        sun.shadows = LightShadows.Soft;
        sunGo.transform.rotation = Quaternion.LookRotation(sunFwd, Vector3.up);

        var fillGo = new GameObject("Fill");
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(0.62f, 0.74f, 1f);
        fill.intensity = 0.22f;
        fill.shadows = LightShadows.None;
        fillGo.transform.rotation = Quaternion.LookRotation(new Vector3(-0.9f, -0.4f, 0.1f).normalized, Vector3.up);

        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.18f, 0.22f, 0.30f);
    }

    static void ConfigureFbxImporter(string path)
    {
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var imp = AssetImporter.GetAtPath(path) as ModelImporter;
        if (imp == null) return;
        bool dirty = false;
        if (!imp.bakeAxisConversion) { imp.bakeAxisConversion = true; dirty = true; }
        if (!imp.useFileScale) { imp.useFileScale = true; dirty = true; }
        if (imp.globalScale != 1f) { imp.globalScale = 1f; dirty = true; }
        if (imp.materialImportMode != ModelImporterMaterialImportMode.ImportViaMaterialDescription)
        { imp.materialImportMode = ModelImporterMaterialImportMode.ImportViaMaterialDescription; dirty = true; }
        if (imp.materialLocation != ModelImporterMaterialLocation.InPrefab)
        { imp.materialLocation = ModelImporterMaterialLocation.InPrefab; dirty = true; }
        if (imp.importAnimation) { imp.importAnimation = false; dirty = true; }
        if (imp.animationType != ModelImporterAnimationType.None)
        { imp.animationType = ModelImporterAnimationType.None; dirty = true; }
        if (imp.indexFormat != ModelImporterIndexFormat.UInt32)
        { imp.indexFormat = ModelImporterIndexFormat.UInt32; dirty = true; }
        if (dirty) imp.SaveAndReimport();
    }

    static void HideStarsAndGlowShells(GameObject root, StringBuilder report)
    {
        int n = 0;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            string on = r.gameObject.name.ToLowerInvariant();
            if (on.Contains("star") || on.Contains("polarglow")
                || (on.Contains("glow") && !on.Contains("aurora"))
                || on.StartsWith("atmosphere"))
            {
                r.enabled = false;
                n++;
            }
        }
        report.AppendLine("hideGlowShells=" + n);
    }

    static void StyleTerrainWater(GameObject root, StringBuilder report)
    {
        var vc = Shader.Find("LittlePlanet/VertexColorLit");
        var water = Shader.Find("LittlePlanet/PlanetWater");
        var iceGlass = Shader.Find("LittlePlanet/IceGlass");
        var seen = new HashSet<Material>();
        int w = 0, t = 0, ice = 0, kept = 0;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            string on = r.gameObject.name.ToLowerInvariant();
            if (on.Contains("aurora") || on.Contains("polarglow") || on.Contains("meteor")) continue;
            var mats = r.sharedMaterials;
            if (mats == null) continue;
            for (int i = 0; i < mats.Length; i++)
            {
                var mat = mats[i];
                if (mat == null || !seen.Add(mat)) continue;
                string n = NormalizeMatName(mat.name);
                if (n == "water" || n == "river")
                {
                    if (water != null)
                    {
                        mat.shader = water;
                        mat.SetColor("_Color", n == "water"
                            ? new Color(0.30f, 0.78f, 0.84f, 0.28f)
                            : new Color(0.22f, 0.70f, 0.82f, 0.40f));
                        mat.SetColor("_DeepColor", new Color(0.03f, 0.20f, 0.45f, 0.55f));
                        mat.SetFloat("_UseVertexColor", 1f);
                        mat.SetFloat("_MinAlpha", n == "water" ? 0.14f : 0.28f);
                        mat.SetFloat("_MaxAlpha", n == "water" ? 0.55f : 0.70f);
                        mat.SetFloat("_Glossiness", 0.85f);
                        mat.renderQueue = 3000;
                    }
                    w++;
                }
                else if (vc != null && (n == "land_vc" || n == "ice_vc" || n == "rock_vc" || n == "ice_stream" || n == "snow"))
                {
                    mat.shader = vc;
                    mat.SetColor("_Color", Color.white);
                    mat.SetFloat("_UseVertexColor", 1f);
                    mat.SetFloat("_Glossiness", (n.Contains("ice") || n == "snow") ? 0.45f : 0.22f);
                    t++;
                }
                else if (iceGlass != null && IsTownIce(n))
                {
                    Color tint = mat.HasProperty("_Color") ? mat.GetColor("_Color") : new Color(0.68f, 0.80f, 0.985f, 1f);
                    mat.shader = iceGlass;
                    mat.SetColor("_Color", tint);
                    mat.SetFloat("_Glossiness", 0.92f);
                    ice++;
                }
                else kept++;
            }
        }
        report.AppendLine(string.Format("mats water={0} terrainVC={1} ice={2} kept={3}", w, t, ice, kept));
    }

    static string NormalizeMatName(string raw)
    {
        string n = raw.ToLowerInvariant();
        int p = n.IndexOf('('); if (p > 0) n = n.Substring(0, p).Trim();
        int dot = n.IndexOf('.'); if (dot > 0) n = n.Substring(0, dot);
        if (n.StartsWith("t168_")) n = n.Substring(5);
        if (n.StartsWith("t167_")) n = n.Substring(5);
        return n;
    }

    static bool IsTownIce(string n)
    {
        switch (n)
        {
            case "iceblue": case "icepearl": case "icecollar": case "iceglobe":
            case "icegold": case "iceamber": case "icepost": case "t118_ice_veinwhite":
                return true;
            default: return false;
        }
    }

    static int ApplyThinAtmosphere(GameObject root)
    {
        var shader = Shader.Find("LittlePlanet/ThinAtmosphere");
        int count = 0;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            bool hit = r.name.Equals("Atmosphere", System.StringComparison.OrdinalIgnoreCase);
            if (!hit && r.sharedMaterials != null)
            {
                foreach (var mat in r.sharedMaterials)
                {
                    if (mat != null && NormalizeMatName(mat.name) == "atmosphere") { hit = true; break; }
                }
            }
            if (!hit) continue;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            r.receiveShadows = false;
            if (shader == null) { r.enabled = false; count++; continue; }
            var m = new Material(shader);
            m.name = "atmosphere_thin";
            m.SetColor("_RimColor", new Color(0.42f, 0.68f, 1.00f, 1f));
            m.SetFloat("_RimPower", 8.0f);
            m.SetFloat("_RimIntensity", 0.08f);
            m.renderQueue = 3040;
            r.sharedMaterial = m;
            count++;
        }
        return count;
    }
}
