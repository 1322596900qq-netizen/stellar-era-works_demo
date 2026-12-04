using System.Collections.Generic;
using ExcavationV82.Core;
using ExcavationV82.UnityView;
using UnityEngine;
using UnityEngine.Rendering;

namespace ExcavationPlannerV2
{
    /// <summary>
    /// 自定义 Shader 只靠 Shader.Find 在打包时会被剥离（Editor 里正常、Build 里变 null）。
    /// 统一先取 Resources 下的材质资产，取不到再退回 Shader.Find。
    /// </summary>
    static class PlannerMaterials
    {
        public static Material Create(string resourcePath, string shaderName)
        {
            var baseMat = Resources.Load<Material>(resourcePath);
            if (baseMat != null) return new Material(baseMat);
            var sh = Shader.Find(shaderName);
            return sh != null ? new Material(sh) : null;
        }
    }

    public sealed class PlannerDirector : MonoBehaviour
    {
        public PlannerSim Sim;
        public Camera Cam;
        public bool PreviewActive;
        public PlanStroke Preview;
        public float OrbitYaw = 0.55f;
        public float OrbitPitch = 0.62f;
        public float OrbitDist = 92f;
        public Vector3 Focus = new Vector3(8f, 2f, 0f);

        PlannerTerrainMesh _terrain;
        PlannerOverlay _overlay;
        readonly List<VehicleView> _trucks = new List<VehicleView>();
        VehicleView _exc;
        Material _seaMat;

        public void Build(PlannerSim sim)
        {
            Sim = sim;
            // 修复巨卡 797F 颜色发暗偏褐：EmptyScene 默认 AmbientMode=Skybox 会忽略 ambientLight，
            // 且旧太阳朝向在相机背光侧导致 PBR 金属漆面死黑。改为 Trilight 三向环境光 + 相机前侧 3/4 主光。
            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.66f, 0.72f);
            RenderSettings.ambientEquatorColor = new Color(0.52f, 0.50f, 0.44f);
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.30f, 0.25f);
            var sun = new GameObject("Sun");
            var light = sun.AddComponent<Light>();
            light.type = LightType.Directional;
            light.color = new Color(1f, 0.97f, 0.90f);
            light.intensity = 1.15f;
            sun.transform.rotation = Quaternion.Euler(46f, 145f, 0f);

            _terrain = new GameObject("Terrain").AddComponent<PlannerTerrainMesh>();
            _terrain.Build(sim);
            BuildSea();

            _overlay = new GameObject("Plans").AddComponent<PlannerOverlay>();
            _overlay.Build();

            var root = new GameObject("Fleet").transform;
            _exc = ProceduralMiningVehicles.SpawnFbx(root, "Excavator_Heavy_LOD0");
            string[] names = { "Truck_PickupDump_LOD0", "Truck_PickupDump_LOD0", "Truck_PickupDump_LOD0", "Truck_Mega797F_LOD0" };
            for (int i = 0; i < 4; i++)
                _trucks.Add(ProceduralMiningVehicles.SpawnFbx(root, names[i]));

            var camGo = new GameObject("Cam");
            Cam = camGo.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.55f, 0.72f, 0.88f);
            Cam.fieldOfView = 42f;
            Cam.nearClipPlane = 0.3f;
            Cam.farClipPlane = 400f;

            ApplyCamera();
            Sync();
        }

        void BuildSea()
        {
            // 水面只盖东岸海湾，不铺全图。内陆矿坑保持干土。
            float x0 = ExcavationConstants.GridToWorldX(26);
            float x1 = ExcavationConstants.GridToWorldX(39);
            float z0 = ExcavationConstants.GridToWorldZ(11);
            float z1 = ExcavationConstants.GridToWorldZ(30);
            var sea = new GameObject("BayWater");
            var mf = sea.AddComponent<MeshFilter>();
            var r = sea.AddComponent<MeshRenderer>();
            var mesh = new Mesh();
            float y = PlannerSim.SeaLevel;
            mesh.vertices = new[]
            {
                new Vector3(x0, y, z0), new Vector3(x1, y, z0),
                new Vector3(x1, y, z1), new Vector3(x0, y, z1)
            };
            mesh.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            mesh.RecalculateNormals();
            mf.sharedMesh = mesh;
            _seaMat = PlannerMaterials.Create("Foundation/PlannerStamp", "StellarEra/PlannerStamp");
            if (_seaMat != null)
            {
                _seaMat.SetColor("_Color", new Color(0.20f, 0.48f, 0.72f, 0.45f));
                r.sharedMaterial = _seaMat;
            }
        }

        public void ApplyCamera()
        {
            if (Cam == null) return;
            float cp = Mathf.Cos(OrbitPitch), sp = Mathf.Sin(OrbitPitch);
            var eye = Focus + new Vector3(Mathf.Sin(OrbitYaw) * cp, sp, Mathf.Cos(OrbitYaw) * cp) * OrbitDist;
            Cam.transform.position = eye;
            Cam.transform.LookAt(Focus + Vector3.up * 1.5f);
        }

        public void Sync()
        {
            _terrain.SetOverlay(Sim.ShowSlope);
            _terrain.Rebuild();
            _overlay.Rebuild(Sim, PreviewActive ? Preview : null);
            if (_exc != null)
            {
                var e = Sim.Excavator;
                ProceduralMiningVehicles.PlaceOnGround(_exc, e.Pos, e.Yaw, Sim.Terrain);
                float bucket = e.State == "digging" ? -0.55f : -0.15f;
                ProceduralMiningVehicles.ApplyExcavatorJoints(_exc, e.TailTip, e.BedTip, e.SoilSlump, bucket, e.SoilFill);
            }
            for (int i = 0; i < _trucks.Count && i < Sim.Trucks.Count; i++)
            {
                var t = Sim.Trucks[i];
                var v = _trucks[i];
                if (v == null) continue;
                ProceduralMiningVehicles.PlaceOnGround(v, t.Pos, t.Yaw, Sim.Terrain);
                ProceduralMiningVehicles.ApplyTruckJoints(v, t.BedTip, t.TailTip, t.SoilFill, t.SoilSlump, true);
            }
        }

        public void Orbit(float dyaw, float dpitch)
        {
            OrbitYaw += dyaw;
            OrbitPitch = Mathf.Clamp(OrbitPitch + dpitch, 0.18f, 1.25f);
            ApplyCamera();
        }

        public void Zoom(float d) { OrbitDist = Mathf.Clamp(OrbitDist - d, 28f, 160f); ApplyCamera(); }
        public void Pan(Vector3 worldDelta) { Focus += worldDelta; ApplyCamera(); }

        void OnDestroy()
        {
            if (_seaMat != null) { Destroy(_seaMat); _seaMat = null; }
        }
    }

    public sealed class PlannerTerrainMesh : MonoBehaviour
    {
        MeshFilter _mf;
        MeshRenderer _mr;
        Mesh _mesh;
        Material _mat;
        PlannerSim _sim;
        Vector3[] _verts;
        Vector3[] _norms;
        Color[] _cols;
        int[] _tris;

        public void Build(PlannerSim sim)
        {
            _sim = sim;
            _mf = gameObject.AddComponent<MeshFilter>();
            _mr = gameObject.AddComponent<MeshRenderer>();
            _mesh = new Mesh { name = "PlannerTerrain", indexFormat = IndexFormat.UInt32 };
            _mf.sharedMesh = _mesh;
            var baseMat = Resources.Load<Material>("Foundation/ExcavationTerrain");
            var sh = Shader.Find("StellarEra/ExcavationTerrain") ?? Shader.Find("Standard");
            _mat = baseMat != null ? new Material(baseMat) : new Material(sh);
            _mat.SetFloat("_ShowOverlay", 1f);
            _mat.SetFloat("_CellSize", ExcavationConstants.Cell);
            _mr.sharedMaterial = _mat;
            int vn = ExcavationConstants.VisVn;
            _verts = new Vector3[vn * vn];
            _norms = new Vector3[vn * vn];
            _cols = new Color[vn * vn];
            int q = ExcavationConstants.VisN;
            _tris = new int[q * q * 6];
            int ti = 0;
            for (int z = 0; z < q; z++)
            for (int x = 0; x < q; x++)
            {
                int i00 = z * vn + x;
                _tris[ti++] = i00; _tris[ti++] = i00 + vn; _tris[ti++] = i00 + 1;
                _tris[ti++] = i00 + 1; _tris[ti++] = i00 + vn; _tris[ti++] = i00 + vn + 1;
            }
            Rebuild();
        }

        public void SetOverlay(bool on)
        {
            if (_mr != null && _mr.sharedMaterial != null)
                _mr.sharedMaterial.SetFloat("_ShowOverlay", on ? 1f : 0f);
        }

        public void Rebuild()
        {
            var t = _sim.Terrain;
            int vn = ExcavationConstants.VisVn;
            int visN = ExcavationConstants.VisN;
            float sub = ExcavationConstants.Sub;
            float visCell = ExcavationConstants.VisCell;
            float half = ExcavationConstants.HalfWorld;
            for (int vz = 0; vz < vn; vz++)
            for (int vx = 0; vx < vn; vx++)
            {
                float fx = vx / sub, fz = vz / sub;
                float wx = vx * visCell - half, wz = vz * visCell - half;
                float h = Sample(t, fx, fz);
                float soil = SampleSoil(t, fx, fz);
                if (Mathf.Abs(h) > 0.15f)
                    h += (Hash(vx * 0.7f, vz * 0.7f) - 0.5f) * 0.12f * (0.4f + 0.6f * soil);
                int id = vz * vn + vx;
                _verts[id] = new Vector3(wx, h, wz);
                _cols[id] = new Color(soil, 0f, 0f, 1f);
            }
            for (int vz = 0; vz < vn; vz++)
            for (int vx = 0; vx < vn; vx++)
            {
                int id = vz * vn + vx;
                float hC = _verts[id].y;
                float hL = _verts[vz * vn + Mathf.Max(0, vx - 1)].y;
                float hR = _verts[vz * vn + Mathf.Min(visN, vx + 1)].y;
                float hD = _verts[Mathf.Max(0, vz - 1) * vn + vx].y;
                float hU = _verts[Mathf.Min(visN, vz + 1) * vn + vx].y;
                float nx = -(hR - hL) / (2f * visCell);
                float nz = -(hU - hD) / (2f * visCell);
                float len = Mathf.Sqrt(nx * nx + 1f + nz * nz);
                _norms[id] = new Vector3(nx / len, 1f / len, nz / len);
                float maxDh = Mathf.Max(Mathf.Max(Mathf.Abs(hR - hC), Mathf.Abs(hL - hC)), Mathf.Max(Mathf.Abs(hU - hC), Mathf.Abs(hD - hC)));
                float slope = Mathf.Max(Mathf.Acos(Mathf.Clamp(1f / len, -1f, 1f)) * Mathf.Rad2Deg, Mathf.Atan2(maxDh, visCell) * Mathf.Rad2Deg * 0.92f);
                _cols[id].g = slope / 90f;
            }
            _mesh.vertices = _verts;
            _mesh.normals = _norms;
            _mesh.colors = _cols;
            _mesh.triangles = _tris;
            _mesh.RecalculateBounds();
        }

        static float Sample(ExcavationV82.Core.LogicalTerrain t, float fx, float fz)
        {
            int ix = Mathf.Clamp(Mathf.FloorToInt(fx), 0, ExcavationConstants.GridN - 1);
            int iz = Mathf.Clamp(Mathf.FloorToInt(fz), 0, ExcavationConstants.GridN - 1);
            float tx = Mathf.Clamp01(fx - ix), tz = Mathf.Clamp01(fz - iz);
            int ix1 = Mathf.Min(ix + 1, ExcavationConstants.GridN);
            int iz1 = Mathf.Min(iz + 1, ExcavationConstants.GridN);
            float h00 = t.Heights[ExcavationConstants.VIdx(ix, iz)];
            float h10 = t.Heights[ExcavationConstants.VIdx(ix1, iz)];
            float h01 = t.Heights[ExcavationConstants.VIdx(ix, iz1)];
            float h11 = t.Heights[ExcavationConstants.VIdx(ix1, iz1)];
            return Mathf.Lerp(Mathf.Lerp(h00, h10, tx), Mathf.Lerp(h01, h11, tx), tz);
        }

        static float SampleSoil(ExcavationV82.Core.LogicalTerrain t, float fx, float fz)
        {
            int ix = Mathf.Clamp(Mathf.RoundToInt(fx), 0, ExcavationConstants.GridN);
            int iz = Mathf.Clamp(Mathf.RoundToInt(fz), 0, ExcavationConstants.GridN);
            return t.ExposedSoil[ExcavationConstants.VIdx(ix, iz)];
        }

        static float Hash(float x, float z)
        {
            return Mathf.Repeat(Mathf.Sin(x * 127.1f + z * 311.7f) * 43758.5453f, 1f);
        }

        void OnDestroy()
        {
            if (_mesh != null) { Destroy(_mesh); _mesh = null; }
            if (_mat != null) { Destroy(_mat); _mat = null; }
        }
    }

    public sealed class PlannerOverlay : MonoBehaviour
    {
        Material _solid, _xray;
        readonly List<GameObject> _parts = new List<GameObject>();

        public void Build()
        {
            _solid = PlannerMaterials.Create("Foundation/PlannerStamp", "StellarEra/PlannerStamp");
            _xray = PlannerMaterials.Create("Foundation/PlannerStampXRay", "StellarEra/PlannerStampXRay");
        }

        readonly List<Mesh> _meshes = new List<Mesh>();
        MaterialPropertyBlock _mpb;

        void ClearParts()
        {
            for (int i = 0; i < _meshes.Count; i++) if (_meshes[i] != null) DestroyImmediate(_meshes[i]);
            _meshes.Clear();
            for (int i = 0; i < _parts.Count; i++) if (_parts[i] != null) DestroyImmediate(_parts[i]);
            _parts.Clear();
        }

        void OnDestroy()
        {
            ClearParts();
            if (_solid != null) { Destroy(_solid); _solid = null; }
            if (_xray != null) { Destroy(_xray); _xray = null; }
        }

        public void Rebuild(PlannerSim sim, PlanStroke preview)
        {
            ClearParts();
            if (_mpb == null) _mpb = new MaterialPropertyBlock();
            bool xray = sim.XRay || preview != null;
            var mine = new List<PlanCell>();
            var voids = new List<PlanCell>();
            var level = new List<PlanCell>();
            var ramp = new List<PlanCell>();
            var steep = new List<PlanCell>();
            int n = sim.MineMask.Length;
            for (int i = 0; i < n; i++)
            {
                if (sim.MineMask[i] != 0)
                {
                    int vn = ExcavationConstants.Vn;
                    var c = new PlanCell
                    {
                        Ix = i % vn, Iz = i / vn, Id = i,
                        CurH = sim.Terrain.Heights[i], TargetH = sim.MineTargetH[i],
                        Void = sim.Terrain.Heights[i] <= sim.MineTargetH[i] + 0.08f
                    };
                    if (c.Void) voids.Add(c); else mine.Add(c);
                }
                if (sim.DumpMask[i] != 0)
                {
                    int vn = ExcavationConstants.Vn;
                    var c = new PlanCell
                    {
                        Ix = i % vn, Iz = i / vn,
                        CurH = sim.Terrain.Heights[i], TargetH = sim.DumpTargetH[i],
                        DumpMode = sim.DumpMask[i]
                    };
                    if (c.DumpMode == 1) level.Add(c);
                    else if (c.DumpMode == 2) ramp.Add(c);
                    else steep.Add(c);
                }
            }
            Add(mine, new Color(1f, 0.55f, 0.12f, 0.42f), xray, true);
            Add(voids, new Color(0.45f, 0.78f, 1f, 0.28f), xray, false);
            Add(level, new Color(0.15f, 0.82f, 0.9f, 0.40f), xray, false);
            Add(ramp, new Color(0.25f, 0.78f, 0.32f, 0.40f), xray, false);
            Add(steep, new Color(0.62f, 0.35f, 0.9f, 0.40f), xray, false);
            if (preview != null)
            {
                Color pc = sim.Tool == PlanTool.Erase ? new Color(1f, 0.15f, 0.12f, 0.45f)
                    : sim.Tool == PlanTool.Dump ? new Color(0.2f, 0.9f, 0.85f, 0.4f)
                    : new Color(1f, 0.75f, 0.2f, 0.4f);
                Add(preview.Cells, pc, true, true);
            }
        }

        void Add(List<PlanCell> cells, Color color, bool xray, bool stems)
        {
            if (cells == null || cells.Count == 0) return;
            float r = ExcavationConstants.Cell * 0.46f;
            var quads = new List<Vector3>();
            var lines = new List<Vector3>();
            var quadIdx = new List<int>();
            foreach (var c in cells)
            {
                float wx = ExcavationConstants.GridToWorldX(c.Ix);
                float wz = ExcavationConstants.GridToWorldZ(c.Iz);
                float y = c.TargetH + 0.12f;
                int b = quads.Count;
                quads.Add(new Vector3(wx - r, y, wz - r));
                quads.Add(new Vector3(wx + r, y, wz - r));
                quads.Add(new Vector3(wx + r, y, wz + r));
                quads.Add(new Vector3(wx - r, y, wz + r));
                quadIdx.Add(b); quadIdx.Add(b + 2); quadIdx.Add(b + 1);
                quadIdx.Add(b); quadIdx.Add(b + 3); quadIdx.Add(b + 2);
                lines.Add(quads[b]); lines.Add(quads[b + 1]);
                lines.Add(quads[b + 1]); lines.Add(quads[b + 2]);
                lines.Add(quads[b + 2]); lines.Add(quads[b + 3]);
                lines.Add(quads[b + 3]); lines.Add(quads[b]);
                if (stems && Mathf.Abs(c.CurH - c.TargetH) > 0.25f)
                {
                    lines.Add(new Vector3(wx, c.CurH + 0.1f, wz));
                    lines.Add(new Vector3(wx, y, wz));
                }
                if (xray && c.TargetH < c.CurH - 0.15f)
                {
                    float sy = c.CurH + 0.18f;
                    var a = new Vector3(wx - r, sy, wz - r);
                    var b2 = new Vector3(wx + r, sy, wz - r);
                    var c2 = new Vector3(wx + r, sy, wz + r);
                    var d = new Vector3(wx - r, sy, wz + r);
                    lines.Add(a); lines.Add(b2); lines.Add(b2); lines.Add(c2);
                    lines.Add(c2); lines.Add(d); lines.Add(d); lines.Add(a);
                }
            }
            var go = new GameObject("stamp");
            go.transform.SetParent(transform, false);
            var mf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            var mesh = new Mesh { indexFormat = IndexFormat.UInt32 };
            mesh.SetVertices(quads);
            mesh.SetTriangles(quadIdx, 0);
            mf.sharedMesh = mesh;
            _meshes.Add(mesh);
            mr.sharedMaterial = xray ? _xray : _solid;
            _mpb.SetColor("_Color", color);
            mr.SetPropertyBlock(_mpb);
            if (lines.Count > 0)
            {
                var lg = new GameObject("wire");
                lg.transform.SetParent(go.transform, false);
                var lmf = lg.AddComponent<MeshFilter>();
                var lmr = lg.AddComponent<MeshRenderer>();
                var lm = new Mesh { indexFormat = IndexFormat.UInt32 };
                lm.SetVertices(lines);
                var idx = new int[lines.Count];
                for (int i = 0; i < idx.Length; i++) idx[i] = i;
                lm.SetIndices(idx, MeshTopology.Lines, 0);
                lmf.sharedMesh = lm;
                _meshes.Add(lm);
                var lc = color; lc.a = Mathf.Min(1f, color.a + 0.45f);
                lmr.sharedMaterial = xray ? _xray : _solid;
                _mpb.SetColor("_Color", lc);
                lmr.SetPropertyBlock(_mpb);
            }
            _parts.Add(go);
        }
    }

    /// <summary>电脑端：左键拉框、右键旋转、中键平移、滚轮缩放。G 坡度，X 透视，R 坡向，空格开工。</summary>
    public sealed class PlannerInput : MonoBehaviour
    {
        public PlannerDirector Director;
        Vector2 _last;
        int _ax, _az;
        bool _down;

        void Update()
        {
            var sim = Director.Sim;
            var cam = Director.Cam;
            if (sim == null || cam == null) return;
            if (Input.GetKeyDown(KeyCode.G)) sim.ShowSlope = !sim.ShowSlope;
            if (Input.GetKeyDown(KeyCode.X)) sim.XRay = !sim.XRay;
            if (Input.GetKeyDown(KeyCode.R))
                sim.SlopeAxis = sim.SlopeAxis == "auto" ? "x" : sim.SlopeAxis == "x" ? "z" : "auto";
            if (Input.GetKeyDown(KeyCode.Space)) sim.TryStart();
            if (Input.GetKeyDown(KeyCode.Alpha1)) { sim.Tool = PlanTool.Mine; sim.MineMode = MineSub.Flat; }
            if (Input.GetKeyDown(KeyCode.Alpha2)) { sim.Tool = PlanTool.Mine; sim.MineMode = MineSub.Down30; }
            if (Input.GetKeyDown(KeyCode.Alpha3)) { sim.Tool = PlanTool.Mine; sim.MineMode = MineSub.Up30; }
            if (Input.GetKeyDown(KeyCode.Alpha4)) { sim.Tool = PlanTool.Dump; sim.DumpMode = DumpSub.Level; }
            if (Input.GetKeyDown(KeyCode.Alpha5)) { sim.Tool = PlanTool.Dump; sim.DumpMode = DumpSub.Ramp30; }
            if (Input.GetKeyDown(KeyCode.Alpha6)) { sim.Tool = PlanTool.Dump; sim.DumpMode = DumpSub.Steep45; }
            if (Input.GetKeyDown(KeyCode.Alpha7)) sim.Tool = PlanTool.Erase;
            if (Input.GetKeyDown(KeyCode.F5)) sim.ApplyPresetSea();
            if (Input.GetKeyDown(KeyCode.F6)) sim.ApplyPresetPit();
            if (Input.GetKeyDown(KeyCode.F7)) sim.ApplyPresetUp();

            if (Input.GetMouseButton(1))
            {
                var d = (Vector2)Input.mousePosition - _last;
                Director.Orbit(d.x * 0.005f, -d.y * 0.003f);
            }
            if (Input.GetMouseButton(2))
            {
                var d = (Vector2)Input.mousePosition - _last;
                var right = cam.transform.right; right.y = 0f; right.Normalize();
                var fwd = cam.transform.forward; fwd.y = 0f; fwd.Normalize();
                Director.Pan((-right * d.x - fwd * d.y) * 0.08f);
            }
            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f) Director.Zoom(scroll * 4f);

            bool overUi = Input.mousePosition.x < 280f;
            if (!overUi && sim.Tool != PlanTool.Orbit && Input.GetMouseButtonDown(0) && RayCell(out int ix, out int iz))
            {
                _down = true; _ax = ix; _az = iz;
            }
            if (_down && Input.GetMouseButton(0) && RayCell(out int gx, out int gz))
            {
                Director.PreviewActive = true;
                Director.Preview = sim.ComputeStroke(_ax, _az, gx, gz, sim.Tool, sim.MineMode, sim.DumpMode);
            }
            if (_down && Input.GetMouseButtonUp(0))
            {
                if (RayCell(out int hx, out int hz)) sim.Commit(_ax, _az, hx, hz);
                _down = false;
                Director.PreviewActive = false;
                Director.Preview = null;
            }
            if (sim.Running) sim.Step(Mathf.Min(Time.deltaTime, 0.05f));
            Director.Sync();
            _last = Input.mousePosition;
        }

        bool RayCell(out int ix, out int iz)
        {
            ix = iz = 0;
            var ray = Director.Cam.ScreenPointToRay(Input.mousePosition);
            if (!Physics.Raycast(ray, out var hit, 500f))
            {
                var plane = new Plane(Vector3.up, Vector3.zero);
                if (!plane.Raycast(ray, out float dist)) return false;
                var p = ray.GetPoint(dist);
                ix = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(p.x)), 1, ExcavationConstants.GridN - 1);
                iz = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(p.z)), 1, ExcavationConstants.GridN - 1);
                return true;
            }
            ix = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(hit.point.x)), 1, ExcavationConstants.GridN - 1);
            iz = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(hit.point.z)), 1, ExcavationConstants.GridN - 1);
            return true;
        }
    }
}
