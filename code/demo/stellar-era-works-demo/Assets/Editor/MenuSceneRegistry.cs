using System.Collections.Generic;
using UnityEditor;

/// <summary>
/// 主菜单可达场景的唯一白名单。
/// 主菜单用 Application.CanStreamedLevelBeLoaded 判断能否加载，未注册的场景点了只会打 warning，
/// 所以任何新增 Demo 场景都必须登记在这里；各 Setup 脚本统一调用 Ensure()，避免多份白名单漂移。
/// </summary>
public static class MenuSceneRegistry
{
    public static readonly string[] Scenes =
    {
        "Assets/Scenes/MainMenu.unity",
        // 星球
        "Assets/Scenes/Demo4PlanetTerrain.unity",
        "Assets/Scenes/Demo6PlanetTerrain.unity",
        // 场景
        "Assets/Scenes/GrassLab.unity",
        "Assets/Scenes/TreeShowcase.unity",
        // 人物
        "Assets/Scenes/VillagerShowcase.unity",
        "Assets/Scenes/VillagerWalk.unity",
        // 建筑
        "Assets/Scenes/CabinBuild.unity",
        "Assets/Scenes/MedievalBuild.unity",
        // 底层模块
        "Assets/Scenes/PathfindingShowcase.unity",
        "Assets/Scenes/ExcavationShowcase.unity",
        "Assets/Scenes/ExcavationPlannerDemo.unity",
        "Assets/Scenes/ExcavationV83Demo.unity",
        "Assets/Scenes/C4BlastDemo.unity",
        // 城镇
        "Assets/Scenes/CityBuilderDemo.unity",
        // 未分类
        "Assets/Scenes/Demo5Entry.unity",
        "Assets/Scenes/Demo5SaveLoad.unity",
        "Assets/Scenes/BuildV7Demo.unity",
        "Assets/Scenes/Pack16Demo.unity",
        "Assets/Scenes/PathfindingV8Bench.unity",
    };

    /// <summary>
    /// 同步 Build Settings：先清掉磁盘上已不存在的条目，再补缺失的（enabled=true），
    /// 最后把 MainMenu 强制挪到第 0 位。
    /// </summary>
    public static void Ensure()
    {
        var list = new List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
        list.RemoveAll(s => string.IsNullOrEmpty(s.path) || !System.IO.File.Exists(s.path));

        foreach (string path in Scenes)
        {
            if (!System.IO.File.Exists(path)) continue;
            int idx = list.FindIndex(s => s.path == path);
            if (idx >= 0) list[idx] = new EditorBuildSettingsScene(path, true);
            else list.Add(new EditorBuildSettingsScene(path, true));
        }

        int menuIndex = list.FindIndex(s => s.path.EndsWith("MainMenu.unity"));
        if (menuIndex > 0)
        {
            EditorBuildSettingsScene menu = list[menuIndex];
            list.RemoveAt(menuIndex);
            list.Insert(0, menu);
        }

        EditorBuildSettings.scenes = list.ToArray();
    }
}
