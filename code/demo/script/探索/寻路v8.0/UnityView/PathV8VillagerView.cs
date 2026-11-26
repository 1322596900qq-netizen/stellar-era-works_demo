using System.Collections.Generic;
using PathfindingV8.Core;
using PathfindingV8.Simulation;
using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// v6 小人表现：严格实时贴地高度采样，平滑连续行进，禁止路径切换时瞬移回起点。
    /// </summary>
    public sealed class PathV8VillagerView : MonoBehaviour
    {
        static readonly string[] Prefabs =
        {
            "Villagers/Villager_M01", "Villagers/Villager_M02", "Villagers/Villager_M03",
            "Villagers/Villager_F01", "Villagers/Villager_F02", "Villagers/Villager_F03"
        };

        struct Actor
        {
            public Transform Xf;
            public Transform Model;
            public Vector3 WorldPos;
            public Vector3 PrevPos;
        }

        readonly List<Actor> _actors = new List<Actor>();
        AgentNavigation _agents;
        PathV8HeightField _hf;
        FlatChunkGridSpace _space;
        readonly List<Transform> _triMarks = new List<Transform>();
        public NavAgent FollowLogical { get; private set; }
        public Vector3 FollowWorldPos { get; private set; }

        public void Build(AgentNavigation agents, FlatChunkGridSpace space, PathV8HeightField hf)
        {
            _agents = agents;
            _space = space;
            _hf = hf;
            var root = new GameObject("Villagers3D").transform;
            root.SetParent(transform, false);

            for (int i = 0; i < agents.Agents.Count; i++)
            {
                var ag = agents.Agents[i];
                var host = new GameObject("Villager_" + ag.Id);
                host.transform.SetParent(root, false);
                var prefab = Resources.Load<GameObject>(Prefabs[i % Prefabs.Length]);
                Transform model;
                if (prefab != null)
                {
                    var go = Object.Instantiate(prefab, host.transform);
                    go.name = "Model";
                    foreach (var a in go.GetComponentsInChildren<Animator>(true)) a.enabled = false;
                    go.transform.localScale = Vector3.one;
                    go.transform.localPosition = Vector3.zero;
                    AlignFeet(go.transform, host.transform);
                    model = go.transform;
                }
                else
                {
                    var cap = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                    Object.DestroyImmediate(cap.GetComponent<Collider>());
                    cap.transform.SetParent(host.transform, false);
                    cap.transform.localPosition = new Vector3(0f, 0.9f, 0f);
                    model = cap.transform;
                }

                Vector3 wp = NodeToWorld(ag.Node);
                host.transform.position = wp;
                _actors.Add(new Actor { Xf = host.transform, Model = model, WorldPos = wp, PrevPos = wp });
            }
        }

        static void AlignFeet(Transform model, Transform host)
        {
            var renderers = model.GetComponentsInChildren<Renderer>(true);
            if (renderers.Length == 0) return;
            var bounds = renderers[0].bounds;
            for (int r = 1; r < renderers.Length; r++) bounds.Encapsulate(renderers[r].bounds);
            // Put the lowest point of the character mesh cleanly on host y=0 (+0.02m anti-clipping margin)
            float bottom = bounds.min.y - host.position.y;
            model.localPosition = new Vector3(0f, -bottom + 0.02f, 0f);
        }

        public void PickFollow(NavAgent ag)
        {
            FollowLogical = ag;
            foreach (var t in _triMarks) if (t) Object.DestroyImmediate(t.gameObject);
            _triMarks.Clear();
            if (ag == null) return;
            var cols = new[]
            {
                new Color(1f, 0.85f, 0.15f),
                new Color(0.3f, 0.85f, 1f),
                new Color(1f, 0.4f, 0.75f)
            };
            for (int i = 0; i < 3; i++)
            {
                var cyl = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                cyl.name = "TriMark_" + i;
                Object.DestroyImmediate(cyl.GetComponent<Collider>());
                cyl.transform.localScale = new Vector3(2.5f, 0.18f, 2.5f);
                var mat = new Material(Shader.Find("Unlit/Color") ?? Shader.Find("Sprites/Default"));
                mat.color = cols[i];
                cyl.GetComponent<MeshRenderer>().sharedMaterial = mat;
                var b = ag.Triangle[i];
                float wx = b.Cx * PathV8VisualScale.ChunkMeters;
                float wz = b.Cy * PathV8VisualScale.ChunkMeters;
                cyl.transform.position = new Vector3(wx, _hf.SampleWorld(wx, wz) + 0.2f, wz);
                _triMarks.Add(cyl.transform);
            }
            for (int i = 0; i < _agents.Agents.Count && i < _actors.Count; i++)
            {
                if (_agents.Agents[i].Id == ag.Id)
                {
                    FollowWorldPos = _actors[i].WorldPos;
                    break;
                }
            }
        }

        public void Tick(float dt)
        {
            float visualSpeed = PathV8VisualScale.WalkSpeedMps;
            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var ag = _agents.Agents[i];
                var act = _actors[i];

                // Target = smooth continuous point along current logical step (never resets to path[0]!)
                Vector3 targetXZ = GetLogicalSmoothXZ(ag);
                Vector3 curXZ = new Vector3(act.WorldPos.x, 0f, act.WorldPos.z);
                Vector3 toTarget = targetXZ - curXZ;
                float dist = toTarget.magnitude;

                if (dist > 0.01f)
                {
                    // Cap visual step speed so villager walks naturally (never teleports across screen);
                    // if logical agent is very far ahead (> 45m), gently catch up without snapping.
                    float moveSpeed = dist > 45f ? Mathf.Min(dist * 1.5f, 24f) : Mathf.Lerp(visualSpeed, visualSpeed * 3.5f, Mathf.Clamp01(dist / 25f));
                    float step = Mathf.Min(dist, moveSpeed * dt);
                    curXZ += (toTarget / dist) * step;
                }

                // Always sample exact continuous terrain height at current (x, z) so feet NEVER sink underground!
                float groundY = _hf.SampleWorld(curXZ.x, curXZ.z);
                Vector3 nextPos = new Vector3(curXZ.x, groundY, curXZ.z);

                Vector3 delta = nextPos - act.PrevPos;
                delta.y = 0f;
                if (delta.sqrMagnitude > 0.0001f)
                {
                    var lookRot = Quaternion.LookRotation(delta.normalized, Vector3.up);
                    act.Xf.rotation = Quaternion.Slerp(act.Xf.rotation, lookRot, 1f - Mathf.Exp(-8f * dt));
                }

                act.Xf.position = nextPos;
                act.PrevPos = act.WorldPos;
                act.WorldPos = nextPos;
                _actors[i] = act;

                if (FollowLogical != null && FollowLogical.Id == ag.Id)
                    FollowWorldPos = nextPos;
            }

            if (FollowLogical != null)
            {
                for (int i = 0; i < 3 && i < _triMarks.Count; i++)
                {
                    var b = FollowLogical.Triangle[i];
                    float wx = b.Cx * PathV8VisualScale.ChunkMeters;
                    float wz = b.Cy * PathV8VisualScale.ChunkMeters;
                    _triMarks[i].position = new Vector3(wx, _hf.SampleWorld(wx, wz) + 0.2f, wz);
                }
            }
        }

        Vector3 GetLogicalSmoothXZ(NavAgent ag)
        {
            if (ag.Path != null && ag.Path.Length > 1)
            {
                int idx0 = Mathf.Clamp(ag.PathIndex, 0, ag.Path.Length - 1);
                int idx1 = Mathf.Min(idx0 + 1, ag.Path.Length - 1);
                Vector3 p0 = NodeToXZ(ag.Path[idx0]);
                Vector3 p1 = NodeToXZ(ag.Path[idx1]);
                return Vector3.Lerp(p0, p1, Mathf.Clamp01(ag.MoveAcc));
            }
            return NodeToXZ(ag.Node);
        }

        Vector3 NodeToXZ(int node)
        {
            _space.NodeToXY(node, out int cx, out int cy);
            return new Vector3(cx * PathV8VisualScale.ChunkMeters, 0f, cy * PathV8VisualScale.ChunkMeters);
        }

        Vector3 NodeToWorld(int node)
        {
            _space.NodeToXY(node, out int cx, out int cy);
            float wx = cx * PathV8VisualScale.ChunkMeters;
            float wz = cy * PathV8VisualScale.ChunkMeters;
            return new Vector3(wx, _hf.SampleWorld(wx, wz), wz);
        }
    }
}
