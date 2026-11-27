using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// 生成「建筑」大类的两个场景：
///   • Assets/Scenes/CabinBuild.unity    —— 小木屋六阶段建设 + 村民进出
///   • Assets/Scenes/MedievalBuild.unity —— 16 栋中世纪建筑逐步建设 + 村民进出
/// 场景里只放一个挂导演与页面的空物体；地形、光照、相机、建筑全部由导演在运行时程序化生成。
/// 批处理入口：Tuanjie.exe -batchmode -quit -executeMethod SetupBuildingDemos.RunBatch
/// </summary>
public static class SetupBuildingDemos
{
    const string CabinScenePath = "Assets/Scenes/CabinBuild.unity";
    const string MedievalScenePath = "Assets/Scenes/MedievalBuild.unity";

    [MenuItem("Stellar Era/Setup Building Demo Scenes")]
    public static void Run()
    {
        BuildAll();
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
            Debug.LogError("[SetupBuildingDemos] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    static void BuildAll()
    {
        BuildCabin();
        BuildMedieval();

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupBuildingDemos] 两个场景已生成：" + CabinScenePath + " / " + MedievalScenePath);
    }

    static void BuildCabin()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("CabinBuild");
        var director = root.AddComponent<CabinBuildDirector>();
        var page = root.AddComponent<BuildShowcasePage>();
        page.director = director;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, CabinScenePath);
        Debug.Log("[SetupBuildingDemos] 场景已生成：" + CabinScenePath);
    }

    static void BuildMedieval()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("MedievalBuild");
        var director = root.AddComponent<MedievalBuildDirector>();
        director.mode = MedievalBuildDirector.BuildMode.Sequential;
        var page = root.AddComponent<BuildShowcasePage>();
        page.director = director;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, MedievalScenePath);
        Debug.Log("[SetupBuildingDemos] 场景已生成：" + MedievalScenePath);
    }
}
