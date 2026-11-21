using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 生成 Demo5 的两个场景：
/// - 选择页 Demo5Entry（新建世界 / 加载存档）；
/// - 星球存档页 Demo5SaveLoad（以 Demo4 星球场景为底复制，替换 HUD 为存档页）。
/// 星球本身仍是同一套数据层驱动的 PlanetManager，导入存档时按数据重建。
/// 菜单：Stellar Era/Setup Demo5 Save Load Scene
/// 批处理：-executeMethod SetupDemo5SaveScene.RunBatch
/// </summary>
public static class SetupDemo5SaveScene
{
    const string Demo4Scene = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const string ScenePath = "Assets/Scenes/Demo5SaveLoad.unity";
    const string EntryScenePath = "Assets/Scenes/Demo5Entry.unity";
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
            var oldHud = Object.FindObjectOfType<Demo4PlanetPage>();
            if (oldHud != null) Object.DestroyImmediate(oldHud);

            var planet = Object.FindObjectOfType<PlanetManager>();
            var rig = Object.FindObjectOfType<PlanetCameraManager>();
            if (planet == null || rig == null)
                throw new System.Exception("Demo4 场景里找不到 PlanetManager / PlanetCameraManager");

            // 由 Demo5SavePage 主动开始生成（可能先套用选择页传来的存档再生成），
            // 关闭 Awake 自动生成，避免「先按默认参数生成、再按存档重建」的双倍等待
            planet.buildOnAwake = false;
            EditorUtility.SetDirty(planet);

            GameObject hudGo = rig.targetCamera != null ? rig.targetCamera.gameObject : rig.gameObject;
            var hud = hudGo.GetComponent<Demo5SavePage>();
            if (hud == null) hud = hudGo.AddComponent<Demo5SavePage>();
            hud.planet = planet;
            hud.rig = rig;

            EditorSceneManager.SaveScene(scene, ScenePath);

            // 第二层之前的选择页：新建世界 / 加载存档
            var entry = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var cam in Object.FindObjectsOfType<Camera>())
            {
                cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = new Color(0.03f, 0.05f, 0.09f);
            }
            var mainCam = Object.FindObjectOfType<Camera>();
            if (mainCam == null) throw new System.Exception("Demo5 选择页缺少相机");
            if (mainCam.gameObject.GetComponent<Demo5EntryPage>() == null)
                mainCam.gameObject.AddComponent<Demo5EntryPage>();
            EditorSceneManager.SaveScene(entry, EntryScenePath);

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
        Add(EntryScenePath);
        Add(ScenePath);
        EditorBuildSettings.scenes = list.ToArray();
    }
}
