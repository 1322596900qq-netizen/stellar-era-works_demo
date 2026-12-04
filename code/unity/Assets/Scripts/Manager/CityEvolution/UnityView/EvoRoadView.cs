using UnityEngine;
using CityBuilder.UnityView;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>3D 贴地路网表现：严格沿用 CityRoadView 2.0m/3.5m/7.0m 路面质感与圆形路口。</summary>
    public sealed class EvoRoadView : MonoBehaviour
    {
        EvoSimulation _sim;
        EvoViewMode _lastMode = EvoViewMode.Normal;

        MeshFilter _dirt, _stone, _l2Built, _plan, _junction, _freightHighlight, _preview;
        Mesh _mDirt, _mStone, _mL2Built, _mPlan, _mJunction, _mFreight, _mPreview;
        Material _matDirt, _matStone, _matL2Built, _matPlan, _matJunction, _matFreight, _matPreview;

        public static EvoRoadView Create(Transform parent, EvoSimulation sim)
        {
            var go = new GameObject("EvoRoads");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<EvoRoadView>();
            v.Init(sim);
            return v;
        }

        void Init(EvoSimulation sim)
        {
            _sim = sim;
            _matDirt = MakeTextureMat("EvoRoadDirtMat", BuildDirtTexture(), Color.white);
            _matStone = MakeTextureMat("EvoRoadStoneMat", BuildStoneTexture(), Color.white);
            _matL2Built = MakeTextureMat("EvoRoadL2Mat", BuildDirtTexture(), new Color(0.95f, 0.92f, 0.86f));
            _matPlan = MakeFlatMat("EvoRoadPlanMat", new Color(0.28f, 0.65f, 1f, 0.48f));
            _matJunction = MakeTextureMat("EvoRoadJuncMat", BuildStoneTexture(), new Color(0.86f, 0.84f, 0.80f));
            _matFreight = MakeFlatMat("EvoRoadFreightMat", new Color(1f, 0.72f, 0.12f, 0.75f));
            _matPreview = MakeFlatMat("EvoRoadPreviewMat", new Color(0.25f, 1f, 0.45f, 0.55f));

            _dirt = MakeObj("RoadDirt", _matDirt, out _mDirt);
            _stone = MakeObj("RoadStone", _matStone, out _mStone);
            _l2Built = MakeObj("RoadL2Built", _matL2Built, out _mL2Built);
            _plan = MakeObj("RoadPlanned", _matPlan, out _mPlan);
            _junction = MakeObj("RoadJunction", _matJunction, out _mJunction);
            _freightHighlight = MakeObj("RoadFreightHighlight", _matFreight, out _mFreight);
            _preview = MakeObj("RoadPreview", _matPreview, out _mPreview);
            _preview.gameObject.SetActive(false);
        }

        MeshFilter MakeObj(string name, Material mat, out Mesh mesh)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var mf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            mesh = new Mesh { name = name + "Mesh" };
            mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.MarkDynamic();
            mf.sharedMesh = mesh;
            return mf;
        }

        public void RebuildIfDirty(EvoViewMode mode)
        {
            if (_sim == null) return;
            if (_sim.RoadNet.Dirty || _lastMode != mode)
            {
                _sim.RoadNet.Dirty = false;
                _lastMode = mode;
                Rebuild(mode);
            }
        }

        public void Rebuild(EvoViewMode mode)
        {
            EvoRoadNet net = _sim.RoadNet;
            var dirt = new MeshBuilder();
            var stone = new MeshBuilder();
            var l2b = new MeshBuilder();
            var plan = new MeshBuilder();
            var junction = new MeshBuilder();
            var freight = new MeshBuilder();

            for (int i = 0; i < net.Segs.Count; i++)
            {
                EvoSeg s = net.Segs[i];
                EvoNode na = EvoRoadNetOps.GetNode(net, s.A);
                EvoNode nb = EvoRoadNetOps.GetNode(net, s.B);
                if (na == null || nb == null) continue;
                Vector2 a = na.Pos, b = nb.Pos;

                MeshBuilder builtTarget = s.Kind == EvoRoadKind.L1Stone ? stone : (s.Kind == EvoRoadKind.L1Dirt ? dirt : l2b);
                if (s.State == EvoRoadState.Built)
                {
                    FlatRibbon(builtTarget, a, b, s.Width, 0.12f);
                    if (s.UpgradeState == EvoUpgradeState.Planned || s.UpgradeState == EvoUpgradeState.Building)
                    {
                        float up = Mathf.Clamp01(s.UpgradeProgress / 100f);
                        Vector2 mid = Vector2.Lerp(a, b, up);
                        if (up > 0.02f) FlatRibbon(stone, a, mid, EvoConfig.RoadL1StoneW, 0.13f);
                        FlatRibbon(plan, mid, b, EvoConfig.RoadL1StoneW, 0.16f);
                    }
                    if (mode == EvoViewMode.Logistics && (s.RoleTag == "resource" || s.RoleTag == "farm_access"))
                        FlatRibbon(freight, a, b, s.Width + 1.8f, 0.20f);
                }
                else
                {
                    float p = Mathf.Clamp01(s.Progress / 100f);
                    if (p > 0.02f)
                    {
                        Vector2 mid = Vector2.Lerp(a, b, p);
                        FlatRibbon(builtTarget, a, mid, s.Width, 0.12f);
                        FlatRibbon(plan, mid, b, s.Width, 0.16f);
                    }
                    else
                    {
                        FlatRibbon(plan, a, b, s.Width, 0.16f);
                    }
                }
            }

            for (int i = 0; i < net.Nodes.Count; i++)
            {
                EvoNode n = net.Nodes[i];
                if (n.SegIds.Count < 3) continue;
                int builtDeg = 0;
                float maxW = EvoConfig.RoadL2W;
                for (int j = 0; j < n.SegIds.Count; j++)
                {
                    EvoSeg seg = EvoRoadNetOps.GetSeg(net, n.SegIds[j]);
                    if (seg != null && seg.State == EvoRoadState.Built)
                    {
                        builtDeg++;
                        if (seg.Width > maxW) maxW = seg.Width;
                    }
                }
                if (builtDeg < 2) continue;
                FlatDisc(junction, n.Pos, maxW * 0.5f + 0.9f, 0.14f, 16);
            }

            Apply(_mDirt, dirt);
            Apply(_mStone, stone);
            Apply(_mL2Built, l2b);
            Apply(_mPlan, plan);
            Apply(_mJunction, junction);
            Apply(_mFreight, freight);
        }

        public void ShowPreview(bool active, Vector2 a, Vector2 b)
        {
            _preview.gameObject.SetActive(active);
            if (!active) return;
            var mb = new MeshBuilder();
            FlatRibbon(mb, a, b, EvoConfig.RoadL1DirtW, 0.22f);
            FlatDisc(mb, a, 2.2f, 0.22f, 12);
            FlatDisc(mb, b, 2.2f, 0.22f, 12);
            Apply(_mPreview, mb);
        }

        /// <summary>4KM 平面（y = 0）专用贴地路面条带，不依赖 CityRoadView 重载也不采样 CityBuilder 山丘高程。</summary>
        public static void FlatRibbon(MeshBuilder mb, Vector2 a, Vector2 b, float width, float lift)
        {
            float len = Vector2.Distance(a, b);
            if (len < 0.1f) return;
            Vector2 tangent = (b - a) / len;
            Vector2 side = new Vector2(-tangent.y, tangent.x) * (width * 0.5f);
            int start = mb.Verts.Count;
            Vector2 al = a + side, ar = a - side;
            Vector2 bl = b + side, br = b - side;
            mb.Verts.Add(new Vector3(al.x, lift, al.y));
            mb.Verts.Add(new Vector3(ar.x, lift, ar.y));
            mb.Verts.Add(new Vector3(bl.x, lift, bl.y));
            mb.Verts.Add(new Vector3(br.x, lift, br.y));
            float vLen = len / 4f;
            mb.Uvs.Add(new Vector2(0f, 0f));
            mb.Uvs.Add(new Vector2(1f, 0f));
            mb.Uvs.Add(new Vector2(0f, vLen));
            mb.Uvs.Add(new Vector2(1f, vLen));
            mb.Tris.Add(start);     mb.Tris.Add(start + 2); mb.Tris.Add(start + 1);
            mb.Tris.Add(start + 1); mb.Tris.Add(start + 2); mb.Tris.Add(start + 3);
        }

        /// <summary>4KM 平面（y = 0）专用圆形路口/场院盘面。</summary>
        public static void FlatDisc(MeshBuilder mb, Vector2 center, float radius, float lift, int segments)
        {
            int start = mb.Verts.Count;
            mb.Verts.Add(new Vector3(center.x, lift, center.y));
            mb.Uvs.Add(new Vector2(0.5f, 0.5f));
            for (int i = 0; i <= segments; i++)
            {
                float ang = i / (float)segments * Mathf.PI * 2f;
                float x = center.x + Mathf.Cos(ang) * radius;
                float z = center.y + Mathf.Sin(ang) * radius;
                mb.Verts.Add(new Vector3(x, lift, z));
                mb.Uvs.Add(new Vector2(0.5f + Mathf.Cos(ang) * 0.5f, 0.5f + Mathf.Sin(ang) * 0.5f));
                if (i > 0)
                {
                    mb.Tris.Add(start);
                    mb.Tris.Add(start + i + 1);
                    mb.Tris.Add(start + i);
                }
            }
        }

        static void Apply(Mesh mesh, MeshBuilder mb)
        {
            mesh.Clear();
            if (mb.Verts.Count == 0) return;
            mesh.SetVertices(mb.Verts);
            mesh.SetTriangles(mb.Tris, 0);
            mesh.SetUVs(0, mb.Uvs);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }

        static Material MakeTextureMat(string name, Texture2D tex, Color tint)
        {
            var mat = new Material(Shader.Find("Standard")) { name = name };
            mat.mainTexture = tex;
            mat.color = tint;
            mat.SetFloat("_Glossiness", 0.08f);
            mat.SetFloat("_Metallic", 0f);
            return mat;
        }

        static Material MakeFlatMat(string name, Color color)
        {
            var mat = new Material(Shader.Find("Sprites/Default")) { name = name };
            mat.color = color;
            return mat;
        }

        static Texture2D BuildDirtTexture()
        {
            const int S = 128;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            var rng = new System.Random(11);
            for (int y = 0; y < S; y++)
            {
                for (int x = 0; x < S; x++)
                {
                    float n = Mathf.PerlinNoise(x * 0.09f, y * 0.09f);
                    float grain = (float)rng.NextDouble() * 0.12f;
                    float baseV = 0.44f + n * 0.22f + grain;
                    float rut = Mathf.Abs(x / (float)S - 0.5f);
                    if (rut > 0.28f && rut < 0.38f) baseV -= 0.09f;
                    tex.SetPixel(x, y, new Color(baseV * 0.95f, baseV * 0.78f, baseV * 0.55f));
                }
            }
            tex.Apply(true);
            return tex;
        }

        static Texture2D BuildStoneTexture()
        {
            const int S = 128;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            var rng = new System.Random(23);
            for (int y = 0; y < S; y++)
            {
                for (int x = 0; x < S; x++)
                {
                    float n = Mathf.PerlinNoise(x * 0.13f + 5f, y * 0.13f + 9f);
                    float grain = (float)rng.NextDouble() * 0.09f;
                    float v = 0.46f + n * 0.26f + grain;
                    if (Mathf.Abs(x / (float)S - 0.5f) < 0.012f) { tex.SetPixel(x, y, new Color(0.82f, 0.74f, 0.4f)); continue; }
                    if (x < 6 || x >= S - 6) v += 0.12f;
                    tex.SetPixel(x, y, new Color(v, v, v * 0.97f));
                }
            }
            tex.Apply(true);
            return tex;
        }
    }
}
