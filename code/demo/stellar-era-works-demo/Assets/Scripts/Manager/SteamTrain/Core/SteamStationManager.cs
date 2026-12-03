using System.Collections.Generic;
using UnityEngine;

namespace SteamTrain.Core
{
    public sealed class StationInstance
    {
        public string Id;
        public StationDef Def;
        public GameObject RootGo;
        public readonly List<RailEdge> PlatformEdges = new List<RailEdge>();
        public RailNode PosIn, PosOut, NegIn, NegOut;
        public readonly Dictionary<CargoKind, float> Inventory = new Dictionary<CargoKind, float>();
        public readonly List<GameObject> CrateGos = new List<GameObject>();
        public int TotalLoaded;
        public int TotalUnloaded;
    }

    /// <summary>
    /// 4 座多车道车站 + 精确双坡人字屋顶仓库 + 紧凑咽喉分道区（零巨型环线，1:1 复现定稿 Web v1.4）。
    /// </summary>
    public sealed class SteamStationManager : MonoBehaviour
    {
        public readonly Dictionary<string, StationInstance> Stations = new Dictionary<string, StationInstance>();
        public bool Link34Built { get; private set; }

        SteamWorldTerrain _terrain;
        SteamRailNetwork _railNet;
        GameObject _guide34Root;

        Material _matPad, _matPlatform, _matCanopy, _matWall, _matWhRoof, _matTimber, _matDoor, _matGuide;

        public static SteamStationManager Create(Transform parent, SteamWorldTerrain terrain, SteamRailNetwork railNet)
        {
            var go = new GameObject("SteamStationManager");
            go.transform.SetParent(parent, false);
            var mgr = go.AddComponent<SteamStationManager>();
            mgr.Init(terrain, railNet);
            return mgr;
        }

        void Init(SteamWorldTerrain terrain, SteamRailNetwork railNet)
        {
            _terrain = terrain;
            _railNet = railNet;

            _matPad      = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.StoneCool, 0.10f);
            _matPlatform = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.PlatformDeck, 0.14f);
            _matCanopy   = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.CanopyRoof, 0.22f);
            _matWall     = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.PlasterIvory, 0.12f);
            _matWhRoof   = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.WarehouseRoof, 0.16f);
            _matTimber   = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.TimberWarm, 0.12f);
            _matDoor     = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.DoorWood, 0.10f);
            _matGuide    = SteamTrainConfig.CreateUnlitColorMaterial(SteamTrainConfig.Hex("#ffcc4d"), false);

            foreach (var def in SteamTrainConfig.Stations)
                Stations[def.Id] = CreateStation(def);

            BuildInitialNetwork();
        }

        static Vector2 LocalToWorld(StationDef def, float lx, float lz)
        {
            float c = Mathf.Cos(def.AngleRad);
            float s = Mathf.Sin(def.AngleRad);
            return new Vector2(def.X + lx * c - lz * s, def.Z + lx * s + lz * c);
        }

        static Vector2 LocalDirToWorld(StationDef def, float dx, float dz)
        {
            float c = Mathf.Cos(def.AngleRad);
            float s = Mathf.Sin(def.AngleRad);
            return new Vector2(dx * c - dz * s, dx * s + dz * c);
        }

        /// <summary>构建与仓库墙体 100% 精确对齐的双坡人字屋顶网格（长 14.9m × 宽 7.3m × 高 2.35m）。</summary>
        static Mesh BuildGableRoofMesh(float lengthX, float widthZ, float heightY)
        {
            float hx = lengthX * 0.5f;
            float hz = widthZ * 0.5f;
            var verts = new List<Vector3>
            {
                // 前坡 (-Z 侧)
                new Vector3(-hx, 0f, -hz), new Vector3(hx, 0f, -hz), new Vector3(hx, heightY, 0f), new Vector3(-hx, heightY, 0f),
                // 后坡 (+Z 侧)
                new Vector3(hx, 0f, hz), new Vector3(-hx, 0f, hz), new Vector3(-hx, heightY, 0f), new Vector3(hx, heightY, 0f),
                // 左山墙 (-X)
                new Vector3(-hx, 0f, hz), new Vector3(-hx, 0f, -hz), new Vector3(-hx, heightY, 0f),
                // 右山墙 (+X)
                new Vector3(hx, 0f, -hz), new Vector3(hx, 0f, hz), new Vector3(hx, heightY, 0f)
            };
            var tris = new[]
            {
                0, 2, 1, 0, 3, 2,
                4, 6, 5, 4, 7, 6,
                8, 10, 9,
                11, 13, 12
            };
            var m = new Mesh { name = "WarehouseGableRoof" };
            m.SetVertices(verts);
            m.SetTriangles(tris, 0);
            m.RecalculateNormals();
            return m;
        }

        StationInstance CreateStation(StationDef def)
        {
            float yBase = SteamTrainConfig.StationPadHeight;
            var root = new GameObject("Station_" + def.Id);
            root.transform.SetParent(transform, false);
            root.transform.position = new Vector3(def.X, yBase, def.Z);
            root.transform.rotation = Quaternion.Euler(0f, -def.AngleRad * Mathf.Rad2Deg, 0f);

            int trackCount = def.TrackCount;
            float spacing = SteamTrainConfig.PlatformTrackSpacing;
            float halfLen = def.PlatformLen * 0.5f;
            float totalSpan = (trackCount - 1) * spacing;

            // 1. 站场混凝土地基
            var pad = CreateBox(root.transform, "StationPad",
                new Vector3(0f, -0.10f, 0f), new Vector3(def.PlatformLen + 14f, 0.32f, totalSpan + 16f), _matPad);
            pad.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            // 2. 多车道站台股道（物理一条清晰轨道 + 逻辑双向共享占用锁，实现《狂热运输2》式换端折返）
            var inst = new StationInstance { Id = def.Id, Def = def, RootGo = root };
            var westNodes = new List<RailNode>();
            var eastNodes = new List<RailNode>();
            Vector2 dirPos = LocalDirToWorld(def, 1f, 0f);
            Vector2 dirNeg = LocalDirToWorld(def, -1f, 0f);

            for (int i = 0; i < trackCount; i++)
            {
                float lz = -totalSpan * 0.5f + i * spacing;
                Vector2 wW = LocalToWorld(def, -halfLen, lz);
                Vector2 wE = LocalToWorld(def,  halfLen, lz);

                var nW = _railNet.AddNode(wW.x, wW.y, true, dirPos.x, dirPos.y, def.Id, i, "platform_west");
                var nE = _railNet.AddNode(wE.x, wE.y, true, dirPos.x, dirPos.y, def.Id, i, "platform_east");

                var cWE = _railNet.ComputeControlPoints(new Vector3(nW.X, 0f, nW.Z), new Vector3(nE.X, 0f, nE.Z), null, null, true);
                var cEW = _railNet.ComputeControlPoints(new Vector3(nE.X, 0f, nE.Z), new Vector3(nW.X, 0f, nW.Z), null, null, true);
                string pKey = $"{def.Id}_P{i}";

                var eWE = _railNet.AddEdge(nW, nE, cWE.p1, cWE.p2, false, true, def.Id, i, pKey, i >= trackCount / 2, false);
                var eEW = _railNet.AddEdge(nE, nW, cEW.p1, cEW.p2, false, true, def.Id, i, pKey, true, true);
                inst.PlatformEdges.Add(eWE);
                inst.PlatformEdges.Add(eEW);
                westNodes.Add(nW);
                eastNodes.Add(nE);
            }

            // 3. 站台、雨棚与带精确人字屋顶的站台仓库
            float[] sideOffsets = { -(totalSpan * 0.5f + 4.4f), totalSpan * 0.5f + 4.4f };
            Mesh gableRoofMesh = BuildGableRoofMesh(14.9f, 7.3f, 2.35f);

            for (int sIdx = 0; sIdx < sideOffsets.Length; sIdx++)
            {
                float sz = sideOffsets[sIdx];
                CreateBox(root.transform, "PlatformDeck", new Vector3(0f, 0.55f, sz), new Vector3(def.PlatformLen - 2f, 0.85f, 3.6f), _matPlatform);
                CreateBox(root.transform, "CanopyRoof", new Vector3(0f, 4.3f, sz), new Vector3(def.PlatformLen - 6f, 0.28f, 3.2f), _matCanopy);

                for (float px = -def.PlatformLen * 0.36f; px <= def.PlatformLen * 0.36f; px += 10f)
                {
                    var pil = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    pil.transform.SetParent(root.transform, false);
                    pil.transform.localPosition = new Vector3(px, 2.55f, sz);
                    pil.transform.localScale = new Vector3(0.30f, 1.7f, 0.30f);
                    Destroy(pil.GetComponent<Collider>());
                    pil.GetComponent<MeshRenderer>().sharedMaterial = _matTimber;
                }

                float whZ = sz + (sIdx == 0 ? -4.8f : 4.8f);
                int whCount = trackCount >= 6 ? 2 : 1;
                for (int w = 0; w < whCount; w++)
                {
                    float wx = whCount == 2 ? (w == 0 ? -11f : 11f) : (sIdx == 0 ? -6f : 6f);
                    CreateBox(root.transform, "WarehouseBody", new Vector3(wx, 2.8f, whZ), new Vector3(14f, 5.2f, 6.2f), _matWall);

                    var roofGo = new GameObject("WarehouseRoof");
                    roofGo.transform.SetParent(root.transform, false);
                    roofGo.transform.localPosition = new Vector3(wx, 5.38f, whZ);
                    roofGo.AddComponent<MeshFilter>().sharedMesh = gableRoofMesh;
                    var rmr = roofGo.AddComponent<MeshRenderer>();
                    rmr.sharedMaterial = _matWhRoof;
                    rmr.castShadows = true;

                    CreateBox(root.transform, "RidgeBeam", new Vector3(wx, 7.75f, whZ), new Vector3(15.1f, 0.24f, 0.34f), _matTimber);
                    CreateBox(root.transform, "WarehouseDoor", new Vector3(wx, 1.7f, whZ + (sIdx == 0 ? 3.1f : -3.1f)), new Vector3(3.2f, 3.0f, 0.3f), _matDoor);

                    CargoKind ck = def.Produces[w % def.Produces.Length];
                    Material crateMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.CargoColor(ck), 0.14f);
                    for (int c = 0; c < 4; c++)
                    {
                        var crate = CreateBox(root.transform, "CargoCrate",
                            new Vector3(wx - 2.4f + c * 1.6f, 1.5f, sz + (sIdx == 0 ? -1.1f : 1.1f)),
                            new Vector3(1.3f, 1.1f, 1.3f), crateMat);
                        inst.CrateGos.Add(crate);
                    }
                }
            }

            if (trackCount >= 6)
                CreateBox(root.transform, "CenterIsland", new Vector3(0f, 0.45f, 0f), new Vector3(def.PlatformLen - 6f, 0.65f, 1.8f), _matPlatform);

            // 4. 紧凑咽喉区道岔（6车道 36m / 4车道 28m）
            float throatDist = halfLen + (trackCount >= 6 ? 36f : 28f);
            float posCenterZ = -totalSpan * 0.25f;
            float negCenterZ =  totalSpan * 0.25f;

            Vector2 wPosIn  = LocalToWorld(def, -throatDist, posCenterZ);
            Vector2 wPosOut = LocalToWorld(def,  throatDist, posCenterZ);
            Vector2 wNegIn  = LocalToWorld(def,  throatDist, negCenterZ);
            Vector2 wNegOut = LocalToWorld(def, -throatDist, negCenterZ);

            inst.PosIn  = _railNet.AddNode(wPosIn.x,  wPosIn.y,  true, dirPos.x, dirPos.y, def.Id, -1, "throat");
            inst.PosOut = _railNet.AddNode(wPosOut.x, wPosOut.y, true, dirPos.x, dirPos.y, def.Id, -1, "throat");
            inst.NegIn  = _railNet.AddNode(wNegIn.x,  wNegIn.y,  true, dirNeg.x, dirNeg.y, def.Id, -1, "throat");
            inst.NegOut = _railNet.AddNode(wNegOut.x, wNegOut.y, true, dirNeg.x, dirNeg.y, def.Id, -1, "throat");

            Vector3 vPos = new Vector3(dirPos.x, 0f, dirPos.y);
            Vector3 vNeg = new Vector3(dirNeg.x, 0f, dirNeg.y);

            void ConnectFan(RailNode fromN, RailNode toN, bool amber, Vector3 d0, Vector3 d3)
            {
                var c = _railNet.ComputeControlPoints(
                    new Vector3(fromN.X, 0f, fromN.Z), new Vector3(toN.X, 0f, toN.Z), d0, d3, false);
                _railNet.AddEdge(fromN, toN, c.p1, c.p2, false, false, null, -1, null, amber, false);
            }

            foreach (var n in westNodes)
            {
                ConnectFan(inst.PosIn, n, false, vPos, vPos);
                ConnectFan(n, inst.NegOut, true, vNeg, vNeg);
            }
            foreach (var n in eastNodes)
            {
                ConnectFan(inst.NegIn, n, true, vNeg, vNeg);
                ConnectFan(n, inst.PosOut, false, vPos, vPos);
            }

            // 5. 悬浮 3D 车站名称牌
            var signGo = new GameObject("StationSign");
            signGo.transform.SetParent(root.transform, false);
            signGo.transform.localPosition = new Vector3(0f, 11.5f, 0f);
            var tm = signGo.AddComponent<TextMesh>();
            tm.text = $"{def.Name}\n{def.Subtitle}";
            tm.fontSize = 36;
            tm.characterSize = 0.42f;
            tm.anchor = TextAnchor.MiddleCenter;
            tm.alignment = TextAlignment.Center;
            tm.color = SteamTrainConfig.Hex("#1a2634");
            signGo.AddComponent<BillboardToCamera>();

            // 初始化仓库库存
            foreach (var k in def.Produces) inst.Inventory[k] = 120f;
            foreach (var k in def.Demands) if (!inst.Inventory.ContainsKey(k)) inst.Inventory[k] = 20f;

            return inst;
        }

        static GameObject CreateBox(Transform parent, string name, Vector3 localPos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = scale;
            Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public void BuildSmoothChain(RailNode fromNode, RailNode toNode, Vector2[] waypoints, bool isAmber, bool isCustom = false)
        {
            var pts = new List<Vector2> { new Vector2(fromNode.X, fromNode.Z) };
            if (waypoints != null) pts.AddRange(waypoints);
            pts.Add(new Vector2(toNode.X, toNode.Z));

            var nodes = new List<RailNode> { fromNode };
            for (int i = 1; i < pts.Count - 1; i++)
            {
                Vector2 d = (pts[i + 1] - pts[i - 1]).normalized;
                nodes.Add(_railNet.AddNode(pts[i].x, pts[i].y, true, d.x, d.y, null, -1, "normal", isCustom));
            }
            nodes.Add(toNode);

            for (int i = 0; i < nodes.Count - 1; i++)
            {
                var a = nodes[i];
                var b = nodes[i + 1];
                Vector3? t0 = a.HasDir ? (Vector3?)new Vector3(a.DirX, 0f, a.DirZ).normalized : null;
                Vector3? t3 = b.HasDir ? (Vector3?)new Vector3(b.DirX, 0f, b.DirZ).normalized : null;
                var ctrl = _railNet.ComputeControlPoints(new Vector3(a.X, 0f, a.Z), new Vector3(b.X, 0f, b.Z), t0, t3, false);
                _railNet.AddEdge(a, b, ctrl.p1, ctrl.p2, isCustom, false, null, -1, null, isAmber, false);
            }
        }

        void BuildInitialNetwork()
        {
            var S1 = Stations["S1"];
            var S2 = Stations["S2"];
            var S3 = Stations["S3"];
            var S4 = Stations["S4"];

            // 1) S1 <-> S2
            BuildSmoothChain(S1.NegOut, S2.PosIn, new[] { new Vector2(-96f, -108f), new Vector2(-128f, -76f) }, true);
            BuildSmoothChain(S2.NegOut, S1.PosIn, new[] { new Vector2(-122f, -80f), new Vector2(-90f, -116f) }, false);

            // 2) S1 <-> S3
            BuildSmoothChain(S1.PosOut, S3.PosIn, new[] { new Vector2(96f, -116f), new Vector2(132f, -76f) }, false);
            BuildSmoothChain(S3.NegOut, S1.NegIn, new[] { new Vector2(122f, -76f), new Vector2(90f, -108f) }, true);

            // 3) S1 <-> S4
            BuildSmoothChain(S1.NegOut, S4.PosIn, new[] { new Vector2(-94f, -102f), new Vector2(-108f, -56f), new Vector2(-106f, 36f), new Vector2(-94f, 102f) }, true);
            BuildSmoothChain(S4.PosOut, S1.NegIn, new[] { new Vector2(92f, 108f), new Vector2(106f, 54f), new Vector2(106f, -48f), new Vector2(92f, -98f) }, false);

            // 4) S2 <-> S4
            BuildSmoothChain(S2.PosOut, S4.PosIn, new[] { new Vector2(-128f, 86f), new Vector2(-98f, 120f) }, false);
            BuildSmoothChain(S4.NegOut, S2.NegIn, new[] { new Vector2(-102f, 134f), new Vector2(-126f, 90f) }, true);

            // 5) S5 货运港口 <-> S4 星纪总站（港铁联运单向双光轨）
            var S5 = Stations["S5"];
            BuildSmoothChain(S4.NegOut, S5.PosIn, new[] { new Vector2(-96f, 146f), new Vector2(-96f, 164f) }, true);
            BuildSmoothChain(S5.NegOut, S4.PosIn, new[] { new Vector2(-88f, 162f), new Vector2(-88f, 140f) }, false);
            BuildSmoothChain(S5.PosOut, S4.NegIn, new[] { new Vector2(90f, 162f), new Vector2(90f, 142f) }, false);
            BuildSmoothChain(S4.PosOut, S5.NegIn, new[] { new Vector2(96f, 144f), new Vector2(96f, 164f) }, true);

            // 6) S6 空港货运站 <-> S4 星纪总站（空铁联运单向双光轨）
            var S6 = Stations["S6"];
            BuildSmoothChain(S6.NegOut, S4.PosIn, new[] { new Vector2(-16f, 18f), new Vector2(-16f, 84f), new Vector2(-72f, 112f) }, true);
            BuildSmoothChain(S4.PosOut, S6.NegIn, new[] { new Vector2(96f, 96f), new Vector2(102f, 26f), new Vector2(96f, 2f) }, false);

            // S3 <-> S4 引导光柱（供玩家亲手铺设或一键接通）
            _guide34Root = new GameObject("Guide34");
            _guide34Root.transform.SetParent(transform, false);
            Vector2[] gPts = { new Vector2(135f, 56f), new Vector2(128f, 98f), new Vector2(96f, 128f), new Vector2(58f, 138f) };
            foreach (var p in gPts)
            {
                var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                ring.transform.SetParent(_guide34Root.transform, false);
                ring.transform.position = new Vector3(p.x, _terrain.GetHeight(p.x, p.y) + 0.45f, p.y);
                ring.transform.localScale = new Vector3(4.5f, 0.12f, 4.5f);
                Destroy(ring.GetComponent<Collider>());
                ring.GetComponent<MeshRenderer>().sharedMaterial = _matGuide;
            }
        }

        public bool AutoConnect34()
        {
            if (Link34Built) return false;
            var S3 = Stations["S3"];
            var S4 = Stations["S4"];
            BuildSmoothChain(S3.PosOut, S4.NegIn, new[] { new Vector2(134f, 88f), new Vector2(98f, 136f) }, true, true);
            BuildSmoothChain(S4.PosOut, S3.NegIn, new[] { new Vector2(92f, 120f), new Vector2(124f, 84f) }, false, true);
            Link34Built = true;
            if (_guide34Root != null) _guide34Root.SetActive(false);
            return true;
        }

        public void ResetCustomLinkState()
        {
            Link34Built = false;
            if (_guide34Root != null) _guide34Root.SetActive(true);
        }

        public void Tick(float dt)
        {
            foreach (var kv in Stations)
            {
                var st = kv.Value;
                foreach (var ck in st.Def.Produces)
                {
                    st.Inventory.TryGetValue(ck, out float cur);
                    st.Inventory[ck] = Mathf.Min(240f, cur + dt * 1.4f);
                }
                float total = 0f;
                foreach (var iv in st.Inventory) total += iv.Value;
                int showCount = Mathf.Max(1, Mathf.RoundToInt(st.CrateGos.Count * Mathf.Clamp01(total / 240f)));
                for (int i = 0; i < st.CrateGos.Count; i++)
                    if (st.CrateGos[i] != null) st.CrateGos[i].SetActive(i < showCount);
            }
        }
    }

    /// <summary>让 3D 车站名称牌始终面向主相机。</summary>
    public sealed class BillboardToCamera : MonoBehaviour
    {
        void LateUpdate()
        {
            var cam = Camera.main;
            if (cam != null) transform.rotation = Quaternion.LookRotation(transform.position - cam.transform.position);
        }
    }
}
