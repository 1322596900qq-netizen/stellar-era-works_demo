using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using CityEvolution.UnityView;

/// <summary>
/// 生成「城镇」分类场景：Assets/Scenes/CityEvolutionDemo.unity
/// 对齐 SetupCityBuilderDemo 与 BuildPlayerTool.BuildWin64 中的 SetupCityEvolutionDemo.CreateScene() 调用。
/// </summary>
public static class SetupCityEvolutionDemo
{
    public const string ScenePath = "Assets/Scenes/CityEvolutionDemo.unity";
    const string TreeMatPath = "Assets/Materials/TreeShowcaseTree.mat";

    [MenuItem("Stellar Era/Setup City Evolution Demo Scene")]
    public static void Run()
    {
        CreateScene();
    }

    public static void CreateScene()
    {
        string scenesDir = Path.Combine(Application.dataPath, "Scenes");
        Directory.CreateDirectory(scenesDir);

        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("CityEvolutionDemo");
        var director = root.AddComponent<CityEvolutionDirector>();

        var treeMat = AssetDatabase.LoadAssetAtPath<Material>(TreeMatPath);
        if (treeMat == null) Debug.LogWarning("[SetupCityEvolutionDemo] 找不到树木材质：" + TreeMatPath);
        director.treeMaterial = treeMat;

        EditorSceneManager.MarkSceneDirty(scene);
        bool saved = EditorSceneManager.SaveScene(scene, ScenePath);
        if (!saved)
        {
            throw new IOException("[SetupCityEvolutionDemo] SaveScene 返回 false：" + ScenePath);
        }

        // 先强制同步导入新场景生成有效 GUID，再写入 Build Settings，防止空 GUID 被打包器静默跳过
        AssetDatabase.ImportAsset(ScenePath, ImportAssetOptions.ForceSynchronousImport);
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

        string guid = AssetDatabase.AssetPathToGUID(ScenePath);
        if (string.IsNullOrEmpty(guid))
        {
            Debug.LogError("[SetupCityEvolutionDemo] 场景 GUID 为空，可能尚未正确导入：" + ScenePath);
        }

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        Debug.Log("[SetupCityEvolutionDemo] 场景已生成并登记：" + ScenePath + " (guid=" + guid + ")");
    }

    public static void RunBatch()
    {
        try
        {
            CreateScene();
            EditorApplication.Exit(0);
        }
        catch (Exception e)
        {
            Debug.LogError("[SetupCityEvolutionDemo] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }
}
