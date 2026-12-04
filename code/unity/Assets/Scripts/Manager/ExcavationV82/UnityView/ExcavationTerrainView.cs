using ExcavationV82.Core;
using ExcavationV82.Simulation;
using UnityEngine;
using UnityEngine.Rendering;

namespace ExcavationV82.UnityView
{
    public sealed class ExcavationTerrainView : MonoBehaviour
    {
        MeshFilter _mf;
        MeshRenderer _mr;
        Mesh _mesh;
        Material _mat;
        ExcavationSimulation _sim;
        Vector3[] _verts;
        Vector3[] _norms;
        Color[] _cols;
        int[] _tris;

        public void Build(ExcavationSimulation sim)
        {
            _sim = sim;
            _mf = gameObject.GetComponent<MeshFilter>();
            if (_mf == null) _mf = gameObject.AddComponent<MeshFilter>();
            _mr = gameObject.GetComponent<MeshRenderer>();
            if (_mr == null) _mr = gameObject.AddComponent<MeshRenderer>();
            _mesh = new Mesh { name = "ExcavationTerrain" };
            _mesh.indexFormat = IndexFormat.UInt32;
            _mf.sharedMesh = _mesh;
            var baseMat = Resources.Load<Material>("Foundation/ExcavationTerrain");
            var sh = Shader.Find("StellarEra/ExcavationTerrain") ?? Shader.Find("Standard");
            if (_mat != null) Destroy(_mat);
            _mat = baseMat != null ? new Material(baseMat) : new Material(sh);
            _mat.SetFloat("_ShowOverlay", 1f);
            _mat.SetFloat("_CellSize", ExcavationConstants.Cell);
            _mr.sharedMaterial = _mat;
            int vn = ExcavationConstants.VisVn;
            _verts = new Vector3[vn * vn];
            _norms = new Vector3[vn * vn];
            _cols = new Color[vn * vn];
            int q = ExcavationConstants.VisN;
            _tris = new int[q * q * 6];
            int ti = 0;
            for (int z = 0; z < q; z++)
            for (int x = 0; x < q; x++)
            {
                int i00 = z * vn + x;
                int i10 = i00 + 1;
                int i01 = i00 + vn;
                int i11 = i01 + 1;
                _tris[ti++] = i00; _tris[ti++] = i01; _tris[ti++] = i10;
                _tris[ti++] = i10; _tris[ti++] = i01; _tris[ti++] = i11;
            }
            Rebuild();
        }

        public void SetOverlay(bool on)
        {
            if (_mr != null && _mr.sharedMaterial != null)
                _mr.sharedMaterial.SetFloat("_ShowOverlay", on ? 1f : 0f);
        }

        public void Rebuild()
        {
            var t = _sim.Terrain;
            int vn = ExcavationConstants.VisVn;
            int visN = ExcavationConstants.VisN;
            float sub = ExcavationConstants.Sub;
            float visCell = ExcavationConstants.VisCell;
            float half = ExcavationConstants.HalfWorld;

            for (int vz = 0; vz < vn; vz++)
            for (int vx = 0; vx < vn; vx++)
            {
                float fx = vx / sub, fz = vz / sub;
                float wx = vx * visCell - half;
                float wz = vz * visCell - half;
                float h = SampleSmooth(t, fx, fz);
                float soil = SampleSoil(t, fx, fz);
                if (Mathf.Abs(h) > 0.15f)
                    h += (Hash(vx * 0.7f, vz * 0.7f) - 0.5f) * 0.16f * (0.4f + 0.6f * soil);
                int id = vz * vn + vx;
                _verts[id] = new Vector3(wx, h, wz);
                _cols[id] = new Color(soil, 0f, 0f, 1f);
            }

            for (int vz = 0; vz < vn; vz++)
            for (int vx = 0; vx < vn; vx++)
            {
                int id = vz * vn + vx;
                float hC = _verts[id].y;
                float hL = _verts[vz * vn + Mathf.Max(0, vx - 1)].y;
                float hR = _verts[vz * vn + Mathf.Min(visN, vx + 1)].y;
                float hD = _verts[Mathf.Max(0, vz - 1) * vn + vx].y;
                float hU = _verts[Mathf.Min(visN, vz + 1) * vn + vx].y;
                var n = new Vector3(-(hR - hL) / (2f * visCell), 1f, -(hU - hD) / (2f * visCell)).normalized;
                _norms[id] = n;
                float maxDh = Mathf.Max(Mathf.Abs(hR - hC), Mathf.Abs(hL - hC), Mathf.Abs(hU - hC), Mathf.Abs(hD - hC));
                float maxSlope = Mathf.Atan2(maxDh, visCell) * Mathf.Rad2Deg;
                float central = Mathf.Acos(Mathf.Clamp01(n.y)) * Mathf.Rad2Deg;
                float slope = Mathf.Max(central, maxSlope * 0.92f);
                _cols[id] = new Color(_cols[id].r, Mathf.Clamp01(slope / 90f), 0f, 1f);
            }

            _mesh.Clear();
            _mesh.indexFormat = IndexFormat.UInt32;
            _mesh.vertices = _verts;
            _mesh.normals = _norms;
            _mesh.colors = _cols;
            _mesh.triangles = _tris;
            _mesh.RecalculateBounds();
        }

        static float SampleSmooth(LogicalTerrain t, float fx, float fz)
        {
            int ix = Mathf.FloorToInt(fx), iz = Mathf.FloorToInt(fz);
            float tx = fx - ix, tz = fz - iz;
            int Clamp(int v) => Mathf.Clamp(v, 0, ExcavationConstants.GridN);
            float H(int x, int z) => t.Heights[ExcavationConstants.VIdx(Clamp(x), Clamp(z))];
            float h00 = H(ix, iz), h10 = H(ix + 1, iz), h01 = H(ix, iz + 1), h11 = H(ix + 1, iz + 1);
            return Mathf.Lerp(Mathf.Lerp(h00, h10, tx), Mathf.Lerp(h01, h11, tx), tz);
        }

        static float SampleSoil(LogicalTerrain t, float fx, float fz)
        {
            int ix = Mathf.Clamp(Mathf.RoundToInt(fx), 0, ExcavationConstants.GridN);
            int iz = Mathf.Clamp(Mathf.RoundToInt(fz), 0, ExcavationConstants.GridN);
            return t.ExposedSoil[ExcavationConstants.VIdx(ix, iz)];
        }

        static float Hash(float x, float z)
        {
            float n = Mathf.Sin(x * 127.1f + z * 311.7f) * 43758.5453f;
            return n - Mathf.Floor(n);
        }

        void OnDestroy()
        {
            if (_mesh != null) { Destroy(_mesh); _mesh = null; }
            if (_mat != null) { Destroy(_mat); _mat = null; }
        }
    }
}
