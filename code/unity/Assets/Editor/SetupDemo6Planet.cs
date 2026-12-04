using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// v5.0：从 Demo4 复制出 Demo6，并把星球切到「四大陆文明均衡」布局。
/// 只改 Demo6 场景中的序列化参数，不触碰 Demo4 场景。
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod SetupDemo6Planet.RunBatch</c>
/// </summary>
public static class SetupDemo6Planet
{
    const string Demo4ScenePath = "Assets/Scenes/Demo4PlanetTerrain.unity";
    const string Demo6ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";

    /// <summary>
    /// 批处理入口：复制 / 打开 Demo6，写入 v5.0 参数，注册 Build Settings 后退出。
    /// </summary>
    public static void RunBatch()
    {
        try
        {
            Setup();
            Debug.Log("[SetupDemo6Planet] Demo6 场景已生成并写入 v5.0 四大陆参数。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[SetupDemo6Planet] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>菜单入口：在编辑器里手动重建 Demo6。</summary>
    [MenuItem("Tools/Planet v5/重建 Demo6 场景")]
    public static void Setup()
    {
        if (AssetDatabase.LoadAssetAtPath<SceneAsset>(Demo4ScenePath) == null)
            throw new InvalidOperationException("找不到 Demo4 场景：" + Demo4ScenePath);

        // 每次重建：删掉旧 Demo6 再复制，保证参数完全来自本脚本。
        // 保留原 .meta（GUID），避免每重建一次就换一次场景 GUID。
        string metaPath = Demo6ScenePath + ".meta";
        string oldMeta = File.Exists(metaPath) ? File.ReadAllText(metaPath) : null;
        if (AssetDatabase.LoadAssetAtPath<SceneAsset>(Demo6ScenePath) != null)
            AssetDatabase.DeleteAsset(Demo6ScenePath);
        if (!AssetDatabase.CopyAsset(Demo4ScenePath, Demo6ScenePath))
            throw new InvalidOperationException("复制 Demo4 → Demo6 失败");
        if (oldMeta != null) File.WriteAllText(metaPath, oldMeta);
        AssetDatabase.Refresh();

        Scene scene = EditorSceneManager.OpenScene(Demo6ScenePath, OpenSceneMode.Single);

        PlanetManager planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        if (planet == null) throw new InvalidOperationException("Demo6 场景里没有 PlanetManager");

        var so = new SerializedObject(planet);
        SetBool(so, "useFourContinentLayout", true);
        SetInt(so, "seed", 20261123);
        SetFloat(so, "radius", 3000f);          // Demo6 = 6km 直径（半径 3000m）
        SetInt(so, "subdivisions", 8);
        SetFloat(so, "waterFraction", 0.50f);   // v5 陆地目标 50%
        SetFloat(so, "waterLevel", -2.6f);
        SetInt(so, "mountainCount", 8);
        // 6km 现行值：山高 82.5~127.5m、山体半径 225~345m（由 4km 标定值按半径 ×1.5 折算）
        SetVector2(so, "mountainHeight", new Vector2(55f, 85f));
        SetVector2(so, "mountainBaseRadius", new Vector2(150f, 230f));
        SetFloat(so, "naturalTerrainMix", 1f);
        SetBool(so, "enableTrees", true);
        // v6.0：树量按 6km 定标（8000 棵），每大陆森林斑块 4 处（群落制，见 docs/代码设计/21）；成林势本身已按气候带收敛，不再靠数量堆密度
        SetInt(so, "forestClusterCount", 4);
        SetInt(so, "treeCount", 26000);
        SetFloat(so, "coastClearMeters", 165f);
        SetBool(so, "buildOnAwake", true);
        so.ApplyModifiedPropertiesWithoutUndo();

        // 相机初始状态必须用规格默认值，不得自造：
        //   zoomT = 1（最远整星）→ 滚轮放大时俯角走完整的 90°→5° 平滑曲线（docs/代码设计/10 §3）
        //   pitchUserDeg = 0（这是「玩家中键拖出来的俯仰偏移」，不是初始视角；写非 0 会把整条曲线整体平移，
        //   远端点不到 90°、近端提前触底 5° 并锁死剩余缩放行程）
        // 焦点仍指向晨曦洲，只决定「整星时正对哪块大陆」，不影响缩放曲线。
        PlanetCameraManager rig = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        if (rig != null)
        {
            rig.focusLonDeg = 0f;
            rig.focusLatDeg = 55f;
            rig.zoomT = PlanetCameraConstants.AxisPlanetViewZoomT;   // 1 = 最远整星（与 Demo4 一致）
            rig.yawDeg = 0f;
            rig.pitchUserDeg = 0f;                                    // 玩家俯仰偏移，初始必须为 0
            // 缩放方案随半径伸缩：同步序列化值，保证编辑器非运行态也是 6km 的视角档位
            var rigSo = new SerializedObject(rig);
            SerializedProperty zr = rigSo.FindProperty("zoomProfile.planetRadius");
            if (zr != null) zr.floatValue = 3000f;
            rigSo.ApplyModifiedPropertiesWithoutUndo();
            rig.ForceSnapApply();
        }

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene);
        EnsureBuildSettings();

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
    }

    static void SetBool(SerializedObject so, string name, bool value)
    {
        SerializedProperty p = so.FindProperty(name);
        if (p == null) throw new InvalidOperationException("缺少字段：" + name);
        p.boolValue = value;
    }

    static void SetInt(SerializedObject so, string name, int value)
    {
        SerializedProperty p = so.FindProperty(name);
        if (p == null) throw new InvalidOperationException("缺少字段：" + name);
        p.intValue = value;
    }

    static void SetFloat(SerializedObject so, string name, float value)
    {
        SerializedProperty p = so.FindProperty(name);
        if (p == null) throw new InvalidOperationException("缺少字段：" + name);
        p.floatValue = value;
    }

    static void SetVector2(SerializedObject so, string name, Vector2 value)
    {
        SerializedProperty p = so.FindProperty(name);
        if (p == null) throw new InvalidOperationException("缺少字段：" + name);
        p.vector2Value = value;
    }

    static void EnsureBuildSettings()
    {
        var list = new List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
        bool exists = list.Exists(s => string.Equals(s.path, Demo6ScenePath, StringComparison.OrdinalIgnoreCase));
        if (!exists)
        {
            list.Add(new EditorBuildSettingsScene(Demo6ScenePath, true));
            EditorBuildSettings.scenes = list.ToArray();
            Debug.Log("[SetupDemo6Planet] 已把 Demo6 注册到 Build Settings。");
        }
    }
}
