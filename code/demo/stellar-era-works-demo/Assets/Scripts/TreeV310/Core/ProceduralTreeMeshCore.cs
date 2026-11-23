using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// v2：对照 Foundation 抽树后的加密度版。
/// 针叶=更多重叠裙层 + 更深密锯齿 + 顶点 mottling；阔叶=更多更大云团。
/// 仍 ≤500 三角，实心 Mesh，无叶片卡。
/// </summary>
public static class ProceduralTreeMeshCore
{
    public const int MaxTrianglesPerTree = 500;

    public static Mesh Build(TreeSpeciesId species, TreeBuildParams p)
    {
        var profile = TreeSpeciesCatalog.Get(species);
        float h;
        if (p.unitNormalized)
            h = 1f;
        else
        {
            h = p.absoluteHeightM > 1e-3f
                ? p.absoluteHeightM
                : profile.BaseHeightM * Mathf.Max(0.05f, p.heightScale);
            h = Mathf.Clamp(h, profile.MinHeightM * 0.35f, profile.MaxHeightM * 1.15f);
        }

        float trunkScale = Mathf.Max(0.2f, p.trunkRadiusScale);
        // 毛白杨按标注改回 v1 叶冠，不加 v2 冠放大
        bool useV1Poplar = species == TreeSpeciesId.Poplar;
        float canopyScale = Mathf.Max(0.2f, p.canopyScale) * (useV1Poplar ? 1f : 1.15f);
        float foliage = ResolveFoliage(profile, p);
        Color leaf = ResolveLeafColor(profile, p);
        Color trunk = profile.TrunkColor;

        var rng = new System.Random(p.seed == 0 ? (int)species * 131 + 29 : p.seed);
        var v = new List<Vector3>(480);
        var c = new List<Color>(480);
        var t = new List<int>(960);

        bool needle = IsNeedle(profile.CanopyTopology);
        float trunkR0 = profile.TrunkRadiusNorm * trunkScale * (needle ? 1.2f : 1.45f);
        float trunkR1 = trunkR0 * (needle ? 0.32f : 0.40f);
        float trunkH = TrunkHeightFrac(profile.CanopyTopology);

        AddTaperTrunk(v, c, t, Vector3.zero, Vector3.up, trunkH, trunkR0, trunkR1, trunk, 6);

        if (foliage > 0.08f)
        {
            if (needle)
                AddDenseJaggedPine(v, c, t, profile.CanopyTopology, trunkH, canopyScale, leaf, foliage, rng);
            else if (useV1Poplar)
            {
                // 标注：这棵树叶有问题 → 用 v1
                AddScaffoldBranches(v, c, t, trunkH, trunkR1, trunk, canopyScale, rng);
                AddV1PoplarCanopy(v, c, t, trunkH, canopyScale, leaf, foliage, rng);
            }
            else
            {
                AddScaffoldBranches(v, c, t, trunkH, trunkR1, trunk, canopyScale, rng);
                AddDenseCloudCanopy(v, c, t, profile.CanopyTopology, trunkH, canopyScale, leaf, foliage, rng);
            }
        }
        else
            AddBareCrown(v, c, t, trunkH, trunkR1, trunk, rng);

        for (int i = 0; i < v.Count; i++) v[i] *= h;
        EnforceTriangleBudget(t, MaxTrianglesPerTree);

        var mesh = new Mesh { name = "ProcTreeV2_" + species };
        mesh.SetVertices(v);
        mesh.SetColors(c);
        mesh.SetTriangles(t, 0);
        mesh.RecalculateNormals();
        SoftenNormalsRadial(mesh);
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
            case "poplar": return 0.42f; // 冠下移，少光杆
            case "birch": return 0.55f;
            case "pineLayers":
            case "spruce": return 0.30f; // 露出一点树干
            case "willow": return 0.48f;
            case "flatTop": return 0.58f;
            default: return 0.40f;
        }
    }

    /// <summary>
    /// Foundation 松：6～7 层大重叠裙 + 深锯齿；最上层尖顶。
    /// </summary>
    static void AddDenseJaggedPine(List<Vector3> v, List<Color> c, List<int> tris,
        string topo, float trunkH, float canopy, Color leaf, float foliage, System.Random rng)
    {
        int tiers = topo == "spruce" ? 7 : 6;
        // 裙从干顶附近起，底下留出可见树干
        float yBase = trunkH * 0.88f;
        float yTop = 0.99f;
        float rMax = 0.26f * canopy * Mathf.Lerp(0.8f, 1.05f, foliage);

        for (int i = 0; i < tiers; i++)
        {
            // 强重叠：上层罩住下层，正面看不到通心空隙
            float tCenter = (i + 0.5f) / tiers;
            float half = 0.58f / tiers;
            float y0 = Mathf.Lerp(yBase, yTop, Mathf.Clamp01(tCenter - half));
            float y1 = Mathf.Lerp(yBase, yTop, Mathf.Clamp01(tCenter + half * 1.4f));
            float r0 = rMax * Mathf.Lerp(1.05f, 0.18f, tCenter);
            float r1 = i == tiers - 1 ? 0.006f * canopy : r0 * 0.32f;

            float yaw = (float)rng.NextDouble() * Mathf.PI * 2f;
            float jag = 0.12f + (float)rng.NextDouble() * 0.05f;
            Color tierLeaf = Mottled(leaf, rng, 0.16f);
            AddJaggedConeTier(v, c, tris, y0, y1, r0, r1, tierLeaf, 16, jag, yaw, rng);
        }
    }

    /// <summary>
    /// 实心锯齿锥层（尖顶 → 底环扇面），360° 填满，不会从正面「看进空心壳」。
    /// r1 仅作顶附近收窄参考；几何上用尖顶扇面保证闭合体积感。
    /// </summary>
    static void AddJaggedConeTier(List<Vector3> v, List<Color> c, List<int> tris,
        float y0, float y1, float r0, float r1, Color leaf, int seg, float jag, float yaw, System.Random rng)
    {
        if (seg < 8) seg = 8;
        if ((seg & 1) != 0) seg++;

        Color colTip = Shade(leaf, 1.24f);
        Color colBotOut = Shade(leaf, 0.50f);
        Color colBotIn = Shade(leaf, 0.62f);

        int iTip = v.Count;
        float tipY = y1 + (y1 - y0) * 0.05f;
        v.Add(new Vector3(0f, tipY, 0f));
        c.Add(colTip);
        _ = r1; // 保留参数，供上层控制收尖程度（几何用尖顶扇面）

        int iBot = v.Count;
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * Mathf.PI * 2f;
            bool tooth = (i & 1) == 0;
            float r = tooth ? r0 : r0 * (1f - jag);
            float y = tooth ? y0 - (y1 - y0) * 0.06f : y0;
            v.Add(new Vector3(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r));
            c.Add(tooth ? colBotOut : colBotIn);
        }

        // 实心扇面：外向 CCW（从外看法线朝外）
        for (int i = 0; i < seg; i++)
        {
            int n = (i + 1) % seg;
            tris.Add(iTip); tris.Add(iBot + n); tris.Add(iBot + i);
        }

        // 底面封口（朝下），彻底封死空心
        int iCap = v.Count;
        v.Add(new Vector3(0f, y0 - (y1 - y0) * 0.01f, 0f));
        c.Add(Shade(leaf, 0.40f));
        for (int i = 0; i < seg; i++)
        {
            int n = (i + 1) % seg;
            tris.Add(iCap); tris.Add(iBot + i); tris.Add(iBot + n);
        }
        // 不再加顶环侧壁：那会变回空心锥台，正面又像「没闭合」
    }

    /// <summary>单圈锯齿环：向下朝外的扇面，补密齿剪影（仍全周）。</summary>
    static void AddFrillRing(List<Vector3> v, List<Color> c, List<int> tris,
        float y, float r, Color leaf, int seg, float jag, float yaw)
    {
        if ((seg & 1) != 0) seg++;
        int baseIdx = v.Count;
        v.Add(new Vector3(0f, y + 0.01f, 0f));
        c.Add(Shade(leaf, 0.55f));
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * Mathf.PI * 2f;
            bool tooth = (i & 1) == 0;
            float rr = tooth ? r : r * (1f - jag);
            float yy = tooth ? y - 0.015f : y;
            v.Add(new Vector3(Mathf.Cos(a) * rr, yy, Mathf.Sin(a) * rr));
            c.Add(Shade(leaf, tooth ? 0.70f : 0.58f));
        }
        for (int i = 0; i < seg; i++)
        {
            int n = (i + 1) % seg;
            // 朝下外：中心 → 下一齿 → 本齿
            tris.Add(baseIdx); tris.Add(baseIdx + 1 + n); tris.Add(baseIdx + 1 + i);
        }
    }

    static void AddScaffoldBranches(List<Vector3> v, List<Color> c, List<int> tris,
        float trunkH, float trunkR, Color wood, float canopy, System.Random rng)
    {
        int n = 4;
        for (int i = 0; i < n; i++)
        {
            float az = i / (float)n * Mathf.PI * 2f + (float)rng.NextDouble() * 0.35f;
            // 上扬角度大一点、长度短一点：枝干要钻进树冠里，不能像「蜘蛛腿」伸到冠外
            float elev = 0.48f + (float)rng.NextDouble() * 0.26f;
            Vector3 dir = new Vector3(Mathf.Cos(az) * Mathf.Cos(elev), Mathf.Sin(elev), Mathf.Sin(az) * Mathf.Cos(elev)).normalized;
            float len = 0.10f * canopy + 0.04f;
            // 枝干比树干暗一档：白桦的白树干配白枝会变成刺眼的白细线
            Color branchWood = Shade(wood, 0.55f);
            AddTaperTrunk(v, c, tris, Vector3.up * (trunkH * 0.80f), dir, len, trunkR * 0.55f, trunkR * 0.16f, branchWood, 4);
        }
    }

    static void AddDenseCloudCanopy(List<Vector3> v, List<Color> c, List<int> tris,
        string topo, float trunkH, float canopy, Color leaf, float foliage, System.Random rng)
    {
        int blobs = BlobCount(topo);
        for (int i = 0; i < blobs; i++)
        {
            Vector3 center;
            float radius;
            PlaceBlob(topo, trunkH, canopy, foliage, i, blobs, rng, out center, out radius);
            AddCloudBlob(v, c, tris, center, radius, Mottled(leaf, rng, 0.18f), rng);
        }
    }

    /// <summary>
    /// 毛白杨柱冠：对齐图二——叶团更多、从干中上部开始叠高（不要只剩顶上一小撮）。
    /// </summary>
    static void AddV1PoplarCanopy(List<Vector3> v, List<Color> c, List<int> tris,
        float trunkH, float canopy, Color leaf, float foliage, System.Random rng)
    {
        const int blobs = 7;
        float rBase = 0.13f * canopy * Mathf.Lerp(0.75f, 1.05f, foliage);
        // 从干顶略下一点起，一直叠到近顶，柱状填满
        float y0 = trunkH * 0.15f;
        float y1 = 0.92f - trunkH;
        for (int i = 0; i < blobs; i++)
        {
            float t = i / (float)(blobs - 1);
            float jitter = (float)(rng.NextDouble() * 0.06 - 0.03);
            float y = trunkH + Mathf.Lerp(y0, y1, t);
            // 中段略粗，顶底略收 → 图二那种药丸柱冠
            float fat = 1f - 0.22f * Mathf.Abs(t - 0.45f) * 2f;
            var center = new Vector3(jitter * 0.2f, y, jitter * 0.2f);
            float radius = rBase * Mathf.Lerp(0.85f, 1.05f, fat);
            Color col = Shade(leaf, 0.88f + (float)rng.NextDouble() * 0.18f);
            AddCloudBlob(v, c, tris, center, radius, col, rng);
        }
    }

    static int BlobCount(string topo)
    {
        switch (topo)
        {
            case "flatTop": return 8;
            case "willow": return 7;
            case "poplar": return 6;
            case "twisted": return 6;
            case "birch": return 7;
            default: return 8; // oak/maple/ginkgo：更满
        }
    }

    static void PlaceBlob(string topo, float trunkH, float canopy, float foliage, int i, int n,
        System.Random rng, out Vector3 center, out float radius)
    {
        float t = (i + 0.5f) / n;
        float jitter = (float)(rng.NextDouble() * 0.10 - 0.05);
        float rBase = 0.17f * canopy * Mathf.Lerp(0.75f, 1.08f, foliage);
        float az;

        switch (topo)
        {
            case "flatTop":
                if (i == 0)
                {
                    center = new Vector3(0f, trunkH + 0.08f, 0f);
                    radius = rBase * 0.95f;
                }
                else
                {
                    az = i / (float)n * Mathf.PI * 2f;
                    float rad = 0.20f * canopy;
                    center = new Vector3(Mathf.Cos(az) * rad, trunkH + 0.04f + jitter * 0.2f, Mathf.Sin(az) * rad);
                    radius = rBase * 0.70f;
                }
                break;
            case "willow":
                az = i / (float)n * Mathf.PI * 2f;
                center = new Vector3(Mathf.Cos(az) * 0.15f * canopy, trunkH + 0.06f - t * 0.16f, Mathf.Sin(az) * 0.15f * canopy);
                radius = rBase * 0.92f;
                break;
            case "poplar":
                center = new Vector3(jitter * 0.22f, trunkH + t * 0.34f, jitter * 0.22f);
                radius = rBase * 0.72f;
                break;
            case "twisted":
                center = new Vector3(0.10f * (i % 2 == 0 ? 1 : -1) * canopy, trunkH + t * 0.32f, jitter);
                radius = rBase * (0.80f + (float)rng.NextDouble() * 0.2f);
                break;
            default:
                if (i == 0)
                {
                    center = new Vector3(0f, trunkH + 0.22f * canopy, 0f);
                    radius = rBase * 1.28f;
                }
                else if (i < 4)
                {
                    az = (i - 1) / 3f * Mathf.PI * 2f + jitter;
                    float orbit = 0.14f * canopy;
                    center = new Vector3(Mathf.Cos(az) * orbit, trunkH + 0.14f + (float)rng.NextDouble() * 0.10f, Mathf.Sin(az) * orbit);
                    radius = rBase * 0.88f;
                }
                else
                {
                    // 外圈小团：补「叶量」
                    az = (i - 4) / (float)(n - 4) * Mathf.PI * 2f + 0.4f;
                    float orbit = 0.20f * canopy;
                    center = new Vector3(Mathf.Cos(az) * orbit, trunkH + 0.06f + (float)rng.NextDouble() * 0.12f, Mathf.Sin(az) * orbit);
                    radius = rBase * 0.62f;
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

        float squashY = 0.72f + (float)rng.NextDouble() * 0.14f;
        float stretchX = 0.92f + (float)rng.NextDouble() * 0.16f;
        int baseIdx = v.Count;
        for (int i = 0; i < pts.Count; i++)
        {
            Vector3 n = pts[i].normalized;
            float noise = 1f + 0.12f * ((float)rng.NextDouble() - 0.5f);
            v.Add(center + Vector3.Scale(n, new Vector3(radius * stretchX * noise, radius * squashY, radius * noise)));
            float shade = 0.50f + 0.60f * Mathf.Clamp01(n.y * 0.5f + 0.5f);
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

    static void EnforceTriangleBudget(List<int> t, int maxTris)
    {
        int tris = t.Count / 3;
        if (tris <= maxTris) return;
        t.RemoveRange(maxTris * 3, t.Count - maxTris * 3);
    }

    /// <summary>
    /// 软法线：沿树轴水平外扩，勿拉向 AABB 中心（否则裙面像「壳内朝外」、正面像没闭合）。
    /// </summary>
    static void SoftenNormalsRadial(Mesh mesh)
    {
        var norms = mesh.normals;
        var verts = mesh.vertices;
        for (int i = 0; i < norms.Length; i++)
        {
            Vector3 p = verts[i];
            Vector3 radial = new Vector3(p.x, 0f, p.z);
            if (radial.sqrMagnitude < 1e-10f)
                radial = Vector3.up;
            else
                radial.Normalize();
            Vector3 soft = Vector3.Normalize(radial + Vector3.up * 0.25f);
            // 若几何法线已朝外则轻混；若朝内则翻到外向再混
            Vector3 n = norms[i];
            if (Vector3.Dot(n, soft) < 0f) n = -n;
            norms[i] = Vector3.Normalize(Vector3.Lerp(n, soft, 0.40f));
        }
        mesh.normals = norms;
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
            // 外向：底→顶→下一底 / 顶→下一顶→下一底
            tris.Add(b0 + i); tris.Add(b0 + n); tris.Add(b1 + i);
            tris.Add(b0 + n); tris.Add(b1 + n); tris.Add(b1 + i);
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

    static Color Mottled(Color col, System.Random rng, float amp)
    {
        float d = 1f + amp * ((float)rng.NextDouble() * 2f - 1f);
        return Shade(col, d);
    }

    static Color Shade(Color col, float k) => new Color(
        Mathf.Clamp01(col.r * k), Mathf.Clamp01(col.g * k), Mathf.Clamp01(col.b * k), col.a);
}
