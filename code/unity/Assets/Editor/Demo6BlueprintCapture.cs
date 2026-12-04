using System;
using System.Collections;
using System.IO;
using System.Reflection;
using System.Threading;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Demo6 蓝图/网格复审截图（8 张：近景建筑小人、蓝图 90%、上/下/三层 远+近）。
/// 批处理：Tuanjie.exe -batchmode -quit -executeMethod Demo6BlueprintCapture.Run -demo6BlueprintShot &lt;目录&gt;
/// </summary>
public static class Demo6BlueprintCapture
{
    const string ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";
    static string OutDir = "D:/gitcode/stellar-era-works/art/20261125_demo6_blueprint_review3";
    static string Probe;

    static void P(string m)
    {
        File.AppendAllText(Probe, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n");
    }

    public static void Run()
    {
        string[] args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-demo6BlueprintShot");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        Probe = Path.Combine(OutDir, "_demo6_blueprint_probe.txt");
        File.WriteAllText(Probe, "");
        P("start unity=" + Application.unityVersion);
        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION: " + e); }
        P("done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        var planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        if (planet == null) { P("FAIL no PlanetManager"); return; }

        if (!planet.IsBuilt)
        {
            var mi = typeof(PlanetManager).GetMethod("BuildRoutine", BindingFlags.NonPublic | BindingFlags.Instance);
            if (mi == null) { P("FAIL BuildRoutine missing"); return; }
            var e = (IEnumerator)mi.Invoke(planet, null);
            long n = 0;
            var sw = System.Diagnostics.Stopwatch.StartNew();
            while (e.MoveNext())
            {
                n++;
                if ((n & 255) == 0) Thread.Sleep(1);
                if ((n & 0xFFFF) == 0)
                    P("pump " + n + " stage=" + planet.BuildStage + " " + planet.BuildProgress + "% t=" + sw.Elapsed.TotalSeconds.ToString("F0") + "s");
                if (sw.Elapsed.TotalSeconds > 900) { P("FAIL build timeout"); return; }
            }
            P("planet built t=" + sw.Elapsed.TotalSeconds.ToString("F1") + "s isBuilt=" + planet.IsBuilt);
        }
        if (!planet.IsBuilt) { P("FAIL planet not built"); return; }

        ApplyRuntimeLighting();
        var camMgr = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        Camera cam = camMgr != null && camMgr.targetCamera != null ? camMgr.targetCamera : Camera.main;
        if (cam == null) { P("FAIL no camera"); return; }
        if (camMgr != null) camMgr.enabled = false;
        cam.fieldOfView = 35f;
        cam.nearClipPlane = 0.5f;
        cam.farClipPlane = 60000f;

        var grid = planet.gameObject.GetComponent<PlanetGridOverlay>();
        if (grid == null) grid = planet.gameObject.AddComponent<PlanetGridOverlay>();
        grid.planet = planet;
        grid.Build();
        P("grid: " + grid.StatsLine());

        var props = UnityEngine.Object.FindObjectOfType<PlanetBlueprintDemoProps>();
        if (props == null)
        {
            var pgo = new GameObject("PlanetBlueprintDemoProps");
            props = pgo.AddComponent<PlanetBlueprintDemoProps>();
        }
        props.Build();
        P("props settlement=" + props.SettlementDir.ToString("F3"));

        var placementGo = new GameObject("VillagerPlacementV61");
        var placement = placementGo.AddComponent<ChibiV61.VillagerPlacementV61>();
        placement.EnsureCharFill();
        PlaceVillagers(planet, placement, props.SettlementDir, 6);
        P("villagers=" + placement.PlacedCount);

        Vector3 dir = props.SettlementDir.normalized;
        float R = planet.radius;

        // 1. 常规视图近景（v7.0 建筑 + Demo6 原生小人）
        SetBlueprint(grid, props, placement, false, 0f);
        grid.SetSurfaceGrid(false);
        grid.SetUpperGrid(false);
        grid.SetLowerGrid(false);
        grid.SetPlanetHidden(false);
        PoseSettlement(cam, dir, R, 28f, 38f, 3.2f);
        Shoot(cam, "01-常规近景-v7建筑与小人.png");

        // 2. 蓝图模式 90% 去饱和近景
        SetBlueprint(grid, props, placement, true, 0.90f);
        grid.SetSurfaceGrid(true);
        grid.SetUpperGrid(false);
        grid.SetLowerGrid(false);
        grid.SetPlanetHidden(false);
        PoseSettlement(cam, dir, R, 28f, 38f, 3.2f);
        Shoot(cam, "02-蓝图90-近景.png");

        // 3. 上空间网格 · 远景
        SetBlueprint(grid, props, placement, false, 0f);
        grid.SetSurfaceGrid(false);
        grid.SetUpperGrid(true);
        grid.SetLowerGrid(false);
        grid.SetPlanetHidden(false);
        PoseGlobe(cam, dir, R * 3.2f);
        Shoot(cam, "03-上空间-远景.png");

        // 4. 上空间网格 · 近景
        PoseSettlement(cam, dir, R, 90f, 36f, 8f);
        Shoot(cam, "04-上空间-近景.png");

        // 5. 下空间 + 隐藏星球 · 远景
        grid.SetSurfaceGrid(false);
        grid.SetUpperGrid(false);
        grid.SetLowerGrid(true);
        grid.SetPlanetHidden(true);
        PoseGlobe(cam, dir, R * 3.4f);
        Shoot(cam, "05-下空间隐藏星球-远景.png");

        // 6. 下空间 + 隐藏星球 · 近景
        PoseSettlement(cam, dir, R, 80f, 30f, 2f);
        Shoot(cam, "06-下空间隐藏星球-近景.png");

        // 7. 隐藏星球 + 上下同时 · 远景
        grid.SetSurfaceGrid(true);
        grid.SetUpperGrid(true);
        grid.SetLowerGrid(true);
        grid.SetPlanetHidden(true);
        PoseGlobe(cam, dir, R * 3.4f);
        Shoot(cam, "07-三层嵌套-远景.png");

        // 8. 隐藏星球 + 上下同时 · 近景
        PoseSettlement(cam, dir, R, 95f, 34f, 2f);
        Shoot(cam, "08-三层嵌套-近景.png");

        grid.SetPlanetHidden(false);
        grid.SetUpperGrid(false);
        grid.SetLowerGrid(false);
        grid.SetSurfaceGrid(false);
        SetBlueprint(grid, props, placement, false, 0f);
        P("wrote all 8 shots -> " + OutDir);
    }

    static void SetBlueprint(PlanetGridOverlay grid, PlanetBlueprintDemoProps props,
                             ChibiV61.VillagerPlacementV61 placement, bool on, float desat)
    {
        Shader.SetGlobalFloat("_BlueprintOn", on ? 1f : 0f);
        Shader.SetGlobalFloat("_BlueprintDesat", on ? Mathf.Clamp01(desat) : 0f);
        Shader.SetGlobalFloat("_WorkLayerOn", 0f);
        grid.SetBlueprintStyle(on);
        if (placement != null) placement.SetBlueprintDesaturation(on ? desat : 0f);
        if (props != null) props.SetBlueprintDesaturation(on ? desat : 0f);
    }

    static void PoseGlobe(Camera cam, Vector3 dir, float dist)
    {
        cam.transform.position = dir * dist;
        cam.transform.rotation = Quaternion.LookRotation(-dir, Vector3.up);
        cam.fieldOfView = 35f;
    }

    static void PoseSettlement(Camera cam, Vector3 dir, float R, float altitude, float side, float targetAlt)
    {
        Vector3 up = dir.normalized;
        Vector3 tangent = Vector3.Cross(Vector3.up, up);
        if (tangent.sqrMagnitude < 1e-4f) tangent = Vector3.Cross(Vector3.right, up);
        tangent.Normalize();
        Vector3 bitangent = Vector3.Cross(up, tangent).normalized;
        // 斜俯视：侧移 + 轻微后撤，方便看清木屋立面与蓝色蓝图。
        Vector3 pos = up * (R + altitude) + tangent * side + bitangent * (side * 0.35f);
        Vector3 target = up * (R + targetAlt);
        cam.transform.position = pos;
        cam.transform.rotation = Quaternion.LookRotation(target - pos, up);
        cam.fieldOfView = 35f;
    }

    static void PlaceVillagers(PlanetManager planet, ChibiV61.VillagerPlacementV61 placement, Vector3 center, int count)
    {
        Vector3 up = center.normalized;
        Vector3 east = Vector3.Cross(Vector3.up, up);
        if (east.sqrMagnitude < 1e-4f) east = Vector3.Cross(Vector3.right, up);
        east.Normalize();
        Vector3 north = Vector3.Cross(up, east).normalized;
        float R = planet.radius;
        for (int i = 0; i < count; i++)
        {
            float a = i * Mathf.PI * 2f / Mathf.Max(1, count);
            Vector3 d = (up + east * (Mathf.Cos(a) * 18f / R) + north * (Mathf.Sin(a) * 18f / R)).normalized;
            var g = planet.SampleGround(d);
            if (g.valid && !g.wet) placement.PlaceVillagerAt(d);
        }
    }

    static void Shoot(Camera cam, string fileName)
    {
        const int w = 1600, h = 1000;
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        cam.targetTexture = rt;
        cam.Render();
        Thread.Sleep(80);
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        cam.targetTexture = null;
        string path = Path.Combine(OutDir, fileName);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
        P("wrote " + path);
    }

    static void ApplyRuntimeLighting()
    {
        Vector3 sunTo = Vector3.up;
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.enabled) { sunTo = (-l.transform.forward).normalized; break; }

        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.gameObject.name == "Sun")
            {
                l.intensity = 0.85f;
                l.color = new Color(1f, 0.97f, 0.90f, 1f);
                l.shadows = LightShadows.Soft;
            }

        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.33f, 0.36f, 0.40f, 1f);
        RenderSettings.ambientIntensity = 1f;
        Shader.SetGlobalVector("_SunDir", sunTo);
        Shader.SetGlobalColor("_SunColor", new Color(1f, 0.97f, 0.90f, 1f));
        Shader.SetGlobalColor("_Ambient", new Color(0.33f, 0.36f, 0.40f, 1f));
        var grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        if (grass != null)
        {
            grass.sunDirection = sunTo;
            grass.sunColor = new Color(1f, 0.97f, 0.90f, 1f);
            grass.ambientColor = new Color(0.33f, 0.36f, 0.40f, 1f);
        }
        P("runtime lighting applied");
    }
}
