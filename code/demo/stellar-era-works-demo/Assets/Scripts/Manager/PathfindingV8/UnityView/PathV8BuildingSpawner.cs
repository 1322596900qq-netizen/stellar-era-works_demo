using PathfindingV8.Simulation;
using UnityEngine;
using BuildV7;
using BuildV71;

namespace PathfindingV8.UnityView
{
    public sealed class PathV8BuildingSpawner : MonoBehaviour
    {
        public void Spawn(TownGenerator7Zones town, PathV8HeightField hf)
        {
            int gw = 250;
            int center = gw / 2;
            int i = 0;
            int spawned = 0;
            foreach (var b in town.AllBuildings)
            {
                // 中近距全景只刷城圈建筑（逻辑层仍有全量建筑占位）
                float dx = b.Cx - center;
                float dy = b.Cy - center;
                if (dx * dx + dy * dy > 62f * 62f) { i++; continue; }

                float x = b.Cx * PathV8VisualScale.ChunkMeters;
                float z = b.Cy * PathV8VisualScale.ChunkMeters;
                float y = hf.Sample(b.Id);
                var go = new GameObject("Bld_" + b.Zone + "_" + b.Id);
                go.transform.SetParent(transform, false);
                go.transform.position = new Vector3(x, y, z);
                go.transform.rotation = Quaternion.Euler(0f, (i * 37) % 360, 0f);

                // ConstructableBuildingBase / WoodenHouse 进度为 0~100
                if (b.Zone == "core" || b.Zone == "commercial" || (i % 3 == 0))
                {
                    var mb = go.AddComponent<MedievalBuilding>();
                    mb.assetIndex = i % MedievalCatalog.All.Length;
                    mb.Build();
                    mb.UpdateBuildState(100f, false);
                }
                else
                {
                    var house = go.AddComponent<ProceduralWoodenHouse>();
                    house.Build();
                    house.UpdateBuildState(100f, false);
                }
                spawned++;
                i++;
            }
            Debug.Log("[PathV8] buildings visual spawned=" + spawned);
        }
    }
}
