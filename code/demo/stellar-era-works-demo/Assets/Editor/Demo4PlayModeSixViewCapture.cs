#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v3.12：进入 PlayMode 跑 Demo4 实机六视图。
/// 用 SessionState 跨域重载，避免 static 标志被 PlayMode 清掉。
/// 批处理：-executeMethod Demo4PlayModeSixViewCapture.CaptureViaPlayMode
/// </summary>
[InitializeOnLoad]
public static class Demo4PlayModeSixViewCapture
{
    const string ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const string KeyArmed = "Demo4SixViewCapture_Armed";
    const string KeyOut = "Demo4SixViewCapture_Out";

    static Demo4PlayModeSixViewCapture()
    {
        EditorApplication.playModeStateChanged -= OnPlayModeChanged;
        EditorApplication.playModeStateChanged += OnPlayModeChanged;
    }

    [MenuItem("星纪/数字孪生v3.12/PlayMode 六视图（实机光影）")]
    public static void CaptureViaPlayMode()
    {
        if (EditorApplication.isPlaying)
        {
            Debug.LogError("[Demo4PlayModeSixViewCapture] already playing");
            return;
        }

        string outDir = ResolveArtDir();
        Directory.CreateDirectory(outDir);
        SessionState.SetBool(KeyArmed, true);
        SessionState.SetString(KeyOut, outDir);
        Debug.Log("[Demo4PlayModeSixViewCapture] arm → " + outDir);

        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        EditorApplication.isPlaying = true;
    }

    static void OnPlayModeChanged(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        if (!SessionState.GetBool(KeyArmed, false)) return;

        string outDir = SessionState.GetString(KeyOut, ResolveArtDir());
        SessionState.SetBool(KeyArmed, false);

        var go = new GameObject("__Demo4SixViewCaptureRunner");
        var runner = go.AddComponent<Demo4SixViewCaptureRunner>();
        runner.Init(outDir, () =>
        {
            EditorApplication.delayCall += () =>
            {
                EditorApplication.isPlaying = false;
                EditorApplication.delayCall += () =>
                {
                    AssetDatabase.Refresh();
                    Debug.Log("[Demo4PlayModeSixViewCapture] finished → " + outDir);
                    if (Application.isBatchMode || WasLaunchedFromCommandLine())
                        EditorApplication.Exit(0);
                };
            };
        });
    }

    static bool WasLaunchedFromCommandLine()
    {
        foreach (var a in Environment.GetCommandLineArgs())
            if (a.IndexOf("Demo4PlayModeSixViewCapture", StringComparison.OrdinalIgnoreCase) >= 0)
                return true;
        return false;
    }

    static string ResolveArtDir()
    {
        string data = Application.dataPath;
        string repo = Path.GetFullPath(Path.Combine(data, "..", "..", "..", ".."));
        string art = Path.Combine(repo, "art", "探索", "数字孪生v3.12");
        if (!Directory.Exists(Path.Combine(repo, "art")))
        {
            var dir = new DirectoryInfo(data);
            while (dir != null)
            {
                if (Directory.Exists(Path.Combine(dir.FullName, "art")))
                {
                    art = Path.Combine(dir.FullName, "art", "探索", "数字孪生v3.12");
                    break;
                }
                dir = dir.Parent;
            }
        }
        return art;
    }
}
#endif
