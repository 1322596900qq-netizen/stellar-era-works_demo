using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using SteamTrain.UnityView;

/// <summary>
/// 生成「城镇」分类场景：Assets/Scenes/SteamTrainDemo.unity
/// 对齐 SetupCityEvolutionDemo 与 BuildPlayerTool.BuildWin64 自动建景与登记流程。
/// </summary>
public static class SetupSteamTrainDemo
{
    public const string ScenePath = "Assets/Scenes/SteamTrainDemo.unity";

    [MenuItem("Stellar Era/Setup Steam Train Demo Scene")]
    public static void Run()
    {
        CreateScene();
    }

    public static void CreateScene()
    {
        string scenesDir = Path.Combine(Application.dataPath, "Scenes");
        Directory.CreateDirectory(scenesDir);

        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var root = new GameObject("SteamTrainDemo");
        root.AddComponent<SteamTrainDirector>();

        EditorSceneManager.MarkSceneDirty(scene);
        bool saved = EditorSceneManager.SaveScene(scene, ScenePath);
        if (!saved)
        {
            throw new IOException("[SetupSteamTrainDemo] SaveScene 返回 false：" + ScenePath);
        }

        AssetDatabase.ImportAsset(ScenePath, ImportAssetOptions.ForceSynchronousImport);
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

        string guid = AssetDatabase.AssetPathToGUID(ScenePath);
        if (string.IsNullOrEmpty(guid))
        {
            Debug.LogError("[SetupSteamTrainDemo] 场景 GUID 为空：" + ScenePath);
        }

        MenuSceneRegistry.Ensure();
        AssetDatabase.SaveAssets();
        Debug.Log("[SetupSteamTrainDemo] 场景已生成并登记：" + ScenePath + " (guid=" + guid + ")");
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
            Debug.LogError("[SetupSteamTrainDemo] 失败：" + e);
            EditorApplication.Exit(1);
        }
    }
}
