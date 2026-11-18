using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// 装配主菜单场景、Build Settings，并把 resource/探索 下的 FBX 同步进 Assets/Models。
/// </summary>
public static class SetupDemoMenu
{
    const string MenuScene = "Assets/Scenes/MainMenu.unity";
    const string PreviewScene = "Assets/Scenes/PlanetPreview.unity";
    const string ModelDir = "Assets/Models";
    // 仓库根：优先从工程目录推导，其次本机 D 盘，最后远端 C 盘；逐个试，存在即用
    static readonly string RepoRoot = FindRepoRoot();
    static readonly string ExploreDir = Path.Combine(RepoRoot, "resource", "探索");

    static string FindRepoRoot()
    {
        string[] candidates =
        {
            Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", "..")),
            @"D:\gitcode\stellar-era-works",
            @"C:\gitcode\stellar-era-works"
        };
        foreach (var root in candidates)
        {
            if (Directory.Exists(Path.Combine(root, "resource"))) return root;
        }
        return candidates[0];
    }

    [MenuItem("StellarEra/Setup Demo Menu + Sync FBX")]
    public static void Run()
    {
        Directory.CreateDirectory("Assets/Scenes");
        Directory.CreateDirectory(ModelDir);
        SyncFbx();

        var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
        foreach (var cam in Object.FindObjectsOfType<Camera>())
        {
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.03f, 0.05f, 0.09f);
        }
        // DemoMenuHud 由 RuntimeInitialize 自动挂载；这里只保证场景可进
        EditorSceneManager.SaveScene(scene, MenuScene);

        var scenes = new System.Collections.Generic.List<EditorBuildSettingsScene>
        {
            new EditorBuildSettingsScene(MenuScene, true)
        };
        if (File.Exists(Path.GetFullPath(PreviewScene)) || AssetDatabase.LoadAssetAtPath<Object>(PreviewScene) != null)
            scenes.Add(new EditorBuildSettingsScene(PreviewScene, true));
        EditorBuildSettings.scenes = scenes.ToArray();

        AssetDatabase.SaveAssets();
        Debug.Log("[SetupDemoMenu] MainMenu ready; build scenes=" + scenes.Count);
        EditorApplication.Exit(0);
    }

    static void SyncFbx()
    {
        if (!Directory.Exists(ExploreDir)) return;
        foreach (var fbx in Directory.GetFiles(ExploreDir, "*.fbx"))
        {
            string name = Path.GetFileName(fbx);
            string dst = (ModelDir + "/" + name).Replace('\\', '/');
            File.Copy(fbx, dst, true);
            AssetDatabase.ImportAsset(dst, ImportAssetOptions.ForceSynchronousImport);
            Debug.Log("[SetupDemoMenu] synced " + dst);
        }
    }
}
