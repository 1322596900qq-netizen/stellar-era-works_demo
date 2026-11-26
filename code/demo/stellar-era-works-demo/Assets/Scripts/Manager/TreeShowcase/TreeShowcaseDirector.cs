using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 树木展示场景导演：两种模式——
/// ① 单株陈列：10 个树种各一棵，并排两排，供逐棵观察；
/// ② 森林：调用 <see cref="ForestDistributionPlane"/> 按群落表 + 成林势撒树，再合并成一个网格渲染。
/// 只负责「把数据变成可见物」，分布算法本身在 ForestDistributionPlane 里。
/// </summary>
public class TreeShowcaseDirector : MonoBehaviour
{
    /// <summary>展示模式。</summary>
    public enum ShowcaseMode
    {
        /// <summary>每棵树单独陈列。</summary>
        Gallery,
        /// <summary>一片按群落分布的森林。</summary>
        Forest,
    }

    /// <summary>单株陈列的一棵：名字 + 树顶世界坐标（供页面画标签）。</summary>
    public struct GalleryEntry
    {
        public string name;
        public Vector3 tip;
        public float heightM;
    }

    [Header("材质")]
    public Material treeMaterial;
    public Material riverMaterial;

    [Header("场景引用")]
    public ShowcaseOrbitCamera orbit;
    public Camera viewCamera;

    /// <summary>当前模式。</summary>
    public ShowcaseMode Mode { get; private set; } = ShowcaseMode.Gallery;
    /// <summary>当前森林种子（只影响森林，不影响地面）。</summary>
    public int ForestSeed { get; private set; } = 20261126;
    /// <summary>当前森林树量。</summary>
    public int ForestTreeCount { get; private set; }
    /// <summary>当前森林林斑数量。</summary>
    public int ForestSiteCount { get; private set; }

    /// <summary>单株陈列列表（页面画标签用）。</summary>
    public IReadOnlyList<GalleryEntry> GalleryEntries => _galleryEntries;

    const float HalfExtent = 210f;
    const float RiverWidth = 9f;
    /// <summary>单株陈列整体偏向河道左侧，避免树排被河切断。</summary>
    const float GalleryCenterX = -140f;

    readonly List<GalleryEntry> _galleryEntries = new List<GalleryEntry>();
    readonly List<GameObject> _galleryObjects = new List<GameObject>();
    readonly Dictionary<TreeSpeciesId, Mesh> _unitTemplates = new Dictionary<TreeSpeciesId, Mesh>();
    ForestDistributionPlane _distribution;
    GameObject _forestObject;
    GameObject _riverObject;

    void Awake()
    {
        BuildRiver();
        ShowGallery();
    }

    // ---------------- 对外操作 ----------------

    /// <summary>切到单株陈列。</summary>
    public void ShowGallery()
    {
        ClearGenerated();
        Mode = ShowcaseMode.Gallery;
        BuildGalleryObjects();
        if (orbit != null) orbit.Frame(new Vector3(GalleryCenterX, 12f, 0f), 112f, 0f, 8f);
    }

    /// <summary>换一个种子并重建森林。</summary>
    public void RefreshForest()
    {
        ForestSeed = ForestSeed == int.MaxValue ? 1 : ForestSeed + 1;
        BuildForest(ForestSeed);
    }

    /// <summary>按指定种子重建森林。</summary>
    public void BuildForest(int seed)
    {
        ClearGenerated();
        Mode = ShowcaseMode.Forest;
        ForestSeed = seed;

        _distribution = new ForestDistributionPlane(HalfExtent);
        _distribution.Generate(seed);

        BuildForestMesh(_distribution);
        ForestTreeCount = _distribution.TreeCount;
        ForestSiteCount = _distribution.SiteCount;

        if (orbit != null) orbit.Frame(new Vector3(0f, 0f, 10f), 420f, 0f, 48f);
        Debug.Log(string.Format(
            "[TreeShowcase] 森林 seed={0} 林斑={1} 树量={2} 三角≈{3}",
            seed, ForestSiteCount, ForestTreeCount, ForestTreeCount * 420));
    }

    /// <summary>群落落位明细（页面显示用）。</summary>
    public List<string> CommunityBreakdown()
    {
        var list = new List<string>();
        if (_distribution == null) return list;
        var names = _distribution.CommunityNames;
        var counts = _distribution.CommunityTreeCounts;
        int lone = ForestTreeCount;
        for (int i = 0; i < names.Count; i++)
        {
            if (counts[i] <= 0) continue;
            list.Add(string.Format("{0} {1}", names[i], counts[i]));
            lone -= counts[i];
        }
        if (lone > 0) list.Add(string.Format("林外孤树 {0}", lone));
        return list;
    }

    // ---------------- 单株陈列 ----------------

    void BuildGalleryObjects()
    {
        _galleryEntries.Clear();
        var all = TreeSpeciesCatalog.All();
        // 单排陈列：10 棵同一深度，名称标签只会按横向排开，不会因树高差互相压住
        const float spacingX = 14.5f;
        float startX = -(all.Length - 1) * spacingX * 0.5f;

        for (int i = 0; i < all.Length; i++)
        {
            TreeSpeciesProfile profile = all[i];
            var p = TreeBuildParams.DefaultSpringSummer(300 + i * 37);
            // 陈列用：略矮一点便于同框，垂柳单独抬回来
            p.heightScale = 0.62f;
            if (profile.Id == TreeSpeciesId.Willow) p.heightScale = 0.88f;

            Mesh mesh = ProceduralTreeMeshCore.Build(profile.Id, p);
            var go = new GameObject(profile.DisplayNameZh);
            go.transform.SetParent(transform, false);

            var pos = new Vector3(GalleryCenterX + startX + i * spacingX, -0.12f, 0f);
            go.transform.localPosition = pos;

            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = ResolveTreeMaterial();
            mr.shadowCastingMode = ShadowCastingMode.On;

            float height = mesh.bounds.size.y;
            _galleryEntries.Add(new GalleryEntry
            {
                name = profile.DisplayNameZh,
                tip = pos + Vector3.up * (height + 0.8f),
                heightM = height,
            });
            _galleryObjects.Add(go);
        }
    }

    // ---------------- 森林 ----------------

    void BuildForestMesh(ForestDistributionPlane dist)
    {
        var verts = new List<Vector3>(dist.TreeCount * 96);
        var colors = new List<Color>(dist.TreeCount * 96);
        var normals = new List<Vector3>(dist.TreeCount * 96);
        var tris = new List<int>(dist.TreeCount * 144);

        for (int i = 0; i < dist.TreeCount; i++)
        {
            ForestTreeInstance t = dist.Trees[i];
            Mesh tpl = UnitTemplate(t.species);
            if (tpl == null) continue;

            float s = t.heightM * t.scale;
            var pos = new Vector3(t.pos.x, -0.2f, t.pos.y);
            Matrix4x4 m = Matrix4x4.TRS(
                pos,
                Quaternion.Euler(t.leanDegX, t.yawDeg, t.leanDegZ),
                new Vector3(s, s, s));

            int baseIndex = verts.Count;
            Vector3[] tv = tpl.vertices;
            for (int v = 0; v < tv.Length; v++) verts.Add(m.MultiplyPoint3x4(tv[v]));

            // 直接变换模板法线：比对上百万顶点重算 RecalculateNormals 快一个数量级
            Vector3[] tn = tpl.normals;
            if (tn != null && tn.Length == tv.Length)
            {
                for (int v = 0; v < tn.Length; v++) normals.Add(m.MultiplyVector(tn[v]).normalized);
            }
            else
            {
                for (int v = 0; v < tv.Length; v++) normals.Add(Vector3.up);
            }

            Color[] tc = tpl.colors;
            if (tc != null && tc.Length == tv.Length)
            {
                for (int v = 0; v < tc.Length; v++) colors.Add(tc[v]);
            }
            else
            {
                for (int v = 0; v < tv.Length; v++) colors.Add(Color.white);
            }

            int[] tt = tpl.triangles;
            for (int k = 0; k < tt.Length; k++) tris.Add(baseIndex + tt[k]);
        }

        var mesh = new Mesh { name = "TreeShowcaseForest" };
        mesh.indexFormat = IndexFormat.UInt32;
        mesh.SetVertices(verts);
        mesh.SetNormals(normals);
        mesh.SetColors(colors);
        mesh.SetTriangles(tris, 0);
        mesh.bounds = new Bounds(Vector3.zero, new Vector3(HalfExtent * 2.4f, 120f, HalfExtent * 2.4f));

        _forestObject = new GameObject("Forest");
        _forestObject.transform.SetParent(transform, false);
        var fmf = _forestObject.AddComponent<MeshFilter>();
        fmf.sharedMesh = mesh;
        var fmr = _forestObject.AddComponent<MeshRenderer>();
        fmr.sharedMaterial = ResolveTreeMaterial();
        // 几千棵树不投影，省掉整片森林的 ShadowCaster pass
        fmr.shadowCastingMode = ShadowCastingMode.Off;
        fmr.receiveShadows = false;
    }

    /// <summary>单位高度（1m）树模板，按树种缓存；实例化时按真实树高缩放。</summary>
    Mesh UnitTemplate(TreeSpeciesId id)
    {
        if (_unitTemplates.TryGetValue(id, out Mesh cached)) return cached;
        var p = TreeBuildParams.DefaultSpringSummer(900 + (int)id * 53);
        p.unitNormalized = true;
        p.foliageAmount = 1f;
        Mesh mesh = ProceduralTreeMeshCore.Build(id, p);
        _unitTemplates[id] = mesh;
        return mesh;
    }

    // ---------------- 河流 / 清理 ----------------

    /// <summary>沿 ForestDistributionPlane.RiverCenterX 生成一条带状水面，保证河道与分布算法一致。</summary>
    void BuildRiver()
    {
        if (_riverObject != null) return;
        var probe = new ForestDistributionPlane(HalfExtent);
        var verts = new List<Vector3>();
        var uv = new List<Vector2>();
        var tris = new List<int>();

        const float step = 4f;
        int segments = Mathf.CeilToInt(HalfExtent * 2f / step);
        for (int i = 0; i <= segments; i++)
        {
            float z = -HalfExtent + i * step;
            float x = probe.RiverCenterX(z);
            verts.Add(new Vector3(x - RiverWidth, 0.04f, z));
            verts.Add(new Vector3(x + RiverWidth, 0.04f, z));
            uv.Add(new Vector2(0f, i * 0.1f));
            uv.Add(new Vector2(1f, i * 0.1f));
            if (i < segments)
            {
                int b = i * 2;
                tris.Add(b); tris.Add(b + 2); tris.Add(b + 1);
                tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
            }
        }

        var mesh = new Mesh { name = "ShowcaseRiver" };
        mesh.SetVertices(verts);
        mesh.SetUVs(0, uv);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateNormals();

        _riverObject = new GameObject("River");
        _riverObject.transform.SetParent(transform, false);
        var mf = _riverObject.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = _riverObject.AddComponent<MeshRenderer>();
        mr.sharedMaterial = ResolveRiverMaterial();
    }

    void ClearGenerated()
    {
        for (int i = 0; i < _galleryObjects.Count; i++)
        {
            if (_galleryObjects[i] != null) Destroy(_galleryObjects[i]);
        }
        _galleryObjects.Clear();
        _galleryEntries.Clear();

        if (_forestObject != null)
        {
            Destroy(_forestObject);
            _forestObject = null;
        }
        ForestTreeCount = 0;
        ForestSiteCount = 0;
    }

    Material ResolveTreeMaterial()
    {
        if (treeMaterial != null) return treeMaterial;
        Shader sh = Shader.Find("LittlePlanet/TreeVertexColor");
        treeMaterial = new Material(sh != null ? sh : Shader.Find("Standard"));
        return treeMaterial;
    }

    Material ResolveRiverMaterial()
    {
        if (riverMaterial != null) return riverMaterial;
        Shader sh = Shader.Find("Standard");
        riverMaterial = new Material(sh) { color = new Color(0.13f, 0.31f, 0.48f) };
        return riverMaterial;
    }
}
