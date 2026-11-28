using C4Blast.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>
    /// C4 demo 地表视图：主地形网格 + 砂石层 + 外围草裙 + SDF 山体等值面。
    /// 顶点色按 ExcavationTerrain 着色器约定编码：r=土壤量，g=坡度/90。
    /// </summary>
    public sealed class C4TerrainView : MonoBehaviour
    {
        C4Simulation _sim;
        MeshFilter _terrainFilter, _rubbleFilter, _sdfFilter;
        MeshRenderer _terrainRenderer, _rubbleRenderer, _sdfRenderer;
        Mesh _terrainMesh, _rubbleMesh, _sdfMesh, _skirtMesh;
        Material _terrainMat, _rubbleMat, _sdfMat;
        readonly C4SurfaceNets _surfaceNets = new C4SurfaceNets();

        Vector3[] _tVerts, _tNorms;
        Color[] _tCols;
        Vector3[] _rVerts;
        Color[] _rCols;
        readonly System.Collections.Generic.List<int> _rTris = new System.Collections.Generic.List<int>(C4Config.GridN * C4Config.GridN * 6);
        readonly System.Collections.Generic.List<int> _tTris = new System.Collections.Generic.List<int>(C4Config.GridN * C4Config.GridN * 6);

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
            _terrainRenderer.sharedMaterial = _terrainMat;

            var rubbleGo = new GameObject("C4_Rubble");
            rubbleGo.transform.SetParent(transform, false);
            _rubbleFilter = rubbleGo.AddComponent<MeshFilter>();
            _rubbleRenderer = rubbleGo.AddComponent<MeshRenderer>();
            _rubbleRenderer.shadowCastingMode = ShadowCastingMode.On;
            _rubbleMesh = new Mesh { name = "C4Rubble", indexFormat = IndexFormat.UInt32 };
            _rubbleFilter.sharedMesh = _rubbleMesh;
            _rubbleMat = LoadTerrainMaterial();
            if (_rubbleMat != null) _rubbleMat.name = "C4_RubbleMat";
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

            BuildSkirt();
            RebuildAll(true);
        }

        Material LoadTerrainMaterial()
        {
            var baseMat = Resources.Load<Material>("Foundation/ExcavationTerrain");
            if (baseMat != null)
            {
                var m = new Material(baseMat) { name = "C4_TerrainMat" };
                m.SetFloat("_ShowOverlay", 0f);
                m.SetFloat("_CellSize", C4Config.Cell);
                return m;
            }
            var sh = Shader.Find("StellarEra/ExcavationTerrain");
            if (sh == null) sh = Shader.Find("Standard");
            return new Material(sh);
        }

        Material LoadSdfMaterial()
        {
            var baseMat = Resources.Load<Material>("Foundation/V83Terrain");
            if (baseMat != null) return new Material(baseMat) { name = "C4_SdfMat" };
            var sh = Shader.Find("ExcavationV83/Terrain");
            return sh != null ? new Material(sh) : LoadTerrainMaterial();
        }

        public void SetSceneType(C4SceneType scene)
        {
            if (_sdfMat == null) return;
            _sdfMat.SetFloat("_IsRock", scene == C4SceneType.HardRock ? 1f : 0f);
            _sdfMat.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
        }

        public void RebuildAll(bool force)
        {
            _tVerts ??= new Vector3[C4Config.VN * C4Config.VN];
            _tNorms ??= new Vector3[C4Config.VN * C4Config.VN];
            _tCols ??= new Color[C4Config.VN * C4Config.VN];
            RebuildTerrain();
            RebuildRubble();
            if (force || _sim.Terrain.SdfDirty) RebuildSdf();
            _sim.Terrain.ClearDirty();
        }

        void BuildTriangleIndicesOnce()
        {
        }

        void RebuildTerrain()
        {
            if (_terrainMesh == null) return;
            var th = _sim.Terrain.BaseH;
            bool mountain = _sim.Terrain.IsMountainScene;
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int i = C4Config.VIdx(x, z);
                    float wx = C4Config.G2WX(x), wz = C4Config.G2WZ(z);
                    float y = th[i];
                    float soil = Mathf.Clamp01(_sim.Terrain.CraterAmt[i] * 2.2f);
                    if (mountain)
                    {
                        float r2 = C4Config.MountainR2(wx, wz);
                        // 山体深区按岩石着色；山脚外圈保留草色，避免出现一圈焦橙色的烧烤痕
                        if (r2 < 0.95f) soil = 1f;
                    }
                    _tVerts[i] = new Vector3(wx, y, wz);
                    float hL = th[C4Config.VIdx(Mathf.Max(0, x - 1), z)];
                    float hR = th[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), z)];
                    float hD = th[C4Config.VIdx(x, Mathf.Max(0, z - 1))];
                    float hU = th[C4Config.VIdx(x, Mathf.Min(C4Config.GridN, z + 1))];
                    float slopeDeg = Mathf.Atan(Mathf.Sqrt(
                        Mathf.Pow((hR - hL) / (2f * C4Config.Cell), 2f) +
                        Mathf.Pow((hU - hD) / (2f * C4Config.Cell), 2f))) * Mathf.Rad2Deg;
                    if (soil > 0.5f) slopeDeg = Mathf.Max(slopeDeg, 46f);
                    _tCols[i] = new Color(soil, Mathf.Clamp01(slopeDeg / 90f), 0f, 1f);
                }
            }
            // 山体足迹内不铺 2D 地形：该区域完全由 3D SDF 网格呈现，避免两层地表互相穿插
            RebuildTerrainIndices(mountain);
            _terrainMesh.Clear();
            _terrainMesh.indexFormat = IndexFormat.UInt32;
            _terrainMesh.SetVertices(_tVerts);
            _terrainMesh.SetTriangles(_tTris, 0, true);
            _terrainMesh.RecalculateNormals();
            _terrainMesh.RecalculateBounds();
            _terrainMesh.colors = _tCols;
        }

        void RebuildTerrainIndices(bool skipMountain)
        {
            _tTris.Clear();
            for (int z = 0; z < C4Config.GridN; z++)
            {
                for (int x = 0; x < C4Config.GridN; x++)
                {
                    if (skipMountain && C4Config.InMountainDeep(
                            C4Config.G2WX(x) + C4Config.Cell * 0.5f, C4Config.G2WZ(z) + C4Config.Cell * 0.5f))
                        continue;
                    int i00 = C4Config.VIdx(x, z);
                    int i10 = C4Config.VIdx(x + 1, z);
                    int i01 = C4Config.VIdx(x, z + 1);
                    int i11 = C4Config.VIdx(x + 1, z + 1);
                    _tTris.Add(i00); _tTris.Add(i01); _tTris.Add(i10);
                    _tTris.Add(i10); _tTris.Add(i01); _tTris.Add(i11);
                }
            }
        }

        void RebuildRubble()
        {
            if (_rubbleMesh == null) return;
            var terr = _sim.Terrain;
            if (_rVerts == null) { _rVerts = new Vector3[C4Config.VN * C4Config.VN]; _rCols = new Color[C4Config.VN * C4Config.VN]; }

            float[] smoothH = new float[C4Config.VN * C4Config.VN];
            for (int z = 0; z < C4Config.VN; z++)
            {
                for (int x = 0; x < C4Config.VN; x++)
                {
                    int i = C4Config.VIdx(x, z);
                    // 3×3 高斯加权平滑，消掉 2m 网格堆土的台阶硬边（不修改仿真数据，100% 保持体积守恒）
                    float hs = terr.RubbleH[i] * 4f;
                    hs += (terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), z)] + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), z)]
                         + terr.RubbleH[C4Config.VIdx(x, Mathf.Max(0, z - 1))] + terr.RubbleH[C4Config.VIdx(x, Mathf.Min(C4Config.GridN, z + 1))]) * 2f;
                    hs += terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), Mathf.Max(0, z - 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), Mathf.Max(0, z - 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), Mathf.Min(C4Config.GridN, z + 1))]
                        + terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), Mathf.Min(C4Config.GridN, z + 1))];
                    float hSmooth = hs / 16f;
                    smoothH[i] = hSmooth;

                    // 关键修复：无土的外圈顶点压入地表下方 -0.14m，让散土边缘自然斜插进草地，彻底消除方格锯齿边！
                    float yOff = hSmooth > 0.015f ? (hSmooth + 0.015f) : -0.14f;
                    _rVerts[i] = new Vector3(C4Config.G2WX(x), terr.EffFloor[i] + yOff, C4Config.G2WZ(z));

                    float hL = terr.RubbleH[C4Config.VIdx(Mathf.Max(0, x - 1), z)];
                    float hR = terr.RubbleH[C4Config.VIdx(Mathf.Min(C4Config.GridN, x + 1), z)];
                    float hD = terr.RubbleH[C4Config.VIdx(x, Mathf.Max(0, z - 1))];
                    float hU = terr.RubbleH[C4Config.VIdx(x, Mathf.Min(C4Config.GridN, z + 1))];
                    float slope = Mathf.Clamp01(Mathf.Sqrt(
                        Mathf.Pow((hR - hL) / (2f * C4Config.Cell), 2f) +
                        Mathf.Pow((hU - hD) / (2f * C4Config.Cell), 2f)) * 1.4f);
                    _rCols[i] = new Color(1f, 0.10f + slope * 0.55f, 0f, 1f);
                }
            }

            _rTris.Clear();
            bool mountain = terr.IsMountainScene;
            for (int z = 0; z < C4Config.GridN; z++)
            {
                for (int x = 0; x < C4Config.GridN; x++)
                {
                    int i00 = C4Config.VIdx(x, z), i10 = C4Config.VIdx(x + 1, z);
                    int i01 = C4Config.VIdx(x, z + 1), i11 = C4Config.VIdx(x + 1, z + 1);
                    // 只要 4 个角点中有任意一点有散土，就输出该格过渡裙边（外侧角点已压入地下，自然收口成平滑曲线）
                    if (smoothH[i00] < 0.015f && smoothH[i10] < 0.015f && smoothH[i01] < 0.015f && smoothH[i11] < 0.015f)
                        continue;
                    if (mountain && C4Config.InMountain(
                            C4Config.G2WX(x) + C4Config.Cell * 0.5f, C4Config.G2WZ(z) + C4Config.Cell * 0.5f))
                        continue;
                    _rTris.Add(i00); _rTris.Add(i01); _rTris.Add(i10);
                    _rTris.Add(i10); _rTris.Add(i01); _rTris.Add(i11);
                }
            }
            _rubbleMesh.Clear();
            _rubbleMesh.indexFormat = IndexFormat.UInt32;
            _rubbleMesh.SetVertices(_rVerts);
            _rubbleMesh.SetColors(_rCols);
            _rubbleMesh.SetTriangles(_rTris, 0, true);
            _rubbleMesh.RecalculateNormals();
            _rubbleMesh.RecalculateBounds();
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
            var mr = go.AddComponent<MeshRenderer>();
            mr.shadowCastingMode = ShadowCastingMode.Off;
            _skirtMesh = new Mesh { name = "C4Skirt" };
            const float inner = C4Config.HalfWorld;
            const float outer = 380f;
            float y = C4Config.BaseY - 0.05f;
            var verts = new System.Collections.Generic.List<Vector3>();
            var cols = new System.Collections.Generic.List<Color>();
            var tris = new System.Collections.Generic.List<int>();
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
            mr.sharedMaterial = LoadTerrainMaterial();
        }

        static void AddSkirtQuad(System.Collections.Generic.List<Vector3> v, System.Collections.Generic.List<Color> c,
            System.Collections.Generic.List<int> t, Vector3 a, Vector3 b, Vector3 cOuter, Vector3 dOuter)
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
