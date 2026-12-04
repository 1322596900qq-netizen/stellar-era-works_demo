using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 树木表现：复用工程 TreeV310 程序化树木（10 品种单位网格 + 共享材质），
    /// 伐木后直接隐藏对应实例，不新建占位圆锥。
    /// </summary>
    public sealed class CityTreeView : MonoBehaviour
    {
        CitySimulation _sim;
        Material _mat;
        Mesh[] _unitMeshes;
        GameObject[] _objs;

        public static CityTreeView Create(Transform parent, CitySimulation sim, Material treeMaterial)
        {
            var go = new GameObject("CityTrees");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<CityTreeView>();
            v._sim = sim;
            v._mat = treeMaterial != null ? treeMaterial : new Material(Shader.Find("Standard"));
            v.Build();
            return v;
        }

        void Build()
        {
            _unitMeshes = new Mesh[10];
            for (int i = 0; i < _unitMeshes.Length; i++)
            {
                var p = TreeBuildParams.DefaultSpringSummer(i * 37 + 5);
                p.unitNormalized = true;
                p.seed = i * 37 + 5;
                _unitMeshes[i] = ProceduralTreeMeshCore.Build((TreeSpeciesId)i, p);
            }

            var trees = _sim.Trees;
            _objs = new GameObject[trees.Count];
            for (int i = 0; i < trees.Count; i++)
            {
                var t = trees[i];
                var go = new GameObject("Tree_" + t.Id);
                go.transform.SetParent(transform, false);
                float y = CityHeightField.Sample(t.P);
                go.transform.position = new Vector3(t.P.x, y, t.P.y);
                go.transform.rotation = Quaternion.Euler(0f, t.Yaw, 0f);
                float h = 5.2f + t.Scale * 2.8f;
                go.transform.localScale = new Vector3(h, h, h);
                go.AddComponent<MeshFilter>().sharedMesh = _unitMeshes[t.Species % _unitMeshes.Length];
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = _mat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = true;
                _objs[i] = go;
            }
        }

        public void Sync()
        {
            if (_objs == null) return;
            var trees = _sim.Trees;
            for (int i = 0; i < trees.Count && i < _objs.Length; i++)
            {
                bool visible = !trees[i].Harvested;
                if (_objs[i] != null && _objs[i].activeSelf != visible)
                {
                    _objs[i].SetActive(visible);
                }
            }
        }

        public int VisibleTrees
        {
            get
            {
                int n = 0;
                for (int i = 0; i < _objs.Length; i++) if (_objs[i] != null && _objs[i].activeSelf) n++;
                return n;
            }
        }
    }
}
