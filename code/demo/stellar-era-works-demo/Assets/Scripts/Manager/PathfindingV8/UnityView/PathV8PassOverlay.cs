using PathfindingV8.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace PathfindingV8.UnityView
{
    /// <summary>30% 透明度绿/黄/红通路层，贴合高度场。</summary>
    public sealed class PathV8PassOverlay : MonoBehaviour
    {
        MeshFilter _mf;
        MeshRenderer _mr;
        Mesh _mesh;
        PathV8HeightField _hf;
        FlatChunkGridSpace _space;

        public void Build(FlatChunkGridSpace space, PathV8HeightField hf)
        {
            _space = space;
            _hf = hf;
            _mf = gameObject.GetComponent<MeshFilter>();
            if (_mf == null) _mf = gameObject.AddComponent<MeshFilter>();
            _mr = gameObject.GetComponent<MeshRenderer>();
            if (_mr == null) _mr = gameObject.AddComponent<MeshRenderer>();
            _mesh = new Mesh { name = "PathV8_PassOverlay" };
            _mesh.indexFormat = IndexFormat.UInt32;
            _mf.sharedMesh = _mesh;

            var shader = Shader.Find("Sprites/Default")
                         ?? Shader.Find("Legacy Shaders/Transparent/Diffuse");
            var mat = new Material(shader);
            mat.color = Color.white;
            _mr.sharedMaterial = mat;
            _mr.shadowCastingMode = ShadowCastingMode.Off;
            Rebuild();
        }

        public void Rebuild()
        {
            int gw = _space.GridW;
            int vertN = gw * gw;
            var verts = new Vector3[vertN];
            var colors = new Color[vertN];
            float cs = PathV8VisualScale.ChunkMeters;
            const float lift = 0.15f;

            for (int cy = 0; cy < gw; cy++)
            for (int cx = 0; cx < gw; cx++)
            {
                int i = _space.Idx(cx, cy);
                verts[i] = new Vector3(cx * cs, _hf.Height[i] + lift, cy * cs);
                colors[i] = PassColor(_space.GetTerrain(i));
            }

            int quadN = (gw - 1) * (gw - 1);
            var tris = new int[quadN * 6];
            int t = 0;
            for (int cy = 0; cy < gw - 1; cy++)
            for (int cx = 0; cx < gw - 1; cx++)
            {
                int i00 = _space.Idx(cx, cy);
                int i10 = _space.Idx(cx + 1, cy);
                int i01 = _space.Idx(cx, cy + 1);
                int i11 = _space.Idx(cx + 1, cy + 1);
                tris[t++] = i00; tris[t++] = i01; tris[t++] = i10;
                tris[t++] = i10; tris[t++] = i01; tris[t++] = i11;
            }

            _mesh.Clear();
            _mesh.indexFormat = IndexFormat.UInt32;
            _mesh.vertices = verts;
            _mesh.colors = colors;
            _mesh.triangles = tris;
            _mesh.RecalculateNormals();
            _mesh.RecalculateBounds();
        }

        static Color PassColor(TerrainType t)
        {
            switch (t)
            {
                case TerrainType.Yellow: return new Color(0.95f, 0.82f, 0.20f, 0.30f);
                case TerrainType.Red: return new Color(0.95f, 0.22f, 0.22f, 0.30f);
                case TerrainType.Road: return new Color(0.35f, 0.75f, 1f, 0.28f);
                default: return new Color(0.25f, 0.85f, 0.45f, 0.30f);
            }
        }
    }
}
