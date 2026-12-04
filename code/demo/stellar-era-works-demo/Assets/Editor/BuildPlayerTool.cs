using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

/// <summary>
/// Windows 64 位玩家包的命令行构建入口。
/// 用法：
///   Tuanjie.exe -batchmode -nographics -projectPath &lt;工程目录&gt; ^
///     -executeMethod BuildPlayerTool.BuildWin64 -logFile &lt;日志路径&gt;
/// 说明：不使用 -quit / -buildWindows64Player（团结 2022.3.62t16 批处理下会卡死），
/// 由本方法在构建结束后显式 EditorApplication.Exit。
/// </summary>
public static class BuildPlayerTool
{
    private const string ProductName = "StellarEraWorksDemo";

    [MenuItem("StellarEra/Build Windows x64")]
    public static void BuildWin64()
    {
        // v3.8 草地 GPU 基准需要 FrameTimingManager 的 gpuFrameTime，打包时必须显式开启
        PlayerSettings.enableFrameTimingStats = true;

        string projectRoot = Directory.GetParent(Application.dataPath).FullName;
        string outputDir = Path.Combine(projectRoot, "Build", "Windows");
        Directory.CreateDirectory(outputDir);
        string exePath = Path.Combine(outputDir, ProductName + ".exe");

        // 自动补建、同步导入并登记新增 Demo 场景（防止打包时遗漏 CityEvolutionDemo.unity）
        SetupCityEvolutionDemo.CreateScene();
        SetupSteamTrainDemo.CreateScene();
        SetupTensorRoadsDemo.CreateScene();
        MenuSceneRegistry.Ensure();

        List<string> scenes = new List<string>();
        foreach (EditorBuildSettingsScene scene in EditorBuildSettings.scenes)
        {
            if (scene.enabled && !string.IsNullOrEmpty(scene.path))
            {
                string full = Path.Combine(projectRoot, scene.path.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(full))
                {
                    scenes.Add(scene.path);
                }
            }
        }

        // 双重保险：强校验 CityEvolutionDemo.unity 一定进入打包列表
        if (!scenes.Contains(SetupCityEvolutionDemo.ScenePath))
        {
            string evoFull = Path.Combine(projectRoot, SetupCityEvolutionDemo.ScenePath.Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(evoFull))
            {
                AssetDatabase.ImportAsset(SetupCityEvolutionDemo.ScenePath, ImportAssetOptions.ForceSynchronousImport);
                scenes.Add(SetupCityEvolutionDemo.ScenePath);
                Debug.LogWarning("[BuildPlayerTool] 手动补入场景到打包列表：" + SetupCityEvolutionDemo.ScenePath);
            }
            else
            {
                Debug.LogError("[BuildPlayerTool] 构建失败：磁盘上缺少 " + evoFull);
                EditorApplication.Exit(1);
                return;
            }
        }

        if (scenes.Count == 0)
        {
            Debug.LogError("构建失败：EditorBuildSettings 中没有启用的场景。");
            EditorApplication.Exit(1);
            return;
        }

        Debug.Log("[BuildPlayerTool] 本次打包场景数=" + scenes.Count + "：" + string.Join(", ", scenes));

        BuildPlayerOptions options = new BuildPlayerOptions
        {
            scenes = scenes.ToArray(),
            locationPathName = exePath,
            target = BuildTarget.StandaloneWindows64,
            targetGroup = BuildTargetGroup.Standalone,
            options = BuildOptions.None
        };

        BuildReport report = BuildPipeline.BuildPlayer(options);
        BuildSummary summary = report.summary;

        if (summary.result == BuildResult.Succeeded)
        {
            Debug.Log(string.Format(
                "命令行构建结果：Succeeded -> {0}（大小 {1} MB，耗时 {2}）",
                exePath, (summary.totalSize / 1024f / 1024f).ToString("0.0"), summary.totalTime));
            EditorApplication.Exit(0);
        }
        else
        {
            Debug.LogError(string.Format(
                "命令行构建结果：{0}（错误 {1} 个）",
                summary.result, summary.totalErrors));
            EditorApplication.Exit(1);
        }
    }
}
