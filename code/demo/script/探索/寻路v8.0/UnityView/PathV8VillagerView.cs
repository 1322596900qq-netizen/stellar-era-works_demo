using System.Collections.Generic;
using PathfindingV8.Core;
using PathfindingV8.Simulation;
using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// v6.1 小人表现层（只读消费逻辑路径，严禁回写逻辑状态）：
    /// 1. 表现层按真实人类步速（平原 1.6m/s、泥土路 2.16m/s、缓坡 1.15m/s）沿逻辑产出的真实路径独立行进，
    ///    彻底消除旧版被 8 chunks/s (144 m/s) 压测逻辑拖拽到 24 m/s 狂飙的问题；
    /// 2. 内置已验收的 v6.1 垂臂 14 骨骼程序化步态驱动（bone.parent 局部轴换算，零拍翅膀、零漂移）；
    /// 3. 步态相位严格由每帧真实水平位移推进（1.45m/完整步态周期），位移与步频 1:1 锁定，停步平滑回正，零滑步；
    /// 4. 补齐全部 10 款已验收 v6.1 村民模型与哑光黏土材质校准，并支持远景 95m 动画距离剔除。
    /// </summary>
    public sealed class PathV8VillagerView : MonoBehaviour
    {
        static readonly string[] Prefabs =
        {
            "Villagers/Villager_M01", "Villagers/Villager_M02", "Villagers/Villager_M03",
            "Villagers/Villager_M04", "Villagers/Villager_M05",
            "Villagers/Villager_F01", "Villagers/Villager_F02", "Villagers/Villager_F03",
            "Villagers/Villager_F04", "Villagers/Villager_F05"
        };

        // 步态参数（与验收通过的 VillagerWalkDriverV61 垂臂版保持一致）
        const float StrideLengthMeters = 1.45f; // 每完整步态周期（左右各迈 1 步）对应地面位移（米）
        const float AmpThigh = 30f;
        const float AmpShin = 42f;
        const float AmpArm = 22f;
        const float AmpForearm = 12f;
        const float AmpFoot = 14f;
        const float AmpBob = 0.022f;
        const float SpineLean = 3f;
        const float BuildingPauseSec = 0.6f;

        /// <summary>表现层步速倍率（默认 1.0x 真实原速，严禁暗自倍速）。</summary>
        public float VisualSpeedScale = 1.0f;

        sealed class BoneRig
        {
            public bool Bound;
            public Transform ThighL, ThighR, ShinL, ShinR, ArmL, ArmR, ForearmL, ForearmR, FootL, FootR, Pelvis, Spine;
            public Quaternion ThighL0, ThighR0, ShinL0, ShinR0, ArmL0, ArmR0, ForearmL0, ForearmR0, FootL0, FootR0, Spine0;
            public Vector3 Pelvis0;
        }

        sealed class Actor
        {
            public Transform Xf;
            public Transform Model;
            public BoneRig Rig;
            public Vector3 WorldPos;
            public Vector3 PrevPos;

            // 表现层独立路径跟随状态（只读消费逻辑路径，永不回写 NavAgent）
            public int CurrentAnchorNode;
            public int[] ActivePath;
            public int PathSegIndex;
            public float PauseTimer;
            public Dictionary<int, int[]> LegPathsByStart;

            // 步态相位与权重（与真实位移 1:1 绑定）
            public float GaitPhase;
            public float GaitWeight;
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
                BoneRig rig = null;
                if (prefab != null)
                {
                    var go = Object.Instantiate(prefab, host.transform);
                    go.name = "Model";
                    foreach (var a in go.GetComponentsInChildren<Animator>(true)) a.enabled = false;
                    ApplyMatteClayMaterials(go);
                    go.transform.localScale = Vector3.one;
                    go.transform.localPosition = Vector3.zero;
                    AlignFeet(go.transform, host.transform);
                    model = go.transform;
                    rig = BindBones(go.transform);
                }
                else
                {
                    var cap = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                    Object.DestroyImmediate(cap.GetComponent<Collider>());
                    cap.transform.SetParent(host.transform, false);
                    cap.transform.localPosition = new Vector3(0f, 0.9f, 0f);
                    model = cap.transform;
                }

                int startNode = (ag.Triangle != null && ag.Triangle.Length > 0 && ag.Triangle[0] != null)
                    ? ag.Triangle[0].Id
                    : ag.Node;
                Vector3 wp = NodeToWorld(startNode);
                host.transform.position = wp;

                var act = new Actor
                {
                    Xf = host.transform,
                    Model = model,
                    Rig = rig,
                    WorldPos = wp,
                    PrevPos = wp,
                    CurrentAnchorNode = startNode,
                    ActivePath = null,
                    PathSegIndex = 0,
                    PauseTimer = 0f,
                    LegPathsByStart = new Dictionary<int, int[]>(4),
                    GaitPhase = (i * 0.37f) % 1f,
                    GaitWeight = 0f
                };
                _actors.Add(act);
            }
        }

        static void ApplyMatteClayMaterials(GameObject go)
        {
            foreach (var r in go.GetComponentsInChildren<Renderer>(true))
            {
                var mats = r.materials;
                for (int m = 0; m < mats.Length; m++)
                {
                    var mat = mats[m];
                    if (mat == null) continue;
                    // 保留铁盔等高金属度部件光泽，其余布料/皮肤压回 0.18 哑光黏土感
                    if (mat.HasProperty("_Metallic") && mat.GetFloat("_Metallic") > 0.45f) continue;
                    if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.18f);
                    if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.18f);
                }
            }
        }

        static BoneRig BindBones(Transform model)
        {
            var rig = new BoneRig();
            Transform[] all = model.GetComponentsInChildren<Transform>(true);
            rig.ThighL = FindBone(all, "Thigh.L");
            rig.ThighR = FindBone(all, "Thigh.R");
            rig.ShinL = FindBone(all, "Shin.L");
            rig.ShinR = FindBone(all, "Shin.R");
            rig.ArmL = FindBone(all, "UpperArm.L");
            rig.ArmR = FindBone(all, "UpperArm.R");
            rig.ForearmL = FindBone(all, "Forearm.L");
            rig.ForearmR = FindBone(all, "Forearm.R");
            rig.FootL = FindBone(all, "Foot.L");
            rig.FootR = FindBone(all, "Foot.R");
            rig.Spine = FindBone(all, "Spine");
            rig.Pelvis = FindBone(all, "Pelvis");

            if (rig.ThighL == null || rig.ThighR == null) return rig;

            rig.ThighL0 = rig.ThighL.localRotation;
            rig.ThighR0 = rig.ThighR.localRotation;
            rig.ShinL0 = rig.ShinL ? rig.ShinL.localRotation : Quaternion.identity;
            rig.ShinR0 = rig.ShinR ? rig.ShinR.localRotation : Quaternion.identity;
            rig.ArmL0 = rig.ArmL ? rig.ArmL.localRotation : Quaternion.identity;
            rig.ArmR0 = rig.ArmR ? rig.ArmR.localRotation : Quaternion.identity;
            rig.ForearmL0 = rig.ForearmL ? rig.ForearmL.localRotation : Quaternion.identity;
            rig.ForearmR0 = rig.ForearmR ? rig.ForearmR.localRotation : Quaternion.identity;
            rig.FootL0 = rig.FootL ? rig.FootL.localRotation : Quaternion.identity;
            rig.FootR0 = rig.FootR ? rig.FootR.localRotation : Quaternion.identity;
            rig.Spine0 = rig.Spine ? rig.Spine.localRotation : Quaternion.identity;
            rig.Pelvis0 = rig.Pelvis ? rig.Pelvis.localPosition : Vector3.zero;
            rig.Bound = true;
            return rig;
        }

        static Transform FindBone(Transform[] all, string name)
        {
            for (int i = 0; i < all.Length; i++)
                if (all[i].name == name) return all[i];
            return null;
        }

        static void AlignFeet(Transform model, Transform host)
        {
            var renderers = model.GetComponentsInChildren<Renderer>(true);
            if (renderers.Length == 0) return;
            var bounds = renderers[0].bounds;
            for (int r = 1; r < renderers.Length; r++) bounds.Encapsulate(renderers[r].bounds);
            float bottom = bounds.min.y - host.position.y;
            model.localPosition = new Vector3(0f, -bottom + 0.02f, 0f);
        }

        /// <summary>优先挑选当前正在表现层稳定行走的小人供 FollowCam 锁定。</summary>
        public NavAgent PickActiveVisualMover(NavAgent fallback)
        {
            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var act = _actors[i];
                if (act.ActivePath != null && act.ActivePath.Length > 2 && act.Rig != null && act.Rig.Bound)
                    return _agents.Agents[i];
            }
            return fallback;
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
            Tick(dt, FollowWorldPos, 9999f);
        }

        public void Tick(float dt, Vector3 activeCamPos, float animCullDist)
        {
            if (dt <= 0f) return;

            // 锁死真实人类步行基准速度（平原 1.6m/s，防止 PathV8VisualScale 误配过高导致瞬移感）
            float baseWalk = Mathf.Clamp(PathV8VisualScale.WalkSpeedMps, 1.3f, 1.85f) * Mathf.Max(0.1f, VisualSpeedScale);
            float cullDistSq = animCullDist * animCullDist;

            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var ag = _agents.Agents[i];
                var act = _actors[i];

                // 1) 静默收录逻辑层最新求解的合法路径（按起点归档，只读不回写）
                if (ag.Path != null && ag.Path.Length > 1)
                    act.LegPathsByStart[ag.Path[0]] = ag.Path;

                // 2) 若当前无表现层路径，则从当前停靠建筑/节点接取下一段已求解路径
                if (act.ActivePath == null)
                {
                    if (act.PauseTimer > 0f)
                    {
                        act.PauseTimer -= dt;
                    }
                    else if (act.LegPathsByStart.TryGetValue(act.CurrentAnchorNode, out var nextPath)
                             && nextPath != null && nextPath.Length > 1)
                    {
                        act.ActivePath = nextPath;
                        act.PathSegIndex = 1;
                    }
                }

                // 3) 沿表现层路径折线按真实人类步速匀速前进
                Vector3 curXZ = new Vector3(act.WorldPos.x, 0f, act.WorldPos.z);
                float movedDist = 0f;

                if (act.ActivePath != null && act.PathSegIndex < act.ActivePath.Length)
                {
                    int targetNode = act.ActivePath[act.PathSegIndex];
                    // 若前方节点因地形突变变为不可通行红格，则放弃旧段等待新路径（绝不硬闯红坡）
                    if (!_space.IsPassable(targetNode))
                    {
                        act.ActivePath = null;
                        act.PauseTimer = 0.25f;
                    }
                    else
                    {
                        float speed = GetTerrainWalkSpeed(targetNode, baseWalk);
                        float remain = speed * dt;

                        while (remain > 1e-4f && act.ActivePath != null && act.PathSegIndex < act.ActivePath.Length)
                        {
                            int nextNode = act.ActivePath[act.PathSegIndex];
                            if (!_space.IsPassable(nextNode))
                            {
                                act.ActivePath = null;
                                act.PauseTimer = 0.25f;
                                break;
                            }
                            Vector3 wpXZ = NodeToXZ(nextNode);
                            Vector3 toWp = wpXZ - curXZ;
                            float dist = toWp.magnitude;
                            if (dist <= remain)
                            {
                                curXZ = wpXZ;
                                movedDist += dist;
                                remain -= dist;
                                act.CurrentAnchorNode = nextNode;
                                act.PathSegIndex++;
                                if (act.PathSegIndex >= act.ActivePath.Length)
                                {
                                    // 到达真实建筑门口，短暂停留再出发下一段
                                    act.ActivePath = null;
                                    act.PauseTimer = BuildingPauseSec;
                                    break;
                                }
                            }
                            else
                            {
                                curXZ += (toWp / dist) * remain;
                                movedDist += remain;
                                remain = 0f;
                            }
                        }
                    }
                }

                // 4) 每帧实时采样连续地表高度，确保双脚贴地、绝不埋地或浮空
                float groundY = _hf.SampleWorld(curXZ.x, curXZ.z);
                Vector3 nextPos = new Vector3(curXZ.x, groundY, curXZ.z);

                Vector3 delta = nextPos - act.WorldPos;
                delta.y = 0f;
                float actualHorizDist = delta.magnitude;
                if (actualHorizDist > 1e-4f)
                {
                    var lookRot = Quaternion.LookRotation(delta / actualHorizDist, Vector3.up);
                    act.Xf.rotation = Quaternion.Slerp(act.Xf.rotation, lookRot, 1f - Mathf.Exp(-10f * dt));
                }

                act.Xf.position = nextPos;
                act.PrevPos = act.WorldPos;
                act.WorldPos = nextPos;

                // 5) 步态动画与位移 1:1 绑定：
                //    - 实际水平位移推进步态相位（走 StrideLengthMeters = 1.45m 刚好迈完完整左右两步）；
                //    - 停步时平滑过渡到站姿，绝不滑步、绝不原地踏步；
                //    - 超过 animCullDist (95m) 的远景小人跳过骨骼矩阵更新以节省 CPU，跟随小人始终全帧驱动。
                bool isFollowed = FollowLogical != null && FollowLogical.Id == ag.Id;
                if (isFollowed) FollowWorldPos = nextPos;

                if (act.Rig != null && act.Rig.Bound)
                {
                    float camDistSq = (nextPos - activeCamPos).sqrMagnitude;
                    if (isFollowed || camDistSq <= cullDistSq)
                    {
                        float instSpeed = actualHorizDist / dt;
                        float targetWeight = instSpeed > 0.08f ? Mathf.Clamp01(instSpeed / 0.6f) : 0f;
                        act.GaitWeight = Mathf.Lerp(act.GaitWeight, targetWeight, 1f - Mathf.Exp(-12f * dt));
                        if (actualHorizDist > 1e-5f)
                            act.GaitPhase = (act.GaitPhase + actualHorizDist / StrideLengthMeters) % 1f;

                        ApplyGaitPose(act.Rig, act.Xf, act.GaitPhase, act.GaitWeight);
                    }
                }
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

        float GetTerrainWalkSpeed(int nodeId, float baseWalk)
        {
            switch (_space.GetTerrain(nodeId))
            {
                case TerrainType.Road:   return baseWalk * 1.35f; // 泥土路快步走 ~2.16 m/s
                case TerrainType.Yellow: return baseWalk * 0.72f; // 15°~45° 斜坡慢走 ~1.15 m/s
                default:                 return baseWalk;         // 平原草地正常步行 ~1.60 m/s
            }
        }

        /// <summary>
        /// 应用验收通过的 v6.1 自然垂臂 14 骨骼行走姿态：
        /// 腿部与自然垂臂统一绕角色右侧水平轴 (host.right) 交替前后摆动，
        /// 旋转轴经 bone.parent.InverseTransformDirection 换算后左乘 rest，零拍翅膀、零漂移。
        /// </summary>
        static void ApplyGaitPose(BoneRig rig, Transform host, float phase01, float weight)
        {
            float a = phase01 * 2f * Mathf.PI;
            float sw = Mathf.Sin(a) * weight;
            Vector3 sideAxis = host.right;

            SetSwing(rig.ThighL, rig.ThighL0, sideAxis, AmpThigh * sw);
            SetSwing(rig.ThighR, rig.ThighR0, sideAxis, -AmpThigh * sw);
            SetSwing(rig.ShinL, rig.ShinL0, sideAxis, AmpShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f)) * weight);
            SetSwing(rig.ShinR, rig.ShinR0, sideAxis, AmpShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f + Mathf.PI)) * weight);
            SetSwing(rig.FootL, rig.FootL0, sideAxis, -AmpFoot * sw);
            SetSwing(rig.FootR, rig.FootR0, sideAxis, AmpFoot * sw);

            // 自然垂臂交替摆动（左手配右脚）
            SetSwing(rig.ArmL, rig.ArmL0, sideAxis, -AmpArm * sw);
            SetSwing(rig.ArmR, rig.ArmR0, sideAxis, AmpArm * sw);
            SetSwing(rig.ForearmL, rig.ForearmL0, sideAxis, -AmpForearm * weight);
            SetSwing(rig.ForearmR, rig.ForearmR0, sideAxis, -AmpForearm * weight);

            // 躯干轻微前倾 + 骨盆自然起伏
            SetSwing(rig.Spine, rig.Spine0, sideAxis, -SpineLean * weight);
            if (rig.Pelvis != null)
            {
                float bob = (AmpBob * Mathf.Abs(Mathf.Sin(a)) + AmpBob * 0.35f) * weight;
                rig.Pelvis.localPosition = rig.Pelvis0 + Vector3.up * bob;
            }
        }

        static void SetSwing(Transform bone, Quaternion rest, Vector3 axisWorld, float deg)
        {
            if (bone == null || bone.parent == null) return;
            Vector3 axisInParent = bone.parent.InverseTransformDirection(axisWorld.normalized);
            bone.localRotation = Quaternion.AngleAxis(deg, axisInParent) * rest;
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
