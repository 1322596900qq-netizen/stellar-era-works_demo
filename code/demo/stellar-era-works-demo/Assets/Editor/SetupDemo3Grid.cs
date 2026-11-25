using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 把 Demo3 场景切换到新的「分段经纬网格 + Chunk + 上下空间」系统：
/// 移除旧的 PlanetGridCore，挂上 PlanetGridDemoController，写入 6km 配置并校正相机初始状态。
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod SetupDemo3Grid.RunBatch</c>
/// </summary>
public static class SetupDemo3Grid
{
    const string ScenePath = "Assets/Scenes/Demo3PlanetGrid.unity";
    const string PlanetName = "PlanetGridDemo";

    public static void RunBatch()
    {
        try
        {
            Setup();
            Debug.Log("[SetupDemo3Grid] 完成。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[SetupDemo3Grid] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    [MenuItem("Tools/Planet v5/重建 Demo3 网格 Demo")]
    public static void Setup()
    {
        Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);

        var planetGo = GameObject.Find(PlanetName);
        if (planetGo == null) throw new InvalidOperationException("场景里找不到 " + PlanetName);

        // 1) 挂新控制器（旧的 PlanetGridCore 已随 v2.0 重写删除）
        var ctrl = planetGo.GetComponent<PlanetGridDemoController>();
        if (ctrl == null) ctrl = planetGo.AddComponent<PlanetGridDemoController>();

        var so = new SerializedObject(ctrl);
        SetFloat(so, "config.planetRadius", 3000f);
        SetFloat(so, "config.targetCellSize", 4f);
        SetInt(so, "config.chunkSize", 16);
        SetInt(so, "config.hemisphereBandCount", 7);
        SetBool(so, "config.useAdaptiveLatitudeBands", true);
        SetFloat(so, "config.polarCapStartLat", 84f);
        SetInt(so, "config.polarSectorCount", 8);
        SetFloat(so, "config.upperSpaceRatio", 0.10f);
        SetFloat(so, "config.lowerSpaceRatio", 0.10f);
        SetFloat(so, "config.maxShellThickness", 0f);
        SetFloat(so, "config.digLayerHeight", 1f);
        SetFloat(so, "config.voxelCubeHeight", 4f);
        SetInt(so, "sectorsPerBand", 12);
        SetInt(so, "lonSegmentsPerSector", 24);
        SetInt(so, "maxLatSegmentsPerBand", 24);
        so.ApplyModifiedPropertiesWithoutUndo();

        // 3) 相机：初始状态必须是规格默认（zoomT=1 整星、pitchUserDeg=0），否则会污染 90°→5° 曲线
        var rig = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        if (rig != null)
        {
            rig.zoomT = 0.62f;                 // 略近一点，方便一眼看到网格，但仍是整星视角
            rig.focusLonDeg = 20f;
            rig.focusLatDeg = 22f;
            rig.yawDeg = 0f;
            rig.pitchUserDeg = 0f;             // 玩家状态量，必须为 0
            var rigSo = new SerializedObject(rig);
            var radiusProp = rigSo.FindProperty("zoomProfile.planetRadius");
            if (radiusProp != null) radiusProp.floatValue = 3000f;
            rigSo.ApplyModifiedPropertiesWithoutUndo();
        }

        // 4) HUD 页换数据源
        var page = UnityEngine.Object.FindObjectOfType<PlanetGridPage>();
        if (page != null)
        {
            page.controller = ctrl;
            page.rig = rig;
            EditorUtility.SetDirty(page);
        }

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene);
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupDemo3Grid] 已写入 6km / 4m / 16 格 Chunk / ±10%R 配置。");
    }

    static void SetFloat(SerializedObject so, string path, float v)
    {
        var p = so.FindProperty(path);
        if (p == null) throw new InvalidOperationException("缺少字段：" + path);
        p.floatValue = v;
    }

    static void SetInt(SerializedObject so, string path, int v)
    {
        var p = so.FindProperty(path);
        if (p == null) throw new InvalidOperationException("缺少字段：" + path);
        p.intValue = v;
    }

    static void SetBool(SerializedObject so, string path, bool v)
    {
        var p = so.FindProperty(path);
        if (p == null) throw new InvalidOperationException("缺少字段：" + path);
        p.boolValue = v;
    }
}
