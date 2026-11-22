using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 树木夜侧自测：晨昏线整星 + 夜侧近景，验收树冠不再「自发光」。
/// 批处理：-batchmode -quit -executeMethod TreeNightLightingCapture.Capture
/// 出图：art/探索/星系v4.1/tree_night_*.png
/// </summary>
public static class TreeNightLightingCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const int ImageSize = 1200;

    [MenuItem("StellarEra/Capture Tree Night Lighting")]
    public static void Capture()
    {
        try
        {
            Run();
            if (Application.isBatchMode) EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[TreeNight] EXCEPTION " + ex);
            if (Application.isBatchMode) EditorApplication.Exit(1);
            throw;
        }
    }

    static void Run()
    {
        if (!File.Exists(ScenePath))
            throw new Exception("missing scene " + ScenePath);

        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        var planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        var cam = Camera.main;
        var atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        var sunMgr = UnityEngine.Object.FindObjectOfType<PseudoSunLightManager>();
        var rig = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        if (planet == null || cam == null)
            throw new Exception("planet/camera missing");

        if (rig != null) rig.enabled = false;

        var treeShader = Shader.Find("LittlePlanet/PlanetTrees");
        if (treeShader == null) throw new Exception("missing shader LittlePlanet/PlanetTrees");
        // 用新实例，避免场景里旧 Material 仍绑 VertexColorLit
        var treeMatRuntime = new Material(treeShader);
        treeMatRuntime.name = "PlanetTrees_Runtime";
        treeMatRuntime.SetColor("_Color", new Color(1.15f, 1.15f, 1.15f, 1f));
        treeMatRuntime.SetFloat("_UseVertexColor", 1f);
        treeMatRuntime.SetFloat("_LeafWrap", 0.35f);
        planet.treeMaterial = treeMatRuntime;

        planet.enableTrees = true;
        if (planet.treeCount < 8000) planet.treeCount = 12000;
        planet.Rebuild();
        if (atmo != null) { atmo.body = planet; atmo.Build(); }

        var treesTr = planet.transform.Find("Trees");
        if (treesTr == null) throw new Exception("Trees child missing after Rebuild");
        var mr = treesTr.GetComponent<MeshRenderer>();
        if (mr == null) throw new Exception("Trees MeshRenderer missing");
        mr.sharedMaterial = treeMatRuntime;
        Debug.Log("[TreeNight] Trees.shader=" + mr.sharedMaterial.shader.name + " mat=" + mr.sharedMaterial.name);

        // 伪太阳：固定世界方向，保证画面左侧昼、右侧夜（与用户截图同构）
        Vector3 sunDir = new Vector3(-0.85f, 0.15f, 0.50f).normalized;
        var cfg = CelestialLightingConfig.CreateRuntimeDefaults();
        cfg.PushShaderGlobals();
        Shader.SetGlobalVector("_SunDir", new Vector4(sunDir.x, sunDir.y, sunDir.z, 0f));
        Shader.SetGlobalColor("_SunColor", cfg.sunColorDay);
        Shader.SetGlobalColor("_Ambient", cfg.ambientDay);
        if (sunMgr != null)
        {
            sunMgr.lightingConfig = cfg;
            sunMgr.ApplyShadowBudget();
            sunMgr.Apply(sunDir);
        }
        else
        {
            var light = UnityEngine.Object.FindObjectOfType<Light>();
            if (light != null && light.type == LightType.Directional)
                light.transform.rotation = Quaternion.LookRotation(-sunDir, Vector3.up);
        }
        Shader.SetGlobalFloat("_DayNightLayerOn", 0f);
        Debug.Log(string.Format("[TreeNight] globals shade=[{0:F2},{1:F2}] floor={2:F3} sun={3}",
            cfg.shadeNdlLow, cfg.shadeNdlHigh, cfg.nightAmbFloor, sunDir));

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        string outDir = Path.Combine(repoRoot, "art", "探索", "星系v4.1");
        Directory.CreateDirectory(outDir);

        var rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        cam.targetTexture = rt;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.01f, 0.015f, 0.04f);
        cam.farClipPlane = 200000f;
        cam.fieldOfView = 35f;

        float R = planet.radius;
        Vector3 center = planet.transform.position;

        // 1) 整星：晨昏线横过，夜侧应有树但不发亮
        cam.transform.position = center + new Vector3(0f, R * 0.15f, -R * 4.2f);
        cam.transform.LookAt(center, Vector3.up);
        Shoot(cam, rt, atmo, sunMgr != null ? sunMgr.directionalSun : null, outDir, "tree_night_01_terminator_planet.png");

        // 2) 夜半球整面：相机在 -sunDir 外侧，应看到暗树冠（非薄荷绿发光）
        cam.fieldOfView = 35f;
        cam.transform.position = center - sunDir * (R * 4.0f) + Vector3.up * (R * 0.05f);
        cam.transform.LookAt(center, Vector3.up);
        Shoot(cam, rt, atmo, sunMgr != null ? sunMgr.directionalSun : null, outDir, "tree_night_02_night_hemisphere.png");

        // 3) 夜侧低空：选背光树，径向抬高 220m 俯视树冠
        Vector3 look = FindTreeDirBySun(planet, sunDir, maxDot: -0.25f);
        cam.fieldOfView = 50f;
        cam.transform.position = center + look * (R + 220f);
        cam.transform.LookAt(center + look * R, look);
        Debug.Log(string.Format("[TreeNight] night closeup tree·sun={0:F3} trees={1}",
            Vector3.Dot(look, sunDir), planet.TreeCount));
        Shoot(cam, rt, atmo, sunMgr != null ? sunMgr.directionalSun : null, outDir, "tree_night_03_night_closeup.png");

        // 4) 昼侧对照：迎光树同机位高度
        Vector3 lookDay = FindTreeDirBySun(planet, sunDir, minDot: 0.40f);
        cam.transform.position = center + lookDay * (R + 220f);
        cam.transform.LookAt(center + lookDay * R, lookDay);
        Debug.Log(string.Format("[TreeNight] day closeup tree·sun={0:F3}", Vector3.Dot(lookDay, sunDir)));
        Shoot(cam, rt, atmo, sunMgr != null ? sunMgr.directionalSun : null, outDir, "tree_night_04_day_closeup.png");

        cam.targetTexture = null;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
        AssetDatabase.Refresh();
        Debug.Log("[TreeNight] done → " + outDir);
    }

    /// <summary>按与太阳夹角筛选树：minDot/maxDot 约束 planetN·sun；没有符合的则退回 ±sunDir。</summary>
    static Vector3 FindTreeDirBySun(PlanetManager planet, Vector3 sunDir, float minDot = float.NegativeInfinity, float maxDot = float.PositiveInfinity)
    {
        sunDir.Normalize();
        int n = planet.TreeCount;
        float bestScore = -1f;
        Vector3 bestDir = maxDot < 0f ? -sunDir : sunDir;
        for (int i = 0; i < n; i++)
        {
            Vector3 d = planet.TreeDirection(i);
            float ndl = Vector3.Dot(d, sunDir);
            if (ndl < minDot || ndl > maxDot) continue;
            // 越靠近约束中心越好，并略偏好「相机友好」的 z>0
            float score = 1f - Mathf.Abs(ndl - 0.5f * (Mathf.Max(minDot, -1f) + Mathf.Min(maxDot, 1f)));
            score += Mathf.Max(0f, d.z) * 0.1f;
            if (score > bestScore)
            {
                bestScore = score;
                bestDir = d;
            }
        }
        return bestDir.normalized;
    }

    static void Shoot(Camera cam, RenderTexture rt, AtmosphereManager atmo, Light sun, string dir, string name)
    {
        if (atmo != null) atmo.UpdateView(cam, sun);
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply(false, false);

        // 粗验收：右半屏（默认夜侧）平均亮度应明显低于左半屏
        if (name.Contains("terminator"))
        {
            float left = AvgLuma(tex, 0, ImageSize / 2);
            float right = AvgLuma(tex, ImageSize / 2, ImageSize);
            Debug.Log(string.Format("[TreeNight] terminator luma L={0:F3} R={1:F3} ratio={2:F2}",
                left, right, right > 1e-4f ? left / right : 999f));
            if (right > left * 0.85f)
                Debug.LogWarning("[TreeNight] night half still bright — check tree shade");
        }

        string path = Path.Combine(dir, name);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        Debug.Log("[TreeNight] saved " + path);
    }

    static float AvgLuma(Texture2D tex, int x0, int x1)
    {
        var px = tex.GetPixels(x0, 0, x1 - x0, tex.height);
        double s = 0;
        for (int i = 0; i < px.Length; i++)
            s += 0.299 * px[i].r + 0.587 * px[i].g + 0.114 * px[i].b;
        return (float)(s / Math.Max(1, px.Length));
    }
}
