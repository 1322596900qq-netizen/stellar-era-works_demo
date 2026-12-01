using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo7「isometric-city 一比一复刻」场景搭建：新建空场景 → 正交相机 + 城市构建器 → 保存并注册 Build Settings。
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod SetupIsometricCityDemo.RunBatch</c>
/// </summary>
public static class SetupIsometricCityDemo
{
    const string ScenePath = "Assets/Scenes/Demo7IsometricCity.unity";

    /// <summary>批处理入口。</summary>
    public static void RunBatch()
    {
        try
        {
            Setup();
            Debug.Log("[SetupIsometricCityDemo] Demo7 场景已生成。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[SetupIsometricCityDemo] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>菜单入口：重建 Demo7 场景。</summary>
    [MenuItem("Tools/Isometric City/重建 Demo7 场景")]
    public static void Setup()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        // 相机
        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.orthographic = true;
        cam.nearClipPlane = 0.5f;
        cam.farClipPlane = 12000f;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = IsometricCityBuilder.Hex("#10141c");
        camGo.transform.position = new Vector3(1000f, 1700f, -1600f);
        var rig = camGo.AddComponent<IsometricCityCamera>();

        // 城市
        var city = new GameObject("IsometricCity");
        var builder = city.AddComponent<IsometricCityBuilder>();
        builder.initialCity = "stuttgart";
        rig.builder = builder;
        rig.showHud = true;

        // 顶部城市切换栏（含进度条）
        var ui = city.AddComponent<IsometricCityUI>();
        ui.builder = builder;
        ui.cameraRig = rig;

        Directory.CreateDirectory(Path.GetDirectoryName(ScenePath) ?? "Assets/Scenes");
        EnsureMaterial();
        EditorSceneManager.SaveScene(scene, ScenePath);
        EnsureBuildSettings();

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
    }

    /// <summary>
    /// 生成材质资产：打包时 Shader.Find 找到的着色器可能被裁剪，放进 Resources 才能保证打进玩家包。
    /// </summary>
    static void EnsureMaterial()
    {
        const string dir = "Assets/Resources/IsometricCity";
        const string matPath = dir + "/IsometricCityFlat.mat";
        const string layerMatPath = dir + "/IsometricCityFlatLayer.mat";
        Directory.CreateDirectory(dir);

        // 建筑（ZWrite On）
        var shader = Shader.Find("IsometricCity/FlatVertex");
        if (shader == null)
        {
            Debug.LogError("[SetupIsometricCityDemo] 找不到着色器 IsometricCity/FlatVertex");
            return;
        }
        var mat = AssetDatabase.LoadAssetAtPath<Material>(matPath);
        if (mat == null)
        {
            mat = new Material(shader) { name = "IsometricCityFlat" };
            AssetDatabase.CreateAsset(mat, matPath);
        }
        mat.shader = shader;
        mat.SetFloat("_Ambient", 0.70f);
        EditorUtility.SetDirty(mat);

        // 扁平地表（ZWrite Off，画家算法）
        var layerShader = Shader.Find("IsometricCity/FlatLayerVertex");
        if (layerShader == null)
        {
            Debug.LogError("[SetupIsometricCityDemo] 找不到着色器 IsometricCity/FlatLayerVertex");
            return;
        }
        var layerMat = AssetDatabase.LoadAssetAtPath<Material>(layerMatPath);
        if (layerMat == null)
        {
            layerMat = new Material(layerShader) { name = "IsometricCityFlatLayer" };
            AssetDatabase.CreateAsset(layerMat, layerMatPath);
        }
        layerMat.shader = layerShader;
        layerMat.SetFloat("_Ambient", 0.70f);
        EditorUtility.SetDirty(layerMat);
    }

    static void EnsureBuildSettings()
    {
        var list = new List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
        if (!list.Exists(s => string.Equals(s.path, ScenePath, StringComparison.OrdinalIgnoreCase)))
        {
            list.Add(new EditorBuildSettingsScene(ScenePath, true));
            EditorBuildSettings.scenes = list.ToArray();
            Debug.Log("[SetupIsometricCityDemo] 已把 Demo7 注册到 Build Settings。");
        }
    }
}
