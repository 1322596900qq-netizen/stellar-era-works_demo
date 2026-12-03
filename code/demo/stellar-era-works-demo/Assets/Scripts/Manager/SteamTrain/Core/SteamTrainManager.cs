using System.Collections.Generic;
using UnityEngine;

namespace SteamTrain.Core
{
    public sealed class SteamTrainInstance
    {
        public string Id;
        public string Name;
        public string RouteA, RouteB;
        public string OriginStationId, TargetStationId;
        public string State = "running"; // running | loading | waiting | no_path
        public string StatusText = "发车中";
        public CargoKind? CargoType;
        public int CargoAmount;
        public float LoadTimer;

        public List<RailEdge> PathEdges = new List<RailEdge>();
        public int EdgeIndex;
        public float DistOnEdge;
        public string ReservedEdgeId;

        public GameObject LocoGo;
        public readonly List<GameObject> WagonGos = new List<GameObject>();
        public readonly List<MeshRenderer> WagonCargoRenderers = new List<MeshRenderer>();
        public readonly List<(Vector3 pos, Vector3 tan)> Trail = new List<(Vector3, Vector3)>();

        public Vector3 CurrentPos;
        public Vector3 CurrentTan = Vector3.forward;
        public float SmokeTimer;
    }

    /// <summary>
    /// 3D 蒸汽机车 + 3节铰接货车厢 + 蒸汽烟雾 + 单向光轨分道进站 + 站台换端折返（1:1 复现 js/trains.js）。
    /// </summary>
    public sealed class SteamTrainManager : MonoBehaviour
    {
        public readonly List<SteamTrainInstance> Trains = new List<SteamTrainInstance>();
        public int TotalDeliveredTons { get; private set; }
        public string FollowTrainId { get; set; }

        SteamRailNetwork _railNet;
        SteamStationManager _stationMgr;
        int _nextTrainId = 1;

        Material _matBody, _matBrass, _matWin, _matLamp, _matWood, _matWagonBase, _matPuff;
        readonly List<(GameObject go, Vector3 vel, float age, float maxAge)> _puffs = new List<(GameObject, Vector3, float, float)>();

        static readonly Color[] TrainPalette =
        {
            SteamTrainConfig.Hex("#b83c38"),
            SteamTrainConfig.Hex("#2f75b5"),
            SteamTrainConfig.Hex("#3b8c5a"),
            SteamTrainConfig.Hex("#c97d2e"),
            SteamTrainConfig.Hex("#7c4da8"),
            SteamTrainConfig.Hex("#2d8a8a")
        };

        public static SteamTrainManager Create(Transform parent, SteamRailNetwork railNet, SteamStationManager stationMgr)
        {
            var go = new GameObject("SteamTrainManager");
            go.transform.SetParent(parent, false);
            var mgr = go.AddComponent<SteamTrainManager>();
            mgr.Init(railNet, stationMgr);
            return mgr;
        }

        void Init(SteamRailNetwork railNet, SteamStationManager stationMgr)
        {
            _railNet = railNet;
            _stationMgr = stationMgr;

            _matBody      = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.LocoBody, 0.30f, 0.25f);
            _matBrass     = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.LocoTrim, 0.65f, 0.65f);
            _matWin       = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ffe49e"), false);
            _matLamp      = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#fff4c2"), false);
            _matWood      = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.WagonWood, 0.14f);
            _matWagonBase = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.WagonChassis, 0.22f);
            _matPuff      = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#f7fafc"), false);

            SpawnTrain("S1", "S2", TrainPalette[0], "苍松-镜湖 1号");
            SpawnTrain("S1", "S3", TrainPalette[1], "苍松-炭谷 2号");
            SpawnTrain("S1", "S4", TrainPalette[2], "北南特快 3号");
            SpawnTrain("S2", "S4", TrainPalette[3], "镜湖-总站 4号");
            SpawnTrain("S5", "S4", TrainPalette[4], "港铁进口 5号");
            SpawnTrain("S1", "S5", TrainPalette[2], "港铁出口 6号");
            SpawnTrain("S6", "S5", TrainPalette[0], "空铁海运 7号");
        }

        GameObject BuildLocomotive(Color accentColor)
        {
            var g = new GameObject("SteamLoco");
            g.transform.SetParent(transform, false);
            Material matRed = SteamTrainConfig.CreateMatteMaterial(accentColor, 0.35f, 0.10f);

            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 0.65f, 0f), new Vector3(2.1f, 0.55f, 6.4f), Vector3.zero, matRed);
            AddPart(g.transform, PrimitiveType.Cylinder, new Vector3(0f, 1.65f, 0.85f), new Vector3(1.76f, 2.05f, 1.76f), new Vector3(90f, 0f, 0f), _matBody);
            AddPart(g.transform, PrimitiveType.Cylinder, new Vector3(0f, 1.65f, 1.9f), new Vector3(1.84f, 0.14f, 1.84f), new Vector3(90f, 0f, 0f), _matBrass);
            AddPart(g.transform, PrimitiveType.Cylinder, new Vector3(0f, 2.75f, 2.15f), new Vector3(0.56f, 0.68f, 0.56f), Vector3.zero, _matBody);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 1.95f, -1.9f), new Vector3(2.15f, 2.2f, 2.1f), Vector3.zero, matRed);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 3.12f, -1.9f), new Vector3(2.45f, 0.22f, 2.5f), Vector3.zero, _matBody);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 2.25f, -1.85f), new Vector3(2.22f, 0.72f, 0.95f), Vector3.zero, _matWin);
            AddPart(g.transform, PrimitiveType.Sphere, new Vector3(0f, 1.9f, 2.95f), Vector3.one * 0.48f, Vector3.zero, _matLamp);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 0.55f, 3.35f), new Vector3(1.4f, 0.6f, 0.7f), new Vector3(0f, 45f, 0f), matRed);

            float[] wzs = { -2.0f, -0.5f, 1.0f, 2.2f };
            float[] wxs = { -1.02f, 1.02f };
            foreach (float wz in wzs)
                foreach (float wx in wxs)
                    AddPart(g.transform, PrimitiveType.Cylinder, new Vector3(wx, 0.48f, wz), new Vector3(0.96f, 0.10f, 0.96f), new Vector3(0f, 0f, 90f), _matBrass);

            return g;
        }

        (GameObject go, MeshRenderer cargoMr) BuildWagon()
        {
            var g = new GameObject("CargoWagon");
            g.transform.SetParent(transform, false);

            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 0.55f, 0f), new Vector3(2.0f, 0.42f, 4.9f), Vector3.zero, _matWagonBase);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(-0.92f, 1.2f, 0f), new Vector3(0.18f, 1.1f, 4.8f), Vector3.zero, _matWood);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0.92f, 1.2f, 0f), new Vector3(0.18f, 1.1f, 4.8f), Vector3.zero, _matWood);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 1.2f, 2.32f), new Vector3(2.0f, 1.1f, 0.18f), Vector3.zero, _matWood);
            AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 1.2f, -2.32f), new Vector3(2.0f, 1.1f, 0.18f), Vector3.zero, _matWood);

            var cargoMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.CargoColor(CargoKind.Coal), 0.14f);
            var cargoGo = AddPart(g.transform, PrimitiveType.Cube, new Vector3(0f, 1.28f, 0f), new Vector3(1.62f, 0.92f, 4.3f), Vector3.zero, cargoMat);
            cargoGo.SetActive(false);
            return (g, cargoGo.GetComponent<MeshRenderer>());
        }

        static GameObject AddPart(Transform parent, PrimitiveType type, Vector3 pos, Vector3 scale, Vector3 euler, Material mat)
        {
            var go = GameObject.CreatePrimitive(type);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            go.transform.localEulerAngles = euler;
            Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public SteamTrainInstance SpawnTrain(string fromId, string toId, Color? accent = null, string customName = null)
        {
            if (fromId == toId || !_stationMgr.Stations.TryGetValue(fromId, out var stFrom)) return null;
            string id = "T" + (_nextTrainId++);
            Color col = accent ?? TrainPalette[(_nextTrainId - 2) % TrainPalette.Length];
            string name = string.IsNullOrEmpty(customName) ? $"蒸汽货运 {_nextTrainId - 1}号" : customName;

            var tr = new SteamTrainInstance
            {
                Id = id, Name = name, RouteA = fromId, RouteB = toId,
                OriginStationId = fromId, TargetStationId = toId
            };

            bool found = false;
            foreach (var pe in stFrom.PlatformEdges)
            {
                if (PlanRouteTo(tr, toId, pe.ToId))
                {
                    found = true;
                    break;
                }
            }
            if (!found) return null;

            tr.LocoGo = BuildLocomotive(col);
            for (int i = 0; i < 3; i++)
            {
                var w = BuildWagon();
                tr.WagonGos.Add(w.go);
                tr.WagonCargoRenderers.Add(w.cargoMr);
            }

            CargoKind prod = stFrom.Def.Produces[0];
            tr.CargoType = prod;
            tr.CargoAmount = 24;
            SetCargoVisual(tr, prod, true);

            var pt = _railNet.SampleEdgeAt(tr.PathEdges[0], 0f);
            tr.CurrentPos = pt.pos;
            tr.CurrentTan = pt.tan;
            InitTrail(tr, pt.pos, pt.tan);
            Trains.Add(tr);
            return tr;
        }

        void SetCargoVisual(SteamTrainInstance tr, CargoKind kind, bool loaded)
        {
            Color c = SteamTrainConfig.CargoColor(kind);
            for (int i = 0; i < tr.WagonCargoRenderers.Count; i++)
            {
                var mr = tr.WagonCargoRenderers[i];
                mr.gameObject.SetActive(loaded);
                mr.material.color = c;
            }
        }

        bool PlanRouteTo(SteamTrainInstance tr, string stationId, string startNodeId)
        {
            if (!_stationMgr.Stations.TryGetValue(stationId, out var targetSt)) return false;
            var targetNodes = new List<string>();
            foreach (var pe in targetSt.PlatformEdges) targetNodes.Add(pe.ToId);

            var path = _railNet.FindPath(startNodeId, targetNodes, tr.Id);
            if (path == null || path.Count == 0)
            {
                tr.State = "no_path";
                tr.StatusText = $"无单向通路前往 {targetSt.Def.Name}";
                return false;
            }
            tr.PathEdges = path;
            tr.EdgeIndex = 0;
            tr.DistOnEdge = 0f;
            tr.State = "running";
            var last = path[path.Count - 1];
            int lane = last.PlatformIdx >= 0 ? last.PlatformIdx + 1 : 1;
            tr.StatusText = $"驶向 {targetSt.Def.Name} ({lane}道)";
            return true;
        }

        static void InitTrail(SteamTrainInstance tr, Vector3 pos, Vector3 tan)
        {
            tr.Trail.Clear();
            for (int i = 0; i < 40; i++)
                tr.Trail.Add((pos - tan * (i * 0.7f), tan));
        }

        static (Vector3 pos, Vector3 tan) SampleTrail(SteamTrainInstance tr, float targetDist)
        {
            float acc = 0f;
            for (int i = 0; i < tr.Trail.Count - 1; i++)
            {
                var a = tr.Trail[i];
                var b = tr.Trail[i + 1];
                float seg = Vector3.Distance(a.pos, b.pos);
                if (acc + seg >= targetDist)
                {
                    float f = (targetDist - acc) / Mathf.Max(1e-4f, seg);
                    return (Vector3.Lerp(a.pos, b.pos, f), Vector3.Lerp(a.tan, b.tan, f).normalized);
                }
                acc += seg;
            }
            return tr.Trail.Count > 0 ? tr.Trail[tr.Trail.Count - 1] : (tr.CurrentPos, tr.CurrentTan);
        }

        void SpawnPuff(Vector3 pos)
        {
            if (_puffs.Count > 80) return;
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.transform.SetParent(transform, false);
            go.transform.position = pos;
            go.transform.localScale = Vector3.one * 0.8f;
            Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = _matPuff;
            _puffs.Add((go, new Vector3((Random.value - 0.5f) * 0.8f, 2.6f, (Random.value - 0.5f) * 0.8f), 0f, 1.4f));
        }

        public void Tick(float dt)
        {
            for (int i = 0; i < Trains.Count; i++) UpdateTrain(Trains[i], dt);

            for (int i = _puffs.Count - 1; i >= 0; i--)
            {
                var p = _puffs[i];
                p.age += dt;
                float t = p.age / p.maxAge;
                if (t >= 1f)
                {
                    if (p.go != null) Destroy(p.go);
                    _puffs.RemoveAt(i);
                    continue;
                }
                p.go.transform.position += p.vel * dt;
                float s = (0.7f + t * 2.0f) * (1f - t * 0.35f);
                p.go.transform.localScale = Vector3.one * s;
                _puffs[i] = p;
            }
        }

        void UpdateTrain(SteamTrainInstance tr, float dt)
        {
            if (tr.State == "no_path")
            {
                tr.LoadTimer += dt;
                if (tr.LoadTimer > 1.5f)
                {
                    tr.LoadTimer = 0f;
                    if (tr.PathEdges.Count > 0)
                        PlanRouteTo(tr, tr.TargetStationId, tr.PathEdges[tr.PathEdges.Count - 1].ToId);
                }
                return;
            }

            if (tr.State == "loading")
            {
                tr.LoadTimer -= dt;
                tr.SmokeTimer += dt * 0.45f;
                if (tr.SmokeTimer > 0.18f) { tr.SmokeTimer = 0f; SpawnPuff(tr.CurrentPos + tr.CurrentTan * 2.1f + Vector3.up * 3.55f); }

                if (tr.LoadTimer <= 0f)
                {
                    if (_stationMgr.Stations.TryGetValue(tr.TargetStationId, out var st))
                    {
                        if (tr.CargoAmount > 0)
                        {
                            st.TotalUnloaded += tr.CargoAmount;
                            TotalDeliveredTons += tr.CargoAmount;
                        }
                        CargoKind ck = st.Def.Produces[Random.Range(0, st.Def.Produces.Length)];
                        st.Inventory.TryGetValue(ck, out float avail);
                        int take = Mathf.Min(24, Mathf.FloorToInt(avail));
                        st.Inventory[ck] = Mathf.Max(0f, avail - take);
                        st.TotalLoaded += take;
                        tr.CargoType = ck;
                        tr.CargoAmount = take > 0 ? take : 18;
                        SetCargoVisual(tr, ck, true);
                    }

                    // 《狂热运输2》式智能出站：比较直通出站与站台内换端折返
                    var lastEdge = tr.PathEdges[tr.PathEdges.Count - 1];
                    string prevOrigin = tr.OriginStationId;
                    tr.OriginStationId = tr.TargetStationId;
                    tr.TargetStationId = prevOrigin;

                    var targetSt = _stationMgr.Stations[tr.TargetStationId];
                    var targetNodes = new List<string>();
                    foreach (var pe in targetSt.PlatformEdges) targetNodes.Add(pe.ToId);

                    var pathThru = _railNet.FindPath(lastEdge.ToId, targetNodes, tr.Id);
                    var pathRev  = _railNet.FindPath(lastEdge.FromId, targetNodes, tr.Id);
                    float lenThru = PathLength(pathThru);
                    float lenRev  = PathLength(pathRev);

                    if (lenRev + 15f < lenThru && pathRev != null)
                    {
                        tr.PathEdges = pathRev;
                        tr.EdgeIndex = 0;
                        tr.DistOnEdge = 0f;
                        tr.State = "running";
                        var pt = _railNet.SampleEdgeAt(pathRev[0], 0f);
                        tr.CurrentPos = pt.pos;
                        tr.CurrentTan = pt.tan;
                        InitTrail(tr, pt.pos, pt.tan);
                        var fin = pathRev[pathRev.Count - 1];
                        int lane = fin.PlatformIdx >= 0 ? fin.PlatformIdx + 1 : 1;
                        tr.StatusText = $"换端发车 → {targetSt.Def.Name} ({lane}道)";
                    }
                    else
                    {
                        PlanRouteTo(tr, tr.TargetStationId, lastEdge.ToId);
                    }
                }
                return;
            }

            if (tr.EdgeIndex >= tr.PathEdges.Count) return;
            var edge = tr.PathEdges[tr.EdgeIndex];

            if (!string.IsNullOrEmpty(edge.ReservedBy) && edge.ReservedBy != tr.Id && tr.DistOnEdge < 2.5f)
            {
                tr.State = "waiting";
                tr.StatusText = "信号灯等候会车";
                return;
            }

            tr.State = "running";
            if (tr.ReservedEdgeId != edge.Id)
            {
                _railNet.SetEdgeReserved(tr.ReservedEdgeId, null);
                _railNet.SetEdgeReserved(edge.Id, tr.Id);
                tr.ReservedEdgeId = edge.Id;
            }

            float speed = edge.IsPlatform ? SteamTrainConfig.TrainApproachSpeed : SteamTrainConfig.TrainBaseSpeed;
            tr.DistOnEdge += speed * dt;

            while (tr.DistOnEdge >= edge.Length)
            {
                float overflow = tr.DistOnEdge - edge.Length;
                if (tr.EdgeIndex + 1 < tr.PathEdges.Count)
                {
                    var next = tr.PathEdges[tr.EdgeIndex + 1];
                    if (!string.IsNullOrEmpty(next.ReservedBy) && next.ReservedBy != tr.Id)
                    {
                        tr.DistOnEdge = edge.Length - 0.1f;
                        tr.State = "waiting";
                        tr.StatusText = "道岔前红灯等候";
                        break;
                    }
                    tr.EdgeIndex++;
                    tr.DistOnEdge = overflow;
                    _railNet.SetEdgeReserved(tr.ReservedEdgeId, null);
                    _railNet.SetEdgeReserved(next.Id, tr.Id);
                    tr.ReservedEdgeId = next.Id;
                    edge = next;
                }
                else
                {
                    tr.DistOnEdge = edge.Length;
                    tr.State = "loading";
                    tr.LoadTimer = SteamTrainConfig.LoadDuration;
                    string cName = tr.CargoType.HasValue ? SteamTrainConfig.CargoName(tr.CargoType.Value) : "货物";
                    int lane = edge.PlatformIdx >= 0 ? edge.PlatformIdx + 1 : 1;
                    tr.StatusText = $"{lane}道装卸 {cName}";
                    break;
                }
            }

            var active = tr.PathEdges[tr.EdgeIndex];
            var curPt = _railNet.SampleEdgeAt(active, tr.DistOnEdge);
            tr.CurrentPos = curPt.pos;
            tr.CurrentTan = curPt.tan;

            tr.LocoGo.transform.position = curPt.pos;
            tr.LocoGo.transform.rotation = Quaternion.LookRotation(curPt.tan, Vector3.up);

            if (tr.Trail.Count == 0 || Vector3.Distance(tr.Trail[0].pos, curPt.pos) > 0.45f)
            {
                tr.Trail.Insert(0, (curPt.pos, curPt.tan));
                if (tr.Trail.Count > 70) tr.Trail.RemoveAt(tr.Trail.Count - 1);
            }

            float[] lags = { 6.0f, 11.4f, 16.8f };
            for (int w = 0; w < tr.WagonGos.Count; w++)
            {
                var wp = SampleTrail(tr, lags[w]);
                tr.WagonGos[w].transform.position = wp.pos;
                tr.WagonGos[w].transform.rotation = Quaternion.LookRotation(wp.tan, Vector3.up);
            }

            tr.SmokeTimer += dt;
            if (tr.SmokeTimer > 0.18f)
            {
                tr.SmokeTimer = 0f;
                SpawnPuff(curPt.pos + curPt.tan * 2.1f + Vector3.up * 3.55f);
            }
        }

        static float PathLength(List<RailEdge> path)
        {
            if (path == null || path.Count == 0) return float.PositiveInfinity;
            float sum = 0f;
            for (int i = 0; i < path.Count; i++) sum += path[i].Length;
            return sum;
        }
    }
}
