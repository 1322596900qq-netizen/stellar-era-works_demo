using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 生成 Demo5 存档场景：以 Demo4 星球场景为底复制一份，替换 HUD 为存档页。
/// 星球本身仍是同一套数据层驱动的 ProceduralPlanet，导入存档时按数据重建。
/// 菜单：Stellar Era/Setup Demo5 Save Load Scene
/// 批处理：-executeMethod SetupDemo5SaveScene.RunBatch
/// </summary>
public static class SetupDemo5SaveScene
{
    const string Demo4Scene = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const string ScenePath = "Assets/Scenes/Demo5SaveLoad.unity";
    const string MenuScene = "Assets/Scenes/MainMenu.unity";
    const string GridScene = "Assets/Scenes/Demo3PlanetGrid.unity";

    [MenuItem("Stellar Era/Setup Demo5 Save Load Scene")]
    public static void Run()
    {
        Setup(false);
    }

    public static void RunBatch()
    {
        Setup(true);
    }

    static void Setup(bool exitWhenDone)
    {
        try
        {
            if (!File.Exists(Demo4Scene))
                throw new System.Exception("缺少 Demo4 场景，请先执行 Stellar Era/Setup Demo4 Planet Terrain Scene");

            var scene = EditorSceneManager.OpenScene(Demo4Scene, OpenSceneMode.Single);

            // Demo4 的 HUD 是给「实时改种子」用的，Demo5 换成存档页（自带加载页）
            var oldHud = Object.FindObjectOfType<PlanetTerrainHud>();
            if (oldHud != null) Object.DestroyImmediate(oldHud);

            var planet = Object.FindObjectOfType<ProceduralPlanet>();
            var rig = Object.FindObjectOfType<PlanetCameraRig>();
            if (planet == null || rig == null)
                throw new System.Exception("Demo4 场景里找不到 ProceduralPlanet / PlanetCameraRig");

            GameObject hudGo = rig.targetCamera != null ? rig.targetCamera.gameObject : rig.gameObject;
            var hud = hudGo.GetComponent<Demo5SaveHud>();
            if (hud == null) hud = hudGo.AddComponent<Demo5SaveHud>();
            hud.planet = planet;
            hud.rig = rig;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EnsureBuildSettings();
            AssetDatabase.SaveAssets();
            Debug.Log("[Demo5] scene ready: " + ScenePath);
            if (exitWhenDone) EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[Demo5] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
            throw;
        }
    }

    static void EnsureBuildSettings()
    {
        var list = new List<EditorBuildSettingsScene>();
        void Add(string path)
        {
            if (AssetDatabase.LoadAssetAtPath<Object>(path) != null)
                list.Add(new EditorBuildSettingsScene(path, true));
        }
        Add(MenuScene);
        Add(GridScene);
        Add(Demo4Scene);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}
