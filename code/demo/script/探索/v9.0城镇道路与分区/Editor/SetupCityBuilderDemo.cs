using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using CityBuilder.UnityView;

/// <summary>
/// 生成「城镇」分类的场景：Assets/Scenes/CityBuilderDemo.unity
/// 场景里只放一个挂 CityBuilderDirector 的空物体（地形/道路/分区/建筑/树木/居民/HUD 全部运行时生成）。
/// 批处理入口：Tuanjie.exe -batchmode -executeMethod SetupCityBuilderDemo.RunBatch
/// </summary>
public static class SetupCityBuilderDemo
{
    const string ScenePath = "Assets/Scenes/CityBuilderDemo.unity";
    const string TreeMatPath = "Assets/Materials/TreeShowcaseTree.mat";

    [MenuItem("Stellar Era/Setup City Builder Demo Scene")]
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
            Debug.LogError("[SetupCityBuilderDemo] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }

    static void BuildAll()
    {
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("CityBuilderDemo");
        var director = root.AddComponent<CityBuilderDirector>();

        var treeMat = AssetDatabase.LoadAssetAtPath<Material>(TreeMatPath);
        if (treeMat == null) Debug.LogWarning("[SetupCityBuilderDemo] 找不到树木材质：" + TreeMatPath);
        director.treeMaterial = treeMat;

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene, ScenePath);

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupCityBuilderDemo] 场景已生成：" + ScenePath);
    }
}
