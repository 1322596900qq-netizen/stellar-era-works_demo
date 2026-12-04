using System.Collections.Generic;
using UnityEngine;
using BuildV7;
using BuildV71;
using CityBuilder.UnityView;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>
    /// 3D 建筑表现（严禁占位方块）：
    /// - 中心仓库 / 货栈：复用 BuildV7.1 02 高脚木廊仓库；
    /// - 低密住宅（cap 4）：复用 BuildV7 ProceduralWoodenHouse 小木屋；
    /// - 中密一层住宅（cap 12）：复用 BuildV7.1 单层中世纪民居（01/05/12/13）；
    /// - 高密二层住宅（cap 24）：复用 BuildV7.1 双层石基大宅（06/09/10/04）；
    /// - 沿街商业 / 手作工坊 / 粮仓 / 伐木与采石设施：对应复用 BuildV7.1 商铺、酒馆、铁匠铺、磨坊与农舍仓库；
    /// - 全部通过预合批原型模板克隆，保证 4KM 大城数百栋建筑流畅渲染，并叠加 RCI / 地价与拆迁特效。
    /// </summary>
    public sealed class EvoBuildingView : MonoBehaviour
    {
        EvoSimulation _sim;
        Transform _templateRoot;
        Transform _instanceRoot;

        GameObject _cabinTemplate;
        readonly Dictionary<int, GameObject> _medievalTemplates = new Dictionary<int, GameObject>();

        struct InstRecord
        {
            public GameObject Go;
            public EvoDensity Density;
        }

        readonly Dictionary<int, InstRecord> _houses = new Dictionary<int, InstRecord>();
        readonly Dictionary<int, InstRecord> _shops = new Dictionary<int, InstRecord>();
        readonly Dictionary<int, GameObject> _crafts = new Dictionary<int, GameObject>();
        readonly Dictionary<int, GameObject> _granaries = new Dictionary<int, GameObject>();
        readonly Dictionary<int, GameObject> _industries = new Dictionary<int, GameObject>();
        readonly Dictionary<int, GameObject> _tents = new Dictionary<int, GameObject>();

        MeshFilter _overlayMf;
        Mesh _overlayMesh;
        Material _overlayMat;

        static readonly int[] MidHouseAssets = { 0, 4, 11, 12 };
        static readonly int[] HighHouseAssets = { 5, 8, 9, 3 };
        static readonly int[] LowShopAssets = { 7 };
        static readonly int[] MidShopAssets = { 15, 7 };
        static readonly int[] HighShopAssets = { 14, 9 };

        public static EvoBuildingView Create(Transform parent, EvoSimulation sim)
        {
            var go = new GameObject("EvoBuildings");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<EvoBuildingView>();
            v.Init(sim);
            return v;
        }

        void Init(EvoSimulation sim)
        {
            _sim = sim;
            _templateRoot = new GameObject("Templates").transform;
            _templateRoot.SetParent(transform, false);
            _templateRoot.gameObject.SetActive(false);

            _instanceRoot = new GameObject("Instances").transform;
            _instanceRoot.SetParent(transform, false);

            BuildTemplates();
            BuildHubDepot();
            BuildOverlayRenderer();
        }

        void BuildTemplates()
        {
            BuildV7Palette.ClearCache();
            // 低密小木屋模板（BuildV7）
            var cabinGo = new GameObject("Tpl_WoodenCabin");
            cabinGo.transform.SetParent(_templateRoot, false);
            var cabin = cabinGo.AddComponent<ProceduralWoodenHouse>();
            cabin.Build();
            cabin.UpdateBuildState(100f, false);
            cabin.FinalizeAndCombineStaticMeshes();
            _cabinTemplate = cabinGo;

            // 中世纪 16 建筑常用模板（BuildV7.1）
            int[] needed = { 0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 };
            for (int i = 0; i < needed.Length; i++)
            {
                int idx = needed[i];
                var go = new GameObject("Tpl_Medieval_" + idx);
                go.transform.SetParent(_templateRoot, false);
                var b = go.AddComponent<MedievalBuilding>();
                b.assetIndex = idx;
                b.Build();
                b.UpdateBuildState(100f, false);
                _medievalTemplates[idx] = go;
            }
        }

        void BuildHubDepot()
        {
            GameObject hub = SpawnTemplate(_medievalTemplates[1], Vector2.zero, 20f, 1.35f, "HubWarehouse");
            hub.transform.position = new Vector3(0f, -0.05f, 0f);

            // 中心石质广场
            var plaza = new GameObject("HubPlaza");
            plaza.transform.SetParent(transform, false);
            var mb = new MeshBuilder();
            EvoRoadView.FlatDisc(mb, Vector2.zero, 16f, 0.08f, 28);
            var mesh = new Mesh { name = "HubPlazaMesh" };
            mesh.SetVertices(mb.Verts);
            mesh.SetTriangles(mb.Tris, 0);
            mesh.SetUVs(0, mb.Uvs);
            mesh.RecalculateNormals();
            plaza.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = plaza.AddComponent<MeshRenderer>();
            var mat = new Material(Shader.Find("Standard")) { name = "HubPlazaMat" };
            mat.color = new Color(0.56f, 0.54f, 0.50f);
            mat.SetFloat("_Glossiness", 0.1f);
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        void BuildOverlayRenderer()
        {
            var go = new GameObject("BuildingOverlays");
            go.transform.SetParent(transform, false);
            _overlayMf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            _overlayMat = new Material(Shader.Find("Sprites/Default")) { name = "EvoOverlayMat" };
            _overlayMat.color = Color.white;
            mr.sharedMaterial = _overlayMat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            _overlayMesh = new Mesh { name = "EvoOverlayMesh" };
            _overlayMesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            _overlayMesh.MarkDynamic();
            _overlayMf.sharedMesh = _overlayMesh;
        }

        GameObject SpawnTemplate(GameObject tpl, Vector2 pos, float yawDeg, float scale, string objName)
        {
            var go = Instantiate(tpl, _instanceRoot);
            go.name = objName;
            go.SetActive(true);
            go.transform.position = new Vector3(pos.x, -0.06f, pos.y);
            go.transform.rotation = Quaternion.Euler(0f, yawDeg, 0f);
            go.transform.localScale = Vector3.one * scale;
            return go;
        }

        GameObject PickHouseTemplate(EvoHouse h, out float scale)
        {
            if (h.Density == EvoDensity.Low)
            {
                scale = 0.92f;
                return _cabinTemplate;
            }
            if (h.Density == EvoDensity.Mid)
            {
                scale = 0.96f;
                return _medievalTemplates[MidHouseAssets[Mathf.Abs(h.VariantSeed) % MidHouseAssets.Length]];
            }
            scale = 1.06f;
            return _medievalTemplates[HighHouseAssets[Mathf.Abs(h.VariantSeed) % HighHouseAssets.Length]];
        }

        GameObject PickShopTemplate(EvoShop sh, out float scale)
        {
            if (sh.Density == EvoDensity.Low)
            {
                scale = 0.94f;
                return _medievalTemplates[LowShopAssets[0]];
            }
            if (sh.Density == EvoDensity.Mid)
            {
                scale = 1.02f;
                return _medievalTemplates[MidShopAssets[Mathf.Abs(sh.VariantSeed) % MidShopAssets.Length]];
            }
            scale = 1.12f;
            return _medievalTemplates[HighShopAssets[Mathf.Abs(sh.VariantSeed) % HighShopAssets.Length]];
        }

        public void ResetAllInstances()
        {
            ClearDict(_houses);
            ClearDict(_shops);
            ClearSimpleDict(_crafts);
            ClearSimpleDict(_granaries);
            ClearSimpleDict(_industries);
            ClearSimpleDict(_tents);
            if (_overlayMesh != null) _overlayMesh.Clear();
        }

        void ClearDict(Dictionary<int, InstRecord> dict)
        {
            foreach (var kv in dict)
                if (kv.Value.Go != null) DestroySafe(kv.Value.Go);
            dict.Clear();
        }

        void ClearSimpleDict(Dictionary<int, GameObject> dict)
        {
            foreach (var kv in dict)
                if (kv.Value != null) DestroySafe(kv.Value);
            dict.Clear();
        }

        static void DestroySafe(GameObject go)
        {
            if (Application.isPlaying) Destroy(go);
            else DestroyImmediate(go);
        }

        public void Sync(EvoViewMode mode)
        {
            if (_sim == null) return;
            SyncHouses();
            SyncShops();
            SyncCrafts();
            SyncGranaries();
            SyncIndustries();
            SyncTents();
            SyncOverlays(mode);
        }

        void SyncHouses()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Houses.Count; i++)
            {
                EvoHouse h = _sim.Houses[i];
                alive.Add(h.Id);
                if (_houses.TryGetValue(h.Id, out InstRecord rec))
                {
                    if (rec.Density == h.Density && rec.Go != null) continue;
                    if (rec.Go != null) DestroySafe(rec.Go);
                }
                GameObject tpl = PickHouseTemplate(h, out float sc);
                float yaw = -h.AngleRad * Mathf.Rad2Deg + 90f;
                GameObject go = SpawnTemplate(tpl, new Vector2(h.X, h.Y), yaw, sc, "House_" + h.Id);
                _houses[h.Id] = new InstRecord { Go = go, Density = h.Density };
            }
            PruneInstDict(_houses, alive);
        }

        void SyncShops()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Shops.Count; i++)
            {
                EvoShop sh = _sim.Shops[i];
                alive.Add(sh.Id);
                if (_shops.TryGetValue(sh.Id, out InstRecord rec))
                {
                    if (rec.Density == sh.Density && rec.Go != null) continue;
                    if (rec.Go != null) DestroySafe(rec.Go);
                }
                GameObject tpl = PickShopTemplate(sh, out float sc);
                float yaw = -sh.AngleRad * Mathf.Rad2Deg + 90f;
                GameObject go = SpawnTemplate(tpl, new Vector2(sh.X, sh.Y), yaw, sc, "Shop_" + sh.Id);
                _shops[sh.Id] = new InstRecord { Go = go, Density = sh.Density };
            }
            PruneInstDict(_shops, alive);
        }

        void SyncCrafts()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Crafts.Count; i++)
            {
                EvoCraft c = _sim.Crafts[i];
                alive.Add(c.Id);
                if (_crafts.ContainsKey(c.Id) && _crafts[c.Id] != null) continue;
                int asset = c.Kind == "mill" ? 6 : (c.Kind == "mason" ? 13 : 15);
                _crafts[c.Id] = SpawnTemplate(_medievalTemplates[asset], new Vector2(c.X, c.Y), (c.Id * 37) % 360, 1.05f, "Craft_" + c.Id);
            }
            PruneSimpleDict(_crafts, alive);
        }

        void SyncGranaries()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Granaries.Count; i++)
            {
                EvoGranary g = _sim.Granaries[i];
                alive.Add(g.Id);
                if (_granaries.ContainsKey(g.Id) && _granaries[g.Id] != null) continue;
                _granaries[g.Id] = SpawnTemplate(_medievalTemplates[10], new Vector2(g.X, g.Y), (g.Id * 53) % 360, 1.08f, "Granary_" + g.Id);
            }
            PruneSimpleDict(_granaries, alive);
        }

        void SyncIndustries()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Industries.Count; i++)
            {
                EvoIndustry ind = _sim.Industries[i];
                alive.Add(ind.Id);
                if (!_industries.TryGetValue(ind.Id, out GameObject go) || go == null)
                {
                    int asset = ind.Kind == "freight" ? 1 : (ind.Kind == "logging" ? 10 : 13);
                    go = SpawnTemplate(_medievalTemplates[asset], new Vector2(ind.X, ind.Y), (ind.Id * 41) % 360, 1.1f, "Ind_" + ind.Id);
                    _industries[ind.Id] = go;
                }
                float t = ind.Built ? 1f : Mathf.Clamp(ind.Progress / 100f, 0.15f, 1f);
                go.transform.localScale = new Vector3(1.1f, 1.1f * t, 1.1f);
            }
            PruneSimpleDict(_industries, alive);
        }

        void SyncTents()
        {
            var alive = new HashSet<int>();
            for (int i = 0; i < _sim.Tents.Count; i++)
            {
                EvoTent t = _sim.Tents[i];
                alive.Add(t.Id);
                if (_tents.ContainsKey(t.Id) && _tents[t.Id] != null) continue;
                // 临时营棚复用小型木屋缩放版，避免简陋圆锥/方块
                _tents[t.Id] = SpawnTemplate(_cabinTemplate, new Vector2(t.X, t.Y), (t.Id * 71) % 360, 0.56f, "Tent_" + t.Id);
            }
            PruneSimpleDict(_tents, alive);
        }

        void PruneInstDict(Dictionary<int, InstRecord> dict, HashSet<int> alive)
        {
            var dead = new List<int>();
            foreach (var kv in dict) if (!alive.Contains(kv.Key)) dead.Add(kv.Key);
            for (int i = 0; i < dead.Count; i++)
            {
                if (dict[dead[i]].Go != null) DestroySafe(dict[dead[i]].Go);
                dict.Remove(dead[i]);
            }
        }

        void PruneSimpleDict(Dictionary<int, GameObject> dict, HashSet<int> alive)
        {
            var dead = new List<int>();
            foreach (var kv in dict) if (!alive.Contains(kv.Key)) dead.Add(kv.Key);
            for (int i = 0; i < dead.Count; i++)
            {
                if (dict[dead[i]] != null) DestroySafe(dict[dead[i]]);
                dict.Remove(dead[i]);
            }
        }

        void SyncOverlays(EvoViewMode mode)
        {
            var mb = new MeshBuilder();

            // 拆迁红圈闪光（所有模式都可见）
            for (int i = 0; i < _sim.DemolishFlashes.Count; i++)
            {
                EvoDemolishFlash df = _sim.DemolishFlashes[i];
                float a = Mathf.Clamp01(df.Ttl / 2.2f);
                EmitDisc(mb, new Vector2(df.X, df.Y), 5.5f + (1f - a) * 4f, 0.25f, 14, new Color(1f, 0.22f, 0.18f, a * 0.72f));
            }

            // RCI 或 地价视图下，在建筑底座绘制清晰色标垫片
            if (mode == EvoViewMode.Category || mode == EvoViewMode.LandValue)
            {
                for (int i = 0; i < _sim.Houses.Count; i++)
                {
                    EvoHouse h = _sim.Houses[i];
                    Color col = mode == EvoViewMode.Category
                        ? (h.Density == EvoDensity.High ? new Color(0.05f, 0.36f, 0.24f, 0.85f)
                          : (h.Density == EvoDensity.Mid ? new Color(0.12f, 0.65f, 0.32f, 0.82f) : new Color(0.45f, 0.92f, 0.50f, 0.78f)))
                        : LandValueColor(h.LandValue);
                    EmitDisc(mb, new Vector2(h.X, h.Y), 5.2f, 0.18f, 10, col);
                }
                for (int i = 0; i < _sim.Shops.Count; i++)
                {
                    EvoShop sh = _sim.Shops[i];
                    Color col = mode == EvoViewMode.Category
                        ? (sh.Density == EvoDensity.High ? new Color(0.18f, 0.22f, 0.85f, 0.88f)
                          : (sh.Density == EvoDensity.Mid ? new Color(0.15f, 0.45f, 0.95f, 0.85f) : new Color(0.40f, 0.78f, 1f, 0.80f)))
                        : LandValueColor(sh.LandValue);
                    EmitDisc(mb, new Vector2(sh.X, sh.Y), 5.5f, 0.19f, 10, col);
                }
                if (mode == EvoViewMode.Category)
                {
                    for (int i = 0; i < _sim.Crafts.Count; i++)
                        EmitDisc(mb, new Vector2(_sim.Crafts[i].X, _sim.Crafts[i].Y), 6.2f, 0.19f, 10, new Color(0.95f, 0.56f, 0.14f, 0.82f));
                    for (int i = 0; i < _sim.Industries.Count; i++)
                        EmitDisc(mb, new Vector2(_sim.Industries[i].X, _sim.Industries[i].Y), 8.2f, 0.19f, 12, new Color(0.92f, 0.42f, 0.10f, 0.82f));
                }
                else
                {
                    // 地价模式下同时用暗红圈标出工业嫌恶度辐射范围
                    for (int i = 0; i < _sim.Industries.Count; i++)
                    {
                        if (_sim.Industries[i].Kind == "freight") continue;
                        EmitDisc(mb, new Vector2(_sim.Industries[i].X, _sim.Industries[i].Y), 38f, 0.11f, 18, new Color(0.92f, 0.18f, 0.18f, 0.22f));
                    }
                }
            }

            _overlayMesh.Clear();
            if (mb.Verts.Count > 0)
            {
                _overlayMesh.SetVertices(mb.Verts);
                _overlayMesh.SetTriangles(mb.Tris, 0);
                _overlayMesh.SetUVs(0, mb.Uvs);
                _overlayMesh.SetColors(mb.Colors);
                _overlayMesh.RecalculateNormals();
                _overlayMesh.RecalculateBounds();
            }
        }

        static Color LandValueColor(float lv)
        {
            float t = Mathf.Clamp01((lv - 10f) / 85f);
            if (t < 0.5f) return Color.Lerp(new Color(0.25f, 0.35f, 0.65f, 0.78f), new Color(0.25f, 0.85f, 0.55f, 0.82f), t * 2f);
            return Color.Lerp(new Color(0.25f, 0.85f, 0.55f, 0.82f), new Color(1f, 0.82f, 0.18f, 0.90f), (t - 0.5f) * 2f);
        }

        static void EmitDisc(MeshBuilder mb, Vector2 center, float radius, float y, int segs, Color col)
        {
            int start = mb.Verts.Count;
            mb.Verts.Add(new Vector3(center.x, y, center.y));
            mb.Uvs.Add(Vector2.zero);
            mb.Colors.Add(col);
            for (int i = 0; i <= segs; i++)
            {
                float a = (i / (float)segs) * Mathf.PI * 2f;
                mb.Verts.Add(new Vector3(center.x + Mathf.Cos(a) * radius, y, center.y + Mathf.Sin(a) * radius));
                mb.Uvs.Add(Vector2.zero);
                mb.Colors.Add(col);
                if (i > 0) { mb.Tris.Add(start); mb.Tris.Add(start + i + 1); mb.Tris.Add(start + i); }
            }
        }
    }
}
