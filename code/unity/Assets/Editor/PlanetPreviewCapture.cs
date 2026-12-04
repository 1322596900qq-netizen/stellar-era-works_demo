using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 导入直径 2km（半径 1km）星球 FBX，按材质/机位规则出图，对齐 Blender Camera_B。
/// </summary>
public static class PlanetPreviewCapture
{
    // 仓库根：优先从工程目录推导，其次本机 D 盘，最后远端 C 盘；逐个试，存在即用
    static readonly string RepoRoot = FindRepoRoot();
    static readonly string ExploreDir = Path.Combine(RepoRoot, "resource", "探索");
    static readonly string OutTemp = Path.Combine(RepoRoot, "temp", "planet_unity_r1000.png");
    static readonly string OutArt = Path.Combine(RepoRoot, "art", "2026-11-16", "planet_unity_r1000.png");

    static string FindRepoRoot()
    {
        string[] candidates =
        {
            Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", "..")),
            @"D:\gitcode\stellar-era-works",
            @"C:\gitcode\stellar-era-works"
        };
        foreach (var root in candidates)
        {
            if (Directory.Exists(Path.Combine(root, "resource"))) return root;
        }
        return candidates[0];
    }
    const string FbxName = "m0_little_planet_r1000.fbx";
    const string FbxPath = "Assets/Models/m0_little_planet_r1000.fbx";
    const string ScenePath = "Assets/Scenes/PlanetPreview.unity";

    /// <summary>半径 1km / 直径 2km 星球预览（从 resource/探索 同步 FBX）。</summary>
    public static void RunR1000() => Run();

    static void SyncExploreFbx(string fileName, string assetsPath)
    {
        string src = Path.Combine(ExploreDir, fileName);
        if (!File.Exists(src))
            throw new System.Exception("missing explore fbx: " + src);
        Directory.CreateDirectory(Path.GetDirectoryName(assetsPath));
        File.Copy(src, assetsPath, true);
        AssetDatabase.ImportAsset(assetsPath, ImportAssetOptions.ForceSynchronousImport);
        Debug.Log("[PlanetPreview] synced " + assetsPath + " from " + src);
    }

    // Blender Camera_B / Sun / Fill（Z-up）。Unity bakeAxisConversion ≈ (x, z, -y)
    static readonly Vector3 BlenderCamLoc = new Vector3(-4480f, 2880f, 3072f);
    static readonly Vector3 BlenderCamUp = new Vector3(0.420293f, -0.270188f, 0.866229f);
    static readonly Vector3 BlenderSunFwd = new Vector3(-0.42992f, 0.66900f, -0.60631f);
    static readonly Vector3 BlenderFillFwd = new Vector3(-0.90721f, 0.09605f, -0.40958f);

    public static void Run()
    {
        // 权威源：resource/探索（直径 2km 唯一星球）
        SyncExploreFbx(FbxName, FbxPath);
        RunInternal(FbxPath, OutArt, OutTemp);
    }

    static void RunInternal(string fbxPath, string outArt, string outTemp)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(outTemp));
            Directory.CreateDirectory(Path.GetDirectoryName(outArt));
            Directory.CreateDirectory("Assets/Scenes");
            AssetDatabase.ImportAsset("Assets/Shaders", ImportAssetOptions.ImportRecursive);

            ConfigureFbxImporter(fbxPath);
            AssetDatabase.Refresh();

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(fbxPath);
            if (prefab == null)
            {
                Debug.LogError("[PlanetPreview] missing FBX " + fbxPath);
                EditorApplication.Exit(2);
                return;
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            // 去掉默认灯，避免和我们的日光叠爆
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
            int atm = ApplyThinAtmosphere(planet);
            report.AppendLine("atm=" + atm);
            Debug.Log("[PlanetPreview] " + report.ToString().Replace("\n", " | "));

            Bounds b;
            if (!CollectBounds(planet, out b))
            {
                Debug.LogError("[PlanetPreview] no renderers");
                EditorApplication.Exit(3);
                return;
            }
            Vector3 center = b.center;
            float radius = Mathf.Max(b.extents.x, Mathf.Max(b.extents.y, b.extents.z));
            Vector3 waterFocus;
            bool hasWater = TryWaterFocus(planet, out waterFocus);
            Debug.Log(string.Format("[PlanetPreview] center={0} radius={1:F1} rends={2} waterFocus={3} hasWater={4}",
                center, radius, planet.GetComponentsInChildren<Renderer>(true).Length, waterFocus, hasWater));

            // Blender world BG ≈ (0.015, 0.03, 0.08)
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.18f, 0.22f, 0.30f);

            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                cam = go.AddComponent<Camera>();
                go.tag = "MainCamera";
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.015f, 0.03f, 0.08f);
            cam.fieldOfView = 35f; // Blender lens 35mm ≈ 此 FOV
            cam.nearClipPlane = 2f;
            cam.farClipPlane = 160000f;
            cam.allowMSAA = true;
            cam.allowHDR = false;

            // 与 Blender Camera_B 同方向：从原点看去的方向 × 同距离
            // bakeAxis 后用 (x,z,-y)：否则迎光面会偏到极区而不是草甸/湖面
            Vector3 camDir = BlenderToUnity(BlenderCamLoc).normalized;
            // Camera_B 相对 R=2000；半径变化时等比例拉近/拉远
            float camDist = BlenderCamLoc.magnitude * Mathf.Max(0.25f, radius / 2000f);
            Vector3 camLoc = center + camDir * camDist;
            Vector3 camUp = BlenderToUnity(BlenderCamUp).normalized;
            if (camUp.sqrMagnitude < 1e-6f) camUp = Vector3.up;
            // 略偏向水面焦点，让湖面进入构图（对齐 Blender Camera_B 里可见的水体）
            Vector3 look = hasWater ? Vector3.Lerp(center, waterFocus, 0.35f) : center;
            cam.transform.position = camLoc;
            cam.transform.rotation = Quaternion.LookRotation((look - camLoc).normalized, camUp);
            Debug.Log(string.Format("[PlanetPreview] camLoc={0} camDir={1} dist={2:F0} look={3}", camLoc, camDir, camDist, look));

            // 与 Blender setup_world_lights_cameras 对齐（方向用 BlenderSunFwd / BlenderFillFwd）
            Vector3 sunFwdU = BlenderToUnity(BlenderSunFwd).normalized;
            var sunGo = new GameObject("Sun");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.97f, 0.92f);
            sun.intensity = 1.35f; // ≈ Blender Sun.energy 3.4
            sun.shadows = LightShadows.Soft;
            sunGo.transform.rotation = Quaternion.LookRotation(sunFwdU, cam.transform.up);

            Vector3 fillFwdU = BlenderToUnity(BlenderFillFwd).normalized;
            var fillGo = new GameObject("Fill");
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = new Color(0.62f, 0.74f, 1f);
            fill.intensity = 0.22f; // ≈ Blender Fill.energy 0.18
            fill.shadows = LightShadows.None;
            fillGo.transform.rotation = Quaternion.LookRotation(fillFwdU, cam.transform.up);

            Debug.Log(string.Format("[PlanetPreview] sunFwdU={0} fillFwdU={1}", sunFwdU, fillFwdU));

            EditorSceneManager.SaveScene(scene, ScenePath);

            int w = 1280, h = 720;
            var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply(false, false);
            cam.targetTexture = null;
            RenderTexture.active = null;
            byte[] bytes = tex.EncodeToPNG();
            File.WriteAllBytes(outTemp, bytes);
            File.WriteAllBytes(outArt, bytes);
            Object.DestroyImmediate(tex);
            Object.DestroyImmediate(rt);

            Debug.Log("[PlanetPreview] wrote " + outArt + " size=" + bytes.Length);
            AssetDatabase.SaveAssets();
            EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetPreview] EXCEPTION " + ex);
            EditorApplication.Exit(4);
        }
    }

    /// <summary>Blender Z-up → Unity Y-up（与 bakeAxis 网格一致：x, z, y）。</summary>
    static Vector3 BlenderToUnity(Vector3 b)
    {
        return new Vector3(b.x, b.z, b.y);
    }

    static bool CollectBounds(GameObject root, out Bounds b)
    {
        b = default;
        bool has = false;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.enabled || !r.gameObject.activeInHierarchy) continue;
            string n = r.gameObject.name.ToLowerInvariant();
            if (n.Contains("polarglow") || n.Contains("star")) continue;
            if (!has) { b = r.bounds; has = true; }
            else b.Encapsulate(r.bounds);
        }
        return has;
    }

    static bool TryWaterFocus(GameObject root, out Vector3 focus)
    {
        focus = Vector3.zero;
        Bounds wb = default;
        bool has = false;
        foreach (var r in root.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.enabled) continue;
            var mats = r.sharedMaterials;
            if (mats == null) continue;
            bool water = false;
            for (int i = 0; i < mats.Length; i++)
            {
                if (mats[i] == null) continue;
                string n = NormalizeMatName(mats[i].name);
                if (n == "water" || n == "river") { water = true; break; }
            }
            if (!water) continue;
            if (!has) { wb = r.bounds; has = true; }
            else wb.Encapsulate(r.bounds);
        }
        if (!has) return false;
        focus = wb.center;
        return true;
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
        if (vc == null) Debug.LogError("[PlanetPreview] missing shader VertexColorLit");
        if (water == null) Debug.LogError("[PlanetPreview] missing shader PlanetWater");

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
                    // 半透明水质（对齐圣诞分支 / Blender WAlpha），浅岸可透出珊瑚海星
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
                    else if (vc != null)
                    {
                        mat.shader = vc;
                        mat.SetColor("_Color", new Color(0.22f, 0.68f, 0.88f, 0.55f));
                        mat.SetFloat("_UseVertexColor", 1f);
                        mat.SetFloat("_Glossiness", 0.75f);
                    }
                    w++;
                }
                else if (vc != null && (n == "land_vc" || n == "ice_vc" || n == "rock_vc" || n == "ice_stream" || n == "snow"))
                {
                    // 顶点色已烘好最终色；tint 必须保持白，否则 FBX 带进来的灰 _Color 会把整颗星球压暗发浑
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
                else
                {
                    // 树叶/树干等：尽量开顶点色
                    if (vc != null && mat.HasProperty("_Color") && mat.shader != null
                        && mat.shader.name.Contains("Standard"))
                    {
                        // 很多植被 FBX 只有 BaseColor；若有顶点色也套 VC
                        bool likelyVc = n.Contains("leaf") || n.Contains("bark") || n.Contains("trunk")
                                        || n.Contains("tree") || n.Contains("grass") || n.Contains("cloud");
                        if (likelyVc)
                        {
                            // 树叶/云：保留 FBX baseColor 作 tint（它们通常不靠顶点色）
                            Color tint = mat.HasProperty("_Color") ? mat.GetColor("_Color") : Color.white;
                            // 若几乎是白/灰，改用顶点色
                            bool useVc = tint.maxColorComponent < 0.05f || (tint.r > 0.85f && tint.g > 0.85f && tint.b > 0.85f);
                            mat.shader = vc;
                            mat.SetColor("_Color", useVc ? Color.white : tint);
                            mat.SetFloat("_UseVertexColor", useVc ? 1f : 0f);
                            mat.SetFloat("_Glossiness", 0.15f);
                            t++;
                            continue;
                        }
                    }
                    kept++;
                }
            }
        }
        report.AppendLine(string.Format("mats water={0} terrainVC={1} ice={2} keptStandard={3} vcShader={4}",
            w, t, ice, kept, vc != null));
    }

    static string NormalizeMatName(string raw)
    {
        string n = raw.ToLowerInvariant();
        int p = n.IndexOf('('); if (p > 0) n = n.Substring(0, p).Trim();
        n = n.Replace(" (instance)", "").Trim();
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
                    if (mat == null) continue;
                    if (NormalizeMatName(mat.name) == "atmosphere") { hit = true; break; }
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

    static void ConfigureFbxImporter(string path)
    {
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var imp = AssetImporter.GetAtPath(path) as ModelImporter;
        if (imp == null)
        {
            Debug.LogError("[PlanetPreview] no importer");
            return;
        }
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
        if (imp.isReadable) { imp.isReadable = false; dirty = true; }
        if (imp.indexFormat != ModelImporterIndexFormat.UInt32)
        { imp.indexFormat = ModelImporterIndexFormat.UInt32; dirty = true; }
        if (dirty)
        {
            imp.SaveAndReimport();
            Debug.Log("[PlanetPreview] FBX importer reconfigured bakeAxis/fileScale/UInt32/materials");
        }
        else Debug.Log("[PlanetPreview] FBX importer already ok");
    }
}
