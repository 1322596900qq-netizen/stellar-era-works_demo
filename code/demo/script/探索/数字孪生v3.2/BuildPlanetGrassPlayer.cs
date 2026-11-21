using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

/// <summary>
/// v3.2：打包 4km 星球场景的独立播放器，用 -grassbench 在真实 GPU 上量草地开销。
/// 批处理：-executeMethod BuildPlanetGrassPlayer.RunBatch
/// 产物：stellar-era-works/Build/PlanetGrass/PlanetGrass.exe
/// </summary>
public static class BuildPlanetGrassPlayer
{
    public static void RunBatch()
    {
        try
        {
            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
            string outDir = Path.Combine(repoRoot, "Build", "PlanetGrass");
            Directory.CreateDirectory(outDir);

            PlayerSettings.enableFrameTimingStats = true;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 1920;
            PlayerSettings.defaultScreenHeight = 1080;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.runInBackground = true;

            var opts = new BuildPlayerOptions
            {
                scenes = new[] { "Assets/Scenes/Demo4PlanetTerrain.unity" },
                locationPathName = Path.Combine(outDir, "PlanetGrass.exe"),
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.None,
            };

            var report = BuildPipeline.BuildPlayer(opts);
            Debug.Log($"[PlanetGrassBuild] result={report.summary.result} size={report.summary.totalSize} errors={report.summary.totalErrors}");
            EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[PlanetGrassBuild] EXCEPTION " + ex);
            EditorApplication.Exit(1);
        }
    }
}
