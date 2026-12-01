using System.Collections.Generic;
using UnityEngine;
using SteamTrain.Core;

namespace SteamTrain.UnityView
{
    public enum RailBuildTool
    {
        View,
        Straight,
        Curve,
        Demolish
    }

    /// <summary>
    /// 交互式铁路铺设器：直轨/弯轨切换、单向单轨/双光轨并行、现实曲率坡度实时校验与 3D 虚影预览（1:1 复现 js/builder.js）。
    /// </summary>
    public sealed class SteamTrainBuilder : MonoBehaviour
    {
        public RailBuildTool Tool { get; private set; } = RailBuildTool.View;
        public bool DoubleLane = true;
        public bool FlipDir = false;
        public float BendBias = 0f; // 0=自动, 1=左弯, -1=右弯

        public string TelemetryText { get; private set; } = "";
        public int TelemetryKind { get; private set; } // 0=neutral, 1=valid, -1=invalid
        public bool HasStartAnchor => _startAnchor != null;

        struct Anchor
        {
            public float X, Y, Z;
            public RailNode Node;
            public Vector3? Tangent;
        }

        Camera _cam;
        SteamWorldTerrain _terrain;
        SteamRailNetwork _railNet;
        System.Action<string> _onToast;

        Anchor? _startAnchor;
        BezierValidationResult _lastVal;
        (Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3) _lastCtrl;

        GameObject _cursorRing, _startRing, _previewRoot;
        Material _matValid, _matInvalid, _matAmberPrev, _matCursorFree, _matCursorSnap;

        public static SteamTrainBuilder Create(Transform parent, Camera cam, SteamWorldTerrain terrain,
            SteamRailNetwork railNet, System.Action<string> onToast)
        {
            var go = new GameObject("SteamTrainBuilder");
            go.transform.SetParent(parent, false);
            var b = go.AddComponent<SteamTrainBuilder>();
            b.Init(cam, terrain, railNet, onToast);
            return b;
        }

        void Init(Camera cam, SteamWorldTerrain terrain, SteamRailNetwork railNet, System.Action<string> onToast)
        {
            _cam = cam;
            _terrain = terrain;
            _railNet = railNet;
            _onToast = onToast;

            _matValid      = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#38ff8c"), false);
            _matInvalid    = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ff465a"), false);
            _matAmberPrev  = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ffc84d"), false);
            _matCursorFree = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#38e8ff"), false);
            _matCursorSnap = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ffcc4d"), false);

            _cursorRing = CreateMarkerDisc("CursorRing", 3.6f, _matCursorFree);
            _startRing  = CreateMarkerDisc("StartRing",  4.2f, _matValid);
            _cursorRing.SetActive(false);
            _startRing.SetActive(false);

            _previewRoot = new GameObject("PreviewRoot");
            _previewRoot.transform.SetParent(transform, false);
        }

        GameObject CreateMarkerDisc(string name, float diameter, Material mat)
        {
            var g = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            g.name = name;
            g.transform.SetParent(transform, false);
            g.transform.localScale = new Vector3(diameter, 0.12f, diameter);
            Destroy(g.GetComponent<Collider>());
            g.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return g;
        }

        public void SetTool(RailBuildTool tool)
        {
            Tool = tool;
            CancelStart();
            _cursorRing.SetActive(tool == RailBuildTool.Straight || tool == RailBuildTool.Curve);
            if (tool == RailBuildTool.View) { TelemetryText = ""; TelemetryKind = 0; }
            else if (tool == RailBuildTool.Demolish) { TelemetryText = "左键点击任意「自建铁轨」即可拆除"; TelemetryKind = 0; }
            else { TelemetryText = $"已选{(tool == RailBuildTool.Straight ? "直轨" : "弯轨")}：左键点击车站喉区节点或平地设置起点"; TelemetryKind = 0; }
        }

        public void CancelStart()
        {
            _startAnchor = null;
            _lastVal = null;
            _startRing.SetActive(false);
            ClearPreview();
        }

        void ClearPreview()
        {
            for (int i = _previewRoot.transform.childCount - 1; i >= 0; i--)
                Destroy(_previewRoot.transform.GetChild(i).gameObject);
        }

        bool RaycastTerrain(out Vector3 hitPt)
        {
            hitPt = Vector3.zero;
            if (_cam == null || _terrain.TerrainCollider == null) return false;
            Ray ray = _cam.ScreenPointToRay(Input.mousePosition);
            if (_terrain.TerrainCollider.Raycast(ray, out RaycastHit hit, 1200f))
            {
                hitPt = hit.point;
                return true;
            }
            return false;
        }

        Anchor ResolveAnchor(Vector3 pt)
        {
            var near = _railNet.FindNodeNear(pt.x, pt.z, 7.0f);
            if (near != null)
            {
                return new Anchor
                {
                    X = near.X, Y = near.Y, Z = near.Z, Node = near,
                    Tangent = near.HasDir ? (Vector3?)new Vector3(near.DirX, 0f, near.DirZ).normalized : null
                };
            }
            float y = _terrain.GetHeight(pt.x, pt.z) + SteamTrainConfig.RailYOffset;
            return new Anchor { X = pt.x, Y = y, Z = pt.z, Node = null, Tangent = null };
        }

        public void TickInput(bool overUi)
        {
            if (Tool == RailBuildTool.View) return;

            if (!overUi && (Tool == RailBuildTool.Straight || Tool == RailBuildTool.Curve))
            {
                if (RaycastTerrain(out Vector3 hit))
                {
                    Anchor anc = ResolveAnchor(hit);
                    _cursorRing.SetActive(true);
                    _cursorRing.transform.position = new Vector3(anc.X, anc.Y + 0.25f, anc.Z);
                    _cursorRing.GetComponent<MeshRenderer>().sharedMaterial = anc.Node != null ? _matCursorSnap : _matCursorFree;

                    if (_startAnchor.HasValue) UpdatePreview(_startAnchor.Value, anc);
                }
            }

            if (!overUi && Input.GetMouseButtonDown(0))
            {
                if (!RaycastTerrain(out Vector3 hit)) return;
                if (Tool == RailBuildTool.Demolish)
                {
                    if (TryDemolishNear(hit.x, hit.z)) _onToast?.Invoke("已拆除自建铁轨");
                    else _onToast?.Invoke("附近没有可拆除的自建铁轨（车站基础站台受保护）");
                    return;
                }

                Anchor anc = ResolveAnchor(hit);
                if (!_startAnchor.HasValue)
                {
                    if (anc.Node == null && _terrain.IsWater(anc.X, anc.Z))
                    {
                        TelemetryText = "✗ 起点不能位于湖泊水域中";
                        TelemetryKind = -1;
                        return;
                    }
                    _startAnchor = anc;
                    _startRing.SetActive(true);
                    _startRing.transform.position = new Vector3(anc.X, anc.Y + 0.30f, anc.Z);
                    TelemetryText = anc.Node != null ? "起点已吸附道岔节点：点击终点位置铺设" : "起点已定：点击终点位置铺设";
                    TelemetryKind = 0;
                }
                else
                {
                    UpdatePreview(_startAnchor.Value, anc);
                    if (_lastVal != null && _lastVal.Valid)
                        CommitBuild(_startAnchor.Value, anc);
                    else if (_lastVal != null && _lastVal.Reasons.Count > 0)
                        _onToast?.Invoke(_lastVal.Reasons[0]);
                }
            }
        }

        void UpdatePreview(Anchor aStart, Anchor aEnd)
        {
            ClearPreview();
            bool isStraight = Tool == RailBuildTool.Straight;
            Vector3 p0 = new Vector3(aStart.X, 0f, aStart.Z);
            Vector3 p3 = new Vector3(aEnd.X, 0f, aEnd.Z);
            _lastCtrl = _railNet.ComputeControlPoints(p0, p3, aStart.Tangent, aEnd.Tangent, isStraight, BendBias);
            _lastVal = _railNet.ValidateBezier(_lastCtrl.p0, _lastCtrl.p1, _lastCtrl.p2, _lastCtrl.p3, isStraight, aStart.Tangent);

            DrawPreviewRibbon(_lastVal.Points, _lastVal.Valid ? _matValid : _matInvalid);
            if (DoubleLane)
            {
                var off = OffsetPoints(_lastVal.Points, SteamTrainConfig.DoubleTrackSpacing);
                DrawPreviewRibbon(off, _lastVal.Valid ? _matAmberPrev : _matInvalid);
            }

            if (_lastVal.Valid)
            {
                string rTxt = float.IsInfinity(_lastVal.MinRadius) ? "直线" : $"R={_lastVal.MinRadius:F1}m";
                string lTxt = DoubleLane ? "双光轨" : (FlipDir ? "反向单轨" : "正向单轨");
                TelemetryText = $"✓ 可铺设 · {lTxt} · 长 {_lastVal.Length:F0}m · {rTxt} · 坡度 {_lastVal.MaxGrade * 100f:F1}%";
                TelemetryKind = 1;
            }
            else
            {
                TelemetryText = "✗ " + (_lastVal.Reasons.Count > 0 ? _lastVal.Reasons[0] : "不可铺设");
                TelemetryKind = -1;
            }
        }

        List<Vector3> OffsetPoints(List<Vector3> pts, float dist)
        {
            var res = new List<Vector3>(pts.Count);
            for (int i = 0; i < pts.Count; i++)
            {
                Vector3 prev = pts[Mathf.Max(0, i - 1)];
                Vector3 next = pts[Mathf.Min(pts.Count - 1, i + 1)];
                Vector3 d = next - prev;
                float len = Mathf.Sqrt(d.x * d.x + d.z * d.z);
                if (len < 1e-4f) len = 1f;
                float nx = -d.z / len, nz = d.x / len;
                float ox = pts[i].x + nx * dist, oz = pts[i].z + nz * dist;
                res.Add(new Vector3(ox, _terrain.GetHeight(ox, oz) + SteamTrainConfig.RailYOffset, oz));
            }
            return res;
        }

        void DrawPreviewRibbon(List<Vector3> pts, Material mat)
        {
            if (pts.Count < 2) return;
            var verts = new Vector3[pts.Count * 2];
            var tris = new int[(pts.Count - 1) * 6];
            const float hw = 1.25f;

            for (int i = 0; i < pts.Count; i++)
            {
                Vector3 prev = pts[Mathf.Max(0, i - 1)];
                Vector3 next = pts[Mathf.Min(pts.Count - 1, i + 1)];
                Vector3 d = next - prev;
                float len = Mathf.Sqrt(d.x * d.x + d.z * d.z);
                if (len < 1e-4f) len = 1f;
                Vector3 right = new Vector3(-d.z / len, 0f, d.x / len);
                Vector3 c = pts[i] + new Vector3(0f, 0.36f, 0f);
                verts[i * 2]     = c - right * hw;
                verts[i * 2 + 1] = c + right * hw;
                if (i < pts.Count - 1)
                {
                    int b = i * 2, ti = i * 6;
                    // Unity 左手系顺时针正面 (+Y 法线朝上)
                    tris[ti] = b; tris[ti + 1] = b + 1; tris[ti + 2] = b + 2;
                    tris[ti + 3] = b + 1; tris[ti + 4] = b + 3; tris[ti + 5] = b + 2;
                }
            }
            var m = new Mesh { name = "PreviewRibbon" };
            m.vertices = verts;
            m.triangles = tris;
            m.RecalculateNormals();
            var go = new GameObject("Ghost");
            go.transform.SetParent(_previewRoot.transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
        }

        void CommitBuild(Anchor aStart, Anchor aEnd)
        {
            var nA = aStart.Node ?? _railNet.AddNode(aStart.X, aStart.Z, false, 0f, 0f, null, -1, "normal", true);
            var nB = aEnd.Node   ?? _railNet.AddNode(aEnd.X,   aEnd.Z,   false, 0f, 0f, null, -1, "normal", true);

            if (!FlipDir)
                _railNet.AddEdge(nA, nB, _lastCtrl.p1, _lastCtrl.p2, true, false, null, -1, null, false);
            else
                _railNet.AddEdge(nB, nA, _lastCtrl.p2, _lastCtrl.p1, true, false, null, -1, null, true);

            if (DoubleLane)
            {
                var off = OffsetPoints(_lastVal.Points, SteamTrainConfig.DoubleTrackSpacing);
                var sPt = off[0];
                var ePt = off[off.Count - 1];
                var nA2 = _railNet.AddNode(sPt.x, sPt.z, false, 0f, 0f, null, -1, "normal", true);
                var nB2 = _railNet.AddNode(ePt.x, ePt.z, false, 0f, 0f, null, -1, "normal", true);
                bool straight = Tool == RailBuildTool.Straight;
                var c2 = _railNet.ComputeControlPoints(new Vector3(nB2.X, 0f, nB2.Z), new Vector3(nA2.X, 0f, nA2.Z), null, null, straight, -BendBias);
                if (!FlipDir)
                    _railNet.AddEdge(nB2, nA2, c2.p1, c2.p2, true, false, null, -1, null, true);
                else
                    _railNet.AddEdge(nA2, nB2, c2.p2, c2.p1, true, false, null, -1, null, false);
            }

            _onToast?.Invoke(DoubleLane ? "✓ 已铺设单向双光轨" : "✓ 已铺设单向光轨");
            ClearPreview();
            _startAnchor = new Anchor
            {
                X = nB.X, Y = nB.Y, Z = nB.Z, Node = nB,
                Tangent = nB.HasDir ? (Vector3?)new Vector3(nB.DirX, 0f, nB.DirZ).normalized : null
            };
            _startRing.transform.position = new Vector3(nB.X, nB.Y + 0.30f, nB.Z);
        }

        bool TryDemolishNear(float x, float z)
        {
            string bestId = null;
            float bestD = 7.0f;
            foreach (var kv in _railNet.Edges)
            {
                var e = kv.Value;
                if (!e.IsCustom) continue;
                for (int i = 0; i < e.Samples.Count; i += 2)
                {
                    var p = e.Samples[i].Pos;
                    float d = Mathf.Sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z));
                    if (d < bestD) { bestD = d; bestId = e.Id; }
                }
            }
            return !string.IsNullOrEmpty(bestId) && _railNet.RemoveEdge(bestId);
        }
    }
}
