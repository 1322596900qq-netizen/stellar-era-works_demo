using System.Collections.Generic;
using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 贴地矢量路面：土路 3.5m / 石路 7.0m，端点圆形路口融合；
    /// 规划中的二级路半透明显示，预览非法时整段报红并在交点弹出红点。
    /// </summary>
    public sealed class CityRoadView : MonoBehaviour
    {
        CityRoadNetwork _net;
        MeshFilter _dirt, _stone, _l2Built, _l2Plan, _junction;
        MeshFilter _preview, _crossMark;

        Mesh _mDirt, _mStone, _mL2Built, _mL2Plan, _mJunction, _mPreview, _mCross;

        Material _matDirt, _matStone, _matL2Built, _matL2Plan, _matJunction;
        Material _matPreviewOk, _matPreviewBad, _matCross;

        public static CityRoadView Create(Transform parent, CityRoadNetwork net)
        {
            var go = new GameObject("CityRoads");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<CityRoadView>();
            v.Init(net);
            return v;
        }

        void Init(CityRoadNetwork net)
        {
            _net = net;
            _matDirt = MakeTextureMat("RoadDirtMat", BuildDirtTexture(), new Color(1f, 1f, 1f));
            _matStone = MakeTextureMat("RoadStoneMat", BuildStoneTexture(), Color.white);
            _matL2Built = MakeTextureMat("RoadL2Mat", BuildDirtTexture(), new Color(0.95f, 0.92f, 0.86f));
            _matL2Plan = MakeFlatMat("RoadPlanMat", new Color(0.28f, 0.62f, 1f, 0.42f));
            _matJunction = MakeTextureMat("RoadJunctionMat", BuildStoneTexture(), new Color(0.86f, 0.84f, 0.8f));
            _matPreviewOk = MakeFlatMat("RoadPreviewOk", new Color(0.25f, 1f, 0.45f, 0.55f));
            _matPreviewBad = MakeFlatMat("RoadPreviewBad", new Color(1f, 0.2f, 0.18f, 0.6f));
            _matCross = MakeFlatMat("RoadCross", new Color(1f, 0.15f, 0.12f, 0.95f));

            _dirt = MakeMeshObject("RoadDirt", _matDirt, out _mDirt);
            _stone = MakeMeshObject("RoadStone", _matStone, out _mStone);
            _l2Built = MakeMeshObject("RoadL2Built", _matL2Built, out _mL2Built);
            _l2Plan = MakeMeshObject("RoadL2Plan", _matL2Plan, out _mL2Plan);
            _junction = MakeMeshObject("RoadJunction", _matJunction, out _mJunction);
            _preview = MakeMeshObject("RoadPreview", _matPreviewOk, out _mPreview);
            _crossMark = MakeMeshObject("RoadCrossMark", _matCross, out _mCross);
            _preview.gameObject.SetActive(false);
            _crossMark.gameObject.SetActive(false);
        }

        MeshFilter MakeMeshObject(string name, Material mat, out Mesh mesh)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var mf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            mesh = new Mesh { name = name + "Mesh" };
            mesh.MarkDynamic();
            mf.sharedMesh = mesh;
            return mf;
        }

        public void RebuildIfDirty()
        {
            if (_net != null && _net.Dirty)
            {
                _net.Dirty = false;
                Rebuild();
            }
        }

        public void Rebuild()
        {
            var dirt = new MeshBuilder();
            var stone = new MeshBuilder();
            var l2b = new MeshBuilder();
            var l2p = new MeshBuilder();
            var junction = new MeshBuilder();

            foreach (var kv in _net.Segments)
            {
                var s = kv.Value;
                Vector2 a = _net.NodePos(s.A), b = _net.NodePos(s.B);
                MeshBuilder target;
                if (s.Kind == RoadKind.StoneL1) target = stone;
                else if (s.Kind == RoadKind.DirtL1) target = dirt;
                else target = s.Built ? l2b : l2p;
                Ribbon(target, a, b, s.Width, s.Built ? 0.12f : 0.16f);
            }

            foreach (var kv in _net.Nodes)
            {
                var n = kv.Value;
                if (n.Segs.Count < 3) continue;
                float w = _net.MaxWidthAt(n.Id);
                Disc(junction, n.P, w * 0.5f + 0.95f, 0.14f, 20);
            }

            Apply(_mDirt, dirt);
            Apply(_mStone, stone);
            Apply(_mL2Built, l2b);
            Apply(_mL2Plan, l2p);
            Apply(_mJunction, junction);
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

        /// <summary>沿线段贴地生成带状网格。</summary>
        public static void Ribbon(MeshBuilder mb, Vector2 a, Vector2 b, float width, float lift)
        {
            float len = Vector2.Distance(a, b);
            if (len < 0.1f) return;
            Vector2 tangent = (b - a) / len;
            Vector2 side = new Vector2(-tangent.y, tangent.x) * (width * 0.5f);
            int steps = Mathf.Max(1, Mathf.CeilToInt(len / 2.5f));
            int start = mb.Verts.Count;

            for (int i = 0; i <= steps; i++)
            {
                float t = i / (float)steps;
                Vector2 p = Vector2.Lerp(a, b, t);
                Vector2 l = p + side, r = p - side;
                mb.Verts.Add(new Vector3(l.x, CityHeightField.Sample(l) + lift, l.y));
                mb.Verts.Add(new Vector3(r.x, CityHeightField.Sample(r) + lift, r.y));
                mb.Uvs.Add(new Vector2(0f, t * len / 4f));
                mb.Uvs.Add(new Vector2(1f, t * len / 4f));
                if (i > 0)
                {
                    int i0 = start + (i - 1) * 2;
                    int i1 = i0 + 1;
                    int i2 = i0 + 2;
                    int i3 = i0 + 3;
                    mb.Tris.Add(i0); mb.Tris.Add(i2); mb.Tris.Add(i1);
                    mb.Tris.Add(i1); mb.Tris.Add(i2); mb.Tris.Add(i3);
                }
            }
        }

        public static void Disc(MeshBuilder mb, Vector2 center, float radius, float lift, int segments)
        {
            int start = mb.Verts.Count;
            float cy = CityHeightField.Sample(center) + lift;
            mb.Verts.Add(new Vector3(center.x, cy, center.y));
            mb.Uvs.Add(new Vector2(0.5f, 0.5f));
            for (int i = 0; i <= segments; i++)
            {
                float ang = i / (float)segments * Mathf.PI * 2f;
                float x = center.x + Mathf.Cos(ang) * radius;
                float z = center.y + Mathf.Sin(ang) * radius;
                mb.Verts.Add(new Vector3(x, CityHeightField.Sample(x, z) + lift, z));
                mb.Uvs.Add(new Vector2(0.5f + Mathf.Cos(ang) * 0.5f, 0.5f + Mathf.Sin(ang) * 0.5f));
                if (i > 0)
                {
                    mb.Tris.Add(start);
                    mb.Tris.Add(start + i + 1);
                    mb.Tris.Add(start + i);
                }
            }
        }

        public void ShowPreview(bool active, Vector2 a, Vector2 b, bool valid, bool cross, Vector2 crossPoint)
        {
            _preview.gameObject.SetActive(active);
            _crossMark.gameObject.SetActive(active && cross);
            if (!active) return;

            _preview.GetComponent<MeshRenderer>().sharedMaterial = valid ? _matPreviewOk : _matPreviewBad;
            var mb = new MeshBuilder();
            float w = Mathf.Max(2.4f, CityConfig.RoadSingle);
            Ribbon(mb, a, b, w, 0.2f);
            Disc(mb, a, 2.2f, 0.2f, 12);
            Disc(mb, b, 2.2f, 0.2f, 12);
            Apply(_mPreview, mb);

            if (cross)
            {
                var cm = new MeshBuilder();
                Disc(cm, crossPoint, 3.2f, 0.24f, 16);
                Apply(_mCross, cm);
            }
        }

        // ------------------------------------------------------------------
        // 材质/贴图
        // ------------------------------------------------------------------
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
                    Color c = new Color(baseV * 0.95f, baseV * 0.78f, baseV * 0.55f);
                    tex.SetPixel(x, y, c);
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
                    // 中央黄线
                    if (Mathf.Abs(x / (float)S - 0.5f) < 0.012f) { tex.SetPixel(x, y, new Color(0.82f, 0.74f, 0.4f)); continue; }
                    // 边缘路缘石
                    if (x < 6 || x >= S - 6) v += 0.12f;
                    tex.SetPixel(x, y, new Color(v, v, v * 0.97f));
                }
            }
            tex.Apply(true);
            return tex;
        }
    }

    /// <summary>简易网格累加器。</summary>
    public sealed class MeshBuilder
    {
        public readonly List<Vector3> Verts = new List<Vector3>();
        public readonly List<int> Tris = new List<int>();
        public readonly List<Vector2> Uvs = new List<Vector2>();
        public readonly List<Color> Colors = new List<Color>();

        public void Clear()
        {
            Verts.Clear();
            Tris.Clear();
            Uvs.Clear();
            Colors.Clear();
        }
    }
}
