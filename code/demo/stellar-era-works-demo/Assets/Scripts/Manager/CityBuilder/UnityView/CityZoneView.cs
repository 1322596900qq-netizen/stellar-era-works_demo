using System.Collections.Generic;
using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 分区可视化：半透明填充 + 描边 + 顶点/非法边报红；草稿黄色、已确认住宅绿色、伐木区深绿。
    /// </summary>
    public sealed class CityZoneView : MonoBehaviour
    {
        CityZoneManager _zones;
        Transform _root;

        Material _fillRes, _fillTree, _fillDraft, _fillInvalid;
        Material _lineRes, _lineTree, _lineDraft, _lineInvalid, _lineSelected;
        Material _vertexMat;

        public static CityZoneView Create(Transform parent, CityZoneManager zones)
        {
            var go = new GameObject("CityZones");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<CityZoneView>();
            v.Init(zones);
            return v;
        }

        void Init(CityZoneManager zones)
        {
            _zones = zones;
            _root = new GameObject("ZoneRoot").transform;
            _root.SetParent(transform, false);

            _fillRes = MakeMat("ZoneFillRes", new Color(0.24f, 0.85f, 0.42f, 0.18f));
            _fillTree = MakeMat("ZoneFillTree", new Color(0.12f, 0.55f, 0.28f, 0.30f));
            _fillDraft = MakeMat("ZoneFillDraft", new Color(1f, 0.78f, 0.18f, 0.24f));
            _fillInvalid = MakeMat("ZoneFillInvalid", new Color(1f, 0.22f, 0.16f, 0.30f));

            _lineRes = MakeMat("ZoneLineRes", new Color(0.35f, 1f, 0.55f, 0.95f));
            _lineTree = MakeMat("ZoneLineTree", new Color(0.35f, 0.9f, 0.45f, 0.9f));
            _lineDraft = MakeMat("ZoneLineDraft", new Color(1f, 0.85f, 0.3f, 0.95f));
            _lineInvalid = MakeMat("ZoneLineInvalid", new Color(1f, 0.2f, 0.15f, 1f));
            _lineSelected = MakeMat("ZoneLineSelected", new Color(1f, 1f, 1f, 0.95f));
            _vertexMat = MakeMat("ZoneVertex", new Color(1f, 0.95f, 0.55f, 1f));
        }

        static Material MakeMat(string name, Color c)
        {
            var m = new Material(Shader.Find("Sprites/Default")) { name = name };
            m.color = c;
            return m;
        }

        public void RebuildIfDirty()
        {
            if (_zones != null && _zones.Dirty)
            {
                _zones.Dirty = false;
                Rebuild();
            }
        }

        public void Rebuild()
        {
            for (int i = _root.childCount - 1; i >= 0; i--)
            {
                DestroyImmediate(_root.GetChild(i).gameObject);
            }

            for (int i = 0; i < _zones.Zones.Count; i++)
            {
                var z = _zones.Zones[i];
                bool selected = _zones.SelectedId == z.Id;
                BuildZone(z, z.Kind == ZoneKind.Residential ? _fillRes : _fillTree, z.Invalid ? _fillInvalid : null,
                    z.Kind == ZoneKind.Residential ? _lineRes : _lineTree, selected, 0.04f);
            }

            if (_zones.Draft != null)
            {
                BuildZone(_zones.Draft, _fillDraft, _zones.Draft.Invalid ? _fillInvalid : null,
                    _lineDraft, true, 0.045f);
            }
        }

        void BuildZone(ZonePolygon z, Material fill, Material fillOverride, Material line, bool selected, float lift)
        {
            var pts = z.Pts;
            if (pts.Count < 2) return;

            if (pts.Count >= 3)
            {
                var mb = new MeshBuilder();
                var tris = CityGeometry.Triangulate(pts);
                // 大区域直接铺 4 个顶点会让填充面变成一块斜平面，把路面切穿/盖住；
                // 这里把每个三角形细分到 16m 以内再采样地形高度，填充面就贴合起伏。
                for (int i = 0; i < tris.Count; i += 3)
                {
                    EmitSubTri(mb, pts[tris[i]], pts[tris[i + 1]], pts[tris[i + 2]], lift, 6);
                }
                CreateMesh("ZoneFill", mb, fillOverride ?? fill);
            }

            var outline = new MeshBuilder();
            int n = pts.Count;
            for (int i = 0; i < n; i++)
            {
                Vector2 a = pts[i], b = pts[(i + 1) % pts.Count];
                if (z.BadEdges.Contains(i))
                {
                    CityRoadView.Ribbon(outline, a, b, 1.1f, lift + 0.02f);
                }
                else
                {
                    CityRoadView.Ribbon(outline, a, b, selected ? 1.0f : 0.6f, lift + 0.02f);
                }
            }
            if (n == 1) outline.Verts.Add(new Vector3(pts[0].x, CityHeightField.Sample(pts[0]) + lift, pts[0].y));
            CreateMesh("ZoneOutline", outline, z.BadEdges.Count > 0 ? _lineInvalid : (selected ? _lineSelected : line));

            // 顶点标记（草稿/选中区域才画，避免遮挡）
            if (z.IsDraft || selected)
            {
                var vm = new MeshBuilder();
                for (int i = 0; i < n; i++)
                {
                    CityRoadView.Disc(vm, pts[i], 1.7f, lift + 0.05f, 10);
                }
                CreateMesh("ZoneVerts", vm, z.Invalid ? _lineInvalid : _vertexMat);
            }
        }

        /// <summary>递归细分三角形并逐顶点贴地。Triangulate 为 (x,z) 逆时针，需反序才能朝 +Y。</summary>
        void EmitSubTri(MeshBuilder mb, Vector2 a, Vector2 b, Vector2 c, float lift, int depth)
        {
            if (depth <= 0 || MaxEdgeLen(a, b, c) <= 16f)
            {
                int i0 = mb.Verts.Count;
                AddGroundVert(mb, a, lift);
                AddGroundVert(mb, b, lift);
                AddGroundVert(mb, c, lift);
                mb.Tris.Add(i0 + 2);
                mb.Tris.Add(i0 + 1);
                mb.Tris.Add(i0);
                return;
            }
            Vector2 ab = (a + b) * 0.5f;
            Vector2 bc = (b + c) * 0.5f;
            Vector2 ca = (c + a) * 0.5f;
            EmitSubTri(mb, a, ab, ca, lift, depth - 1);
            EmitSubTri(mb, ab, b, bc, lift, depth - 1);
            EmitSubTri(mb, ca, bc, c, lift, depth - 1);
            EmitSubTri(mb, ab, bc, ca, lift, depth - 1);
        }

        void AddGroundVert(MeshBuilder mb, Vector2 p, float lift)
        {
            mb.Verts.Add(new Vector3(p.x, CityHeightField.Sample(p) + lift, p.y));
            mb.Uvs.Add(Vector2.zero);
        }

        static float MaxEdgeLen(Vector2 a, Vector2 b, Vector2 c)
        {
            float ab = (a - b).sqrMagnitude;
            float bc = (b - c).sqrMagnitude;
            float ca = (c - a).sqrMagnitude;
            return Mathf.Sqrt(Mathf.Max(ab, Mathf.Max(bc, ca)));
        }

        void CreateMesh(string name, MeshBuilder mb, Material mat)
        {
            if (mb.Verts.Count == 0) return;
            var go = new GameObject(name);
            go.transform.SetParent(_root, false);
            var mesh = new Mesh { name = name + "Mesh" };
            mesh.SetVertices(mb.Verts);
            mesh.SetTriangles(mb.Tris, 0);
            mesh.SetUVs(0, mb.Uvs);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }
    }
}
