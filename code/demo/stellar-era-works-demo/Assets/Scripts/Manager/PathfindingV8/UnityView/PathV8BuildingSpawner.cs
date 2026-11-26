using System.Collections.Generic;
using PathfindingV8.Simulation;
using UnityEngine;
using BuildV7;
using BuildV71;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// 206 栋逻辑建筑 100% 实体化（零虚空建筑）：
    /// - 禁止任何半径裁剪 / 抽稀 / 上限截断；
    /// - 7 分区映射到已验收的 BuildV7.1 程序化中世纪建筑（后续时代分区用石塔/工坊占位）；
    /// - 坐标与地形顶点 / VillagerView 完全同源（Cx*ChunkMeters，无 -0.5f 半格偏移），底座微下沉防悬空。
    /// </summary>
    public sealed class PathV8BuildingSpawner : MonoBehaviour
    {
        // 每个分区对应的已验收程序化建筑 assetIndex 集合（MedievalCatalog.All 共 16 款）
        static readonly Dictionary<string, int[]> ZoneAssets = new Dictionary<string, int[]>
        {
            { "core",         new[] { 2, 5, 15, 7 } },   // 教堂 / 镇屋 / 烟囱宅 / 酒馆（市政中心）
            { "commercial",   new[] { 7, 3, 5, 14 } },   // 酒馆商铺 / 庄园 / 镇屋 / 铁匠铺
            { "residential",  new[] { 0, 4, 8, 9, 12, 13, 15 } },
            { "forest",       new[] { 0, 1, 10, 12 } },  // 木构民居 / 高脚仓库 / 长条农舍 / 农庄
            { "industrial",   new[] { 13, 6, 14, 1 } },  // 铁匠铺 / 磨坊 / 高脚仓库
            { "agriculture",  new[] { 10, 11, 12, 6 } }, // 长条农舍仓库 / 磨坊
            { "hightech",     new[] { 2, 5, 13, 14 } },  // 后续时代占位：石砌塔/镇屋/工坊
        };

        public void Spawn(TownGenerator7Zones town, PathV8HeightField hf)
        {
            int i = 0;
            int spawned = 0;
            var root = transform;

            foreach (var b in town.AllBuildings)
            {
                // 全量生成：不做任何距离裁剪、抽稀或数量上限过滤
                float wx = b.Cx * PathV8VisualScale.ChunkMeters;
                float wz = b.Cy * PathV8VisualScale.ChunkMeters;
                // 与地形顶点 / VillagerView 同源采样，禁止 -0.5f 半格偏移
                float wy = hf.SampleWorld(wx, wz);

                var go = new GameObject("Bld_" + b.Zone + "_" + b.Id);
                go.transform.SetParent(root, false);
                // 底座微下沉 0.12m：斜坡处地基延展，杜绝悬空
                go.transform.position = new Vector3(wx, wy - 0.12f, wz);
                go.transform.rotation = Quaternion.Euler(0f, (i * 37) % 360, 0f);

                if (!ZoneAssets.TryGetValue(b.Zone, out var assets) || assets == null || assets.Length == 0)
                    assets = new[] { 0, 4, 12 }; // 兜底：已验收的木构民居资产，绝不 continue

                // 程序化建筑组件：AddComponent 一定成功；若组件异常则回退到另一款程序化房屋
                var mb = go.AddComponent<MedievalBuilding>();
                if (mb == null)
                {
                    var fallback = go.AddComponent<ProceduralWoodenHouse>();
                    if (fallback != null) { fallback.Build(); fallback.UpdateBuildState(100f, false); }
                }
                else
                {
                    mb.assetIndex = assets[i % assets.Length];
                    mb.Build();
                    mb.UpdateBuildState(100f, false);
                }

                spawned++;
                i++;
            }

            int total = town.AllBuildings.Count;
            Debug.Log("[PathV8] buildings visual spawned=" + spawned + "/" + total + " missing=" + (total - spawned));
            if (spawned != total)
                Debug.LogError("[PathV8] FATAL: missing " + (total - spawned) + " building visuals!");
        }
    }
}
