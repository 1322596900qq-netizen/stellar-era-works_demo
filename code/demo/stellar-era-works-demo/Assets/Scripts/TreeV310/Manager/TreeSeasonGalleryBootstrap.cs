using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 平原季节画廊：平坦地面 + 一排全部树种；不挂星球。
/// </summary>
public class TreeSeasonGalleryBootstrap : MonoBehaviour
{
    public TreeSeason season = TreeSeason.SpringSummer;
    public float spacing = 14f;
    public Material treeMaterial;
    public Material groundMaterial;

    readonly List<GameObject> _trees = new List<GameObject>();
    GameObject _ground;
    GameObject _litter;

    /// <summary>清空并按季节重建画廊。</summary>
    public void Rebuild(TreeSeason s)
    {
        season = s;
        ClearChildren();
        BuildGround();
        BuildTrees();
        if (season == TreeSeason.Autumn) BuildLeafLitter();
    }

    void ClearChildren()
    {
        for (int i = transform.childCount - 1; i >= 0; i--)
            DestroyImmediate(transform.GetChild(i).gameObject);
        _trees.Clear();
        _ground = null;
        _litter = null;
    }

    void BuildGround()
    {
        _ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        _ground.name = "PlainGround";
        _ground.transform.SetParent(transform, false);
        _ground.transform.localScale = new Vector3(12f, 1f, 4f);
        var r = _ground.GetComponent<Renderer>();
        if (groundMaterial != null) r.sharedMaterial = groundMaterial;
        else
        {
            var mat = new Material(Shader.Find("Standard"));
            mat.color = GroundColor(season);
            r.sharedMaterial = mat;
        }
    }

    static Color GroundColor(TreeSeason s)
    {
        switch (s)
        {
            case TreeSeason.Autumn: return new Color(0.45f, 0.36f, 0.18f);
            case TreeSeason.Winter: return new Color(0.90f, 0.93f, 0.96f);
            default: return new Color(0.28f, 0.48f, 0.22f);
        }
    }

    void BuildTrees()
    {
        var all = TreeSpeciesCatalog.All();
        float startX = -(all.Length - 1) * spacing * 0.5f;
        for (int i = 0; i < all.Length; i++)
        {
            var profile = all[i];
            var p = TreeBuildParams.DefaultSpringSummer(100 + i * 17);
            p.season = season;
            p.foliageAmount = season == TreeSeason.Winter && !profile.Evergreen ? 0.05f
                : season == TreeSeason.Autumn && !profile.Evergreen ? 0.55f
                : 1f;
            // 画廊：略矮一点、冠更满（v2 canopy 在 MeshCore 再 ×1.15）
            p.heightScale = 0.52f;
            p.canopyScale = 1.25f;
            // 标注：垂柳太矮 → 加高
            if (profile.Id == TreeSpeciesId.Willow)
                p.heightScale = 0.82f;
            // 毛白杨：柱冠加满、略加宽
            if (profile.Id == TreeSpeciesId.Poplar)
                p.canopyScale = 1.15f;

            var mesh = ProceduralTreeMeshCore.Build(profile.Id, p);
            var go = new GameObject(profile.DisplayNameZh);
            go.transform.SetParent(transform, false);
            go.transform.localPosition = new Vector3(startX + i * spacing, 0f, 0f);
            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            if (treeMaterial != null) mr.sharedMaterial = treeMaterial;
            else
            {
                // 专用树顶点色：禁止用星球 VertexColorLit（会按行星半径改色）
                var sh = Shader.Find("LittlePlanet/TreeVertexColor")
                         ?? Shader.Find("Sprites/Default");
                mr.sharedMaterial = new Material(sh);
            }
            _trees.Add(go);
        }
    }

    void BuildLeafLitter()
    {
        _litter = new GameObject("LeafLitter");
        _litter.transform.SetParent(transform, false);
        var v = new List<Vector3>();
        var c = new List<Color>();
        var t = new List<int>();
        var rng = new System.Random(42);
        for (int i = 0; i < 220; i++)
        {
            float x = (float)(rng.NextDouble() * 160.0 - 80.0);
            float z = (float)(rng.NextDouble() * 30.0 - 8.0);
            float s = 0.25f + (float)rng.NextDouble() * 0.45f;
            Color col = Color.Lerp(new Color(0.65f, 0.35f, 0.10f), new Color(0.75f, 0.55f, 0.12f), (float)rng.NextDouble());
            int b = v.Count;
            v.Add(new Vector3(x - s, 0.02f, z - s)); c.Add(col);
            v.Add(new Vector3(x + s, 0.02f, z - s)); c.Add(col);
            v.Add(new Vector3(x + s, 0.02f, z + s)); c.Add(col);
            v.Add(new Vector3(x - s, 0.02f, z + s)); c.Add(col);
            t.Add(b); t.Add(b + 1); t.Add(b + 2);
            t.Add(b); t.Add(b + 2); t.Add(b + 3);
        }
        var mesh = new Mesh { name = "Litter" };
        mesh.SetVertices(v);
        mesh.SetColors(c);
        mesh.SetTriangles(t, 0);
        mesh.RecalculateNormals();
        var mf = _litter.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = _litter.AddComponent<MeshRenderer>();
        var sh = Shader.Find("LittlePlanet/TreeVertexColor") ?? Shader.Find("Sprites/Default");
        mr.sharedMaterial = new Material(sh);
    }

    /// <summary>运行时快速预览：挂到空物体后调用。</summary>
    [ContextMenu("Rebuild SpringSummer")]
    void CtxSpring() => Rebuild(TreeSeason.SpringSummer);

    [ContextMenu("Rebuild Autumn")]
    void CtxAutumn() => Rebuild(TreeSeason.Autumn);

    [ContextMenu("Rebuild Winter")]
    void CtxWinter() => Rebuild(TreeSeason.Winter);
}
