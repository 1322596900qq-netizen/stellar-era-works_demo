using System.Collections.Generic;
using PathfindingV8.Core;
using PathfindingV8.Simulation;
using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>
    /// 小人表现层（只读消费逻辑路径，严禁回写逻辑状态）：
    /// 1. 修正 WalkingCount 统计口径（真实反映全部 100 名行人，不再受相机距离剔除干扰）；
    /// 2. 接入 PathV8RoadRibbonMesh 路带吸附：当道路(3.5m/7.0m)不占满整格时，自动将路网航点吸附到
    ///    真实连续路带中心线并按双道靠右偏移(+1.65m)/单道微偏(+0.45m)行走；
    /// 3. 地表寻路路径折线可视化（LineRenderer，支持一键开关，高亮跟拍路线）；
    /// 4. 保留 VillagerGaitRig 位移同步步态、BuildGaitStrip 与 BuildGaitRunner 验收接口。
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

        const float AmpThigh = 21f;
        const float AmpShin = 29f;
        const float AmpArm = 18f;
        const float AmpForearm = 10f;
        const float AmpFoot = 10f;
        const float AmpBob = 0.015f;
        const float SpineLean = 2f;
        const float PelvisYaw = 3.5f;
        const float BuildingPauseSec = 0.6f;
        const int MaxVisiblePathLines = 24;

        public float VisualSpeedScale = 1.0f;
        public bool ShowPathLines = true;
        public bool ShowOverviewBeacons = true;

        sealed class Actor
        {
            public Transform Xf;
            public Transform Model;
            public Transform Beacon;
            public VillagerGaitRig Rig;
            public float StrideMeters = 0.63f;
            public Vector3 WorldPos;
            public Vector3 PrevPos;

            public int CurrentAnchorNode;
            public int[] ActivePath;
            public int[] LastPath;
            public int[] DonePath;
            public int PathSegIndex;
            public float PauseTimer;

            public float GaitPhase;
            public float GaitWeight;
        }

        readonly List<Actor> _actors = new List<Actor>();
        readonly List<LineRenderer> _pathLines = new List<LineRenderer>();
        LineRenderer _followLine;
        Material _pathMatNormal;
        Material _pathMatFollow;
        Material _beaconMat;
        AgentNavigation _agents;
        PathV8HeightField _hf;
        FlatChunkGridSpace _space;
        PathV8RoadRibbonMesh _roads;
        readonly List<Transform> _triMarks = new List<Transform>();
        float _lineRefreshAcc;

        public NavAgent FollowLogical { get; private set; }
        public Vector3 FollowWorldPos { get; private set; }
        public Vector3 FollowForward { get; private set; } = Vector3.forward;
        public int BoundCount { get; private set; }
        public int WalkingCount { get; private set; }
        public int ResyncCount { get; private set; }
        public int AttachedCount { get; private set; }
        public int PathAgentCount { get; private set; }

        public string ActorPos(int i)
        {
            if (i < 0 || i >= _actors.Count) return "n/a";
            var a = _actors[i];
            return string.Format("Xf({0:F1},{1:F1},{2:F1}) W({3:F1},{4:F1},{5:F1}) seg={6}/{7}",
                a.Xf.position.x, a.Xf.position.y, a.Xf.position.z,
                a.WorldPos.x, a.WorldPos.y, a.WorldPos.z,
                a.PathSegIndex, a.ActivePath != null ? a.ActivePath.Length : -1);
        }

        public Vector3 Centroid()
        {
            // 取 x/z 中位数而不是质心：100 人分散在 4500m 全图，质心常落在没人的空地。
            if (_actors.Count == 0) return Vector3.zero;
            var xs = new float[_actors.Count];
            var zs = new float[_actors.Count];
            for (int i = 0; i < _actors.Count; i++)
            {
                xs[i] = _actors[i].Xf.position.x;
                zs[i] = _actors[i].Xf.position.z;
            }
            System.Array.Sort(xs);
            System.Array.Sort(zs);
            return new Vector3(xs[xs.Length / 2], 0f, zs[zs.Length / 2]);
        }

        public void Build(AgentNavigation agents, FlatChunkGridSpace space, PathV8HeightField hf, PathV8RoadRibbonMesh roads = null)
        {
            _agents = agents;
            _space = space;
            _hf = hf;
            _roads = roads;
            var root = new GameObject("Villagers3D").transform;
            root.SetParent(transform, false);

            var unlit = Shader.Find("Unlit/Color") ?? Shader.Find("Sprites/Default");
            _beaconMat = new Material(unlit) { color = new Color(1f, 0.88f, 0.22f) };
            _pathMatNormal = new Material(unlit) { color = new Color(0.18f, 0.78f, 0.96f, 0.75f) };
            _pathMatFollow = new Material(unlit) { color = new Color(1f, 0.58f, 0.12f, 0.95f) };

            for (int i = 0; i < agents.Agents.Count; i++)
            {
                var ag = agents.Agents[i];
                var act = SpawnActor(root, Prefabs[i % Prefabs.Length], i);
                act.CurrentAnchorNode = (ag.Triangle != null && ag.Triangle.Length > 0 && ag.Triangle[0] != null)
                    ? ag.Triangle[0].Id
                    : ag.Node;
                Vector3 wp = NodeToWorld(act.CurrentAnchorNode);
                act.Xf.position = wp;
                act.WorldPos = wp;
                act.PrevPos = wp;
                act.GaitPhase = (i * 0.37f) % 1f;
                _actors.Add(act);
            }

            BuildPathLines(root);
        }

        void BuildPathLines(Transform parent)
        {
            var lineRoot = new GameObject("PathLines").transform;
            lineRoot.SetParent(parent, false);
            for (int i = 0; i < MaxVisiblePathLines; i++)
                _pathLines.Add(CreateLine(lineRoot, "PathLine_" + i, _pathMatNormal, 0.55f));
            _followLine = CreateLine(lineRoot, "FollowPathLine", _pathMatFollow, 0.95f);
        }

        static LineRenderer CreateLine(Transform parent, string name, Material mat, float width)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var lr = go.AddComponent<LineRenderer>();
            lr.sharedMaterial = mat;
            lr.useWorldSpace = true;
            lr.startWidth = width;
            lr.endWidth = width;
            lr.numCornerVertices = 2;
            lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            lr.receiveShadows = false;
            lr.positionCount = 0;
            return lr;
        }

        Actor SpawnActor(Transform parent, string prefabPath, int index)
        {
            var host = new GameObject("Villager_" + index);
            host.transform.SetParent(parent, false);

            var prefab = Resources.Load<GameObject>(prefabPath);
            Transform model;
            VillagerGaitRig rig = null;
            if (prefab != null)
            {
                var go = Object.Instantiate(prefab, host.transform);
                go.name = "Model";
                foreach (var a in go.GetComponentsInChildren<Animator>(true)) a.enabled = false;
                ApplyMatteClayMaterials(go);
                go.transform.localScale = Vector3.one;
                go.transform.localPosition = Vector3.zero;
                go.transform.localRotation = Quaternion.identity;
                AlignFeet(go.transform, host.transform);
                model = go.transform;
                rig = new VillagerGaitRig();
                rig.Bind(go.transform);
            }
            else
            {
                var cap = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                Object.DestroyImmediate(cap.GetComponent<Collider>());
                cap.transform.SetParent(host.transform, false);
                cap.transform.localPosition = new Vector3(0f, 0.9f, 0f);
                model = cap.transform;
            }

            var beacon = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            beacon.name = "OverviewBeacon";
            Object.DestroyImmediate(beacon.GetComponent<Collider>());
            beacon.transform.SetParent(host.transform, false);
            beacon.transform.localPosition = new Vector3(0f, 2.8f, 0f);
            beacon.transform.localScale = Vector3.one * 1.4f;
            beacon.GetComponent<MeshRenderer>().sharedMaterial = _beaconMat;

            var act = new Actor
            {
                Xf = host.transform,
                Model = model,
                Beacon = beacon.transform,
                Rig = rig,
                WorldPos = host.transform.position,
                PrevPos = host.transform.position,
                PauseTimer = 0f,
                GaitWeight = 0f
            };
            if (rig != null && rig.Bound)
                act.StrideMeters = VillagerGaitRig.StridePerCycle(rig.LegLength, AmpThigh);
            return act;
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
                    if (mat.HasProperty("_Metallic") && mat.GetFloat("_Metallic") > 0.45f) continue;
                    if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.18f);
                    if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.18f);
                }
            }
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

        public GameObject BuildGaitStrip(Vector3 origin, float spacing, int count, string prefabPath = null)
        {
            var root = new GameObject("GaitStrip").transform;
            string path = string.IsNullOrEmpty(prefabPath) ? Prefabs[0] : prefabPath;
            var prefab = Resources.Load<GameObject>(path);
            if (prefab == null) return root.gameObject;

            for (int k = 0; k < count; k++)
            {
                var host = new GameObject("Phase_" + k);
                host.transform.SetParent(root, false);
                host.transform.position = origin + new Vector3(0f, 0f, k * spacing);
                host.transform.rotation = Quaternion.identity;

                var go = Object.Instantiate(prefab, host.transform);
                go.name = "Model";
                foreach (var a in go.GetComponentsInChildren<Animator>(true)) a.enabled = false;
                go.transform.localPosition = Vector3.zero;
                go.transform.localRotation = Quaternion.identity;
                AlignFeet(go.transform, host.transform);

                var rig = new VillagerGaitRig();
                if (!rig.Bind(go.transform)) continue;
                if (k == 0) rig.LogRestPose("strip", host.transform);
                var p = GaitParams();
                float phase = k / (float)count;
                rig.Apply(p, host.transform.right, host.transform.up, phase, 1f);
                rig.FootForward(host.transform, out float fl, out float fr);
                Debug.Log(string.Format("[GaitStrip] k={0} phase={1:F3} footL={2:F3} footR={3:F3} legLen={4:F3}",
                    k, phase, fl, fr, rig.LegLength));
            }
            return root.gameObject;
        }

        public GaitRunner BuildGaitRunner(Vector3 origin, float speed = 0.95f)
        {
            var host = new GameObject("GaitRunner");
            host.transform.position = origin;
            host.transform.rotation = Quaternion.identity;

            var prefab = Resources.Load<GameObject>(Prefabs[0]);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab, host.transform);
            go.name = "Model";
            foreach (var a in go.GetComponentsInChildren<Animator>(true)) a.enabled = false;
            go.transform.localPosition = Vector3.zero;
            go.transform.localRotation = Quaternion.identity;
            AlignFeet(go.transform, host.transform);

            var rig = new VillagerGaitRig();
            if (!rig.Bind(go.transform)) return null;

            Vector3 centerOffset = Vector3.zero;
            var rends = go.GetComponentsInChildren<Renderer>(true);
            if (rends.Length > 0)
            {
                var b = rends[0].bounds;
                for (int r = 1; r < rends.Length; r++) b.Encapsulate(rends[r].bounds);
                Vector3 local = host.transform.InverseTransformPoint(b.center);
                centerOffset = new Vector3(local.x, 0f, local.z);
            }

            var p = GaitParams();
            var runner = host.AddComponent<GaitRunner>();
            runner.camTargetOffset = centerOffset;
            runner.Init(rig, p, VillagerGaitRig.StridePerCycle(rig.LegLength, AmpThigh), 0.125f);
            runner.speed = speed;
            return runner;
        }

        static VillagerGaitParams GaitParams() => new VillagerGaitParams
        {
            ampThigh = AmpThigh,
            ampShin = AmpShin,
            ampArm = AmpArm,
            ampForearm = AmpForearm,
            ampFoot = AmpFoot,
            ampBob = AmpBob,
            spineLean = SpineLean,
            pelvisYaw = PelvisYaw,
            armsDownRestPose = true
        };

        public NavAgent PickActiveVisualMover(NavAgent fallback)
        {
            NavAgent best = null;
            int bestScore = int.MinValue;
            NavAgent crowdedBest = null;
            int crowdedScore = int.MinValue;
            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var act = _actors[i];
                var ag = _agents.Agents[i];
                if (act.ActivePath == null || act.ActivePath.Length < 3) continue;
                if (act.Rig == null || !act.Rig.Bound) continue;

                var t = _space.GetTerrain(act.CurrentAnchorNode);
                if (t == TerrainType.Yellow || t == TerrainType.Red) continue;

                float h0 = act.WorldPos.y;
                float maxDiff = 0f;
                for (int k = 0; k < 4; k++)
                {
                    float ang = k * Mathf.PI * 0.5f;
                    float dx = Mathf.Cos(ang) * 6f, dz = Mathf.Sin(ang) * 6f;
                    float dh = Mathf.Abs(_hf.SampleWorld(act.WorldPos.x + dx, act.WorldPos.z + dz) - h0);
                    if (dh > maxDiff) maxDiff = dh;
                }
                if (maxDiff > 1.5f) continue;

                int score = (t == TerrainType.Road ? 5 : 3) - Mathf.RoundToInt(maxDiff * 2f);
                bool crowded = false;
                for (int j = 0; j < _actors.Count; j++)
                {
                    if (j == i) continue;
                    Vector3 d = _actors[j].WorldPos - act.WorldPos;
                    d.y = 0f;
                    if (d.sqrMagnitude < 6.25f) { crowded = true; break; }
                }

                if (crowded)
                {
                    if (crowdedScore < score) { crowdedScore = score; crowdedBest = ag; }
                    continue;
                }
                if (score > bestScore) { bestScore = score; best = ag; }
            }
            return best ?? crowdedBest ?? fallback;
        }

        /// <summary>屏幕空间拾取：取投影到点击位置最近、且在相机前方的已绑定小人（无碰撞体也可点）。</summary>
        public NavAgent PickNearestToScreen(Vector2 screenPos, Camera cam, float maxPixels = 55f)
        {
            if (cam == null || _agents == null || _actors.Count == 0) return null;
            NavAgent best = null;
            float bestScore = float.MaxValue;
            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var act = _actors[i];
                if (act.Rig == null || !act.Rig.Bound) continue;
                Vector3 sp = cam.WorldToScreenPoint(act.WorldPos + Vector3.up * 0.95f);
                if (sp.z <= 0.1f) continue;
                float d = ((Vector2)sp - screenPos).magnitude;
                if (d > maxPixels) continue;
                float depthPenalty = Mathf.Clamp((sp.z - 20f) / 400f, 0f, 1f) * 12f;
                float score = d + depthPenalty;
                if (score < bestScore) { bestScore = score; best = _agents.Agents[i]; }
            }
            return best;
        }

        /// <summary>按 dir(±1) 循环找下一个有路径的行人，用于「上一个 / 下一个」跟拍切换。</summary>
        public NavAgent PickNext(int dir, NavAgent current)
        {
            int n = _agents == null ? 0 : Mathf.Min(_actors.Count, _agents.Agents.Count);
            if (n <= 0) return null;

            int start = -1;
            for (int i = 0; i < n; i++)
            {
                if (current != null && _agents.Agents[i].Id == current.Id) { start = i; break; }
            }
            if (start < 0) start = dir >= 0 ? -1 : 0;

            for (int k = 1; k <= n; k++)
            {
                int idx = ((start + dir * k) % n + n) % n;
                var ag = _agents.Agents[idx];
                if (ag.Path != null && ag.Path.Length > 1) return ag;
            }
            return _agents.Agents[((start + dir) % n + n) % n];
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
                    FollowForward = _actors[i].Xf.forward;
                    break;
                }
            }
        }

        public void Tick(float dt)
        {
            Tick(dt, FollowWorldPos, 9999f, false);
        }

        public void Tick(float dt, Vector3 activeCamPos, float animCullDist, bool isFollowMode = false)
        {
            if (dt <= 0f) return;

            float baseWalk = Mathf.Clamp(PathV8VisualScale.WalkSpeedMps, 1.3f, 1.85f) * Mathf.Max(0.1f, VisualSpeedScale);
            float cullDistSq = animCullDist * animCullDist;
            BoundCount = 0;
            WalkingCount = 0;
            AttachedCount = 0;
            PathAgentCount = 0;

            bool showBeacons = ShowOverviewBeacons && !isFollowMode;

            for (int i = 0; i < _actors.Count && i < _agents.Agents.Count; i++)
            {
                var ag = _agents.Agents[i];
                var act = _actors[i];

                if (act.Beacon != null && act.Beacon.gameObject.activeSelf != showBeacons)
                    act.Beacon.gameObject.SetActive(showBeacons);

                if (act.Rig != null && act.Rig.Bound) BoundCount++;
                if (ag.Path != null && ag.Path.Length > 1) PathAgentCount++;
                if (act.ActivePath != null) AttachedCount++;

                if (ag.Path != null && ag.Path.Length > 1 && ag.Path != act.LastPath)
                {
                    act.LastPath = ag.Path;
                    if (act.DonePath != null && act.DonePath != ag.Path) act.DonePath = null;
                }

                if (act.ActivePath == null)
                {
                    if (act.PauseTimer > 0f) act.PauseTimer -= dt;
                    else TryAttachPath(act);
                }

                Vector3 curXZ = new Vector3(act.WorldPos.x, 0f, act.WorldPos.z);
                bool movedThisFrame = false;

                if (act.ActivePath != null && act.PathSegIndex < act.ActivePath.Length)
                {
                    int targetNode = act.ActivePath[act.PathSegIndex];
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
                            int prevNode = act.PathSegIndex > 0 ? act.ActivePath[act.PathSegIndex - 1] : act.CurrentAnchorNode;
                            Vector3 wpXZ = NodeToSnappedXZ(nextNode, prevNode);
                            Vector3 toWp = wpXZ - curXZ;
                            float dist = toWp.magnitude;
                            if (dist <= remain)
                            {
                                curXZ = wpXZ;
                                remain -= dist;
                                movedThisFrame |= dist > 1e-4f;
                                act.CurrentAnchorNode = nextNode;
                                act.PathSegIndex++;
                                if (act.PathSegIndex >= act.ActivePath.Length)
                                {
                                    act.DonePath = act.ActivePath;
                                    act.ActivePath = null;
                                    act.PauseTimer = BuildingPauseSec;
                                    break;
                                }
                            }
                            else
                            {
                                curXZ += (toWp / dist) * remain;
                                movedThisFrame |= remain > 1e-4f;
                                remain = 0f;
                            }
                        }
                    }
                }

                if (movedThisFrame) WalkingCount++;

                float roadLift = _space.GetTerrain(act.CurrentAnchorNode) == TerrainType.Road ? 0.12f : 0f;
                float groundY = _hf.SampleWorld(curXZ.x, curXZ.z) + roadLift;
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

                bool isFollowed = FollowLogical != null && FollowLogical.Id == ag.Id;
                if (isFollowed)
                {
                    FollowWorldPos = nextPos;
                    FollowForward = act.Xf.forward;
                }

                if (act.Rig != null && act.Rig.Bound)
                {
                    float camDistSq = (nextPos - activeCamPos).sqrMagnitude;
                    if (isFollowed || camDistSq <= cullDistSq)
                    {
                        float instSpeed = actualHorizDist / dt;
                        float targetWeight = instSpeed > 0.08f ? Mathf.Clamp01(instSpeed / 0.6f) : 0f;
                        act.GaitWeight = Mathf.Lerp(act.GaitWeight, targetWeight, 1f - Mathf.Exp(-12f * dt));
                        if (actualHorizDist > 1e-5f)
                            act.GaitPhase = (act.GaitPhase + actualHorizDist / Mathf.Max(0.2f, act.StrideMeters)) % 1f;

                        act.Rig.Apply(GaitParams(), act.Xf.right, Vector3.up, act.GaitPhase, act.GaitWeight);
                    }
                }
            }

            _lineRefreshAcc += dt;
            if (_lineRefreshAcc >= 0.15f)
            {
                _lineRefreshAcc = 0f;
                RefreshPathLines();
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

        /// <summary>
        /// 道路不占满整格时的表现航点吸附：
        /// 若该格存在 3.5m/7.0m 连续路带，则吸附到真实路带中心线，并按行进方向靠右偏移
        /// （7.0m 双道右偏 +1.65m 实现双向分流；3.5m 单道右偏 +0.45m）。
        /// </summary>
        Vector3 NodeToSnappedXZ(int nodeId, int prevNodeId)
        {
            if (_roads != null && _roads.TryGetRoadSnap(nodeId, out var snapXZ, out float width))
            {
                if (prevNodeId >= 0)
                {
                    Vector3 prevXZ = _roads.TryGetRoadSnap(prevNodeId, out var pSnap, out _)
                        ? pSnap
                        : NodeToXZ(prevNodeId);
                    Vector3 dir = snapXZ - prevXZ;
                    dir.y = 0f;
                    float len = dir.magnitude;
                    if (len > 0.5f)
                    {
                        Vector3 right = new Vector3(dir.z / len, 0f, -dir.x / len); // Unity 左手系右侧
                        float laneOff = width >= 6.0f ? 1.65f : 0.45f;
                        snapXZ += right * laneOff;
                    }
                }
                return snapXZ;
            }
            return NodeToXZ(nodeId);
        }

        void RefreshPathLines()
        {
            if (!ShowPathLines)
            {
                for (int i = 0; i < _pathLines.Count; i++) _pathLines[i].positionCount = 0;
                if (_followLine != null) _followLine.positionCount = 0;
                return;
            }

            int used = 0;
            for (int i = 0; i < _actors.Count && used < _pathLines.Count; i++)
            {
                var act = _actors[i];
                if (act.ActivePath == null || act.ActivePath.Length < 2) continue;
                if (FollowLogical != null && _agents.Agents[i].Id == FollowLogical.Id) continue;
                WriteLine(_pathLines[used++], act.WorldPos, act.ActivePath, act.PathSegIndex, act.CurrentAnchorNode, 0.35f);
            }
            for (int i = used; i < _pathLines.Count; i++) _pathLines[i].positionCount = 0;

            if (_followLine != null)
            {
                Actor fAct = null;
                if (FollowLogical != null)
                {
                    for (int i = 0; i < _agents.Agents.Count && i < _actors.Count; i++)
                        if (_agents.Agents[i].Id == FollowLogical.Id) { fAct = _actors[i]; break; }
                }
                if (fAct != null && fAct.ActivePath != null && fAct.ActivePath.Length >= 2)
                    WriteLine(_followLine, fAct.WorldPos, fAct.ActivePath, fAct.PathSegIndex, fAct.CurrentAnchorNode, 0.45f);
                else
                    _followLine.positionCount = 0;
            }
        }

        void WriteLine(LineRenderer lr, Vector3 curWorld, int[] path, int startSeg, int anchorNode, float yOffset)
        {
            int remain = path.Length - startSeg;
            if (remain <= 0) { lr.positionCount = 0; return; }
            int count = Mathf.Min(remain + 1, 64);
            lr.positionCount = count;
            lr.SetPosition(0, curWorld + Vector3.up * yOffset);
            for (int k = 1; k < count; k++)
            {
                int idxCur = startSeg + k - 1;
                int node = path[idxCur];
                int prev = idxCur > 0 ? path[idxCur - 1] : anchorNode;
                Vector3 xz = NodeToSnappedXZ(node, prev);
                lr.SetPosition(k, new Vector3(xz.x, _hf.SampleWorld(xz.x, xz.z) + yOffset, xz.z));
            }
        }

        void TryAttachPath(Actor act)
        {
            var path = act.LastPath;
            if (path == null || path.Length < 2 || path == act.DonePath) return;

            int idx = -1;
            for (int i = 0; i < path.Length; i++)
            {
                if (path[i] == act.CurrentAnchorNode) { idx = i; break; }
            }

            if (idx < 0)
            {
                Vector3 wp = new Vector3(act.WorldPos.x, 0f, act.WorldPos.z);
                float bestSq = float.MaxValue;
                for (int i = 0; i < path.Length; i++)
                {
                    float d = (NodeToXZ(path[i]) - wp).sqrMagnitude;
                    if (d < bestSq) { bestSq = d; idx = i; }
                }
                if (idx < 0) return;
                act.CurrentAnchorNode = path[idx];
                ResyncCount++;
            }

            if (idx >= path.Length - 1) return;
            act.ActivePath = path;
            act.PathSegIndex = idx + 1;
        }

        float GetTerrainWalkSpeed(int nodeId, float baseWalk)
        {
            switch (_space.GetTerrain(nodeId))
            {
                case TerrainType.Road:   return baseWalk * 1.35f;
                case TerrainType.Yellow: return baseWalk * 0.72f;
                default:                 return baseWalk;
            }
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
