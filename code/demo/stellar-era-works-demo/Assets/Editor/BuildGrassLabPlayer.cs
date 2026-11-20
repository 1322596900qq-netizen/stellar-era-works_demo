using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

/// <summary>
/// 打包草地实验室独立播放器（用于可靠的 GPU 帧时间测量）。
/// 批处理：-executeMethod BuildGrassLabPlayer.RunBatch
/// 产物：stellar-era-works/Build/GrassLab/GrassLab.exe
/// </summary>
public static class BuildGrassLabPlayer
{
    public static void RunBatch()
    {
        try
        {
            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            string outDir = Path.Combine(repoRoot, "Build", "GrassLab");
            Directory.CreateDirectory(outDir);

            PlayerSettings.enableFrameTimingStats = true;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 1920;
            PlayerSettings.defaultScreenHeight = 1080;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.runInBackground = true;

            var opts = new BuildPlayerOptions
            {
                scenes = new[] { "Assets/Scenes/GrassLab.unity" },
                locationPathName = Path.Combine(outDir, "GrassLab.exe"),
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.None,
            };

            var report = BuildPipeline.BuildPlayer(opts);
            Debug.Log($"[GrassBuild] result={report.summary.result} size={report.summary.totalSize} errors={report.summary.totalErrors}");
            EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[GrassBuild] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }
}
