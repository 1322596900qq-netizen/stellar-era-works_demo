using System.Collections.Generic;
using UnityEngine;
using CityBuilder.Core;
using CityBuilder.UnityView;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>贴路多边形规划区与 BSP 有机农田表现，支持 5 种可视化视图模式。</summary>
    public sealed class EvoZoneAndFarmView : MonoBehaviour
    {
        EvoSimulation _sim;
        EvoViewMode _lastMode = EvoViewMode.Normal;

        MeshFilter _zoneFillMf, _zoneLineMf, _farmFillMf, _farmFurrowMf, _draftMf;
        Mesh _zoneFillMesh, _zoneLineMesh, _farmFillMesh, _farmFurrowMesh, _draftMesh;
        Material _vertexColorMat, _draftMat;

        public static EvoZoneAndFarmView Create(Transform parent, EvoSimulation sim)
        {
            var go = new GameObject("EvoZonesAndFarms");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<EvoZoneAndFarmView>();
            v.Init(sim);
            return v;
        }

        void Init(EvoSimulation sim)
        {
            _sim = sim;
            _vertexColorMat = new Material(Shader.Find("Sprites/Default")) { name = "EvoZoneVertColorMat" };
            _vertexColorMat.color = Color.white;
            _draftMat = new Material(Shader.Find("Sprites/Default")) { name = "EvoZoneDraftMat" };
            _draftMat.color = new Color(1f, 0.82f, 0.2f, 0.45f);

            _zoneFillMf = MakeObj("ZoneFills", _vertexColorMat, out _zoneFillMesh);
            _zoneLineMf = MakeObj("ZoneOutlines", _vertexColorMat, out _zoneLineMesh);
            _farmFillMf = MakeObj("FarmPlots", _vertexColorMat, out _farmFillMesh);
            _farmFurrowMf = MakeObj("FarmFurrows", _vertexColorMat, out _farmFurrowMesh);
            _draftMf = MakeObj("DraftZone", _draftMat, out _draftMesh);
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
            bool modeChanged = _lastMode != mode;
            if (_sim.ZonesDirty || modeChanged)
            {
                _sim.ZonesDirty = false;
                RebuildZones(mode);
            }
            if (_sim.FarmsDirty || modeChanged)
            {
                _sim.FarmsDirty = false;
                RebuildFarms(mode);
            }
            _lastMode = mode;
        }

        void RebuildZones(EvoViewMode mode)
        {
            var fill = new MeshBuilder();
            var line = new MeshBuilder();
            bool planEmphasis = (mode == EvoViewMode.Plan || mode == EvoViewMode.Category);
            float fillMul = planEmphasis ? 1.8f : 0.75f;
            float lineW = planEmphasis ? 1.35f : 0.7f;

            for (int i = 0; i < _sim.Zones.Count; i++)
            {
                EvoZone z = _sim.Zones[i];
                if (z.Pts.Count < 3) continue;
                Color fc = ZoneFillColor(z.Kind, z.Migrating);
                fc.a = Mathf.Clamp01(fc.a * fillMul);
                Color lc = ZoneLineColor(z.Kind, z.Migrating);

                EmitFilledPolygon(fill, z.Pts, 0.04f, fc);
                for (int k = 0; k < z.Pts.Count; k++)
                {
                    Vector2 a = z.Pts[k];
                    Vector2 b = z.Pts[(k + 1) % z.Pts.Count];
                    EmitColoredRibbon(line, a, b, lineW, 0.06f, lc);
                }
            }

            ApplyColored(_zoneFillMesh, fill);
            ApplyColored(_zoneLineMesh, line);

            var draft = new MeshBuilder();
            if (_sim.DraftZone != null && _sim.DraftZone.Pts.Count > 0)
            {
                var pts = _sim.DraftZone.Pts;
                if (pts.Count >= 3)
                    EmitFilledPolygon(draft, pts, 0.09f, new Color(1f, 0.82f, 0.2f, 0.28f));
                for (int k = 0; k < pts.Count; k++)
                {
                    EvoRoadView.FlatDisc(draft, pts[k], 2.4f, 0.15f, 10);
                    if (pts.Count >= 2 && (k + 1 < pts.Count || pts.Count >= 3))
                    {
                        Vector2 a = pts[k];
                        Vector2 b = pts[(k + 1) % pts.Count];
                        EvoRoadView.FlatRibbon(draft, a, b, 1.2f, 0.12f);
                    }
                }
            }
            ApplyPlain(_draftMesh, draft);
        }

        void RebuildFarms(EvoViewMode mode)
        {
            var fill = new MeshBuilder();
            var furrows = new MeshBuilder();

            for (int i = 0; i < _sim.Farms.Count; i++)
            {
                EvoFarm fm = _sim.Farms[i];
                if (fm.Pts.Count < 3) continue;

                float plowT = Mathf.Clamp01(fm.PlowProgress / 100f);
                if (plowT <= 0.01f) continue;

                Color baseCol = Color.Lerp(new Color(0.45f, 0.36f, 0.22f, 1f), fm.FillColor, plowT);
                if (fm.Migrating)
                {
                    float fade = Mathf.Clamp01(fm.HarvestLeft / 100f);
                    baseCol = Color.Lerp(new Color(0.50f, 0.44f, 0.30f, 0.55f), baseCol, fade);
                }
                if (mode == EvoViewMode.Category)
                    baseCol = new Color(0.92f, 0.72f, 0.16f, 0.85f);

                var scaledPts = new List<Vector2>(fm.Pts.Count);
                float scale = 0.35f + 0.65f * plowT;
                for (int k = 0; k < fm.Pts.Count; k++)
                    scaledPts.Add(new Vector2(fm.X + (fm.Pts[k].x - fm.X) * scale, fm.Y + (fm.Pts[k].y - fm.Y) * scale));

                EmitFilledPolygon(fill, scaledPts, 0.055f, baseCol);

                float cos = Mathf.Cos(fm.FurrowAng), sin = Mathf.Sin(fm.FurrowAng);
                Vector2 dir = new Vector2(cos, sin);
                Vector2 perp = new Vector2(-sin, cos);
                float halfLen = Mathf.Max(6f, fm.W * 0.36f * scale);
                float halfSpan = Mathf.Max(4f, fm.H * 0.34f * scale);
                int rows = Mathf.Clamp(Mathf.FloorToInt(halfSpan / 3.2f), 2, 7);
                Vector2 center = new Vector2(fm.X, fm.Y);
                for (int r = -rows; r <= rows; r++)
                {
                    float offset = (r / (float)Mathf.Max(1, rows)) * halfSpan;
                    Vector2 p0 = center + perp * offset - dir * halfLen;
                    Vector2 p1 = center + perp * offset + dir * halfLen;
                    EmitColoredRibbon(furrows, p0, p1, 0.85f, 0.075f, fm.FurrowColor);
                }
            }

            ApplyColored(_farmFillMesh, fill);
            ApplyColored(_farmFurrowMesh, furrows);
        }

        static Color ZoneFillColor(EvoZoneKind kind, bool migrating)
        {
            if (migrating) return new Color(0.85f, 0.55f, 0.25f, 0.14f);
            switch (kind)
            {
                case EvoZoneKind.ResidentialMixed: return new Color(0.24f, 0.85f, 0.45f, 0.14f);
                case EvoZoneKind.ResourceTown: return new Color(0.22f, 0.72f, 0.92f, 0.18f);
                case EvoZoneKind.Farmland: return new Color(0.92f, 0.74f, 0.18f, 0.12f);
                case EvoZoneKind.Forestry: return new Color(0.12f, 0.58f, 0.26f, 0.18f);
                case EvoZoneKind.Quarry: return new Color(0.55f, 0.60f, 0.68f, 0.22f);
                default: return new Color(0.4f, 0.8f, 0.4f, 0.14f);
            }
        }

        static Color ZoneLineColor(EvoZoneKind kind, bool migrating)
        {
            if (migrating) return new Color(0.95f, 0.65f, 0.25f, 0.75f);
            switch (kind)
            {
                case EvoZoneKind.ResidentialMixed: return new Color(0.32f, 0.95f, 0.55f, 0.78f);
                case EvoZoneKind.ResourceTown: return new Color(0.32f, 0.85f, 1f, 0.82f);
                case EvoZoneKind.Farmland: return new Color(0.98f, 0.82f, 0.25f, 0.82f);
                case EvoZoneKind.Forestry: return new Color(0.22f, 0.82f, 0.36f, 0.80f);
                case EvoZoneKind.Quarry: return new Color(0.75f, 0.80f, 0.88f, 0.82f);
                default: return Color.white;
            }
        }

        static void EmitFilledPolygon(MeshBuilder mb, IList<Vector2> pts, float y, Color col)
        {
            List<int> tris = CityGeometry.Triangulate(pts);
            if (tris == null || tris.Count < 3) return;
            int baseIdx = mb.Verts.Count;
            for (int i = 0; i < pts.Count; i++)
            {
                mb.Verts.Add(new Vector3(pts[i].x, y, pts[i].y));
                mb.Uvs.Add(Vector2.zero);
                mb.Colors.Add(col);
            }
            for (int i = 0; i < tris.Count; i += 3)
            {
                mb.Tris.Add(baseIdx + tris[i + 2]);
                mb.Tris.Add(baseIdx + tris[i + 1]);
                mb.Tris.Add(baseIdx + tris[i]);
            }
        }

        static void EmitColoredRibbon(MeshBuilder mb, Vector2 a, Vector2 b, float width, float y, Color col)
        {
            float len = Vector2.Distance(a, b);
            if (len < 0.1f) return;
            Vector2 t = (b - a) / len;
            Vector2 side = new Vector2(-t.y, t.x) * (width * 0.5f);
            int s = mb.Verts.Count;
            Vector2 al = a + side, ar = a - side, bl = b + side, br = b - side;
            mb.Verts.Add(new Vector3(al.x, y, al.y));
            mb.Verts.Add(new Vector3(ar.x, y, ar.y));
            mb.Verts.Add(new Vector3(bl.x, y, bl.y));
            mb.Verts.Add(new Vector3(br.x, y, br.y));
            for (int i = 0; i < 4; i++) { mb.Uvs.Add(Vector2.zero); mb.Colors.Add(col); }
            mb.Tris.Add(s); mb.Tris.Add(s + 2); mb.Tris.Add(s + 1);
            mb.Tris.Add(s + 1); mb.Tris.Add(s + 2); mb.Tris.Add(s + 3);
        }

        static void ApplyColored(Mesh mesh, MeshBuilder mb)
        {
            mesh.Clear();
            if (mb.Verts.Count == 0) return;
            mesh.SetVertices(mb.Verts);
            mesh.SetTriangles(mb.Tris, 0);
            mesh.SetUVs(0, mb.Uvs);
            mesh.SetColors(mb.Colors);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }

        static void ApplyPlain(Mesh mesh, MeshBuilder mb)
        {
            mesh.Clear();
            if (mb.Verts.Count == 0) return;
            mesh.SetVertices(mb.Verts);
            mesh.SetTriangles(mb.Tris, 0);
            mesh.SetUVs(0, mb.Uvs);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }
    }
}
