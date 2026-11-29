using System.Collections.Generic;
using C4Blast.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>
    /// C4 demo 地表视图：主地形网格（支持地面坡度热力图开关 + 硬岩/软土平原切换）
    /// + 3D 闭合实心散料堆（Surface Nets 闭合实体 + 3D 碎石块点缀，彻底去贴图壳子感）
    /// + 外围草裙 + 3D SDF 山体。
    /// </summary>
    public sealed class C4TerrainView : MonoBehaviour
    {
        C4Simulation _sim;
        MeshFilter _terrainFilter, _rubbleFilter, _sdfFilter;
        MeshRenderer _terrainRenderer, _rubbleRenderer, _sdfRenderer, _skirtRenderer;
        Mesh _terrainMesh, _rubbleMesh, _sdfMesh, _skirtMesh;
        Material _terrainMat, _hardPlainMat, _rubbleMat, _sdfMat, _skirtMat, _chunkRockMat, _chunkSoilMat;

        readonly C4SurfaceNets _surfaceNets = new C4SurfaceNets();
        readonly C4RubbleSurfaceNets _rubbleNets = new C4RubbleSurfaceNets();

        Vector3[] _tVerts;
        Color[] _tCols;
        readonly List<int> _tTris = new List<int>(C4Config.GridN * C4Config.GridN * 6);

        // 3D 立体碎石/土块低模对象池（点缀在闭合散料堆表面，增强立体粒子感）
        readonly List<Transform> _rubbleChunks = new List<Transform>(48);
        readonly List<MeshRenderer> _chunkRenderers = new List<MeshRenderer>(48);
        bool _showSlopeOverlay;

        public bool ShowSlopeOverlay => _showSlopeOverlay;

        public void Build(C4Simulation sim)
        {
            _sim = sim;

            var terrainGo = new GameObject("C4_Terrain");
            terrainGo.transform.SetParent(transform, false);
            _terrainFilter = terrainGo.AddComponent<MeshFilter>();
            _terrainRenderer = terrainGo.AddComponent<MeshRenderer>();
            _terrainRenderer.shadowCastingMode = ShadowCastingMode.On;
            _terrainMesh = new Mesh { name = "C4Terrain", indexFormat = IndexFormat.UInt32 };
            _terrainFilter.sharedMesh = _terrainMesh;
            _terrainMat = LoadTerrainMaterial();
            _hardPlainMat = LoadSdfMaterial();
            if (_hardPlainMat != null)
            {
                _hardPlainMat.name = "C4_HardPlainMat";
                _hardPlainMat.SetFloat("_IsRock", 1f);
                _hardPlainMat.SetFloat("_ShowOverlay", 0f);
                _hardPlainMat.SetFloat("_CellSize", C4Config.Cell);
            }
            _terrainRenderer.sharedMaterial = _terrainMat;

            var rubbleGo = new GameObject("C4_RubbleSolid");
            rubbleGo.transform.SetParent(transform, false);
            _rubbleFilter = rubbleGo.AddComponent<MeshFilter>();
            _rubbleRenderer = rubbleGo.AddComponent<MeshRenderer>();
            _rubbleRenderer.shadowCastingMode = ShadowCastingMode.On;
            _rubbleMesh = new Mesh { name = "C4RubbleSolidMesh", indexFormat = IndexFormat.UInt32 };
            _rubbleFilter.sharedMesh = _rubbleMesh;
            _rubbleMat = LoadRubbleMaterial();
            _rubbleRenderer.sharedMaterial = _rubbleMat;

            var sdfGo = new GameObject("C4_SdfMountain");
            sdfGo.transform.SetParent(transform, false);
            _sdfFilter = sdfGo.AddComponent<MeshFilter>();
            _sdfRenderer = sdfGo.AddComponent<MeshRenderer>();
            _sdfRenderer.shadowCastingMode = ShadowCastingMode.On;
            _sdfMesh = new Mesh { name = "C4SdfMesh", indexFormat = IndexFormat.UInt32 };
            _sdfFilter.sharedMesh = _sdfMesh;
            _sdfMat = LoadSdfMaterial();
            _sdfRenderer.sharedMaterial = _sdfMat;

            BuildRubbleChunkPool();
            BuildSkirt();
            RebuildAll(true);
        }

        Material LoadTerrainMaterial()
        {
            var sh = Resources.Load<Shader>("Shaders/C4TerrainDeep") ?? Shader.Find("StellarEra/C4TerrainDeep");
            if (sh != null)
            {
                var m = new Material(sh) { name = "C4_TerrainDeepMat" };
                m.SetFloat("_ShowOverlay", 0f);
                m.SetFloat("_IsRock", 0f);
                m.SetFloat("_CellSize", C4Config.Cell);
                return m;
            }
            var baseMat = Resources.Load<Material>("Foundation/ExcavationTerrain");
            if (baseMat != null)
            {
                var m = new Material(baseMat) { name = "C4_TerrainMat" };
                m.SetFloat("_ShowOverlay", 0f);
                m.SetFloat("_CellSize", C4Config.Cell);
                return m;
            }
            sh = Shader.Find("StellarEra/ExcavationTerrain");
            if (sh == null) sh = Shader.Find("Standard");
            return new Material(sh);
        }

        Material LoadSdfMaterial()
        {
            var sh = Resources.Load<Shader>("Shaders/C4TerrainDeep") ?? Shader.Find("StellarEra/C4TerrainDeep");
            if (sh != null)
            {
                var m = new Material(sh) { name = "C4_SdfDeepMat" };
                m.SetFloat("_ShowOverlay", 0f);
                m.SetFloat("_IsRock", 1f);
                m.SetFloat("_CellSize", C4Config.Cell);
                return m;
            }
            var baseMat = Resources.Load<Material>("Foundation/V83Terrain");
            if (baseMat != null) return new Material(baseMat) { name = "C4_SdfMat" };
            sh = Shader.Find("ExcavationV83/Terrain");
            return sh != null ? new Material(sh) : LoadTerrainMaterial();
        }

        Material LoadRubbleMaterial()
        {
            var sh = Resources.Load<Shader>("Shaders/C4RubbleSolid") ?? Shader.Find("StellarEra/C4RubbleSolid");
            if (sh != null)
            {
                var m = new Material(sh) { name = "C4_RubbleSolidMat" };
                m.SetFloat("_IsRock", 1f);
                m.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
                return m;
            }
            return C4ScaleView.Mat(new Color(0.64f, 0.65f, 0.68f), 0f, 0.12f);
        }

        void BuildRubbleChunkPool()
        {
            _chunkRockMat = C4ScaleView.Mat(new Color(0.56f, 0.58f, 0.61f), 0f, 0.15f);
            _chunkSoilMat = C4ScaleView.Mat(new Color(0.62f, 0.46f, 0.28f), 0f, 0.10f);
            var holder = new GameObject("C4_RubbleChunks").transform;
            holder.SetParent(transform, false);
            for (int i = 0; i < 48; i++)
            {
                var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
                go.name = "Chunk_" + i;
                DestroyImmediate(go.GetComponent<Collider>());
                go.transform.SetParent(holder, false);
                float sx = 0.28f + (i % 5) * 0.08f;
                float sy = 0.20f + (i % 3) * 0.07f;
                float sz = 0.26f + ((i * 3) % 5) * 0.08f;
                go.transform.localScale = new Vector3(sx, sy, sz);
                go.transform.localRotation = Quaternion.Euler((i * 37) % 90, (i * 53) % 360, (i * 29) % 90);
                var mr = go.GetComponent<MeshRenderer>();
                mr.sharedMaterial = _chunkRockMat;
                go.SetActive(false);
                _rubbleChunks.Add(go.transform);
                _chunkRenderers.Add(mr);
            }
        }

        public void SetShowOverlay(bool show)
        {
            _showSlopeOverlay = show;
            float v = show ? 1f : 0f;
            if (_terrainMat != null && _terrainMat.HasProperty("_ShowOverlay")) _terrainMat.SetFloat("_ShowOverlay", v);
            if (_hardPlainMat != null && _hardPlainMat.HasProperty("_ShowOverlay")) _hardPlainMat.SetFloat("_ShowOverlay", v);
            if (_sdfMat != null && _sdfMat.HasProperty("_ShowOverlay")) _sdfMat.SetFloat("_ShowOverlay", v);
            if (_skirtMat != null && _skirtMat.HasProperty("_ShowOverlay")) _skirtMat.SetFloat("_ShowOverlay", v);
        }

        public void SetSceneType(C4SceneType scene)
        {
            bool isRock = C4Config.IsRockScene(scene);
            if (_sdfMat != null)
            {
                _sdfMat.SetFloat("_IsRock", isRock ? 1f : 0f);
                _sdfMat.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
            }
            if (_rubbleMat != null && _rubbleMat.HasProperty("_IsRock"))
                _rubbleMat.SetFloat("_IsRock", isRock ? 1f : 0f);

            // 硬岩地面场景：主地形切换为深灰硬岩着色，与浅灰白色松散岩石粉末形成鲜明对比
            if (_terrainRenderer != null)
                _terrainRenderer.sharedMaterial = (scene == C4SceneType.HardRockPlain && _hardPlainMat != null)
                    ? _hardPlainMat : _terrainMat;

            var cMat = isRock ? _chunkRockMat : _chunkSoilMat;
            for (int i = 0; i < _chunkRenderers.Count; i++)
                if (_chunkRenderers[i] != null) _chunkRenderers[i].sharedMaterial = cMat;

            SetShowOverlay(_showSlopeOverlay);
        }

        public void RebuildAll(bool force)
        {
            _tVerts ??= new Vector3[C4Config.VN * C4Config.VN];
            _tCols ??= new Color[C4Config.VN * C4Config.VN];
            if (force || _sim.Terrain.PlainDirty) RebuildTerrain();
            if (force || _sim.Terrain.RubbleDirty) RebuildRubbleSolid();
            if (force || _sim.Terrain.SdfDirty) RebuildSdf();
            _sim.Terrain.ClearDirty();
        }

        void RebuildTerrain()
        {
            if (_terrainMesh == null) return;
            var th = _sim.Terrain.BaseH;
            bool mountain = _sim.Terrain.IsMountainScene;
            bool hardPlain = _sim.Scene == C4SceneType.HardRockPlain;

            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int i = C4Config.VIdx(x, z);
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    float y = th[i];
                    float soil = hardPlain ? 1f : Mathf.Clamp01(_sim.Terrain.CraterAmt[i] * 2.2f);
                    if (mountain && C4Config.MountainR2(wx, wz) < 0.95f) soil = 1f;

                    _tVerts[i] = new Vector3(wx, y, wz);
                    float hL = th[C4Config.VIdx(Mathf.Max(0, x - 1), z)];
                    float hR = th[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), z)];
                    float hD = th[C4Config.VIdx(x, Mathf.Max(0, z - 1))];
                    float hU = th[C4Config.VIdx(x, Mathf.Min(C4Config.GridN, z + 1))];
                    float maxDh = Mathf.Max(Mathf.Max(Mathf.Abs(hR - y), Mathf.Abs(hL - y)),
                                            Mathf.Max(Mathf.Abs(hU - y), Mathf.Abs(hD - y)));
                    float slopeDeg = Mathf.Atan2(maxDh, C4Config.Cell) * Mathf.Rad2Deg;
                    _tCols[i] = new Color(soil, Mathf.Clamp01(slopeDeg / 90f), 0f, 1f);
                }
            }

            _tTris.Clear();
            for (int z = 0; z < C4Config.GridN; z++)
            {
                for (int x = 0; x < C4Config.GridN; x++)
                {
                    if (mountain && C4Config.InMountainDeep(
                            C4Config.G2WX(x) + C4Config.Cell * 0.5f, C4Config.G2WZ(z) + C4Config.Cell * 0.5f))
                        continue;
                    int i00 = C4Config.VIdx(x, z), i10 = C4Config.VIdx(x + 1, z);
                    int i01 = C4Config.VIdx(x, z + 1), i11 = C4Config.VIdx(x + 1, z + 1);
                    _tTris.Add(i00); _tTris.Add(i01); _tTris.Add(i10);
                    _tTris.Add(i10); _tTris.Add(i01); _tTris.Add(i11);
                }
            }

            _terrainMesh.Clear();
            _terrainMesh.indexFormat = IndexFormat.UInt32;
            _terrainMesh.SetVertices(_tVerts);
            _terrainMesh.SetTriangles(_tTris, 0, true);
            _terrainMesh.RecalculateNormals();
            _terrainMesh.RecalculateBounds();
            _terrainMesh.colors = _tCols;
        }

        void RebuildRubbleSolid()
        {
            if (_rubbleMesh == null) return;
            // 生成真正的 3D 闭合实心散料堆网格（零贴图薄壳、零方格锯齿）
            _rubbleNets.Build(_sim.Terrain, _rubbleMesh);

            // 更新表面 3D 立体碎石低模点缀
            var pts = _rubbleNets.SurfaceSamplePoints;
            for (int i = 0; i < _rubbleChunks.Count; i++)
            {
                bool active = i < pts.Count;
                _rubbleChunks[i].gameObject.SetActive(active);
                if (active)
                    _rubbleChunks[i].position = pts[i];
            }
        }

        void RebuildSdf()
        {
            if (_sdfMesh == null) return;
            if (!_sim.Terrain.IsMountainScene)
            {
                _sdfMesh.Clear();
                return;
            }
            _surfaceNets.Build(_sim.Terrain.Rho, _sdfMesh);
        }

        void BuildSkirt()
        {
            var go = new GameObject("C4_Skirt");
            go.transform.SetParent(transform, false);
            var mf = go.AddComponent<MeshFilter>();
            _skirtRenderer = go.AddComponent<MeshRenderer>();
            _skirtRenderer.shadowCastingMode = ShadowCastingMode.Off;
            _skirtMesh = new Mesh { name = "C4Skirt" };
            const float inner = C4Config.HalfWorld;
            const float outer = 380f;
            float y = C4Config.BaseY - 0.05f;
            var verts = new List<Vector3>();
            var cols = new List<Color>();
            var tris = new List<int>();
            AddSkirtQuad(verts, cols, tris, new Vector3(-inner, y, -inner), new Vector3(-inner, y, inner),
                new Vector3(-outer, y, -outer), new Vector3(-outer, y, outer));
            AddSkirtQuad(verts, cols, tris, new Vector3(inner, y, inner), new Vector3(inner, y, -inner),
                new Vector3(outer, y, outer), new Vector3(outer, y, -outer));
            AddSkirtQuad(verts, cols, tris, new Vector3(inner, y, -inner), new Vector3(-inner, y, -inner),
                new Vector3(outer, y, -outer), new Vector3(-outer, y, -outer));
            AddSkirtQuad(verts, cols, tris, new Vector3(-inner, y, inner), new Vector3(inner, y, inner),
                new Vector3(-outer, y, outer), new Vector3(outer, y, outer));
            _skirtMesh.SetVertices(verts);
            _skirtMesh.SetColors(cols);
            _skirtMesh.SetTriangles(tris, 0, true);
            _skirtMesh.RecalculateNormals();
            mf.sharedMesh = _skirtMesh;
            _skirtMat = LoadTerrainMaterial();
            _skirtRenderer.sharedMaterial = _skirtMat;
        }

        static void AddSkirtQuad(List<Vector3> v, List<Color> c, List<int> t,
            Vector3 a, Vector3 b, Vector3 cOuter, Vector3 dOuter)
        {
            int i = v.Count;
            v.Add(a); v.Add(b); v.Add(cOuter); v.Add(dOuter);
            var col = new Color(0.12f, Mathf.Clamp01(4f / 90f), 0f, 1f);
            c.Add(col); c.Add(col); c.Add(col); c.Add(col);
            t.Add(i); t.Add(i + 2); t.Add(i + 1);
            t.Add(i + 1); t.Add(i + 2); t.Add(i + 3);
        }
    }
}
