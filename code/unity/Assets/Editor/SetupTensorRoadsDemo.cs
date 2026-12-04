using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using TensorRoads.UnityView;

/// <summary>
/// 生成「城镇」分类场景：Assets/Scenes/TensorRoadsDemo.unity
/// 对齐 SetupCityEvolutionDemo / SetupSteamTrainDemo 与 BuildPlayerTool.BuildWin64 自动建景与登记流程。
/// </summary>
public static class SetupTensorRoadsDemo
{
    public const string ScenePath = "Assets/Scenes/TensorRoadsDemo.unity";

    [MenuItem("Stellar Era/Setup Tensor Roads Demo Scene")]
    public static void Run()
    {
        CreateScene();
    }

    public static void CreateScene()
    {
        string scenesDir = Path.Combine(Application.dataPath, "Scenes");
        Directory.CreateDirectory(scenesDir);

        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("TensorRoadsDemo");
        root.AddComponent<TensorRoadsDirector>();

        EditorSceneManager.MarkSceneDirty(scene);
        bool saved = EditorSceneManager.SaveScene(scene, ScenePath);
        if (!saved)
        {
            throw new IOException("[SetupTensorRoadsDemo] SaveScene 返回 false：" + ScenePath);
        }

        AssetDatabase.ImportAsset(ScenePath, ImportAssetOptions.ForceSynchronousImport);
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

        string guid = AssetDatabase.AssetPathToGUID(ScenePath);
        if (string.IsNullOrEmpty(guid))
        {
            Debug.LogError("[SetupTensorRoadsDemo] 场景 GUID 为空：" + ScenePath);
        }

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        Debug.Log("[SetupTensorRoadsDemo] 场景已生成并登记：" + ScenePath + " (guid=" + guid + ")");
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
            Debug.LogError("[SetupTensorRoadsDemo] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }
}
