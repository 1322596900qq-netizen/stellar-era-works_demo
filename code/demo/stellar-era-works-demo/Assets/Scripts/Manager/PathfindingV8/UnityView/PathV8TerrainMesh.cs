using PathfindingV8.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace PathfindingV8.UnityView
{
    public sealed class PathV8TerrainMesh : MonoBehaviour
    {
        MeshFilter _mf;
        MeshRenderer _mr;
        Mesh _mesh;
        Material _mat;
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
            _mesh = new Mesh { name = "PathV8_Heightfield" };
            _mesh.indexFormat = IndexFormat.UInt32;
            _mf.sharedMesh = _mesh;

            var shader = Shader.Find("StellarEra/PathV8TerrainVertex")
                         ?? Shader.Find("Standard")
                         ?? Shader.Find("Diffuse");
            _mat = new Material(shader);
            _mat.SetFloat("_CellSize", PathV8VisualScale.CellMeters);
            _mat.SetFloat("_OverlayAlpha", 0.30f);
            _mat.SetFloat("_ShowPassOverlay", 1.0f);
            _mr.sharedMaterial = _mat;
            Rebuild();
        }

        public void SetShowPassOverlay(bool show)
        {
            if (_mat != null) _mat.SetFloat("_ShowPassOverlay", show ? 1f : 0f);
        }

        public void Rebuild()
        {
            int gw = _space.GridW;
            int vertN = gw * gw;
            var verts = new Vector3[vertN];
            var norms = new Vector3[vertN];
            var uvs = new Vector2[vertN];
            var colors = new Color[vertN];
            float cs = PathV8VisualScale.ChunkMeters;

            for (int cy = 0; cy < gw; cy++)
            for (int cx = 0; cx < gw; cx++)
            {
                int i = _space.Idx(cx, cy);
                float h = _hf.Height[i];
                verts[i] = new Vector3(cx * cs, h, cy * cs);
                uvs[i] = new Vector2(cx / (float)gw, cy / (float)gw);
                var terrain = _space.GetTerrain(i);
                colors[i] = TerrainTint(terrain, _hf.Morphs[i]);
            }

            // Compute accurate world-space normals (drives 2.5D <15° / 15°~45° / >45° slope overlay!)
            for (int cy = 0; cy < gw; cy++)
            for (int cx = 0; cx < gw; cx++)
            {
                int i = _space.Idx(cx, cy);
                float hL = cx > 0 ? _hf.Height[_space.Idx(cx - 1, cy)] : _hf.Height[i];
                float hR = cx < gw - 1 ? _hf.Height[_space.Idx(cx + 1, cy)] : _hf.Height[i];
                float hD = cy > 0 ? _hf.Height[_space.Idx(cx, cy - 1)] : _hf.Height[i];
                float hU = cy < gw - 1 ? _hf.Height[_space.Idx(cx, cy + 1)] : _hf.Height[i];
                // Cross(tangentZ, tangentX) points UP (+Y) in Unity left-handed coordinates
                var tx = new Vector3(cs * 2f, hR - hL, 0f);
                var tz = new Vector3(0f, hU - hD, cs * 2f);
                var n = Vector3.Cross(tz, tx).normalized;
                if (n.y < 0f) n = -n;
                norms[i] = n;
            }

            int quadN = (gw - 1) * (gw - 1);
            var tris = new int[quadN * 6];
            int ti = 0;
            for (int cy = 0; cy < gw - 1; cy++)
            for (int cx = 0; cx < gw - 1; cx++)
            {
                int i00 = _space.Idx(cx, cy);
                int i10 = _space.Idx(cx + 1, cy);
                int i01 = _space.Idx(cx, cy + 1);
                int i11 = _space.Idx(cx + 1, cy + 1);
                tris[ti++] = i00; tris[ti++] = i01; tris[ti++] = i10;
                tris[ti++] = i10; tris[ti++] = i01; tris[ti++] = i11;
            }

            _mesh.Clear();
            _mesh.indexFormat = IndexFormat.UInt32;
            _mesh.vertices = verts;
            _mesh.normals = norms;
            _mesh.uv = uvs;
            _mesh.colors = colors;
            _mesh.triangles = tris;
            _mesh.RecalculateBounds();
        }

        static Color TerrainTint(TerrainType t, PathV8HeightField.Morph m)
        {
            // Alpha channel encodes medieval dirt road mask (1.0 = dirt road, 0.0 = natural terrain)
            switch (t)
            {
                case TerrainType.Road:
                    return new Color(0.56f, 0.42f, 0.26f, 1.0f); // Warm medieval packed dirt road
                case TerrainType.Yellow:
                    return new Color(0.42f, 0.49f, 0.29f, 0.0f); // Natural highland grass/earth
                case TerrainType.Red:
                    return m == PathV8HeightField.Morph.Chasm
                        ? new Color(0.28f, 0.23f, 0.19f, 0.0f)   // Dark rocky ravine
                        : new Color(0.45f, 0.42f, 0.37f, 0.0f);  // Mountain cliff rock
                default:
                    return new Color(0.30f, 0.49f, 0.27f, 0.0f); // Natural meadow green
            }
        }
    }
}
