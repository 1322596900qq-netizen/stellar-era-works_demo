using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Foundation 风格程序化树：针叶=锯齿层锥，阔叶=细干+枝+云团冠。
/// 实心 Mesh + 顶点色梯度，硬上限 ≤500 三角。不做叶片十字卡。
/// </summary>
public static class ProceduralTreeMeshCore
{
    public const int MaxTrianglesPerTree = 500;

    public static Mesh Build(TreeSpeciesId species, TreeBuildParams p)
    {
        var profile = TreeSpeciesCatalog.Get(species);
        float h = p.absoluteHeightM > 1e-3f
            ? p.absoluteHeightM
            : profile.BaseHeightM * Mathf.Max(0.05f, p.heightScale);
        h = Mathf.Clamp(h, profile.MinHeightM * 0.35f, profile.MaxHeightM * 1.15f);

        float trunkScale = Mathf.Max(0.2f, p.trunkRadiusScale);
        float canopyScale = Mathf.Max(0.2f, p.canopyScale);
        float foliage = ResolveFoliage(profile, p);
        Color leaf = ResolveLeafColor(profile, p);
        Color trunk = profile.TrunkColor;

        var rng = new System.Random(p.seed == 0 ? (int)species * 97 + 13 : p.seed);
        var v = new List<Vector3>(320);
        var c = new List<Color>(320);
        var t = new List<int>(640);

        float trunkR0 = profile.TrunkRadiusNorm * trunkScale * (IsNeedle(profile.CanopyTopology) ? 1.35f : 1.55f);
        float trunkR1 = trunkR0 * (IsNeedle(profile.CanopyTopology) ? 0.38f : 0.42f);
        float trunkH = TrunkHeightFrac(profile.CanopyTopology);

        AddTaperTrunk(v, c, t, Vector3.zero, Vector3.up, trunkH, trunkR0, trunkR1, trunk, 6);

        if (foliage > 0.08f)
        {
            if (IsNeedle(profile.CanopyTopology))
                AddJaggedPineCanopy(v, c, t, profile.CanopyTopology, trunkH, canopyScale, leaf, foliage, rng);
            else
            {
                AddScaffoldBranches(v, c, t, trunkH, trunkR1, trunk, canopyScale, rng);
                AddCloudCanopy(v, c, t, profile.CanopyTopology, trunkH, canopyScale, leaf, foliage, rng);
            }
        }
        else
            AddBareCrown(v, c, t, trunkH, trunkR1, trunk, rng);

        for (int i = 0; i < v.Count; i++) v[i] *= h;

        EnforceTriangleBudget(v, c, t, MaxTrianglesPerTree);

        var mesh = new Mesh { name = "ProcTree_" + species };
        mesh.SetVertices(v);
        mesh.SetColors(c);
        mesh.SetTriangles(t, 0);
        mesh.RecalculateNormals();
        mesh.RecalculateBounds();
        return mesh;
    }

    public static int CountTriangles(Mesh mesh) =>
        mesh != null && mesh.triangles != null ? mesh.triangles.Length / 3 : 0;

    static bool IsNeedle(string topo) => topo == "pineLayers" || topo == "spruce";

    static float TrunkHeightFrac(string topo)
    {
        switch (topo)
        {
            case "poplar": return 0.68f;
            case "birch": return 0.60f;
            case "pineLayers":
            case "spruce": return 0.22f;
            case "willow": return 0.50f;
            case "flatTop": return 0.62f;
            default: return 0.46f;
        }
    }

    /// <summary>
    /// Foundation 针叶：4～5 层锯齿底边锥台，半径上收，顶点色顶亮底暗。
    /// </summary>
    static void AddJaggedPineCanopy(List<Vector3> v, List<Color> c, List<int> tris,
        string topo, float trunkH, float canopy, Color leaf, float foliage, System.Random rng)
    {
        int tiers = topo == "spruce" ? 5 : 4;
        float yBase = trunkH * 0.35f;
        float yTop = 0.98f;
        float rMax = 0.22f * canopy * Mathf.Lerp(0.75f, 1f, foliage);

        for (int i = 0; i < tiers; i++)
        {
            float t0 = i / (float)tiers;
            float t1 = (i + 1) / (float)tiers;
            float y0 = Mathf.Lerp(yBase, yTop, t0);
            float y1 = Mathf.Lerp(yBase, yTop, t1);
            // 下层更宽；最上层收成尖
            float r0 = rMax * Mathf.Lerp(1.05f, 0.28f, t0);
            float r1 = rMax * Mathf.Lerp(0.85f, 0.02f, t1);
            if (i == tiers - 1) r1 = 0.008f * canopy;

            float yaw = (float)rng.NextDouble() * 0.35f;
            float jag = 0.28f + (float)rng.NextDouble() * 0.08f;
            int seg = 14;
            Color tierLeaf = Shade(leaf, 0.92f + (float)rng.NextDouble() * 0.12f);
            AddJaggedConeTier(v, c, tris, y0, y1, r0, r1, tierLeaf, seg, jag, yaw);
        }
    }

    /// <summary>
    /// 单层锯齿锥：底环偶数段半径内外交替 + 齿尖略下垂；上环较亮，下环较暗。
    /// </summary>
    static void AddJaggedConeTier(List<Vector3> v, List<Color> c, List<int> tris,
        float y0, float y1, float r0, float r1, Color leaf, int seg, float jag, float yaw)
    {
        if (seg < 6) seg = 6;
        if ((seg & 1) != 0) seg++; // 偶数才能闭合锯齿

        Color colTop = Shade(leaf, 1.18f);
        Color colBotOut = Shade(leaf, 0.52f);
        Color colBotIn = Shade(leaf, 0.62f);

        int iTop = v.Count;
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * Mathf.PI * 2f;
            v.Add(new Vector3(Mathf.Cos(a) * r1, y1, Mathf.Sin(a) * r1));
            c.Add(colTop);
        }

        int iBot = v.Count;
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * Mathf.PI * 2f;
            bool tooth = (i & 1) == 0;
            float r = tooth ? r0 : r0 * (1f - jag);
            float y = tooth ? y0 - (y1 - y0) * 0.12f : y0;
            v.Add(new Vector3(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r));
            c.Add(tooth ? colBotOut : colBotIn);
        }

        // 侧面
        for (int i = 0; i < seg; i++)
        {
            int n = (i + 1) % seg;
            tris.Add(iTop + i); tris.Add(iBot + i); tris.Add(iTop + n);
            tris.Add(iTop + n); tris.Add(iBot + i); tris.Add(iBot + n);
        }

        // 尖顶封口（最上层 r1 很小时几乎成尖）
        if (r1 < 0.03f)
        {
            int tip = v.Count;
            v.Add(new Vector3(0f, y1 + (y1 - y0) * 0.15f, 0f));
            c.Add(Shade(leaf, 1.25f));
            for (int i = 0; i < seg; i++)
            {
                int n = (i + 1) % seg;
                tris.Add(tip); tris.Add(iTop + i); tris.Add(iTop + n);
            }
        }
    }

    /// <summary>阔叶：从主干伸入冠内的短枝，遮住「球插在杆上」的接缝。</summary>
    static void AddScaffoldBranches(List<Vector3> v, List<Color> c, List<int> tris,
        float trunkH, float trunkR, Color wood, float canopy, System.Random rng)
    {
        int n = 3;
        for (int i = 0; i < n; i++)
        {
            float az = i / (float)n * Mathf.PI * 2f + (float)rng.NextDouble() * 0.4f;
            float elev = 0.35f + (float)rng.NextDouble() * 0.25f;
            Vector3 dir = new Vector3(Mathf.Cos(az) * Mathf.Cos(elev), Mathf.Sin(elev), Mathf.Sin(az) * Mathf.Cos(elev)).normalized;
            float len = 0.10f * canopy + 0.06f;
            AddTaperTrunk(v, c, tris, Vector3.up * (trunkH * 0.92f), dir, len, trunkR * 0.45f, trunkR * 0.12f, wood, 4);
        }
    }

    static void AddCloudCanopy(List<Vector3> v, List<Color> c, List<int> tris,
        string topo, float trunkH, float canopy, Color leaf, float foliage, System.Random rng)
    {
        int blobs = BlobCount(topo);
        for (int i = 0; i < blobs; i++)
        {
            Vector3 center;
            float radius;
            PlaceBlob(topo, trunkH, canopy, foliage, i, blobs, rng, out center, out radius);
            Color col = Shade(leaf, 0.90f + (float)rng.NextDouble() * 0.16f);
            AddCloudBlob(v, c, tris, center, radius, col, rng);
        }
    }

    static int BlobCount(string topo)
    {
        switch (topo)
        {
            case "flatTop": return 6;
            case "willow": return 5;
            case "poplar": return 4;
            case "twisted": return 4;
            default: return 5;
        }
    }

    static void PlaceBlob(string topo, float trunkH, float canopy, float foliage, int i, int n,
        System.Random rng, out Vector3 center, out float radius)
    {
        float t = (i + 0.5f) / n;
        float jitter = (float)(rng.NextDouble() * 0.08 - 0.04);
        float rBase = 0.15f * canopy * Mathf.Lerp(0.7f, 1f, foliage);
        float az;

        switch (topo)
        {
            case "flatTop":
                az = i / (float)n * Mathf.PI * 2f;
                if (i == 0)
                {
                    center = new Vector3(0f, trunkH + 0.10f, 0f);
                    radius = rBase * 0.9f;
                }
                else
                {
                    float rad = 0.18f * canopy;
                    center = new Vector3(Mathf.Cos(az) * rad, trunkH + 0.06f + jitter * 0.25f, Mathf.Sin(az) * rad);
                    radius = rBase * 0.72f;
                }
                break;
            case "willow":
                az = i / (float)n * Mathf.PI * 2f;
                center = new Vector3(Mathf.Cos(az) * 0.13f * canopy, trunkH + 0.04f - t * 0.14f, Mathf.Sin(az) * 0.13f * canopy);
                radius = rBase * 0.95f;
                break;
            case "poplar":
                center = new Vector3(jitter * 0.25f, trunkH + t * 0.30f, jitter * 0.25f);
                radius = rBase * 0.68f;
                break;
            case "twisted":
                center = new Vector3(0.09f * (i % 2 == 0 ? 1 : -1) * canopy, trunkH + t * 0.30f, jitter);
                radius = rBase * (0.82f + (float)rng.NextDouble() * 0.18f);
                break;
            case "birch":
                if (i == 0)
                {
                    center = new Vector3(0f, trunkH + 0.16f * canopy, 0f);
                    radius = rBase * 1.05f;
                }
                else
                {
                    az = (i - 1) / (float)(n - 1) * Mathf.PI * 2f + jitter;
                    center = new Vector3(Mathf.Cos(az) * 0.10f * canopy, trunkH + 0.10f + (float)rng.NextDouble() * 0.10f, Mathf.Sin(az) * 0.10f * canopy);
                    radius = rBase * 0.72f;
                }
                break;
            default:
                if (i == 0)
                {
                    center = new Vector3(0f, trunkH + 0.20f * canopy, 0f);
                    radius = rBase * 1.20f;
                }
                else
                {
                    az = (i - 1) / (float)(n - 1) * Mathf.PI * 2f + jitter;
                    float orbit = 0.13f * canopy;
                    center = new Vector3(Mathf.Cos(az) * orbit, trunkH + 0.10f + (float)rng.NextDouble() * 0.14f, Mathf.Sin(az) * orbit);
                    radius = rBase * 0.82f;
                }
                break;
        }
    }

    static void AddBareCrown(List<Vector3> v, List<Color> c, List<int> tris, float trunkH, float r, Color wood, System.Random rng)
    {
        for (int i = 0; i < 4; i++)
        {
            float az = i / 4f * Mathf.PI * 2f;
            Vector3 dir = new Vector3(Mathf.Cos(az) * 0.7f, 0.55f, Mathf.Sin(az) * 0.7f).normalized;
            AddTaperTrunk(v, c, tris, Vector3.up * trunkH, dir, 0.18f, r * 0.55f, r * 0.15f, wood, 4);
        }
    }

    /// <summary>八面体一次细分 → 32 三角云团；顶点色按法线 Y 做 Foundation 式顶亮底暗。</summary>
    static void AddCloudBlob(List<Vector3> v, List<Color> c, List<int> tris, Vector3 center, float radius, Color col, System.Random rng)
    {
        Vector3[] basePts =
        {
            new Vector3(0, 1, 0), new Vector3(0, -1, 0),
            new Vector3(1, 0, 0), new Vector3(-1, 0, 0),
            new Vector3(0, 0, 1), new Vector3(0, 0, -1),
        };
        int[] baseTris =
        {
            0,2,4, 0,4,3, 0,3,5, 0,5,2,
            1,4,2, 1,3,4, 1,5,3, 1,2,5,
        };

        var midCache = new Dictionary<long, int>();
        var pts = new List<Vector3>(basePts);
        var faces = new List<int>();
        for (int i = 0; i < baseTris.Length; i += 3)
        {
            int a = baseTris[i], b = baseTris[i + 1], c0 = baseTris[i + 2];
            int ab = Mid(pts, midCache, a, b);
            int bc = Mid(pts, midCache, b, c0);
            int ca = Mid(pts, midCache, c0, a);
            faces.Add(a); faces.Add(ab); faces.Add(ca);
            faces.Add(b); faces.Add(bc); faces.Add(ab);
            faces.Add(c0); faces.Add(ca); faces.Add(bc);
            faces.Add(ab); faces.Add(bc); faces.Add(ca);
        }

        float squashY = 0.78f + (float)rng.NextDouble() * 0.12f;
        float stretchX = 0.95f + (float)rng.NextDouble() * 0.12f;
        int baseIdx = v.Count;
        for (int i = 0; i < pts.Count; i++)
        {
            Vector3 n = pts[i].normalized;
            // 轻微径向噪声 → mottled 剪影
            float noise = 1f + 0.08f * ((float)rng.NextDouble() - 0.5f);
            v.Add(center + Vector3.Scale(n, new Vector3(radius * stretchX * noise, radius * squashY, radius * noise)));
            // Foundation：顶黄绿、底深绿
            float shade = 0.55f + 0.55f * Mathf.Clamp01(n.y * 0.5f + 0.5f);
            c.Add(Shade(col, shade));
        }
        for (int i = 0; i < faces.Count; i++)
            tris.Add(baseIdx + faces[i]);
    }

    static int Mid(List<Vector3> pts, Dictionary<long, int> cache, int a, int b)
    {
        long key = a < b ? ((long)a << 16) | (uint)b : ((long)b << 16) | (uint)a;
        if (cache.TryGetValue(key, out int idx)) return idx;
        Vector3 m = (pts[a] + pts[b]).normalized;
        idx = pts.Count;
        pts.Add(m);
        cache[key] = idx;
        return idx;
    }

    static void EnforceTriangleBudget(List<Vector3> v, List<Color> c, List<int> t, int maxTris)
    {
        int tris = t.Count / 3;
        if (tris <= maxTris) return;
        t.RemoveRange(maxTris * 3, t.Count - maxTris * 3);
    }

    static void AddTaperTrunk(List<Vector3> v, List<Color> c, List<int> tris, Vector3 origin, Vector3 dir, float length, float r0, float r1, Color col, int sides)
    {
        dir = dir.normalized;
        Vector3 tip = origin + dir * length;
        Vector3 u = Vector3.Cross(dir, Vector3.up);
        if (u.sqrMagnitude < 1e-6f) u = Vector3.Cross(dir, Vector3.right);
        u.Normalize();
        Vector3 w = Vector3.Cross(dir, u);
        int b0 = v.Count;
        for (int i = 0; i < sides; i++)
        {
            float a = i / (float)sides * Mathf.PI * 2f;
            v.Add(origin + (Mathf.Cos(a) * u + Mathf.Sin(a) * w) * r0);
            c.Add(col);
        }
        int b1 = v.Count;
        for (int i = 0; i < sides; i++)
        {
            float a = i / (float)sides * Mathf.PI * 2f;
            v.Add(tip + (Mathf.Cos(a) * u + Mathf.Sin(a) * w) * r1);
            c.Add(Shade(col, 1.05f));
        }
        for (int i = 0; i < sides; i++)
        {
            int n = (i + 1) % sides;
            tris.Add(b0 + i); tris.Add(b1 + i); tris.Add(b0 + n);
            tris.Add(b0 + n); tris.Add(b1 + i); tris.Add(b1 + n);
        }
    }

    static float ResolveFoliage(TreeSpeciesProfile profile, TreeBuildParams p)
    {
        float f = Mathf.Clamp01(p.foliageAmount);
        if (p.season == TreeSeason.Autumn && !profile.Evergreen) f = Mathf.Min(f, 0.7f);
        if (p.season == TreeSeason.Winter && !profile.Evergreen) f = Mathf.Min(f, 0.05f);
        if (profile.Evergreen && p.season == TreeSeason.Winter) f = Mathf.Max(f, 0.85f);
        return f;
    }

    static Color ResolveLeafColor(TreeSpeciesProfile profile, TreeBuildParams p)
    {
        if (p.leafColor.a > 0.01f) return p.leafColor;
        if (p.season == TreeSeason.Autumn && !profile.Evergreen) return profile.AutumnLeaf;
        return profile.SpringSummerLeaf;
    }

    static Color Shade(Color col, float k) => new Color(
        Mathf.Clamp01(col.r * k), Mathf.Clamp01(col.g * k), Mathf.Clamp01(col.b * k), col.a);
}
