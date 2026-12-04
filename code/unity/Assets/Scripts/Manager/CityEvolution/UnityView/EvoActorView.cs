using System.Collections.Generic;
using UnityEngine;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>
    /// 自然资源（程序化树木/矿石群）+ 村民行人（VillagerRoster + VillagerGaitRig 步态）+ 运粮/货运马车表现。
    /// </summary>
    public sealed class EvoActorView : MonoBehaviour
    {
        EvoSimulation _sim;
        Material _treeMat;
        Material _rockMat;
        Material _cartWoodMat, _cartWheelMat, _cargoFoodMat, _cargoWoodMat, _cargoStoneMat;

        Transform _natureRoot, _walkerRoot, _cartRoot;

        readonly List<GameObject> _walkerHosts = new List<GameObject>();
        readonly List<VillagerGaitRig> _walkerRigs = new List<VillagerGaitRig>();
        VillagerGaitParams _gait;

        readonly Dictionary<int, GameObject> _carts = new Dictionary<int, GameObject>();

        public static EvoActorView Create(Transform parent, EvoSimulation sim, Material treeMaterial)
        {
            var go = new GameObject("EvoActorsAndNature");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<EvoActorView>();
            v.Init(sim, treeMaterial);
            return v;
        }

        void Init(EvoSimulation sim, Material treeMaterial)
        {
            _sim = sim;
            if (treeMaterial != null)
            {
                _treeMat = treeMaterial;
            }
            else
            {
                Shader tsh = Shader.Find("Custom/TreeVertexColor");
                if (tsh == null) tsh = Shader.Find("StellarEra/TreeVertexColor");
                if (tsh == null) tsh = Shader.Find("Standard");
                _treeMat = new Material(tsh) { name = "EvoFallbackTreeMat", color = tsh.name == "Standard" ? new Color(0.24f, 0.48f, 0.22f) : Color.white };
            }
            _gait = VillagerGaitParams.Default;

            _rockMat = MakeMat("EvoRockMat", new Color(0.48f, 0.50f, 0.54f), 0.12f);
            _cartWoodMat = MakeMat("EvoCartWood", new Color(0.55f, 0.36f, 0.20f), 0.15f);
            _cartWheelMat = MakeMat("EvoCartWheel", new Color(0.28f, 0.20f, 0.14f), 0.12f);
            _cargoFoodMat = MakeMat("EvoCargoFood", new Color(0.92f, 0.76f, 0.22f), 0.10f);
            _cargoWoodMat = MakeMat("EvoCargoWood", new Color(0.62f, 0.40f, 0.18f), 0.10f);
            _cargoStoneMat = MakeMat("EvoCargoStone", new Color(0.76f, 0.80f, 0.84f), 0.18f);

            _natureRoot = new GameObject("NatureProps").transform;
            _natureRoot.SetParent(transform, false);
            _walkerRoot = new GameObject("Walkers").transform;
            _walkerRoot.SetParent(transform, false);
            _cartRoot = new GameObject("Carts").transform;
            _cartRoot.SetParent(transform, false);

            BuildNature();
        }

        static Material MakeMat(string name, Color col, float gloss)
        {
            var m = new Material(Shader.Find("Standard")) { name = name };
            m.color = col;
            m.SetFloat("_Glossiness", gloss);
            m.SetFloat("_Metallic", 0f);
            return m;
        }

        public void RebuildNatureAndClearDynamic()
        {
            for (int i = _natureRoot.childCount - 1; i >= 0; i--) DestroySafe(_natureRoot.GetChild(i).gameObject);
            for (int i = _walkerHosts.Count - 1; i >= 0; i--)
                if (_walkerHosts[i] != null) DestroySafe(_walkerHosts[i]);
            _walkerHosts.Clear();
            _walkerRigs.Clear();

            foreach (var kv in _carts)
                if (kv.Value != null) DestroySafe(kv.Value);
            _carts.Clear();

            BuildNature();
        }

        void BuildNature()
        {
            // 复用 TreeV310 程序化 10 树种网格
            var unitTrees = new Mesh[10];
            for (int i = 0; i < unitTrees.Length; i++)
            {
                var p = TreeBuildParams.DefaultSpringSummer(i * 37 + 5);
                p.unitNormalized = true;
                p.seed = i * 37 + 5;
                unitTrees[i] = ProceduralTreeMeshCore.Build((TreeSpeciesId)i, p);
            }

            for (int fi = 0; fi < _sim.Forests.Count; fi++)
            {
                EvoForest f = _sim.Forests[fi];
                for (int i = 0; i < f.Trees.Count; i++)
                {
                    EvoPropScatter t = f.Trees[i];
                    var go = new GameObject("Tree_" + f.Id + "_" + i);
                    go.transform.SetParent(_natureRoot, false);
                    go.transform.position = new Vector3(t.X, 0f, t.Y);
                    go.transform.rotation = Quaternion.Euler(0f, (i * 53 + fi * 97) % 360, 0f);
                    float h = 5.5f + (t.Size - 7f) * 0.75f;
                    go.transform.localScale = Vector3.one * h;
                    go.AddComponent<MeshFilter>().sharedMesh = unitTrees[t.Variant % unitTrees.Length];
                    var mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = _treeMat;
                    mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                    mr.receiveShadows = true;
                }
            }

            // 采石场天然多面体岩块（程序化八面体削切，非正方体）
            Mesh rockMesh = BuildRockBoulderMesh();
            for (int qi = 0; qi < _sim.Quarries.Count; qi++)
            {
                EvoQuarry q = _sim.Quarries[qi];
                for (int i = 0; i < q.Rocks.Count; i++)
                {
                    EvoPropScatter r = q.Rocks[i];
                    var go = new GameObject("Rock_" + q.Id + "_" + i);
                    go.transform.SetParent(_natureRoot, false);
                    go.transform.position = new Vector3(r.X, 0f, r.Y);
                    go.transform.rotation = Quaternion.Euler((i * 19) % 24 - 12f, (i * 67) % 360, (i * 13) % 20 - 10f);
                    float s = r.Size * 0.55f;
                    go.transform.localScale = new Vector3(s * 1.15f, s * 0.72f, s * 0.95f);
                    go.AddComponent<MeshFilter>().sharedMesh = rockMesh;
                    var mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = _rockMat;
                    mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                    mr.receiveShadows = true;
                }
            }
        }

        static Mesh BuildRockBoulderMesh()
        {
            Vector3[] v =
            {
                new Vector3(0f, 1.0f, 0f),
                new Vector3(0.95f, 0.25f, 0.15f),
                new Vector3(0.20f, 0.35f, 0.95f),
                new Vector3(-0.90f, 0.22f, 0.30f),
                new Vector3(-0.30f, 0.30f, -0.92f),
                new Vector3(0.75f, 0.18f, -0.65f),
                new Vector3(0f, -0.15f, 0f),
            };
            int[] t =
            {
                0, 2, 1,  0, 3, 2,  0, 4, 3,  0, 5, 4,  0, 1, 5,
                6, 1, 2,  6, 2, 3,  6, 3, 4,  6, 4, 5,  6, 5, 1,
            };
            var m = new Mesh { name = "EvoBoulderMesh" };
            m.vertices = v;
            m.triangles = t;
            m.RecalculateNormals();
            return m;
        }

        public void Sync()
        {
            if (_sim == null) return;
            SyncWalkers();
            SyncCarts();
        }

        void SyncWalkers()
        {
            int count = _sim.Walkers.Count;
            while (_walkerHosts.Count < count)
            {
                int idx = _walkerHosts.Count;
                GameObject host = VillagerRoster.Spawn(idx, _walkerRoot, Vector3.zero, 0f, out _, out _);
                if (host == null) break;
                var rig = new VillagerGaitRig();
                rig.Bind(host.transform);
                _walkerHosts.Add(host);
                _walkerRigs.Add(rig);
            }

            for (int i = 0; i < _walkerHosts.Count; i++)
            {
                GameObject host = _walkerHosts[i];
                if (host == null) continue;
                bool active = i < count && !_sim.Walkers[i].Sleeping;
                if (host.activeSelf != active) host.SetActive(active);
                if (!active) continue;

                EvoWalker w = _sim.Walkers[i];
                host.transform.localPosition = new Vector3(w.X, 0.02f, w.Y);
                host.transform.localRotation = Quaternion.Euler(0f, w.Yaw, 0f);

                VillagerGaitRig rig = _walkerRigs[i];
                if (rig != null && rig.Bound)
                {
                    float phase = Mathf.Repeat(w.GaitPhase / (Mathf.PI * 2f), 1f);
                    rig.Apply(_gait, host.transform.right, Vector3.up, phase, w.GaitWeight);
                }
            }
        }

        void SyncCarts()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Carts.Count; i++)
            {
                EvoCart c = _sim.Carts[i];
                alive.Add(c.Id);
                if (!_carts.TryGetValue(c.Id, out GameObject go) || go == null)
                {
                    go = CreateWagon(c.Cargo, "Cart_" + c.Id);
                    _carts[c.Id] = go;
                }
                go.transform.position = new Vector3(c.X, 0.14f, c.Y);
                float yaw = Mathf.Atan2(c.DirX, c.DirY) * Mathf.Rad2Deg;
                go.transform.rotation = Quaternion.Euler(0f, yaw, 0f);
            }

            var dead = new List<int>();
            foreach (var kv in _carts) if (!alive.Contains(kv.Key)) dead.Add(kv.Key);
            for (int i = 0; i < dead.Count; i++)
            {
                if (_carts[dead[i]] != null) DestroySafe(_carts[dead[i]]);
                _carts.Remove(dead[i]);
            }
        }

        GameObject CreateWagon(string cargo, string name)
        {
            var root = new GameObject(name);
            root.transform.SetParent(_cartRoot, false);

            // 车厢木板底盘与侧栏
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(0f, 0.85f, 0f), new Vector3(1.9f, 0.35f, 3.2f), _cartWoodMat);
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(-0.88f, 1.25f, 0f), new Vector3(0.14f, 0.65f, 3.1f), _cartWoodMat);
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(0.88f, 1.25f, 0f), new Vector3(0.14f, 0.65f, 3.1f), _cartWoodMat);
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(0f, 1.25f, -1.52f), new Vector3(1.85f, 0.65f, 0.14f), _cartWoodMat);

            // 四轮车轴
            float[] wx = { -1.05f, 1.05f };
            float[] wz = { -1.0f, 1.0f };
            for (int ix = 0; ix < 2; ix++)
                for (int iz = 0; iz < 2; iz++)
                {
                    var w = AddPart(root.transform, PrimitiveType.Cylinder, new Vector3(wx[ix], 0.55f, wz[iz]), new Vector3(1.05f, 0.14f, 1.05f), _cartWheelMat);
                    w.transform.localRotation = Quaternion.Euler(0f, 0f, 90f);
                }

            // 车辕
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(-0.45f, 0.90f, 2.25f), new Vector3(0.12f, 0.12f, 1.7f), _cartWoodMat);
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(0.45f, 0.90f, 2.25f), new Vector3(0.12f, 0.12f, 1.7f), _cartWoodMat);

            // 货堆（粮食/木材/煅烧石按色区分）
            Material cargoMat = cargo == "food" ? _cargoFoodMat : (cargo == "cutStone" ? _cargoStoneMat : _cargoWoodMat);
            AddPart(root.transform, PrimitiveType.Cube, new Vector3(0f, 1.38f, -0.1f), new Vector3(1.45f, 0.72f, 2.5f), cargoMat);

            // 拉车车夫（复用真实村民模型）
            VillagerRoster.Spawn(0, root.transform, new Vector3(0f, 0f, 2.85f), 0f, out _, out _);
            return root;
        }

        static GameObject AddPart(Transform parent, PrimitiveType pt, Vector3 pos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(pt);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            var col = go.GetComponent<Collider>();
            if (col != null) DestroySafe(col);
            var mr = go.GetComponent<MeshRenderer>();
            if (mr != null) { mr.sharedMaterial = mat; mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; }
            return go;
        }

        static void DestroySafe(UnityEngine.Object obj)
        {
            if (Application.isPlaying) Destroy(obj);
            else DestroyImmediate(obj);
        }
    }
}
