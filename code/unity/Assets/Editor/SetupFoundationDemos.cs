using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 生成「底层模块」大类的两个场景：
///   • Assets/Scenes/PathfindingShowcase.unity —— 44×44 网格上的 A*/Dijkstra/BFS/贪心可视化
///   • Assets/Scenes/ExcavationShowcase.unity  —— 复用 v8.2 高度场挖掘与载具循环
/// 场景只放一个挂导演 + 页面的空物体，棋盘/地形/相机/车辆全部运行时程序化生成。
/// 批处理入口：Tuanjie.exe -batchmode -quit -executeMethod SetupFoundationDemos.RunBatch
/// </summary>
public static class SetupFoundationDemos
{
    const string PathScenePath = "Assets/Scenes/PathfindingShowcase.unity";
    const string ExcavationScenePath = "Assets/Scenes/ExcavationShowcase.unity";
    const string PlannerScenePath = "Assets/Scenes/ExcavationPlannerDemo.unity";
    const string V83ScenePath = "Assets/Scenes/ExcavationV83Demo.unity";
    const string C4ScenePath = "Assets/Scenes/C4BlastDemo.unity";

    [MenuItem("Stellar Era/Setup Foundation Demo Scenes")]
    public static void Run()
    {
        BuildAll();
    }

    /// <summary>只补生成新增的两个挖掘场景（土地挖掘规划 / 水流与刚体岩石山挖掘），不重写已有场景。</summary>
    public static void RunBatchNewDemos()
    {
        try
        {
            BuildPlannerDemo();
            BuildV83Demo();
            MenuSceneRegistry.Ensure();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[SetupFoundationDemos] 新增场景已生成：" + PlannerScenePath + " / " + V83ScenePath);
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupFoundationDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>只补齐 Resources/Foundation 下的材质资产（打包防 Shader 剥离），不动场景。</summary>
    public static void RunBatchMaterials()
    {
        try
        {
            EnsureMaterials();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[SetupFoundationDemos] Resources/Foundation 材质已补齐");
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupFoundationDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>只补生成新增的 C4 爆破场景，不重写已有场景。</summary>
    public static void RunBatchC4()
    {
        try
        {
            BuildC4Demo();
            MenuSceneRegistry.Ensure();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[SetupFoundationDemos] C4 场景已生成：" + C4ScenePath);
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupFoundationDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    public static void RunBatch()
    {
        try
        {
            BuildAll();
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupFoundationDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    static void BuildAll()
    {
        EnsureMaterials();
        BuildPathfinding();
        BuildExcavation();
        BuildPlannerDemo();
        BuildV83Demo();
        BuildC4Demo();

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + PathScenePath + " / " + ExcavationScenePath
            + " / " + PlannerScenePath + " / " + V83ScenePath + " / " + C4ScenePath);
    }

    /// <summary>
    /// 自定义着色器只靠 Shader.Find 会在打包时被剥离（SearchBoard 变纯白）。
    /// 放到 Resources 下做成材质资产，运行时用 Resources.Load，保证一定进包。
    /// </summary>
    static void EnsureMaterials()
    {
        if (!AssetDatabase.IsValidFolder("Assets/Resources/Foundation"))
            AssetDatabase.CreateFolder("Assets/Resources", "Foundation");

        EnsureMaterial("Assets/Resources/Foundation/SearchBoard.mat", "StellarEra/SearchBoard", m =>
        {
            m.SetFloat("_CellSize", SearchGrid.CellSize);
            m.SetColor("_LineColor", new Color(0.055f, 0.075f, 0.10f, 1f));
            m.SetFloat("_LineWidth", 0.030f);
            m.SetFloat("_Ambient", 0.46f);
        });

        EnsureMaterial("Assets/Resources/Foundation/SearchOverlay.mat", "StellarEra/SearchOverlay", m =>
        {
            m.color = Color.white;
        });

        EnsureMaterial("Assets/Resources/Foundation/ExcavationTerrain.mat", "StellarEra/ExcavationTerrain", m =>
        {
            m.SetFloat("_ShowOverlay", 1f);
            m.SetFloat("_CellSize", 4f);
        });

        // 土地挖掘规划（规划色块 / 透视色块）与 v8.3 山体/水体同样只能靠 Shader.Find 找到，
        // 打包会被剥离导致 Material(shader=null) 抛异常、整个 Build 中断，所以一并做成 Resources 资产。
        EnsureMaterial("Assets/Resources/Foundation/PlannerStamp.mat", "StellarEra/PlannerStamp", null);
        EnsureMaterial("Assets/Resources/Foundation/PlannerStampXRay.mat", "StellarEra/PlannerStampXRay", null);
        EnsureMaterial("Assets/Resources/Foundation/V83Terrain.mat", "ExcavationV83/Terrain", m =>
        {
            m.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
            m.SetFloat("_IsRock", 1f);
        });
        EnsureMaterial("Assets/Resources/Foundation/V83Water.mat", "ExcavationV83/Water", m =>
        {
            m.SetVector("_SunDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
        });
        EnsureMaterial("Assets/Resources/Foundation/V83WaterBall.mat", "ExcavationV83/WaterBall", m =>
        {
            m.SetVector("_SunDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
        });
    }

    static void EnsureMaterial(string path, string shaderName, Action<Material> configure)
    {
        Shader sh = Shader.Find(shaderName);
        if (sh == null)
        {
            Debug.LogError("[SetupFoundationDemos] 找不到着色器：" + shaderName);
            return;
        }

        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(sh) { name = System.IO.Path.GetFileNameWithoutExtension(path) };
            AssetDatabase.CreateAsset(mat, path);
        }
        else
        {
            mat.shader = sh;
        }
        configure?.Invoke(mat);
        EditorUtility.SetDirty(mat);
    }

    static void BuildPathfinding()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("PathfindingShowcase");
        var director = root.AddComponent<PathfindingShowcaseDirector>();
        var page = root.AddComponent<PathfindingShowcasePage>();
        page.director = director;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, PathScenePath);
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + PathScenePath);
    }

    static void BuildExcavation()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("ExcavationShowcase");
        var director = root.AddComponent<ExcavationShowcaseDirector>();
        var page = root.AddComponent<ExcavationShowcasePage>();
        page.director = director;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, ExcavationScenePath);
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + ExcavationScenePath);
    }

    static void BuildPlannerDemo()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("ExcavationPlannerDemo");
        root.AddComponent<ExcavationPlannerV2.PlannerDemoPage>();

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, PlannerScenePath);
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + PlannerScenePath);
    }

    static void BuildV83Demo()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("ExcavationV83Demo");
        root.AddComponent<ExcavationV83.UnityView.V83DemoPage>();

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, V83ScenePath);
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + V83ScenePath);
    }

    static void BuildC4Demo()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("C4BlastDemo");
        root.AddComponent<C4Blast.UnityView.C4DemoPage>();

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, C4ScenePath);
        Debug.Log("[SetupFoundationDemos] 场景已生成：" + C4ScenePath);
    }
}
