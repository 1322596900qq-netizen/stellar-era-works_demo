using System.Collections.Generic;
using UnityEngine;
using CityBuilder.Core;
using BuildV71;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 建筑表现：复用工程已有 BuildV7.1 中世纪建筑（规划蓝图 → 施工进度 → 完工合批），
    /// 仓库直接复用 02 高脚木廊仓库，不新建任何占位方块。
    /// </summary>
    public sealed class CityBuildingView : MonoBehaviour
    {
        CitySimulation _sim;
        readonly Dictionary<int, GameObject> _houses = new Dictionary<int, GameObject>();
        readonly HashSet<int> _finished = new HashSet<int>();

        public static CityBuildingView Create(Transform parent, CitySimulation sim)
        {
            var go = new GameObject("CityBuildings");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<CityBuildingView>();
            v._sim = sim;
            v.BuildDepot();
            return v;
        }

        void BuildDepot()
        {
            var go = new GameObject("Warehouse");
            go.transform.SetParent(transform, false);
            Vector3 pos = new Vector3(_sim.Depot.x, CityHeightField.Sample(_sim.Depot) - 0.1f, _sim.Depot.y);
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(0f, 24f, 0f);
            var b = go.AddComponent<MedievalBuilding>();
            b.assetIndex = 1; // 02 高脚木廊仓库
            b.Build();
            b.UpdateBuildState(100f, false);

            // 仓库前的石质场院
            var plaza = new GameObject("DepotPlaza");
            plaza.transform.SetParent(transform, false);
            var mesh = BuildPlazaMesh(_sim.Depot, 13f);
            plaza.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = plaza.AddComponent<MeshRenderer>();
            var mat = new Material(Shader.Find("Standard")) { name = "DepotStone" };
            mat.color = new Color(0.55f, 0.54f, 0.5f);
            mat.SetFloat("_Glossiness", 0.1f);
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        static Mesh BuildPlazaMesh(Vector2 c, float radius)
        {
            var verts = new List<Vector3>();
            var tris = new List<int>();
            var uvs = new List<Vector2>();
            verts.Add(new Vector3(c.x, CityHeightField.Sample(c) + 0.08f, c.y));
            uvs.Add(new Vector2(0.5f, 0.5f));
            const int seg = 28;
            for (int i = 0; i <= seg; i++)
            {
                float ang = i / (float)seg * Mathf.PI * 2f;
                float x = c.x + Mathf.Cos(ang) * radius;
                float z = c.y + Mathf.Sin(ang) * radius;
                verts.Add(new Vector3(x, CityHeightField.Sample(x, z) + 0.08f, z));
                uvs.Add(new Vector2(0.5f + Mathf.Cos(ang) * 0.5f, 0.5f + Mathf.Sin(ang) * 0.5f));
                if (i > 0)
                {
                    tris.Add(0);
                    tris.Add(i + 1);
                    tris.Add(i);
                }
            }
            var mesh = new Mesh { name = "DepotPlazaMesh" };
            mesh.SetVertices(verts);
            mesh.SetTriangles(tris, 0);
            mesh.SetUVs(0, uvs);
            mesh.RecalculateNormals();
            return mesh;
        }

        public void Sync()
        {
            var houses = _sim.Houses;
            for (int i = 0; i < houses.Count; i++)
            {
                var h = houses[i];
                if (!_houses.TryGetValue(h.Id, out GameObject go) || go == null)
                {
                    CreateHouse(h);
                    continue;
                }
                var b = go.GetComponent<MedievalBuilding>();
                if (b == null) continue;
                if (h.Built)
                {
                    if (_finished.Add(h.Id))
                    {
                        b.UpdateBuildState(100f, false);
                    }
                }
                else
                {
                    b.UpdateBuildState(Mathf.Max(0.5f, h.Progress), true);
                }
            }

            // [修复] 拆迁同步：不再用 _houses.Count > houses.Count 偷懒判断，防止同帧「拆2栋+新建2栋」导致已拆房屋变成永久幽灵建筑！
            if (_houses.Count > 0)
            {
                var alive = new HashSet<int>();
                for (int i = 0; i < houses.Count; i++) alive.Add(houses[i].Id);
                var dead = new List<int>();
                foreach (var kv in _houses)
                {
                    if (!alive.Contains(kv.Key)) dead.Add(kv.Key);
                }
                for (int i = 0; i < dead.Count; i++)
                {
                    if (_houses.TryGetValue(dead[i], out GameObject go) && go != null)
                    {
                        // 录制脚本在编辑模式下运行，Destroy 会报「edit mode」错误，改为同步销毁。
                        if (Application.isPlaying) Destroy(go); else DestroyImmediate(go);
                    }
                    _houses.Remove(dead[i]);
                    _finished.Remove(dead[i]);
                }
            }
        }

        void CreateHouse(HouseRecord h)
        {
            var go = new GameObject("House_" + h.Id);
            go.transform.SetParent(transform, false);
            float y = CityHeightField.Sample(h.P) - 0.1f;
            go.transform.position = new Vector3(h.P.x, y, h.P.y);
            go.transform.rotation = Quaternion.Euler(0f, h.Yaw, 0f);
            var b = go.AddComponent<MedievalBuilding>();
            b.assetIndex = h.AssetIndex;
            b.Build();
            b.UpdateBuildState(Mathf.Max(0.5f, h.Progress), true);
            _houses[h.Id] = go;
        }

        public int VisibleHouses => _houses.Count;
    }
}
