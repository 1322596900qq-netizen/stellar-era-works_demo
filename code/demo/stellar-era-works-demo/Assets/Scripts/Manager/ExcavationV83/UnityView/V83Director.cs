using System.Collections.Generic;
using ExcavationV82.UnityView;
using ExcavationV83.Core;
using ExcavationV83.Simulation;
using UnityEngine;

namespace ExcavationV83.UnityView
{
    /// <summary>
    /// v8.3 场景视图总控：3D SDF 山体网格 + 平原/倾倒区 + 半透明水体 + 天空水球 + 载具。
    /// 由 ExcavationV83Capture 在批处理中驱动（Simulate -> Render）。
    /// </summary>
    public sealed class V83Director : MonoBehaviour
    {
        public V83Simulation Sim { get; private set; }

        public Camera Cam { get; private set; }
        public Light Sun { get; private set; }

        Mesh _sdfMesh, _plainMesh, _waterMesh;
        MeshFilter _sdfFilter, _plainFilter, _waterFilter;
        Material _terrainRockMat, _terrainPlainMat, _waterMat, _ballMat;
        Transform _ballTf;
        MeshRenderer _ballRenderer;

        VehicleView _excavatorView;
        readonly List<VehicleView> _pickupViews = new List<VehicleView>();
        readonly List<VehicleView> _megaViews = new List<VehicleView>();

        readonly V83SurfaceNets _surfaceNets = new V83SurfaceNets();
        float _meshTimer;
        float _shaderTime;

        Vector3 _camPos, _camTarget;
        Vector3 _camPosFrom, _camTargetFrom, _camPosTo, _camTargetTo;
        float _camBlend, _camBlendSpeed = 1.2f;
        bool _camBlending;

        readonly List<Vector3> _visPos = new List<Vector3>(V83Config.VisVN * V83Config.VisVN);
        readonly List<Vector3> _visNorm = new List<Vector3>(V83Config.VisVN * V83Config.VisVN);
        readonly List<Vector2> _visUv = new List<Vector2>(V83Config.VisVN * V83Config.VisVN);
        readonly List<Vector2> _visUv2 = new List<Vector2>(V83Config.VisVN * V83Config.VisVN);
        readonly List<int> _visIndices = new List<int>(V83Config.VisN * V83Config.VisN * 6);
        readonly float[] _visDepthRaw = new float[V83Config.VisVN * V83Config.VisVN];
        readonly float[] _visDepthSmooth = new float[V83Config.VisVN * V83Config.VisVN];
        readonly float[] _visFloor = new float[V83Config.VisVN * V83Config.VisVN];
        readonly float[] _visVx = new float[V83Config.VisVN * V83Config.VisVN];
        readonly float[] _visVz = new float[V83Config.VisVN * V83Config.VisVN];

        public void Boot(V83DigMode mode, V83FleetMode fleet)
        {
            Sim = new V83Simulation();
            BuildScene();
            ApplyMode(mode, fleet);
        }

        void BuildScene()
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.74f, 0.86f);
            RenderSettings.ambientEquatorColor = new Color(0.48f, 0.55f, 0.60f);
            RenderSettings.ambientGroundColor = new Color(0.26f, 0.28f, 0.26f);
            RenderSettings.fog = false;

            var camGo = new GameObject("V83_Camera");
            Cam = camGo.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.105f, 0.176f, 0.258f);
            Cam.fieldOfView = 52f;
            Cam.nearClipPlane = 0.3f;
            Cam.farClipPlane = 800f;
            camGo.AddComponent<AudioListener>();

            var lightGo = new GameObject("V83_Sun");
            Sun = lightGo.AddComponent<Light>();
            Sun.type = LightType.Directional;
            Sun.intensity = 1.06f;
            Sun.color = new Color(1.0f, 0.965f, 0.90f);
            Sun.transform.rotation = Quaternion.LookRotation(-new Vector3(0.55f, 0.82f, 0.48f).normalized);

            Shader terrainShader = Shader.Find("ExcavationV83/Terrain");
            Shader waterShader = Shader.Find("ExcavationV83/Water");
            Shader ballShader = Shader.Find("ExcavationV83/WaterBall");

            // 打包会剥离仅被 Shader.Find 引用的自定义 Shader（Editor 正常、Build 下为 null），
            // 所以优先用 Resources 下的材质资产，取不到才退回 Shader.Find。
            _terrainRockMat = NewMaterial("Foundation/V83Terrain", terrainShader, "V83_Rock");
            _terrainRockMat.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
            _terrainRockMat.SetFloat("_IsRock", 1f);
            _terrainPlainMat = NewMaterial("Foundation/V83Terrain", terrainShader, "V83_Plain");
            _terrainPlainMat.SetVector("_LightDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
            _terrainPlainMat.SetFloat("_IsRock", 0f);
            _waterMat = NewMaterial("Foundation/V83Water", waterShader, "V83_Water");
            _waterMat.SetVector("_SunDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));
            _ballMat = NewMaterial("Foundation/V83WaterBall", ballShader, "V83_Ball");
            _ballMat.SetVector("_SunDir", new Vector4(0.55f, 0.82f, 0.48f, 0f));

            // 3D SDF 山体
            var sdfGo = new GameObject("V83_SdfMountain");
            _sdfFilter = sdfGo.AddComponent<MeshFilter>();
            var sdfRenderer = sdfGo.AddComponent<MeshRenderer>();
            sdfRenderer.sharedMaterial = _terrainRockMat;
            sdfRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            _sdfMesh = new Mesh { name = "V83SdfMesh", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            _sdfFilter.sharedMesh = _sdfMesh;

            // 平原 / 倾倒区
            var plainGo = new GameObject("V83_PlainTerrain");
            _plainFilter = plainGo.AddComponent<MeshFilter>();
            var plainRenderer = plainGo.AddComponent<MeshRenderer>();
            plainRenderer.sharedMaterial = _terrainPlainMat;
            _plainMesh = new Mesh { name = "V83PlainMesh", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            _plainFilter.sharedMesh = _plainMesh;
            BuildPlainTopology();

            // 半透明水体
            var waterGo = new GameObject("V83_Water");
            _waterFilter = waterGo.AddComponent<MeshFilter>();
            var waterRenderer = waterGo.AddComponent<MeshRenderer>();
            waterRenderer.sharedMaterial = _waterMat;
            _waterMesh = new Mesh { name = "V83WaterMesh", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            _waterFilter.sharedMesh = _waterMesh;
            BuildVisTopology();

            // 天空水球
            var ballGo = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            ballGo.name = "V83_WaterBall";
            Object.DestroyImmediate(ballGo.GetComponent<Collider>());
            _ballTf = ballGo.transform;
            _ballRenderer = ballGo.GetComponent<MeshRenderer>();
            _ballRenderer.sharedMaterial = _ballMat;
            _ballRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            // 载具
            _excavatorView = SpawnVehicle("Excavator_Heavy_LOD0", CreateExcavatorFallback);
            for (int i = 0; i < 4; i++)
                _pickupViews.Add(SpawnVehicle("Truck_PickupDump_LOD0", () => ProceduralMiningVehicles.CreatePickup(transform)));
            for (int i = 0; i < 2; i++)
                _megaViews.Add(SpawnVehicle("Truck_Mega797F_LOD0", () => ProceduralMiningVehicles.CreateMega(transform)));
            SetFleetVisible();
        }

        VehicleView SpawnVehicle(string resource, System.Func<VehicleView> fallback)
        {
            var v = ProceduralMiningVehicles.SpawnFbx(transform, resource);
            if (v == null && fallback != null) v = fallback();
            return v;
        }

        static Material NewMaterial(string resourcePath, Shader fallbackShader, string name)
        {
            var baseMat = Resources.Load<Material>(resourcePath);
            Material mat = baseMat != null ? new Material(baseMat)
                : (fallbackShader != null ? new Material(fallbackShader) : null);
            if (mat != null) mat.name = name;
            return mat;
        }

        VehicleView CreateExcavatorFallback()
        {
            return ProceduralMiningVehicles.CreateExcavator(transform);
        }

        void BuildVisTopology()
        {
            if (_visIndices.Count == 0)
            {
                for (int z = 0; z < V83Config.VisN; z++)
                {
                    for (int x = 0; x < V83Config.VisN; x++)
                    {
                        int a = V83Config.VisIdx(x, z), b = V83Config.VisIdx(x + 1, z);
                        int c = V83Config.VisIdx(x, z + 1), d = V83Config.VisIdx(x + 1, z + 1);
                        _visIndices.Add(a); _visIndices.Add(c); _visIndices.Add(b);
                        _visIndices.Add(b); _visIndices.Add(c); _visIndices.Add(d);
                    }
                }
            }
        }

        void BuildPlainTopology()
        {
            BuildVisTopology();
            _plainMesh.Clear();
            _plainMesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            _plainMesh.SetVertices(new Vector3[V83Config.VisVN * V83Config.VisVN]);
            _plainMesh.SetNormals(new Vector3[V83Config.VisVN * V83Config.VisVN]);
            _plainMesh.SetUVs(0, new List<Vector2>(new Vector2[V83Config.VisVN * V83Config.VisVN]));
            _plainMesh.SetTriangles(_visIndices, 0, true);
        }

        public void ApplyMode(V83DigMode mode, V83FleetMode fleet)
        {
            Sim.Reset(mode, fleet);
            // 修复软土与硬岩同色 Bug：随模式实时切换山体材质 _IsRock
            if (_terrainRockMat != null)
                _terrainRockMat.SetFloat("_IsRock", mode == V83DigMode.HardRock ? 1f : 0f);
            SetFleetVisible();
            _meshTimer = 0;
            RebuildSdfMesh();
            RebuildPlainMesh();
            RebuildWaterMesh();
            SetCameraPreset(0, true);
        }

        void SetFleetVisible()
        {
            int pickups = 0, megas = 0;
            for (int i = 0; i < Sim.Trucks.Count; i++)
            {
                if (Sim.Trucks[i].isMega) megas++; else pickups++;
            }
            for (int i = 0; i < _pickupViews.Count; i++)
                if (_pickupViews[i]?.Root != null) _pickupViews[i].Root.gameObject.SetActive(i < pickups);
            for (int i = 0; i < _megaViews.Count; i++)
                if (_megaViews[i]?.Root != null) _megaViews[i].Root.gameObject.SetActive(i < megas);
        }

        public void SetOverlay(bool on)
        {
            Sim.ShowOverlay = on;
            _terrainRockMat.SetFloat("_ShowOverlay", on ? 1f : 0f);
            _terrainPlainMat.SetFloat("_ShowOverlay", on ? 1f : 0f);
            _terrainRockMat.SetFloat("_CellSize", V83Config.Cell);
            _terrainPlainMat.SetFloat("_CellSize", V83Config.Cell);
        }

        // =========================================================
        // 相机
        // =========================================================
        static readonly Vector3[] PresetPos =
        {
            new Vector3(96f, 78f, 116f),
            new Vector3(10f, 34f, 12f),
            new Vector3(14f, 20f, 34f),
            new Vector3(20f, 30f, 44f),
        };
        static readonly Vector3[] PresetTarget =
        {
            new Vector3(-8f, 8f, -10f),
            new Vector3(-24f, 14f, -28f),
            new Vector3(-24f, 6f, -2f),
            new Vector3(44f, 6f, 2f),
        };

        public void SetCameraPreset(int idx, bool instant)
        {
            idx = Mathf.Clamp(idx, 0, PresetPos.Length - 1);
            _camPosTo = PresetPos[idx];
            _camTargetTo = PresetTarget[idx];
            if (instant)
            {
                _camPos = _camPosTo;
                _camTarget = _camTargetTo;
                _camBlending = false;
            }
            else
            {
                _camPosFrom = _camPos;
                _camTargetFrom = _camTarget;
                _camBlend = 0;
                _camBlending = true;
            }
        }

        public void SetCameraDirect(Vector3 pos, Vector3 target)
        {
            _camPos = pos;
            _camTarget = target;
            _camBlending = false;
        }

        /// <summary>交互模式由页面驱动：只刷新相机过渡与变换（不再重复 Cam.Render）。</summary>
        public void TickCamera(float dt) => UpdateCamera(dt);
        public bool CameraBlending => _camBlending;
        public Vector3 CameraTarget => _camTarget;

        void UpdateCamera(float dt)
        {
            if (_camBlending)
            {
                _camBlend += dt * _camBlendSpeed;
                float t = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(_camBlend));
                _camPos = Vector3.Lerp(_camPosFrom, _camPosTo, t);
                _camTarget = Vector3.Lerp(_camTargetFrom, _camTargetTo, t);
                if (_camBlend >= 1f) _camBlending = false;
            }
            Cam.transform.position = _camPos;
            Cam.transform.rotation = Quaternion.LookRotation((_camTarget - _camPos).normalized);
        }

        // =========================================================
        // 每帧推进
        // =========================================================
        public void Simulate(float dt)
        {
            Sim.Step(dt);
            _shaderTime += dt;

            _meshTimer += dt * Mathf.Max(1f, Mathf.Min(Sim.Speed, 6f));
            if (Sim.SdfDirty && _meshTimer >= 0.1f)
            {
                _meshTimer = 0;
                RebuildSdfMesh();
                Sim.Terrain.SyncEffFloorFromSDF();
                Sim.Nav.Rebuild(Sim.Terrain, Sim.Water.D);
                Sim.SdfDirty = false;
                Sim.WaterVisualDirty = true;
            }
            if (Sim.PlainDirty)
            {
                RebuildPlainMesh();
                Sim.PlainDirty = false;
                Sim.WaterVisualDirty = true;
            }
            if (Sim.WaterVisualDirty)
            {
                RebuildWaterMesh();
                Sim.WaterVisualDirty = false;
            }

            UpdateVehicles();
            _waterMat.SetFloat("_V83Time", _shaderTime);
            _ballMat.SetFloat("_V83Time", _shaderTime);
            _terrainRockMat.SetFloat("_V83Time", _shaderTime);
            _terrainPlainMat.SetFloat("_V83Time", _shaderTime);
        }

        public void Render()
        {
            UpdateCamera(1f / 30f);
            Cam.Render();
        }

        void RebuildSdfMesh()
        {
            _surfaceNets.Build(Sim.Terrain.Rho, _sdfMesh);
        }

        void RebuildPlainMesh()
        {
            var pos = new List<Vector3>(V83Config.VisVN * V83Config.VisVN);
            var nrm = new List<Vector3>(V83Config.VisVN * V83Config.VisVN);
            var uv = new List<Vector2>(V83Config.VisVN * V83Config.VisVN);
            var terrain = Sim.Terrain;
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    float fx = vx / (float)V83Config.Sub;
                    float fz = vz / (float)V83Config.Sub;
                    float wx = vx * V83Config.VisCell - V83Config.HalfWorld;
                    float wz = vz * V83Config.VisCell - V83Config.HalfWorld;
                    float h = V83TerrainCore.SampleArrayBilinear(terrain.PlainHeights, fx, fz);
                    float soil = V83TerrainCore.SampleArrayBilinear(terrain.ExposedSoil, fx, fz);
                    float distM = Mathf.Sqrt((wx - V83Config.BasinWX) * (wx - V83Config.BasinWX) + (wz - V83Config.BasinWZ) * (wz - V83Config.BasinWZ));
                    if (distM < 42f) h -= 0.12f;
                    pos.Add(new Vector3(wx, h, wz));
                    uv.Add(new Vector2(soil, 0));
                }
            }
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    int id = V83Config.VisIdx(vx, vz);
                    float hL = pos[V83Config.VisIdx(Mathf.Max(0, vx - 1), vz)].y;
                    float hR = pos[V83Config.VisIdx(Mathf.Min(V83Config.VisN, vx + 1), vz)].y;
                    float hD = pos[V83Config.VisIdx(vx, Mathf.Max(0, vz - 1))].y;
                    float hU = pos[V83Config.VisIdx(vx, Mathf.Min(V83Config.VisN, vz + 1))].y;
                    float nx = -(hR - hL) / (2f * V83Config.VisCell);
                    float nz = -(hU - hD) / (2f * V83Config.VisCell);
                    float len = Mathf.Sqrt(nx * nx + 1f + nz * nz);
                    nrm.Add(new Vector3(nx / len, 1f / len, nz / len));
                }
            }
            _plainMesh.Clear();
            _plainMesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            _plainMesh.SetVertices(pos);
            _plainMesh.SetNormals(nrm);
            _plainMesh.SetUVs(0, uv);
            _plainMesh.SetTriangles(_visIndices, 0, true);
            _plainMesh.RecalculateBounds();
        }

        void RebuildWaterMesh()
        {
            var terrain = Sim.Terrain;
            var water = Sim.Water;
            _visPos.Clear();
            _visNorm.Clear();
            _visUv.Clear();
            _visUv2.Clear();

            // Pass 1：按 2.0m 精确双线性 SDF 采样底床高程、水深与流速
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    int id = V83Config.VisIdx(vx, vz);
                    float fx = vx / (float)V83Config.Sub;
                    float fz = vz / (float)V83Config.Sub;
                    float wx = vx * V83Config.VisCell - V83Config.HalfWorld;
                    float wz = vz * V83Config.VisCell - V83Config.HalfWorld;
                    float d = V83TerrainCore.SampleArrayBilinear(water.D, fx, fz);
                    float coarseH = V83TerrainCore.SampleArrayBilinear(terrain.EffFloor, fx, fz);
                    float floorH = terrain.SampleExactSdfFloorAtWorld(wx, wz, coarseH);

                    _visDepthRaw[id] = d;
                    _visFloor[id] = floorH;
                    _visVx[id] = V83TerrainCore.SampleArrayBilinear(water.VX, fx, fz);
                    _visVz[id] = V83TerrainCore.SampleArrayBilinear(water.VZ, fx, fz);
                }
            }

            // Pass 2：仅在渲染层做一次轻量 5 点空间平滑（完全不改物理层 water.D，守恒零影响），
            // 消除 4m 网格斜向流水锯齿，使山坡瀑布呈现连贯丝滑的流体带
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                int zD = Mathf.Max(0, vz - 1);
                int zU = Mathf.Min(V83Config.VisN, vz + 1);
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    int id = V83Config.VisIdx(vx, vz);
                    float c = _visDepthRaw[id];
                    int xL = Mathf.Max(0, vx - 1);
                    int xR = Mathf.Min(V83Config.VisN, vx + 1);
                    float dL = _visDepthRaw[V83Config.VisIdx(xL, vz)];
                    float dR = _visDepthRaw[V83Config.VisIdx(xR, vz)];
                    float dD = _visDepthRaw[V83Config.VisIdx(vx, zD)];
                    float dU = _visDepthRaw[V83Config.VisIdx(vx, zU)];
                    // 仅对高地坡面浅水流（floorH > 0.35m）做柔化，保留外海与深水坑锐利水面
                    if (_visFloor[id] > 0.35f && (c > 0.002f || dL > 0.02f || dR > 0.02f || dD > 0.02f || dU > 0.02f))
                        _visDepthSmooth[id] = c * 0.52f + (dL + dR + dD + dU) * 0.12f;
                    else
                        _visDepthSmooth[id] = c;
                }
            }

            // Pass 3：生成平滑连续的水面顶点（用 wetT 渐入替代干湿硬跳变，彻底消除 0.45m 边缘黑边断崖）
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    int id = V83Config.VisIdx(vx, vz);
                    float wx = vx * V83Config.VisCell - V83Config.HalfWorld;
                    float wz = vz * V83Config.VisCell - V83Config.HalfWorld;
                    float dVis = _visDepthSmooth[id];
                    float floorH = _visFloor[id];
                    float vxc = _visVx[id];
                    float vzc = _visVz[id];
                    float spd = Mathf.Sqrt(vxc * vxc + vzc * vzc);
                    float slopeClear = 0.14f + Mathf.Min(0.24f, spd * 0.12f);
                    float wetT = Mathf.Clamp01((dVis - 0.006f) / 0.14f);
                    float y = floorH + dVis + slopeClear * wetT - 0.05f * (1f - wetT);

                    _visPos.Add(new Vector3(wx, y, wz));
                    _visUv.Add(new Vector2(vxc, vzc));
                    _visUv2.Add(new Vector2(dVis, 0));
                }
            }
            for (int vz = 0; vz < V83Config.VisVN; vz++)
            {
                for (int vx = 0; vx < V83Config.VisVN; vx++)
                {
                    int id = V83Config.VisIdx(vx, vz);
                    float hL = _visPos[V83Config.VisIdx(Mathf.Max(0, vx - 1), vz)].y;
                    float hR = _visPos[V83Config.VisIdx(Mathf.Min(V83Config.VisN, vx + 1), vz)].y;
                    float hD = _visPos[V83Config.VisIdx(vx, Mathf.Max(0, vz - 1))].y;
                    float hU = _visPos[V83Config.VisIdx(vx, Mathf.Min(V83Config.VisN, vz + 1))].y;
                    float nx = -(hR - hL) / (2f * V83Config.VisCell);
                    float nz = -(hU - hD) / (2f * V83Config.VisCell);
                    float len = Mathf.Sqrt(nx * nx + 1f + nz * nz);
                    _visNorm.Add(new Vector3(nx / len, 1f / len, nz / len));
                }
            }
            _waterMesh.Clear();
            _waterMesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            _waterMesh.SetVertices(_visPos);
            _waterMesh.SetNormals(_visNorm);
            _waterMesh.SetUVs(0, _visUv);
            _waterMesh.SetUVs(1, _visUv2);
            _waterMesh.SetTriangles(_visIndices, 0, true);
            _waterMesh.RecalculateBounds();
        }

        void UpdateVehicles()
        {
            if (_excavatorView != null)
            {
                PlaceOnGround(_excavatorView, Sim.ExcPos, Sim.ExcYaw);
                ProceduralMiningVehicles.ApplyExcavatorJoints(
                    _excavatorView, Sim.ExcTurretYaw, Sim.ExcBoomX, Sim.ExcStickX, 0f,
                    Sim.ExcavatorBucketVol / Mathf.Max(0.01f, V83Config.ScoopVol),
                    Sim.ExcState == V83ExcState.Pouring ? 1f : 0f);
            }
            int pickupIdx = 0, megaIdx = 0;
            for (int i = 0; i < Sim.Trucks.Count; i++)
            {
                var t = Sim.Trucks[i];
                VehicleView v;
                if (t.isMega)
                {
                    if (megaIdx >= _megaViews.Count) break;
                    v = _megaViews[megaIdx++];
                }
                else
                {
                    if (pickupIdx >= _pickupViews.Count) break;
                    v = _pickupViews[pickupIdx++];
                }
                if (v == null) continue;
                PlaceOnGround(v, t.pos, t.yaw);
                ProceduralMiningVehicles.ApplyTruckJoints(v, t.bedTip, t.tailTip, t.soilFill, t.soilSlump);
            }

            float rTrue = Sim.BallRadius;
            float scale = rTrue;
            if (Sim.BallState == V83BallState.Pouring)
                scale = rTrue * Mathf.Lerp(1f, 0.55f, 0.7f);
            else if (Sim.BallState == V83BallState.Respawning)
                scale = rTrue * 0.4f;
            _ballTf.localScale = Vector3.one * scale;
            _ballTf.position = new Vector3(V83Config.BasinWX, Sim.BallY, V83Config.BasinWZ);
            _ballRenderer.enabled = Sim.BallState != V83BallState.Respawning;
        }

        void PlaceOnGround(VehicleView v, Vector3 pos, float yawRad)
        {
            if (v == null || v.Root == null) return;
            float sinY = Mathf.Sin(yawRad), cosY = Mathf.Cos(yawRad);
            float fx = sinY * v.HalfLen, fz = cosY * v.HalfLen;
            float rx = cosY * v.HalfWid, rz = -sinY * v.HalfWid;
            float hC = Sim.Terrain.SampleEffFloor(pos.x, pos.z);
            float hFL = Sim.Terrain.SampleEffFloor(pos.x + fx - rx, pos.z + fz - rz);
            float hFR = Sim.Terrain.SampleEffFloor(pos.x + fx + rx, pos.z + fz + rz);
            float hRL = Sim.Terrain.SampleEffFloor(pos.x - fx - rx, pos.z - fz - rz);
            float hRR = Sim.Terrain.SampleEffFloor(pos.x - fx + rx, pos.z - fz + rz);
            float hFront = 0.5f * (hFL + hFR);
            float hRear = 0.5f * (hRL + hRR);
            float hRight = 0.5f * (hFR + hRR);
            float hLeft = 0.5f * (hFL + hRL);
            float hPlane = 0.25f * (hFL + hFR + hRL + hRR);
            float pitchRad = -Mathf.Atan2(hFront - hRear, Mathf.Max(0.5f, 2f * v.HalfLen));
            float rollRad = Mathf.Atan2(hRight - hLeft, Mathf.Max(0.5f, 2f * v.HalfWid));
            pitchRad = Mathf.Clamp(pitchRad, -35f * Mathf.Deg2Rad, 35f * Mathf.Deg2Rad);
            rollRad = Mathf.Clamp(rollRad, -26f * Mathf.Deg2Rad, 26f * Mathf.Deg2Rad);
            var yawQ = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f);
            var tiltQ = Quaternion.Euler(pitchRad * Mathf.Rad2Deg, 0f, rollRad * Mathf.Rad2Deg);
            v.Root.rotation = yawQ * tiltQ * v.Upright;
            float slopeClearance = Mathf.Sin(Mathf.Abs(pitchRad)) * 0.26f + Mathf.Sin(Mathf.Abs(rollRad)) * 0.14f;
            v.Root.position = new Vector3(pos.x, Mathf.Max(hC, hPlane) + v.GroundOffset + 0.08f + slopeClearance, pos.z);
        }
    }
}
