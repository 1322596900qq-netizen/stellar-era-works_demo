using System.Collections.Generic;
using PathfindingV8.Core;
using UnityEngine;
using UnityEngine.Rendering;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// 真实连续路带渲染与空间吸附组件（与 4m/Chunk 土壤网格解耦）：
    /// - 主干环路与十字大道：双车道 7.0m 宽（带中线草隙与双道车辙程序化贴图）；
    /// - 外围支路：单车道 3.5m 宽（带单道车辙程序化贴图）；
    /// - 路带贴合地表高度 Field.SampleWorld(x, z) + 0.12m，彻底消除锯齿方块马路；
    /// - 同时提供 TryGetRoadSnap(nodeId, out posXZ, out width)，供 PathV8VillagerView 在道路不占满整格时
    ///   将行人平滑吸附到真实路带中心线并按双道靠右偏移通行。
    /// </summary>
    public sealed class PathV8RoadRibbonMesh : MonoBehaviour
    {
        public const float DoubleLaneWidthM = 7.0f;
        public const float SingleLaneWidthM = 3.5f;

        FlatChunkGridSpace _space;
        PathV8HeightField _hf;
        MeshFilter _mfDouble, _mfSingle;
        Material _matDouble, _matSingle;

        readonly Dictionary<int, (Vector3 snapXZ, float width)> _cellSnap = new Dictionary<int, (Vector3, float)>(2048);

        public void Build(FlatChunkGridSpace space, PathV8HeightField hf)
        {
            _space = space;
            _hf = hf;

            _matDouble = CreateRoadMaterial(isDouble: true);
            _matSingle = CreateRoadMaterial(isDouble: false);

            _mfDouble = CreateLayer("Roads_Double7m", _matDouble);
            _mfSingle = CreateLayer("Roads_Single3_5m", _matSingle);
            Rebuild();
        }

        MeshFilter CreateLayer(string name, Material mat)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = new Mesh { name = name, indexFormat = IndexFormat.UInt32 };
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = true;
            return mf;
        }

        public bool TryGetRoadSnap(int nodeId, out Vector3 snapXZ, out float width)
        {
            if (_cellSnap.TryGetValue(nodeId, out var info))
            {
                snapXZ = info.snapXZ;
                width = info.width;
                return true;
            }
            snapXZ = Vector3.zero;
            width = 0f;
            return false;
        }

        public void Rebuild()
        {
            if (_space == null || _hf == null) return;
            _cellSnap.Clear();

            int gw = _space.GridW;
            int center = gw / 2;
            float cs = PathV8VisualScale.ChunkMeters;

            var dVerts = new List<Vector3>(4096);
            var dUvs = new List<Vector2>(4096);
            var dTris = new List<int>(8192);

            var sVerts = new List<Vector3>(4096);
            var sUvs = new List<Vector2>(4096);
            var sTris = new List<int>(8192);

            // 1) 双车道 7.0m：内环 (r=26 chunks)、外环 (r=46 chunks) 及东西/南北十字主干道
            AppendRing(center, 26f, 96, DoubleLaneWidthM, 0.14f, dVerts, dUvs, dTris);
            AppendRing(center, 46f, 128, DoubleLaneWidthM, 0.14f, dVerts, dUvs, dTris);
            AppendLine(center * cs, 20 * cs, center * cs, (gw - 20) * cs, DoubleLaneWidthM, 0.15f, dVerts, dUvs, dTris);
            AppendLine(20 * cs, center * cs, (gw - 20) * cs, center * cs, DoubleLaneWidthM, 0.15f, dVerts, dUvs, dTris);

            // 2) 单车道 3.5m：连接外围四区的四条支路（与 TownGenerator7Zones 同源坐标）
            AppendLine(60 * cs, 46 * cs, 190 * cs, 46 * cs, SingleLaneWidthM, 0.11f, sVerts, sUvs, sTris);
            AppendLine(60 * cs, 204 * cs, 190 * cs, 204 * cs, SingleLaneWidthM, 0.11f, sVerts, sUvs, sTris);
            AppendLine(46 * cs, 70 * cs, 46 * cs, 180 * cs, SingleLaneWidthM, 0.11f, sVerts, sUvs, sTris);
            AppendLine(204 * cs, 70 * cs, 204 * cs, 180 * cs, SingleLaneWidthM, 0.11f, sVerts, sUvs, sTris);

            UploadMesh(_mfDouble.sharedMesh, dVerts, dUvs, dTris);
            UploadMesh(_mfSingle.sharedMesh, sVerts, sUvs, sTris);
        }

        void AppendRing(int centerChunk, float radiusChunks, int segments, float widthM, float yLift,
            List<Vector3> verts, List<Vector2> uvs, List<int> tris)
        {
            float cs = PathV8VisualScale.ChunkMeters;
            float cxW = centerChunk * cs;
            float czW = centerChunk * cs;
            float rW = radiusChunks * cs;

            var pts = new List<Vector2>(segments + 1);
            for (int i = 0; i <= segments; i++)
            {
                float a = (i / (float)segments) * Mathf.PI * 2f;
                pts.Add(new Vector2(cxW + Mathf.Cos(a) * rW, czW + Mathf.Sin(a) * rW));
            }
            AppendRibbon(pts, widthM, yLift, verts, uvs, tris);
        }

        void AppendLine(float x0, float z0, float x1, float z1, float widthM, float yLift,
            List<Vector3> verts, List<Vector2> uvs, List<int> tris)
        {
            float len = Mathf.Sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0));
            int steps = Mathf.Max(2, Mathf.CeilToInt(len / 10f));
            var pts = new List<Vector2>(steps + 1);
            for (int s = 0; s <= steps; s++)
            {
                float t = s / (float)steps;
                pts.Add(new Vector2(Mathf.Lerp(x0, x1, t), Mathf.Lerp(z0, z1, t)));
            }
            AppendRibbon(pts, widthM, yLift, verts, uvs, tris);
        }

        void AppendRibbon(List<Vector2> pts, float widthM, float yLift,
            List<Vector3> verts, List<Vector2> uvs, List<int> tris)
        {
            float halfW = widthM * 0.5f;
            float cs = PathV8VisualScale.ChunkMeters;
            int gw = _space.GridW;
            float distAcc = 0f;
            int runStart = -1;

            for (int i = 0; i < pts.Count; i++)
            {
                Vector2 p = pts[i];
                int cx = Mathf.Clamp(Mathf.RoundToInt(p.x / cs), 0, gw - 1);
                int cy = Mathf.Clamp(Mathf.RoundToInt(p.y / cs), 0, gw - 1);
                int nid = _space.Idx(cx, cy);

                // 若该格在 50s/110s 道路降级事件中已被拆成草地，则实时断开路带，与逻辑寻路严格一致
                bool activeRoad = _space.GetTerrain(nid) == TerrainType.Road;
                if (!activeRoad)
                {
                    runStart = -1;
                    continue;
                }

                if (!_cellSnap.TryGetValue(nid, out var prevInfo) || widthM >= prevInfo.width)
                    _cellSnap[nid] = (new Vector3(p.x, 0f, p.y), widthM);

                Vector2 prev = pts[Mathf.Max(0, i - 1)];
                Vector2 next = pts[Mathf.Min(pts.Count - 1, i + 1)];
                Vector2 tang = next - prev;
                if (tang.sqrMagnitude < 1e-4f) tang = Vector2.right;
                tang.Normalize();
                Vector2 right = new Vector2(-tang.y, tang.x);

                if (i > 0) distAcc += Vector2.Distance(p, pts[i - 1]);

                Vector2 lp = p - right * halfW;
                Vector2 rp = p + right * halfW;
                float ly = _hf.SampleWorld(lp.x, lp.y) + yLift;
                float ry = _hf.SampleWorld(rp.x, rp.y) + yLift;

                int vIdx = verts.Count;
                verts.Add(new Vector3(lp.x, ly, lp.y));
                verts.Add(new Vector3(rp.x, ry, rp.y));
                uvs.Add(new Vector2(0f, distAcc / 12f));
                uvs.Add(new Vector2(1f, distAcc / 12f));

                if (runStart >= 0)
                {
                    int b = vIdx - 2;
                    tris.Add(b); tris.Add(b + 1); tris.Add(b + 2);
                    tris.Add(b + 1); tris.Add(b + 3); tris.Add(b + 2);
                }
                else
                {
                    runStart = vIdx;
                }
            }
        }

        static void UploadMesh(Mesh mesh, List<Vector3> verts, List<Vector2> uvs, List<int> tris)
        {
            mesh.Clear();
            mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }

        static Material CreateRoadMaterial(bool isDouble)
        {
            var tex = new Texture2D(128, 128, TextureFormat.RGBA32, true)
            {
                wrapModeU = TextureWrapMode.Clamp,
                wrapModeV = TextureWrapMode.Repeat,
                filterMode = FilterMode.Bilinear
            };
            Color baseCol = isDouble ? new Color(0.55f, 0.42f, 0.26f) : new Color(0.64f, 0.50f, 0.33f);
            Color edgeCol = new Color(0.32f, 0.25f, 0.16f);
            Color rutCol = new Color(0.42f, 0.31f, 0.19f);
            Color grassMid = new Color(0.48f, 0.54f, 0.34f);

            var cols = new Color[128 * 128];
            for (int y = 0; y < 128; y++)
            for (int x = 0; x < 128; x++)
            {
                float n = (((x * 37 + y * 53) & 15) / 15f - 0.5f) * 0.06f;
                Color c = new Color(baseCol.r + n, baseCol.g + n * 0.85f, baseCol.b + n * 0.6f, 1f);
                if (x < 7 || x >= 121) c = Color.Lerp(c, edgeCol, 0.42f);
                if (isDouble)
                {
                    if (x >= 60 && x < 68) c = Color.Lerp(c, grassMid, 0.34f);
                    if ((x >= 22 && x < 27) || (x >= 42 && x < 47) || (x >= 81 && x < 86) || (x >= 101 && x < 106))
                        c = Color.Lerp(c, rutCol, 0.28f);
                }
                else
                {
                    if ((x >= 36 && x < 42) || (x >= 86 && x < 92))
                        c = Color.Lerp(c, rutCol, 0.25f);
                }
                cols[y * 128 + x] = c;
            }
            tex.SetPixels(cols);
            tex.Apply(true);

            var shader = Shader.Find("Standard") ?? Shader.Find("Diffuse");
            var mat = new Material(shader) { mainTexture = tex };
            if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.08f);
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.08f);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0f);
            return mat;
        }
    }
}
