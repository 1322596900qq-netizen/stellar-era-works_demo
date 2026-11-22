using System.Numerics;

namespace TreeMeshCapture;

/// <summary>与 Unity ProceduralTreeMeshCore 对齐的 Foundation 风格网格（离线工具用；验收以 Unity 真机为准）。</summary>
static class ProceduralTreeMeshBuilder
{
    public const int MaxTrianglesPerTree = 500;

    public static MeshData Build(TreeSpeciesId species, TreeBuildParams p)
    {
        var profile = TreeSpeciesCatalog.Get(species);
        float h = p.AbsoluteHeightM > 1e-3f ? p.AbsoluteHeightM : profile.BaseHeightM * MathF.Max(0.05f, p.HeightScale);
        h = Math.Clamp(h, profile.MinHeightM * 0.35f, profile.MaxHeightM * 1.15f);
        float trunkScale = MathF.Max(0.2f, p.TrunkRadiusScale);
        float canopy = MathF.Max(0.2f, p.CanopyScale);
        float foliage = ResolveFoliage(profile, p);
        var leaf = ResolveLeaf(profile, p);
        var wood = profile.Trunk;
        var rng = new Random(p.Seed == 0 ? (int)species * 97 + 13 : p.Seed);
        var m = new MeshData();

        bool needle = IsNeedle(profile.Topology);
        float trunkR0 = profile.TrunkRadiusNorm * trunkScale * (needle ? 1.35f : 1.55f);
        float trunkR1 = trunkR0 * (needle ? 0.38f : 0.42f);
        float trunkH = TrunkHeightFrac(profile.Topology);
        AddTaper(m, Vector3.Zero, Vector3.UnitY, trunkH, trunkR0, trunkR1, wood, 6);

        if (foliage > 0.08f)
        {
            if (needle)
                AddJaggedPine(m, profile.Topology, trunkH, canopy, leaf, foliage, rng);
            else
            {
                AddBranches(m, trunkH, trunkR1, wood, canopy, rng);
                AddCloudCanopy(m, profile.Topology, trunkH, canopy, leaf, foliage, rng);
            }
        }
        else
            AddBare(m, trunkH, trunkR1, wood);

        for (int i = 0; i < m.V.Count; i++) m.V[i] *= h;
        EnforceBudget(m, MaxTrianglesPerTree);
        return m;
    }

    public static int TriangleCount(MeshData m) => m.T.Count / 3;

    static bool IsNeedle(string topo) => topo is "pineLayers" or "spruce";

    static float ResolveFoliage(TreeSpeciesProfile profile, TreeBuildParams p)
    {
        float f = Math.Clamp(p.FoliageAmount, 0f, 1f);
        if (p.Season == TreeSeason.Autumn && !profile.Evergreen) f = MathF.Min(f, 0.7f);
        if (p.Season == TreeSeason.Winter && !profile.Evergreen) f = MathF.Min(f, 0.05f);
        if (profile.Evergreen && p.Season == TreeSeason.Winter) f = MathF.Max(f, 0.85f);
        return f;
    }

    static Vector3 ResolveLeaf(TreeSpeciesProfile profile, TreeBuildParams p)
    {
        if (p.OverrideLeaf) return p.LeafColor;
        if (p.Season == TreeSeason.Autumn && !profile.Evergreen) return profile.AutumnLeaf;
        return profile.SpringLeaf;
    }

    static float TrunkHeightFrac(string topo) => topo switch
    {
        "poplar" => 0.68f,
        "birch" => 0.60f,
        "pineLayers" or "spruce" => 0.22f,
        "willow" => 0.50f,
        "flatTop" => 0.62f,
        _ => 0.46f
    };

    static void AddJaggedPine(MeshData m, string topo, float trunkH, float canopy, Vector3 leaf, float foliage, Random rng)
    {
        int tiers = topo == "spruce" ? 5 : 4;
        float yBase = trunkH * 0.35f;
        float yTop = 0.98f;
        float rMax = 0.22f * canopy * Lerp(0.75f, 1f, foliage);
        for (int i = 0; i < tiers; i++)
        {
            float t0 = i / (float)tiers;
            float t1 = (i + 1) / (float)tiers;
            float y0 = Lerp(yBase, yTop, t0);
            float y1 = Lerp(yBase, yTop, t1);
            float r0 = rMax * Lerp(1.05f, 0.28f, t0);
            float r1 = rMax * Lerp(0.85f, 0.02f, t1);
            if (i == tiers - 1) r1 = 0.008f * canopy;
            float yaw = (float)rng.NextDouble() * 0.35f;
            float jag = 0.20f + (float)rng.NextDouble() * 0.06f;
            var tierLeaf = leaf * (0.92f + (float)rng.NextDouble() * 0.12f);
            AddJaggedTier(m, y0, y1, r0, r1, tierLeaf, 12, jag, yaw);
        }
    }

    static void AddJaggedTier(MeshData m, float y0, float y1, float r0, float r1, Vector3 leaf, int seg, float jag, float yaw)
    {
        if (seg < 6) seg = 6;
        if ((seg & 1) != 0) seg++;
        var colTop = leaf * 1.18f;
        var colOut = leaf * 0.52f;
        var colIn = leaf * 0.62f;
        int iTop = m.V.Count;
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * MathF.PI * 2f;
            m.V.Add(new Vector3(MathF.Cos(a) * r1, y1, MathF.Sin(a) * r1));
            m.C.Add(colTop);
        }
        int iBot = m.V.Count;
        for (int i = 0; i < seg; i++)
        {
            float a = yaw + i / (float)seg * MathF.PI * 2f;
            bool tooth = (i & 1) == 0;
            float r = tooth ? r0 : r0 * (1f - jag);
            float y = tooth ? y0 - (y1 - y0) * 0.12f : y0;
            m.V.Add(new Vector3(MathF.Cos(a) * r, y, MathF.Sin(a) * r));
            m.C.Add(tooth ? colOut : colIn);
        }
        for (int i = 0; i < seg; i++)
        {
            int n = (i + 1) % seg;
            m.T.Add(iTop + i); m.T.Add(iBot + i); m.T.Add(iTop + n);
            m.T.Add(iTop + n); m.T.Add(iBot + i); m.T.Add(iBot + n);
        }
        if (r1 < 0.03f)
        {
            int tip = m.V.Count;
            m.V.Add(new Vector3(0f, y1 + (y1 - y0) * 0.15f, 0f));
            m.C.Add(leaf * 1.25f);
            for (int i = 0; i < seg; i++)
            {
                int n = (i + 1) % seg;
                m.T.Add(tip); m.T.Add(iTop + i); m.T.Add(iTop + n);
            }
        }
    }

    static void AddBranches(MeshData m, float trunkH, float trunkR, Vector3 wood, float canopy, Random rng)
    {
        for (int i = 0; i < 3; i++)
        {
            float az = i / 3f * MathF.PI * 2f + (float)rng.NextDouble() * 0.4f;
            float elev = 0.35f + (float)rng.NextDouble() * 0.25f;
            var dir = Vector3.Normalize(new Vector3(MathF.Cos(az) * MathF.Cos(elev), MathF.Sin(elev), MathF.Sin(az) * MathF.Cos(elev)));
            AddTaper(m, new Vector3(0, trunkH * 0.92f, 0), dir, 0.10f * canopy + 0.06f, trunkR * 0.45f, trunkR * 0.12f, wood, 4);
        }
    }

    static void AddCloudCanopy(MeshData m, string topo, float trunkH, float canopy, Vector3 leaf, float foliage, Random rng)
    {
        int blobs = topo switch
        {
            "flatTop" => 6,
            "willow" => 5,
            "poplar" => 4,
            "twisted" => 4,
            _ => 5
        };
        for (int i = 0; i < blobs; i++)
        {
            PlaceBlob(topo, trunkH, canopy, foliage, i, blobs, rng, out var center, out float radius);
            var col = leaf * (0.90f + (float)rng.NextDouble() * 0.16f);
            AddCloudBlob(m, center, radius, col, rng);
        }
    }

    static void PlaceBlob(string topo, float trunkH, float canopy, float foliage, int i, int n,
        Random rng, out Vector3 center, out float radius)
    {
        float t = (i + 0.5f) / n;
        float jitter = (float)(rng.NextDouble() * 0.08 - 0.04);
        float rBase = 0.15f * canopy * Lerp(0.7f, 1f, foliage);
        switch (topo)
        {
            case "flatTop":
            {
                float az = i / (float)n * MathF.PI * 2f;
                if (i == 0) { center = new Vector3(0f, trunkH + 0.10f, 0f); radius = rBase * 0.9f; }
                else
                {
                    float rad = 0.18f * canopy;
                    center = new Vector3(MathF.Cos(az) * rad, trunkH + 0.06f + jitter * 0.25f, MathF.Sin(az) * rad);
                    radius = rBase * 0.72f;
                }
                break;
            }
            case "willow":
            {
                float az = i / (float)n * MathF.PI * 2f;
                center = new Vector3(MathF.Cos(az) * 0.13f * canopy, trunkH + 0.04f - t * 0.14f, MathF.Sin(az) * 0.13f * canopy);
                radius = rBase * 0.95f;
                break;
            }
            case "poplar":
                center = new Vector3(jitter * 0.25f, trunkH + t * 0.30f, jitter * 0.25f);
                radius = rBase * 0.68f;
                break;
            case "twisted":
                center = new Vector3(0.09f * (i % 2 == 0 ? 1 : -1) * canopy, trunkH + t * 0.30f, jitter);
                radius = rBase * (0.82f + (float)rng.NextDouble() * 0.18f);
                break;
            default:
                if (i == 0) { center = new Vector3(0f, trunkH + 0.20f * canopy, 0f); radius = rBase * 1.20f; }
                else
                {
                    float az = (i - 1) / (float)(n - 1) * MathF.PI * 2f + jitter;
                    float orbit = 0.13f * canopy;
                    center = new Vector3(MathF.Cos(az) * orbit, trunkH + 0.10f + (float)rng.NextDouble() * 0.14f, MathF.Sin(az) * orbit);
                    radius = rBase * 0.82f;
                }
                break;
        }
    }

    static void AddBare(MeshData m, float trunkH, float r, Vector3 wood)
    {
        for (int i = 0; i < 4; i++)
        {
            float az = i / 4f * MathF.PI * 2f;
            var dir = Vector3.Normalize(new Vector3(MathF.Cos(az) * 0.7f, 0.55f, MathF.Sin(az) * 0.7f));
            AddTaper(m, new Vector3(0, trunkH, 0), dir, 0.18f, r * 0.55f, r * 0.15f, wood, 4);
        }
    }

    static void AddCloudBlob(MeshData m, Vector3 center, float radius, Vector3 col, Random rng)
    {
        Vector3[] basePts =
        {
            new(0,1,0), new(0,-1,0), new(1,0,0), new(-1,0,0), new(0,0,1), new(0,0,-1)
        };
        int[] baseTris =
        {
            0,2,4, 0,4,3, 0,3,5, 0,5,2,
            1,4,2, 1,3,4, 1,5,3, 1,2,5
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
            faces.AddRange(new[] { a, ab, ca, b, bc, ab, c0, ca, bc, ab, bc, ca });
        }
        float squashY = 0.78f + (float)rng.NextDouble() * 0.12f;
        float stretchX = 0.95f + (float)rng.NextDouble() * 0.12f;
        int baseIdx = m.V.Count;
        foreach (var p in pts)
        {
            var n = Vector3.Normalize(p);
            float noise = 1f + 0.08f * ((float)rng.NextDouble() - 0.5f);
            m.V.Add(center + n * new Vector3(radius * stretchX * noise, radius * squashY, radius * noise));
            float shade = 0.55f + 0.55f * Math.Clamp(n.Y * 0.5f + 0.5f, 0f, 1f);
            m.C.Add(col * shade);
        }
        foreach (var f in faces) m.T.Add(baseIdx + f);
    }

    static int Mid(List<Vector3> pts, Dictionary<long, int> cache, int a, int b)
    {
        long key = a < b ? ((long)a << 16) | (uint)b : ((long)b << 16) | (uint)a;
        if (cache.TryGetValue(key, out int idx)) return idx;
        idx = pts.Count;
        pts.Add(Vector3.Normalize(pts[a] + pts[b]));
        cache[key] = idx;
        return idx;
    }

    static void EnforceBudget(MeshData m, int maxTris)
    {
        int tris = m.T.Count / 3;
        if (tris <= maxTris) return;
        m.T.RemoveRange(maxTris * 3, m.T.Count - maxTris * 3);
    }

    static void AddTaper(MeshData m, Vector3 origin, Vector3 dir, float length, float r0, float r1, Vector3 col, int sides)
    {
        dir = Vector3.Normalize(dir);
        var tip = origin + dir * length;
        var u = Vector3.Cross(dir, Vector3.UnitY);
        if (u.LengthSquared() < 1e-6f) u = Vector3.Cross(dir, Vector3.UnitX);
        u = Vector3.Normalize(u);
        var w = Vector3.Cross(dir, u);
        int b0 = m.V.Count;
        for (int i = 0; i < sides; i++)
        {
            float a = i / (float)sides * MathF.PI * 2f;
            m.V.Add(origin + (MathF.Cos(a) * u + MathF.Sin(a) * w) * r0);
            m.C.Add(col);
        }
        int b1 = m.V.Count;
        for (int i = 0; i < sides; i++)
        {
            float a = i / (float)sides * MathF.PI * 2f;
            m.V.Add(tip + (MathF.Cos(a) * u + MathF.Sin(a) * w) * r1);
            m.C.Add(col * 1.05f);
        }
        for (int i = 0; i < sides; i++)
        {
            int n = (i + 1) % sides;
            m.T.Add(b0 + i); m.T.Add(b1 + i); m.T.Add(b0 + n);
            m.T.Add(b0 + n); m.T.Add(b1 + i); m.T.Add(b1 + n);
        }
    }

    static float Lerp(float a, float b, float t) => a + (b - a) * t;
}
