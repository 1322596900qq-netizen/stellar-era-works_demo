using System.Collections.Generic;
using UnityEngine;

namespace Stellar.TownCharacters
{
    /// <summary>
    /// 顶点色网格拼装器：把一堆带朝向明暗的方块合成一个 Mesh，整套方块人只用一个材质、一次 draw。
    /// 明暗沿用网页版 geom.js 的六面固定 shade（+X,-X,+Y,-Y,+Z,-Z），烘一点假 AO。
    /// </summary>
    public class BlockMeshBuilder
    {
        static readonly float[] FaceShade = { 0.965f, 0.925f, 1.0f, 0.735f, 0.985f, 0.945f };

        readonly List<Vector3> _v = new List<Vector3>(256);
        readonly List<Vector3> _n = new List<Vector3>(256);
        readonly List<Color> _c = new List<Color>(256);
        readonly List<int> _t = new List<int>(384);

        public bool IsEmpty { get { return _t.Count == 0; } }

        public void Box(float w, float h, float d, float x, float y, float z, Color col, float shade = 1f)
        {
            BoxRot(w, h, d, new Vector3(x, y, z), Quaternion.identity, col, shade);
        }

        public void BoxRot(float w, float h, float d, Vector3 center, Quaternion rot, Color col, float shade = 1f)
        {
            float hw = w * 0.5f, hh = h * 0.5f, hd = d * 0.5f;

            // 六个面：[+X, -X, +Y, -Y, +Z, -Z]
            AddQuad(new Vector3(hw, -hh, hd), new Vector3(hw, -hh, -hd), new Vector3(hw, hh, -hd), new Vector3(hw, hh, hd), Vector3.right, FaceShade[0] * shade, center, rot, col);
            AddQuad(new Vector3(-hw, -hh, -hd), new Vector3(-hw, -hh, hd), new Vector3(-hw, hh, hd), new Vector3(-hw, hh, -hd), Vector3.left, FaceShade[1] * shade, center, rot, col);
            AddQuad(new Vector3(-hw, hh, hd), new Vector3(hw, hh, hd), new Vector3(hw, hh, -hd), new Vector3(-hw, hh, -hd), Vector3.up, FaceShade[2] * shade, center, rot, col);
            AddQuad(new Vector3(-hw, -hh, -hd), new Vector3(hw, -hh, -hd), new Vector3(hw, -hh, hd), new Vector3(-hw, -hh, hd), Vector3.down, FaceShade[3] * shade, center, rot, col);
            AddQuad(new Vector3(-hw, -hh, hd), new Vector3(hw, -hh, hd), new Vector3(hw, hh, hd), new Vector3(-hw, hh, hd), Vector3.forward, FaceShade[4] * shade, center, rot, col);
            AddQuad(new Vector3(hw, -hh, -hd), new Vector3(-hw, -hh, -hd), new Vector3(-hw, hh, -hd), new Vector3(hw, hh, -hd), Vector3.back, FaceShade[5] * shade, center, rot, col);
        }

        void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 nrm, float shade, Vector3 center, Quaternion rot, Color col)
        {
            int i0 = _v.Count;
            Color cc = new Color(col.r * shade, col.g * shade, col.b * shade, 1f);
            Vector3 na = rot * nrm;

            _v.Add(center + rot * a); _v.Add(center + rot * b); _v.Add(center + rot * c); _v.Add(center + rot * d);
            for (int i = 0; i < 4; i++) { _n.Add(na); _c.Add(cc); }
            _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
            _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
        }

        /// <summary>任意四边形（顶点按逆时针给出，法线自动算）。</summary>
        public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color col, float shade = 1f)
        {
            Vector3 nrm = Vector3.Cross(b - a, c - a).normalized;
            int i0 = _v.Count;
            Color cc = new Color(col.r * shade, col.g * shade, col.b * shade, 1f);
            _v.Add(a); _v.Add(b); _v.Add(c); _v.Add(d);
            for (int i = 0; i < 4; i++) { _n.Add(nrm); _c.Add(cc); }
            _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
            _t.Add(i0); _t.Add(i0 + 2); _t.Add(i0 + 3);
        }

        /// <summary>三角形。</summary>
        public void Tri(Vector3 a, Vector3 b, Vector3 c, Color col, float shade = 1f)
        {
            Vector3 nrm = Vector3.Cross(b - a, c - a).normalized;
            int i0 = _v.Count;
            Color cc = new Color(col.r * shade, col.g * shade, col.b * shade, 1f);
            _v.Add(a); _v.Add(b); _v.Add(c);
            for (int i = 0; i < 3; i++) { _n.Add(nrm); _c.Add(cc); }
            _t.Add(i0); _t.Add(i0 + 1); _t.Add(i0 + 2);
        }

        public Mesh ToMesh(string name)
        {
            var mesh = new Mesh();
            mesh.name = name;
            if (_v.Count > 65000) mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.SetVertices(_v);
            mesh.SetNormals(_n);
            mesh.SetColors(_c);
            mesh.SetTriangles(_t, 0);
            mesh.RecalculateBounds();
            return mesh;
        }
    }
}
