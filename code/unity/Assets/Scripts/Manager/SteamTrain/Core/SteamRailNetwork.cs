using System;
using System.Collections.Generic;
using UnityEngine;

namespace SteamTrain.Core
{
    public sealed class RailNode
    {
        public string Id;
        public float X, Y, Z;
        public float DirX, DirZ;
        public bool HasDir;
        public string StationId;
        public int PlatformIdx = -1;
        public string Role = "normal";
        public bool IsCustom;
        public GameObject MarkerGo;
    }

    public struct RailSample
    {
        public Vector3 Pos;
        public Vector3 Tan;
        public float S;
    }

    public sealed class RailEdge
    {
        public string Id;
        public string FromId;
        public string ToId;
        public Vector3 P0, P1, P2, P3;
        public List<RailSample> Samples = new List<RailSample>();
        public float Length;
        public bool IsCustom;
        public bool IsPlatform;
        public string StationId;
        public int PlatformIdx = -1;
        public string PlatformKey;
        public bool SkipMesh;
        public bool IsAmber;
        public string ReservedBy;
        public GameObject MeshGo;
        public MeshRenderer SignalLamp;
        public readonly List<Transform> Chevrons = new List<Transform>();
    }

    public sealed class BezierValidationResult
    {
        public bool Valid;
        public readonly List<string> Reasons = new List<string>();
        public float Length;
        public float MinRadius;
        public float MaxGrade;
        public readonly List<Vector3> Points = new List<Vector3>();
    }

    /// <summary>
    /// 有向单向光轨网络 + 现实曲率/坡度校验 + 闭塞信号 + 站台共享占用锁（1:1 复现 js/rail_network.js）。
    /// </summary>
    public sealed class SteamRailNetwork : MonoBehaviour
    {
        public readonly Dictionary<string, RailNode> Nodes = new Dictionary<string, RailNode>();
        public readonly Dictionary<string, RailEdge> Edges = new Dictionary<string, RailEdge>();
        public readonly Dictionary<string, List<string>> AdjOut = new Dictionary<string, List<string>>();
        public readonly Dictionary<string, List<string>> AdjIn = new Dictionary<string, List<string>>();

        public bool ShowLightFlow { get; private set; } = true;

        SteamWorldTerrain _terrain;
        int _nextNodeId = 1;
        int _nextEdgeId = 1;

        Material _matBallast, _matSleeper, _matSteel;
        Material _matLightCyan, _matLightAmber;
        Material _matNodeNormal, _matNodeThroat;
        Material _matSignalPost, _matSignalGreen, _matSignalRed;

        Mesh _chevronMesh;
        readonly List<(Transform tr, RailEdge edge, float phase)> _animChevrons = new List<(Transform, RailEdge, float)>();

        public static SteamRailNetwork Create(Transform parent, SteamWorldTerrain terrain)
        {
            var go = new GameObject("SteamRailNetwork");
            go.transform.SetParent(parent, false);
            var net = go.AddComponent<SteamRailNetwork>();
            net.Init(terrain);
            return net;
        }

        void Init(SteamWorldTerrain terrain)
        {
            _terrain = terrain;
            _matBallast     = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Ballast, 0.08f);
            _matSleeper     = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Sleeper, 0.12f);
            _matSteel       = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.SteelRail, 0.55f, 0.55f);
            _matLightCyan   = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.LightRailCyan, false);
            _matLightAmber  = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.LightRailAmber, false);
            _matNodeNormal  = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#38e8ff"), false);
            _matNodeThroat  = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ffcc4d"), false);
            _matSignalPost  = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Hex("#333a42"), 0.25f);
            _matSignalGreen = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.SignalGreen, false);
            _matSignalRed   = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.SignalRed, false);

            _chevronMesh = BuildArrowMesh();
        }

        static Mesh BuildArrowMesh()
        {
            // 指向 +Z 的薄型流向三角箭标
            var m = new Mesh { name = "LightRailChevron" };
            m.vertices = new[]
            {
                new Vector3(0f, 0.12f, 0.72f),
                new Vector3(-0.46f, 0.12f, -0.52f),
                new Vector3(0.46f, 0.12f, -0.52f),
                new Vector3(0f, 0.0f, 0.72f),
                new Vector3(-0.46f, 0.0f, -0.52f),
                new Vector3(0.46f, 0.0f, -0.52f)
            };
            m.triangles = new[] { 0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4 };
            m.RecalculateNormals();
            return m;
        }

        public static Vector3 EvalBezier(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, float t)
        {
            float u = 1f - t;
            float uu = u * u, tt = t * t;
            float uuu = uu * u, ttt = tt * t;
            return new Vector3(
                uuu * p0.x + 3f * uu * t * p1.x + 3f * u * tt * p2.x + ttt * p3.x,
                0f,
                uuu * p0.z + 3f * uu * t * p1.z + 3f * u * tt * p2.z + ttt * p3.z
            );
        }

        public static Vector3 EvalBezierDeriv1(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, float t)
        {
            float u = 1f - t;
            return new Vector3(
                3f * u * u * (p1.x - p0.x) + 6f * u * t * (p2.x - p1.x) + 3f * t * t * (p3.x - p2.x),
                0f,
                3f * u * u * (p1.z - p0.z) + 6f * u * t * (p2.z - p1.z) + 3f * t * t * (p3.z - p2.z)
            );
        }

        public static Vector3 EvalBezierDeriv2(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, float t)
        {
            float u = 1f - t;
            return new Vector3(
                6f * u * (p2.x - 2f * p1.x + p0.x) + 6f * t * (p3.x - 2f * p2.x + p1.x),
                0f,
                6f * u * (p2.z - 2f * p1.z + p0.z) + 6f * t * (p3.z - 2f * p2.z + p1.z)
            );
        }

        public RailNode AddNode(float x, float z, bool forceNew = false, float dirX = 0f, float dirZ = 0f,
            string stationId = null, int platformIdx = -1, string role = "normal", bool isCustom = false, float mergeRadius = 1.6f)
        {
            if (!forceNew)
            {
                var ex = FindNodeNear(x, z, mergeRadius);
                if (ex != null) return ex;
            }
            string id = "N" + (_nextNodeId++);
            float y = _terrain.GetHeight(x, z) + SteamTrainConfig.RailYOffset;
            var node = new RailNode
            {
                Id = id, X = x, Y = y, Z = z,
                DirX = dirX, DirZ = dirZ,
                HasDir = Mathf.Abs(dirX) > 1e-4f || Mathf.Abs(dirZ) > 1e-4f,
                StationId = stationId, PlatformIdx = platformIdx, Role = role, IsCustom = isCustom
            };
            Nodes[id] = node;
            AdjOut[id] = new List<string>();
            AdjIn[id] = new List<string>();

            var disc = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            disc.name = "Node_" + id;
            disc.transform.SetParent(transform, false);
            disc.transform.position = new Vector3(x, y + 0.06f, z);
            disc.transform.localScale = new Vector3(1.5f, 0.05f, 1.5f);
            Destroy(disc.GetComponent<Collider>());
            disc.GetComponent<MeshRenderer>().sharedMaterial = role == "throat" ? _matNodeThroat : _matNodeNormal;
            node.MarkerGo = disc;
            return node;
        }

        public RailNode FindNodeNear(float x, float z, float maxDist = 6.5f)
        {
            RailNode best = null;
            float bestD = maxDist;
            foreach (var kv in Nodes)
            {
                var n = kv.Value;
                float d = Mathf.Sqrt((n.X - x) * (n.X - x) + (n.Z - z) * (n.Z - z));
                if (d < bestD) { bestD = d; best = n; }
            }
            return best;
        }

        public (Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3) ComputeControlPoints(
            Vector3 p0, Vector3 p3, Vector3? tangentStart, Vector3? tangentEnd, bool straight, float bendBias = 0f)
        {
            Vector3 chord = p3 - p0; chord.y = 0f;
            float dist = chord.magnitude;
            if (dist < 0.01f) return (p0, p0, p3, p3);

            if (straight)
                return (p0, Vector3.Lerp(p0, p3, 1f / 3f), Vector3.Lerp(p0, p3, 2f / 3f), p3);

            Vector3 dirChord = chord / dist;
            float handle = Mathf.Min(dist * 0.36f, 30f);

            Vector3? t0 = tangentStart.HasValue ? (Vector3?)new Vector3(tangentStart.Value.x, 0f, tangentStart.Value.z).normalized : null;
            Vector3? t3 = tangentEnd.HasValue ? (Vector3?)new Vector3(tangentEnd.Value.x, 0f, tangentEnd.Value.z).normalized : null;

            if (t0.HasValue && Vector3.Dot(t0.Value, dirChord) < -0.15f) t0 = -t0.Value;
            if (t3.HasValue && Vector3.Dot(t3.Value, dirChord) < -0.15f) t3 = -t3.Value;

            Vector3 perp = new Vector3(-dirChord.z, 0f, dirChord.x);
            if (!t0.HasValue && !t3.HasValue)
            {
                float bias = Mathf.Abs(bendBias) < 0.01f ? 0.36f : bendBias * 0.45f;
                return (p0, Vector3.Lerp(p0, p3, 0.33f) + perp * (dist * bias),
                            Vector3.Lerp(p0, p3, 0.67f) + perp * (dist * bias), p3);
            }

            if (!t0.HasValue)
                t0 = (dirChord * (2f * Vector3.Dot(dirChord, t3.Value)) - t3.Value).normalized;
            if (!t3.HasValue)
                t3 = (dirChord * (2f * Vector3.Dot(dirChord, t0.Value)) - t0.Value).normalized;

            Vector3 p1 = p0 + t0.Value * handle;
            Vector3 p2 = p3 - t3.Value * handle;
            if (Mathf.Abs(bendBias) > 0.01f)
            {
                p1 += perp * (dist * 0.14f * bendBias);
                p2 += perp * (dist * 0.14f * bendBias);
            }
            return (p0, p1, p2, p3);
        }

        public BezierValidationResult ValidateBezier(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3,
            bool straight, Vector3? startTangent = null)
        {
            var res = new BezierValidationResult { MinRadius = float.PositiveInfinity, MaxGrade = 0f };
            const int steps = 28;
            bool hitWater = false, hitMountain = false;
            Vector3? prev = null;

            for (int i = 0; i <= steps; i++)
            {
                float t = i / (float)steps;
                Vector3 pos = EvalBezier(p0, p1, p2, p3, t);
                float y = _terrain.GetHeight(pos.x, pos.z) + SteamTrainConfig.RailYOffset;
                Vector3 cur = new Vector3(pos.x, y, pos.z);

                if (_terrain.IsWater(cur.x, cur.z)) hitWater = true;
                if (y - SteamTrainConfig.RailYOffset > 12.2f) hitMountain = true;

                if (prev.HasValue)
                {
                    float ds = Mathf.Sqrt((cur.x - prev.Value.x) * (cur.x - prev.Value.x) + (cur.z - prev.Value.z) * (cur.z - prev.Value.z));
                    res.Length += ds;
                    if (ds > 0.001f)
                    {
                        float grade = Mathf.Abs(cur.y - prev.Value.y) / ds;
                        if (grade > res.MaxGrade) res.MaxGrade = grade;
                    }
                }
                prev = cur;
                res.Points.Add(cur);

                if (!straight)
                {
                    Vector3 d1 = EvalBezierDeriv1(p0, p1, p2, p3, t);
                    Vector3 d2 = EvalBezierDeriv2(p0, p1, p2, p3, t);
                    float speed = Mathf.Sqrt(d1.x * d1.x + d1.z * d1.z);
                    float cross = Mathf.Abs(d1.x * d2.z - d1.z * d2.x);
                    if (cross > 1e-5f && speed > 1e-4f)
                    {
                        float r = (speed * speed * speed) / cross;
                        if (r < res.MinRadius) res.MinRadius = r;
                    }
                }
            }

            float deflectDeg = 0f;
            if (straight && startTangent.HasValue)
            {
                Vector3 chordDir = new Vector3(p3.x - p0.x, 0f, p3.z - p0.z).normalized;
                float dot = Mathf.Clamp(Mathf.Abs(Vector3.Dot(chordDir, startTangent.Value)), -1f, 1f);
                deflectDeg = Mathf.Acos(dot) * Mathf.Rad2Deg;
            }

            if (res.Length < SteamTrainConfig.MinSegmentLen)
                res.Reasons.Add($"长度过短 ({res.Length:F1}m < {SteamTrainConfig.MinSegmentLen:F0}m)");
            if (res.Length > SteamTrainConfig.MaxSegmentLen)
                res.Reasons.Add($"单段过长 ({res.Length:F0}m > {SteamTrainConfig.MaxSegmentLen:F0}m，请分段铺设)");
            if (hitWater)
                res.Reasons.Add("湖泊水域不可铺设，请用弯轨绕湖");
            if (hitMountain)
                res.Reasons.Add("山脉陡崖阻碍，请沿平原/山麓绕行");
            if (res.MaxGrade > SteamTrainConfig.MaxGrade)
                res.Reasons.Add($"坡度过陡 ({res.MaxGrade * 100f:F1}% > {SteamTrainConfig.MaxGrade * 100f:F1}%)");
            if (res.MinRadius < SteamTrainConfig.MinCurveRadius)
                res.Reasons.Add($"转弯半径过急 (R={res.MinRadius:F1}m < {SteamTrainConfig.MinCurveRadius:F0}m)");
            if (straight && deflectDeg > SteamTrainConfig.MaxStraightDeflectDeg)
                res.Reasons.Add($"直轨折角 {deflectDeg:F0}° 过大，请切「弯轨」");

            res.Valid = res.Reasons.Count == 0;
            return res;
        }

        public RailEdge AddEdge(RailNode fromNode, RailNode toNode, Vector3 p1, Vector3 p2,
            bool isCustom = false, bool isPlatform = false, string stationId = null, int platformIdx = -1,
            string platformKey = null, bool isAmber = false, bool skipMesh = false)
        {
            string id = "E" + (_nextEdgeId++);
            Vector3 p0 = new Vector3(fromNode.X, 0f, fromNode.Z);
            Vector3 p3 = new Vector3(toNode.X, 0f, toNode.Z);

            int rawSteps = Mathf.Max(18, Mathf.CeilToInt(Vector3.Distance(p0, p3) / 1.4f));
            var samples = new List<RailSample>(rawSteps + 1);
            float accLen = 0f;
            Vector3? prevPos = null;

            for (int i = 0; i <= rawSteps; i++)
            {
                float t = i / (float)rawSteps;
                Vector3 bp = EvalBezier(p0, p1, p2, p3, t);
                Vector3 d1 = EvalBezierDeriv1(p0, p1, p2, p3, t);
                float y = _terrain.GetHeight(bp.x, bp.z) + SteamTrainConfig.RailYOffset;
                Vector3 pos = new Vector3(bp.x, y, bp.z);
                if (prevPos.HasValue) accLen += Vector3.Distance(pos, prevPos.Value);
                prevPos = pos;

                Vector3 tan = new Vector3(d1.x, 0f, d1.z);
                if (tan.sqrMagnitude < 1e-6f) tan = new Vector3(p3.x - p0.x, 0f, p3.z - p0.z);
                tan.Normalize();
                samples.Add(new RailSample { Pos = pos, Tan = tan, S = accLen });
            }

            if (!fromNode.HasDir && samples.Count > 1)
            {
                fromNode.DirX = samples[0].Tan.x;
                fromNode.DirZ = samples[0].Tan.z;
                fromNode.HasDir = true;
            }
            if (!toNode.HasDir && samples.Count > 1)
            {
                var last = samples[samples.Count - 1].Tan;
                toNode.DirX = last.x;
                toNode.DirZ = last.z;
                toNode.HasDir = true;
            }

            var edge = new RailEdge
            {
                Id = id, FromId = fromNode.Id, ToId = toNode.Id,
                P0 = p0, P1 = p1, P2 = p2, P3 = p3,
                Samples = samples, Length = accLen,
                IsCustom = isCustom, IsPlatform = isPlatform,
                StationId = stationId, PlatformIdx = platformIdx,
                PlatformKey = platformKey, IsAmber = isAmber, SkipMesh = skipMesh
            };

            Edges[id] = edge;
            AdjOut[fromNode.Id].Add(id);
            AdjIn[toNode.Id].Add(id);

            if (!skipMesh) BuildEdgeMesh(edge);
            return edge;
        }

        public (Vector3 pos, Vector3 tan) SampleEdgeAt(RailEdge edge, float dist)
        {
            var arr = edge.Samples;
            if (dist <= 0f) return (arr[0].Pos, arr[0].Tan);
            if (dist >= edge.Length) return (arr[arr.Count - 1].Pos, arr[arr.Count - 1].Tan);

            int lo = 0, hi = arr.Count - 1;
            while (lo < hi - 1)
            {
                int mid = (lo + hi) >> 1;
                if (arr[mid].S <= dist) lo = mid;
                else hi = mid;
            }
            var a = arr[lo];
            var b = arr[hi];
            float f = (dist - a.S) / Mathf.Max(1e-5f, b.S - a.S);
            return (Vector3.Lerp(a.Pos, b.Pos, f), Vector3.Lerp(a.Tan, b.Tan, f).normalized);
        }

        void BuildEdgeMesh(RailEdge edge)
        {
            var root = new GameObject("Edge_" + edge.Id);
            root.transform.SetParent(transform, false);
            edge.MeshGo = root;

            float halfGauge = SteamTrainConfig.TrackGauge * 0.5f;
            AddRibbon(root.transform, "Ballast", edge.Samples, 1.48f, 0.04f, 0f, _matBallast);
            AddRibbon(root.transform, "RailL", edge.Samples, 0.14f, 0.17f, -halfGauge, _matSteel);
            AddRibbon(root.transform, "RailR", edge.Samples, 0.14f, 0.17f,  halfGauge, _matSteel);

            Material lightMat = edge.IsAmber ? _matLightAmber : _matLightCyan;
            AddRibbon(root.transform, "LightStrip", edge.Samples, 0.15f, 0.19f, 0f, lightMat);

            // 合并枕木为一个子网格（大幅减少 DrawCall）
            BuildSleepersMesh(root.transform, edge);

            // 动态流动的单向光轨箭标
            int chevCount = Mathf.Max(1, Mathf.FloorToInt(edge.Length / 12f));
            for (int i = 0; i < chevCount; i++)
            {
                var cGo = new GameObject("Chevron");
                cGo.transform.SetParent(root.transform, false);
                cGo.AddComponent<MeshFilter>().sharedMesh = _chevronMesh;
                cGo.AddComponent<MeshRenderer>().sharedMaterial = lightMat;
                edge.Chevrons.Add(cGo.transform);
                _animChevrons.Add((cGo.transform, edge, i / (float)chevCount));
            }

            // 轨旁红绿闭塞信号灯
            if (!edge.IsPlatform && edge.Length > 14f)
            {
                var pt = SampleEdgeAt(edge, Mathf.Min(4.5f, edge.Length * 0.25f));
                Vector3 right = new Vector3(-pt.tan.z, 0f, pt.tan.x);
                var post = new GameObject("BlockSignal");
                post.transform.SetParent(root.transform, false);
                post.transform.position = pt.pos + right * 2.1f;

                var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                pole.transform.SetParent(post.transform, false);
                pole.transform.localPosition = new Vector3(0f, 1.4f, 0f);
                pole.transform.localScale = new Vector3(0.18f, 1.4f, 0.18f);
                Destroy(pole.GetComponent<Collider>());
                pole.GetComponent<MeshRenderer>().sharedMaterial = _matSignalPost;

                var head = GameObject.CreatePrimitive(PrimitiveType.Cube);
                head.transform.SetParent(post.transform, false);
                head.transform.localPosition = new Vector3(0f, 2.65f, 0f);
                head.transform.localScale = new Vector3(0.42f, 0.72f, 0.32f);
                Destroy(head.GetComponent<Collider>());
                head.GetComponent<MeshRenderer>().sharedMaterial = _matSignalPost;

                var lamp = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                lamp.transform.SetParent(post.transform, false);
                lamp.transform.localPosition = new Vector3(0f, 2.68f, 0f);
                lamp.transform.localScale = Vector3.one * 0.42f;
                Destroy(lamp.GetComponent<Collider>());
                var lmr = lamp.GetComponent<MeshRenderer>();
                lmr.sharedMaterial = _matSignalGreen;
                edge.SignalLamp = lmr;
            }
        }

        static void AddRibbon(Transform parent, string name, List<RailSample> samples,
            float halfWidth, float yOff, float lateralOff, Material mat)
        {
            int n = samples.Count;
            var verts = new Vector3[n * 2];
            var tris = new int[(n - 1) * 6];
            for (int i = 0; i < n; i++)
            {
                Vector3 p = samples[i].Pos;
                Vector3 t = samples[i].Tan;
                Vector3 right = new Vector3(-t.z, 0f, t.x);
                Vector3 c = p + right * lateralOff;
                c.y += yOff;
                verts[i * 2]     = c - right * halfWidth;
                verts[i * 2 + 1] = c + right * halfWidth;
                if (i < n - 1)
                {
                    int b = i * 2;
                    int ti = i * 6;
                    // Unity 左手系：顺时针为正面 (+Y 法线朝上)
                    tris[ti]     = b;     tris[ti + 1] = b + 1; tris[ti + 2] = b + 2;
                    tris[ti + 3] = b + 1; tris[ti + 4] = b + 3; tris[ti + 5] = b + 2;
                }
            }
            var m = new Mesh { name = name };
            m.vertices = verts;
            m.triangles = tris;
            m.RecalculateNormals();
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.receiveShadows = true;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        void BuildSleepersMesh(Transform parent, RailEdge edge)
        {
            int count = Mathf.Max(2, Mathf.FloorToInt(edge.Length / 1.6f));
            var verts = new List<Vector3>(count * 4);
            var tris = new List<int>(count * 6);
            const float hw = 1.18f, hl = 0.18f;

            for (int i = 0; i < count; i++)
            {
                float s = (i + 0.5f) * (edge.Length / count);
                var pt = SampleEdgeAt(edge, s);
                Vector3 right = new Vector3(-pt.tan.z, 0f, pt.tan.x);
                Vector3 c = pt.pos + new Vector3(0f, 0.10f, 0f);
                int b = verts.Count;
                verts.Add(c - right * hw - pt.tan * hl);
                verts.Add(c + right * hw - pt.tan * hl);
                verts.Add(c + right * hw + pt.tan * hl);
                verts.Add(c - right * hw + pt.tan * hl);
                // Unity 左手系顺时针正面 (+Y 法线朝上)
                tris.Add(b); tris.Add(b + 1); tris.Add(b + 2);
                tris.Add(b); tris.Add(b + 2); tris.Add(b + 3);
            }

            var m = new Mesh { name = "Sleepers" };
            m.SetVertices(verts);
            m.SetTriangles(tris, 0);
            m.RecalculateNormals();
            var go = new GameObject("Sleepers");
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = _matSleeper;
            mr.receiveShadows = true;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        public void SetEdgeReserved(string edgeId, string trainId)
        {
            if (string.IsNullOrEmpty(edgeId) || !Edges.TryGetValue(edgeId, out var edge)) return;
            edge.ReservedBy = trainId;
            if (edge.SignalLamp != null)
                edge.SignalLamp.sharedMaterial = string.IsNullOrEmpty(trainId) ? _matSignalGreen : _matSignalRed;

            if (!string.IsNullOrEmpty(edge.PlatformKey))
            {
                foreach (var kv in Edges)
                {
                    var o = kv.Value;
                    if (o != edge && o.PlatformKey == edge.PlatformKey) o.ReservedBy = trainId;
                }
            }
        }

        public bool RemoveEdge(string edgeId)
        {
            if (!Edges.TryGetValue(edgeId, out var edge) || !edge.IsCustom) return false;
            if (edge.MeshGo != null) Destroy(edge.MeshGo);
            _animChevrons.RemoveAll(c => c.edge == edge);
            if (AdjOut.TryGetValue(edge.FromId, out var outs)) outs.Remove(edgeId);
            if (AdjIn.TryGetValue(edge.ToId, out var ins)) ins.Remove(edgeId);
            Edges.Remove(edgeId);
            return true;
        }

        public int ClearCustomEdges()
        {
            var list = new List<string>();
            foreach (var kv in Edges) if (kv.Value.IsCustom) list.Add(kv.Key);
            foreach (var id in list) RemoveEdge(id);
            return list.Count;
        }

        public List<RailEdge> FindPath(string startNodeId, List<string> targetNodeIds, string trainId)
        {
            var targets = new HashSet<string>(targetNodeIds);
            var dist = new Dictionary<string, float>();
            var prevEdge = new Dictionary<string, RailEdge>();
            var visited = new HashSet<string>();

            dist[startNodeId] = 0f;
            var queue = new List<(string id, float d)> { (startNodeId, 0f) };

            while (queue.Count > 0)
            {
                int bestIdx = 0;
                for (int i = 1; i < queue.Count; i++)
                    if (queue[i].d < queue[bestIdx].d) bestIdx = i;
                var cur = queue[bestIdx];
                queue.RemoveAt(bestIdx);

                if (!visited.Add(cur.id)) continue;

                if (targets.Contains(cur.id) && cur.id != startNodeId)
                {
                    var path = new List<RailEdge>();
                    string n = cur.id;
                    while (prevEdge.TryGetValue(n, out var e))
                    {
                        path.Add(e);
                        n = e.FromId;
                    }
                    path.Reverse();
                    return path;
                }

                if (!AdjOut.TryGetValue(cur.id, out var outIds)) continue;
                for (int i = 0; i < outIds.Count; i++)
                {
                    if (!Edges.TryGetValue(outIds[i], out var e)) continue;
                    float cost = e.Length;
                    if (!string.IsNullOrEmpty(e.ReservedBy) && e.ReservedBy != trainId)
                        cost += e.IsPlatform ? 420f : 120f;

                    float nd = cur.d + cost;
                    if (!dist.TryGetValue(e.ToId, out float old) || nd < old)
                    {
                        dist[e.ToId] = nd;
                        prevEdge[e.ToId] = e;
                        queue.Add((e.ToId, nd));
                    }
                }
            }
            return null;
        }

        public void SetShowLightFlow(bool visible)
        {
            ShowLightFlow = visible;
            foreach (var c in _animChevrons)
                if (c.tr != null) c.tr.gameObject.SetActive(visible);
        }

        public void Tick(float elapsed)
        {
            if (!ShowLightFlow) return;
            const float flowSpeed = 7.5f;
            for (int i = 0; i < _animChevrons.Count; i++)
            {
                var item = _animChevrons[i];
                if (item.tr == null) continue;
                float phase = (item.phase + (elapsed * flowSpeed) / Mathf.Max(8f, item.edge.Length)) % 1f;
                var pt = SampleEdgeAt(item.edge, phase * item.edge.Length);
                item.tr.position = pt.pos + new Vector3(0f, 0.22f, 0f);
                item.tr.rotation = Quaternion.LookRotation(pt.tan, Vector3.up);
            }
        }
    }
}
