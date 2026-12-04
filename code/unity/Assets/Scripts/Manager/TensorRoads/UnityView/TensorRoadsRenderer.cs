using System.Collections.Generic;
using UnityEngine;
using TensorRoads.Core;

namespace TensorRoads.UnityView
{
    /// <summary>
    /// 1:1 移植 rendering/road_renderer.js + terrain_manager.render + reconstruction_manager.render + highway_lab.render：
    /// 使用正交顶视相机 + 烘焙地形贴图 Quad + 单 UInt32 动态矢量合批网格 + 清晰 IMGUI 世界空间铭牌。
    /// </summary>
    public sealed class TensorRoadsRenderer : MonoBehaviour
    {
        public struct ThemeStyle
        {
            public Color bg;
            public Color32 urbanTint;
            public Color32 casing;
            public Color32 minor;
            public Color32 arterial;
            public Color32 major;
            public Color32 medCasing;
            public Color32 medMinor;
            public Color32 medArterial;
            public Color32 medMajor;
            public Color32 highway;
            public Color32 highwayCasing;
            public Color32 highwayMedian;
            public Color32 blueprint;
            public Color32 blueprintGlow;
            public Color32 crossMajor;
            public Color32 crossMinor;
        }

        public sealed class PathTestState
        {
            public bool active;
            public bool hasStart;
            public Vec2 start;
            public bool hasEnd;
            public Vec2 end;
            public UnifiedRoadGraph.PathResult result;
        }

        public sealed class PlayerBuildState
        {
            public bool active;
            public string tool = "line"; // "line" | "hash" | "grid_tian" | "cross" | "roundabout"
            public string tier = "major"; // "major" | "arterial" | "minor"
            public int angleDeg;
            public bool hasLineStart;
            public Vec2 lineStart;
        }

        public sealed class DisasterState
        {
            public bool active;
            public string tool = "demolish"; // "demolish" | "war" | "nuke"
            public bool hasP1;
            public Vec2 p1;
            public bool hasP2;
            public Vec2 p2;
        }

        static readonly ThemeStyle StyleIsometric = new ThemeStyle
        {
            bg = TensorCanvasMesh.Hex("#a5bd72"),
            urbanTint = TensorCanvasMesh.Rgba(232, 226, 212, 0.46f),
            casing = TensorCanvasMesh.Hex("#e5dfd1"),
            minor = TensorCanvasMesh.Hex("#747880"),
            arterial = TensorCanvasMesh.Hex("#535861"),
            major = TensorCanvasMesh.Hex("#3f444d"),
            medCasing = TensorCanvasMesh.Hex("#d9cfb8"),
            medMinor = TensorCanvasMesh.Hex("#b8aa8c"),
            medArterial = TensorCanvasMesh.Hex("#a39476"),
            medMajor = TensorCanvasMesh.Hex("#8f8064"),
            highway = TensorCanvasMesh.Hex("#2f343c"),
            highwayCasing = TensorCanvasMesh.Hex("#ede7d9"),
            highwayMedian = TensorCanvasMesh.Hex("#f0c451"),
            blueprint = TensorCanvasMesh.Hex("#2563eb"),
            blueprintGlow = TensorCanvasMesh.Rgba(56, 189, 248, 0.32f),
            crossMajor = TensorCanvasMesh.Rgba(37, 99, 235, 0.36f),
            crossMinor = TensorCanvasMesh.Rgba(71, 85, 105, 0.22f),
        };

        static readonly ThemeStyle StyleBlueprint = new ThemeStyle
        {
            bg = TensorCanvasMesh.Hex("#0f1722"),
            urbanTint = TensorCanvasMesh.Rgba(30, 48, 74, 0.55f),
            casing = TensorCanvasMesh.Hex("#1d283b"),
            minor = TensorCanvasMesh.Hex("#4b6584"),
            arterial = TensorCanvasMesh.Hex("#60a5fa"),
            major = TensorCanvasMesh.Hex("#93c5fd"),
            medCasing = TensorCanvasMesh.Hex("#292524"),
            medMinor = TensorCanvasMesh.Hex("#a8a29e"),
            medArterial = TensorCanvasMesh.Hex("#d6d3d1"),
            medMajor = TensorCanvasMesh.Hex("#f59e0b"),
            highway = TensorCanvasMesh.Hex("#f59e0b"),
            highwayCasing = TensorCanvasMesh.Hex("#78350f"),
            highwayMedian = TensorCanvasMesh.Hex("#fef08a"),
            blueprint = TensorCanvasMesh.Hex("#38bdf8"),
            blueprintGlow = TensorCanvasMesh.Rgba(56, 189, 248, 0.42f),
            crossMajor = TensorCanvasMesh.Rgba(56, 189, 248, 0.34f),
            crossMinor = TensorCanvasMesh.Rgba(148, 163, 184, 0.18f),
        };

        public Camera cam;
        public TensorField field;
        public PureRoadGrowthSim sim;
        public HighwayLabController hwLab;

        public float camX;
        public float camY;
        public float camZoom = 0.20f;
        public int overrideViewW;
        public int overrideViewH;

        float ViewW => overrideViewW > 0 ? overrideViewW : Mathf.Max(1, Screen.width);
        float ViewH => overrideViewH > 0 ? overrideViewH : Mathf.Max(1, Screen.height);

        public string styleKey = "isometric"; // "isometric" | "blueprint"
        public int viewStage = 3; // 1=高速+主干, 2=+次干, 3=全三级路网
        public bool showBlueprint = true;
        public bool showEnvelope = true;
        public bool showCrossField;
        public bool showHandles = true;
        public bool showZoneView = true;
        public bool highwayFocusMode;
        public string selectedFieldId;
        public bool zoneEditMode;

        public readonly PathTestState pathTest = new PathTestState();
        public readonly PlayerBuildState playerBuild = new PlayerBuildState();
        public readonly DisasterState disasterMode = new DisasterState();

        sealed class MeshLayer
        {
            public readonly GameObject go;
            public readonly Mesh mesh;
            public readonly MeshRenderer mr;
            public readonly Material mat;
            public readonly TensorCanvasMesh builder;
            public bool visible = true;

            public MeshLayer(Transform parent, string name, Shader shader, int renderQueue, int initVertCap = 8192, bool useUInt16 = false)
            {
                go = new GameObject(name);
                go.transform.SetParent(parent, false);
                var mf = go.AddComponent<MeshFilter>();
                mr = go.AddComponent<MeshRenderer>();
                mat = new Material(shader) { name = name + "_Mat", renderQueue = renderQueue };
                mat.mainTexture = Texture2D.whiteTexture;
                mr.sharedMaterial = mat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = false;
                mesh = new Mesh
                {
                    name = name + "_Mesh",
                    indexFormat = useUInt16 ? UnityEngine.Rendering.IndexFormat.UInt16 : UnityEngine.Rendering.IndexFormat.UInt32,
                };
                mesh.MarkDynamic();
                mf.sharedMesh = mesh;
                builder = new TensorCanvasMesh(initVertCap);
            }

            public void SetActive(bool active)
            {
                if (visible != active)
                {
                    visible = active;
                    go.SetActive(active);
                }
            }

            public void ClearMesh()
            {
                builder.Clear();
                mesh.Clear();
            }

            public void Dispose()
            {
                if (mesh != null) Object.Destroy(mesh);
                if (mat != null) Object.Destroy(mat);
                if (go != null) Object.Destroy(go);
            }
        }

        sealed class RoadChunk
        {
            public readonly GameObject go;
            public readonly Mesh mesh;
            public readonly TensorCanvasMesh builder;
            public int segCount;
            public bool sealedChunk;
            public bool dirty;
            public bool active;

            public RoadChunk(Transform parent, string name, Material sharedMat, float layerY)
            {
                go = new GameObject(name);
                go.transform.SetParent(parent, false);
                var mf = go.AddComponent<MeshFilter>();
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = sharedMat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = false;
                mesh = new Mesh
                {
                    name = name + "_Mesh",
                    indexFormat = UnityEngine.Rendering.IndexFormat.UInt16,
                };
                mesh.MarkDynamic();
                mf.sharedMesh = mesh;
                builder = new TensorCanvasMesh(MaxSegsPerChunk * 4 + 64);
                builder.SetLayerY(layerY);
                active = true;
            }

            public void ResetChunk()
            {
                builder.Clear();
                mesh.Clear();
                segCount = 0;
                sealedChunk = false;
                dirty = false;
                if (active) { active = false; go.SetActive(false); }
            }

            public void EnsureActive()
            {
                if (!active) { active = true; go.SetActive(true); }
            }

            public void Dispose()
            {
                if (mesh != null) Object.Destroy(mesh);
                if (go != null) Object.Destroy(go);
            }
        }

        const int MaxSegsPerChunk = 2048; // 2048*4 = 8192 verts (UInt16, 仅 ~64KB 局部上传!)

        sealed class RoadBucket
        {
            public readonly Transform root;
            public readonly Material mat;
            public readonly float layerY;
            public readonly string tag;
            public readonly List<RoadChunk> chunks = new List<RoadChunk>(8);
            public int usedChunks;

            public RoadBucket(Transform parent, string tag, Shader shader, int renderQueue, float layerY)
            {
                this.tag = tag;
                this.layerY = layerY;
                var go = new GameObject("RoadBucket_" + tag);
                go.transform.SetParent(parent, false);
                root = go.transform;
                mat = new Material(shader) { name = "RoadBucketMat_" + tag, renderQueue = renderQueue };
                mat.mainTexture = Texture2D.whiteTexture;
            }

            public void SetVisible(bool vis) => root.gameObject.SetActive(vis);

            public void ResetAll()
            {
                for (int i = 0; i < chunks.Count; i++) chunks[i].ResetChunk();
                usedChunks = 0;
            }

            RoadChunk GetWritableChunk()
            {
                if (usedChunks > 0)
                {
                    var tail = chunks[usedChunks - 1];
                    if (!tail.sealedChunk && tail.segCount < MaxSegsPerChunk) return tail;
                    // 封口旧 chunk 并立即落盘
                    if (tail.dirty)
                    {
                        tail.builder.ApplyTo(tail.mesh);
                        tail.dirty = false;
                    }
                    tail.sealedChunk = true;
                }
                RoadChunk next;
                if (usedChunks < chunks.Count)
                {
                    next = chunks[usedChunks];
                }
                else
                {
                    next = new RoadChunk(root, $"{tag}_C{chunks.Count}", mat, layerY);
                    chunks.Add(next);
                }
                usedChunks++;
                next.EnsureActive();
                return next;
            }

            public void AppendSegment(float ax, float ay, float bx, float by, float width, Color32 col)
            {
                var c = GetWritableChunk();
                c.builder.AddSegment(ax, ay, bx, by, width, col, false);
                c.segCount++;
                c.dirty = true;
            }

            public void FlushDirty()
            {
                for (int i = 0; i < usedChunks; i++)
                {
                    var c = chunks[i];
                    if (c.dirty)
                    {
                        c.builder.ApplyTo(c.mesh);
                        c.dirty = false;
                    }
                }
            }

            public void CountGeometry(out int verts, out int tris)
            {
                verts = 0; tris = 0;
                if (!root.gameObject.activeSelf) return;
                for (int i = 0; i < usedChunks; i++)
                {
                    verts += chunks[i].builder.VertexCount;
                    tris += chunks[i].builder.TriangleCount;
                }
            }

            public void Dispose()
            {
                for (int i = 0; i < chunks.Count; i++) chunks[i].Dispose();
                chunks.Clear();
                if (mat != null) Object.Destroy(mat);
                if (root != null) Object.Destroy(root.gameObject);
            }
        }

        // 当前写入目标构建器（随当前构建的渲染层切换，零代码重复）
        TensorCanvasMesh _meshBuilder;
        MeshLayer _terrainFeatLayer;   // queue 2935: 地形微地貌/公园/都市包络（静态缓存）
        MeshLayer _crossFieldLayer;    // queue 2945: 张量十字场（静态缓存，稳态 0ms）
        MeshLayer _underlayDynLayer;   // queue 2960: 禁建区/重算框/活跃蓝图/归档古城核
        RoadBucket[] _roadBuckets;     // queue 2970..2975: 6 桶不可变封口增量道路 Chunk
        MeshLayer _highwayLayer;       // queue 2990: 高速蓝图 + 已建高速 + IC + JCT（静态缓存，稳态 0ms）
        MeshLayer _overlayDynLayer;    // queue 3000: 中世纪城墙商道/区域视图/玩家道路/灾损/寻路/高速实验室

        GameObject _terrainQuadGo;
        Mesh _terrainQuadMesh;
        MeshRenderer _terrainMr;
        Material _terrainMat;
        int _lastTexVersion = -1;
        float _lastQuadOx = float.NaN, _lastQuadOy = float.NaN, _lastQuadHalfM = float.NaN;
        readonly Vector3[] _quadVerts = new Vector3[4];
        static readonly Vector2[] QuadUVs = { new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(1f, 1f), new Vector2(0f, 1f) };
        static readonly int[] QuadTris = { 0, 2, 1, 0, 3, 2 };

        // 各缓存层签名状态
        int _tfLastFeatVer = -1, _tfLastZoomBand = -1;
        bool _tfLastHasBay, _tfLastShowEnv, _tfLastIsMed;
        string _tfLastStyle;
        float _tfLastCamX = float.NaN, _tfLastCamY = float.NaN;

        int _cfLastFieldVer = -1, _cfLastEdgesVer = -1, _cfLastFeatVer = -1, _cfLastW = -1, _cfLastH = -1;
        bool _cfLastIsMed;
        string _cfLastStyle;
        float _cfLastCamX = float.NaN, _cfLastCamY = float.NaN, _cfLastZoom = float.NaN;

        int _rdLastEpoch = -1, _rdLastViewStage = -1, _rdLastZoomBand = -1;
        bool _rdLastIsMed, _rdLastHwOnly;
        string _rdLastStyle;
        float _rdBuildZoom = 0.2f;

        int _hwLastEdgesVer = -1, _hwLastPlanCnt = -1, _hwLastPlanSig = -1, _hwLastZoomBand = -1;
        bool _hwLastHwOnly, _hwLastShowBp, _hwLastIsMed;
        string _hwLastStyle;

        // 高速绘制持久化零 GC 缓冲
        readonly List<RoadPoint> _hwSegScratch = new List<RoadPoint>(64);
        readonly Vec2[] _icDiamondScratch = new Vec2[4];

        bool _dirty = true;
        float _lastBuiltCamX, _lastBuiltCamY, _lastBuiltZoom;
        int _lastScreenW, _lastScreenH;

        // 性能遥测（供性能监控面板与 200 年基准压测读取）
        public int LastMeshVerts { get; private set; }
        public int LastMeshTris { get; private set; }
        public int ActiveRoadChunks { get; private set; }
        public double LastRebuildMs { get; private set; }
        public double LastBuiltRoadsDrawMs { get; private set; }
        public double LastCrossFieldDrawMs { get; private set; }
        public double LastHighwaysDrawMs { get; private set; }
        public double LastApplyMeshMs { get; private set; }
        public int BuiltCacheHits { get; private set; }
        public int BuiltCacheIncDraws { get; private set; }
        public int BuiltCacheRebakes { get; private set; }
        public int CrossCacheHits { get; private set; }
        public int HwCacheHits { get; private set; }

        // IMGUI 铭牌缓存样式
        bool _guiReady;
        GUIStyle _badgeStyle, _smallBadgeStyle, _handleStyle;
        Texture2D _whiteTex;

        public void Init(Camera targetCam, TensorField f, PureRoadGrowthSim s, HighwayLabController lab)
        {
            cam = targetCam;
            field = f;
            sim = s;
            hwLab = lab;

            var spriteShader = Shader.Find("Sprites/Default");

            // 1. 地形烘焙贴图 Quad (queue 2900)
            _terrainQuadGo = new GameObject("BayTerrainQuad");
            _terrainQuadGo.transform.SetParent(transform, false);
            var tmf = _terrainQuadGo.AddComponent<MeshFilter>();
            _terrainMr = _terrainQuadGo.AddComponent<MeshRenderer>();
            _terrainMat = new Material(spriteShader) { name = "TensorRoadsTerrainMat", renderQueue = 2900 };
            _terrainMr.sharedMaterial = _terrainMat;
            _terrainMr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            _terrainMr.receiveShadows = false;
            _terrainQuadMesh = new Mesh { name = "BayTerrainQuadMesh" };
            tmf.sharedMesh = _terrainQuadMesh;
            _terrainQuadGo.SetActive(false);

            // 2. 分层缓存与不可变分桶网格 (queue 2935..3000)
            _terrainFeatLayer = new MeshLayer(transform, "TerrainFeaturesLayer", spriteShader, 2935, 8192);
            _terrainFeatLayer.builder.SetLayerY(0.3f);

            _crossFieldLayer = new MeshLayer(transform, "CrossFieldLayer", spriteShader, 2945, 16384);
            _crossFieldLayer.builder.SetLayerY(0.45f);

            _underlayDynLayer = new MeshLayer(transform, "UnderlayDynamicLayer", spriteShader, 2960, 8192);
            _underlayDynLayer.builder.SetLayerY(0.6f);

            _roadBuckets = new[]
            {
                new RoadBucket(transform, "MinorCasing", spriteShader, 2970, 0.70f),
                new RoadBucket(transform, "MinorCore", spriteShader, 2971, 0.72f),
                new RoadBucket(transform, "ArtCasing", spriteShader, 2972, 0.74f),
                new RoadBucket(transform, "ArtCore", spriteShader, 2973, 0.76f),
                new RoadBucket(transform, "MajorCasing", spriteShader, 2974, 0.78f),
                new RoadBucket(transform, "MajorCore", spriteShader, 2975, 0.80f),
            };

            _highwayLayer = new MeshLayer(transform, "HighwaysCachedLayer", spriteShader, 2990, 32768);
            _highwayLayer.builder.SetLayerY(0.95f);

            _overlayDynLayer = new MeshLayer(transform, "OverlayDynamicLayer", spriteShader, 3000, 8192);
            _overlayDynLayer.builder.SetLayerY(1.1f);
            _meshBuilder = _overlayDynLayer.builder;

            MarkDirty();
        }

        void OnDestroy()
        {
            _terrainFeatLayer?.Dispose();
            _crossFieldLayer?.Dispose();
            _underlayDynLayer?.Dispose();
            if (_roadBuckets != null)
                for (int i = 0; i < _roadBuckets.Length; i++) _roadBuckets[i]?.Dispose();
            _highwayLayer?.Dispose();
            _overlayDynLayer?.Dispose();
            if (_terrainQuadMesh != null) Destroy(_terrainQuadMesh);
            if (_terrainMat != null) Destroy(_terrainMat);
        }

        public void MarkDirty() => _dirty = true;

        public ThemeStyle GetStyle() => styleKey == "blueprint" ? StyleBlueprint : StyleIsometric;

        public void SyncCamera()
        {
            if (cam == null) return;
            camZoom = Mathf.Clamp(camZoom, 0.05f, 2.8f);
            cam.orthographic = true;
            cam.orthographicSize = (ViewH * 0.5f) / camZoom;
            cam.transform.position = new Vector3(camX, 500f, -camY);
            cam.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
            cam.nearClipPlane = 1f;
            cam.farClipPlane = 1000f;

            if (hwLab != null && hwLab.active)
                cam.backgroundColor = TensorCanvasMesh.Hex("#0f1722");
            else if (field?.terrain?.bayField != null && field.terrain.bayField.active)
                cam.backgroundColor = field.terrain.bayField.archetype == "inland_hills"
                    ? TensorCanvasMesh.Hex("#a4d288")
                    : TensorCanvasMesh.Hex("#70bae8");
            else
                cam.backgroundColor = GetStyle().bg;
        }

        public Vector2 WorldToGui(float wx, float wy)
        {
            float sx = ViewW * 0.5f + (wx - camX) * camZoom;
            float sy = ViewH * 0.5f + (wy - camY) * camZoom;
            return new Vector2(sx, sy);
        }

        public Vec2 GuiToWorld(float guiX, float guiY)
        {
            float wx = (guiX - ViewW * 0.5f) / camZoom + camX;
            float wy = (guiY - ViewH * 0.5f) / camZoom + camY;
            return new Vec2(wx, wy);
        }

        public Vec2 MouseToWorld(Vector3 mousePos)
        {
            return GuiToWorld(mousePos.x, Screen.height - mousePos.y);
        }

        public BasisField HitTestHandle(float guiX, float guiY)
        {
            if (field == null) return null;
            BasisField best = null;
            float bestD = 26f;
            for (int i = 0; i < field.basisFields.Count; i++)
            {
                var bf = field.basisFields[i];
                var p = WorldToGui(bf.x, bf.y);
                float d = Vec2.Hypot(p.x - guiX, p.y - guiY);
                if (d < bestD) { bestD = d; best = bf; }
            }
            return best;
        }

        float PxToWorld(float px) => px / Mathf.Max(0.01f, camZoom);
        float WidthW(float minPx, float worldVal) => Mathf.Max(minPx / Mathf.Max(0.01f, camZoom), worldVal);

        public void RenderIfNeeded()
        {
            SyncCamera();
            int curW = Mathf.RoundToInt(ViewW);
            int curH = Mathf.RoundToInt(ViewH);
            bool camMoved = Mathf.Abs(camX - _lastBuiltCamX) > 0.5f ||
                            Mathf.Abs(camY - _lastBuiltCamY) > 0.5f ||
                            Mathf.Abs(camZoom - _lastBuiltZoom) > 0.0005f ||
                            curW != _lastScreenW || curH != _lastScreenH;
            if (!_dirty && !camMoved) return;

            _dirty = false;
            _lastBuiltCamX = camX;
            _lastBuiltCamY = camY;
            _lastBuiltZoom = camZoom;
            _lastScreenW = curW;
            _lastScreenH = curH;

            RebuildSceneMeshes();
        }

        static int GetZoomBand(float z)
        {
            if (z < 0.075f) return 0;
            if (z < 0.105f) return 1;
            if (z < 0.155f) return 2;
            if (z < 0.23f) return 3;
            if (z < 0.35f) return 4;
            if (z < 0.55f) return 5;
            if (z < 0.90f) return 6;
            return 7;
        }

        static float WidthForZoom(float zoom, float minPx, float worldVal) => Mathf.Max(minPx / Mathf.Max(0.01f, zoom), worldVal);

        void SetCityLayersVisible(bool vis)
        {
            _terrainFeatLayer.SetActive(vis);
            _crossFieldLayer.SetActive(vis && showCrossField);
            _underlayDynLayer.SetActive(vis);
            if (_roadBuckets != null)
                for (int i = 0; i < _roadBuckets.Length; i++) _roadBuckets[i].SetVisible(vis);
            _highwayLayer.SetActive(vis && !sim.isMedieval);
        }

        void RebuildSceneMeshes()
        {
            var swAll = System.Diagnostics.Stopwatch.StartNew();
            LastBuiltRoadsDrawMs = 0;
            LastCrossFieldDrawMs = 0;
            LastHighwaysDrawMs = 0;
            LastApplyMeshMs = 0;

            if (hwLab != null && hwLab.active)
            {
                _terrainQuadGo.SetActive(false);
                SetCityLayersVisible(false);
                _overlayDynLayer.SetActive(true);
                _meshBuilder = _overlayDynLayer.builder;
                _meshBuilder.Clear();
                _meshBuilder.SetLayerY(1.1f);
                BuildHighwayLabMesh();
                var swAp0 = System.Diagnostics.Stopwatch.StartNew();
                _meshBuilder.ApplyTo(_overlayDynLayer.mesh);
                swAp0.Stop();
                LastApplyMeshMs = swAp0.Elapsed.TotalMilliseconds;
                LastMeshVerts = _meshBuilder.VertexCount;
                LastMeshTris = _meshBuilder.TriangleCount;
                ActiveRoadChunks = 0;
                swAll.Stop();
                LastRebuildMs = swAll.Elapsed.TotalMilliseconds;
                return;
            }

            SetCityLayersVisible(true);
            bool hasBay = field?.terrain?.bayField != null && field.terrain.bayField.active;
            UpdateBayTerrainQuad(hasBay);

            var st = GetStyle();
            bool isMed = sim.isMedieval;
            bool hwOnly = highwayFocusMode;
            int zBand = GetZoomBand(camZoom);
            int curW = Mathf.RoundToInt(ViewW);
            int curH = Mathf.RoundToInt(ViewH);
            int featVer = field?.terrain != null ? field.terrain.FeaturesVersion : 0;
            int edgesVer = field?.highwayNet != null ? field.highwayNet.edgesVersion : 0;

            // ---- Layer 1: 地形微地貌 / 公园 / 都市包络 (queue 2935, 静态缓存) ----
            bool needEnv = showEnvelope && !hasBay;
            bool envCamMoved = needEnv && (Mathf.Abs(camX - _tfLastCamX) > 20f || Mathf.Abs(camY - _tfLastCamY) > 20f);
            bool tfDirty = featVer != _tfLastFeatVer || zBand != _tfLastZoomBand || hasBay != _tfLastHasBay ||
                           showEnvelope != _tfLastShowEnv || isMed != _tfLastIsMed || styleKey != _tfLastStyle || envCamMoved;
            if (tfDirty)
            {
                _tfLastFeatVer = featVer; _tfLastZoomBand = zBand; _tfLastHasBay = hasBay;
                _tfLastShowEnv = showEnvelope; _tfLastIsMed = isMed; _tfLastStyle = styleKey;
                _tfLastCamX = camX; _tfLastCamY = camY;
                _meshBuilder = _terrainFeatLayer.builder;
                _meshBuilder.Clear();
                _meshBuilder.SetLayerY(0.3f);
                if (needEnv) DrawUrbanEnvelope(st);
                if (field?.terrain != null) DrawTerrainFeatures();
                var swApTf = System.Diagnostics.Stopwatch.StartNew();
                _meshBuilder.ApplyTo(_terrainFeatLayer.mesh);
                swApTf.Stop();
                LastApplyMeshMs += swApTf.Elapsed.TotalMilliseconds;
            }

            // ---- Layer 2: 张量十字场 (queue 2945, 静态缓存，稳态 50x 播放 0.00ms!) ----
            if (showCrossField)
            {
                _crossFieldLayer.SetActive(true);
                int fVer = field != null ? field.FieldVersion : 0;
                bool cfDirty = fVer != _cfLastFieldVer || edgesVer != _cfLastEdgesVer || featVer != _cfLastFeatVer ||
                               isMed != _cfLastIsMed || styleKey != _cfLastStyle || curW != _cfLastW || curH != _cfLastH ||
                               Mathf.Abs(camX - _cfLastCamX) > 4f || Mathf.Abs(camY - _cfLastCamY) > 4f ||
                               Mathf.Abs(camZoom - _cfLastZoom) > 0.002f;
                if (cfDirty)
                {
                    _cfLastFieldVer = fVer; _cfLastEdgesVer = edgesVer; _cfLastFeatVer = featVer;
                    _cfLastIsMed = isMed; _cfLastStyle = styleKey; _cfLastW = curW; _cfLastH = curH;
                    _cfLastCamX = camX; _cfLastCamY = camY; _cfLastZoom = camZoom;
                    var swCf = System.Diagnostics.Stopwatch.StartNew();
                    _meshBuilder = _crossFieldLayer.builder;
                    _meshBuilder.Clear();
                    _meshBuilder.SetLayerY(0.45f);
                    DrawCrossField(st);
                    swCf.Stop();
                    LastCrossFieldDrawMs = swCf.Elapsed.TotalMilliseconds;
                    var swApCf = System.Diagnostics.Stopwatch.StartNew();
                    _meshBuilder.ApplyTo(_crossFieldLayer.mesh);
                    swApCf.Stop();
                    LastApplyMeshMs += swApCf.Elapsed.TotalMilliseconds;
                }
                else
                {
                    CrossCacheHits++;
                }
            }
            else
            {
                _crossFieldLayer.SetActive(false);
            }

            // ---- Layer 3: 轻量动态下层 (queue 2960: 禁建区/重算框/活跃蓝图/归档古城核) ----
            float roadAlpha = hwOnly ? 0.16f : 1.0f;
            _meshBuilder = _underlayDynLayer.builder;
            _meshBuilder.Clear();
            _meshBuilder.SetLayerY(0.6f);
            DrawPlayerZones();
            DrawReplanRegionBox();
            if (showBlueprint && !hwOnly) DrawPlannedBlueprints(st);
            if (sim.medievalRoadsArchive.Count > 0) DrawArchivedMedievalCore(st, roadAlpha);
            var swApUl = System.Diagnostics.Stopwatch.StartNew();
            _meshBuilder.ApplyTo(_underlayDynLayer.mesh);
            swApUl.Stop();
            LastApplyMeshMs += swApUl.Elapsed.TotalMilliseconds;

            // ---- Layer 4: 6 桶不可变封口增量已建道路 Chunk (queue 2970..2975) ----
            var swBr = System.Diagnostics.Stopwatch.StartNew();
            UpdateBuiltRoadsChunks(st, isMed, hwOnly, roadAlpha, zBand);
            swBr.Stop();
            LastBuiltRoadsDrawMs = swBr.Elapsed.TotalMilliseconds;

            // ---- Layer 5: 高速网静态缓存层 (queue 2990, 稳态 0.00ms!) ----
            if (!isMed)
            {
                _highwayLayer.SetActive(true);
                int pCnt = sim.plannedHighways.Count;
                int pSig = 0;
                for (int i = 0; i < pCnt; i++)
                    pSig = (pSig * 31) ^ (sim.plannedHighways[i].pts != null ? sim.plannedHighways[i].pts.Count : 0) ^ (sim.plannedHighways[i].builtIdx << 12);
                bool hwDirty = edgesVer != _hwLastEdgesVer || pCnt != _hwLastPlanCnt || pSig != _hwLastPlanSig ||
                               zBand != _hwLastZoomBand || hwOnly != _hwLastHwOnly || showBlueprint != _hwLastShowBp ||
                               isMed != _hwLastIsMed || styleKey != _hwLastStyle;
                if (hwDirty)
                {
                    _hwLastEdgesVer = edgesVer; _hwLastPlanCnt = pCnt; _hwLastPlanSig = pSig;
                    _hwLastZoomBand = zBand; _hwLastHwOnly = hwOnly; _hwLastShowBp = showBlueprint;
                    _hwLastIsMed = isMed; _hwLastStyle = styleKey;
                    var swHw = System.Diagnostics.Stopwatch.StartNew();
                    _meshBuilder = _highwayLayer.builder;
                    _meshBuilder.Clear();
                    _meshBuilder.SetLayerY(0.95f);
                    if ((showBlueprint || hwOnly) && pCnt > 0)
                        DrawPlannedHighways(sim.plannedHighways);
                    if (sim.timedHighways.Count > 0)
                        DrawModernHighways(sim.timedHighways, sim.timedInterchanges, sim.timedServiceICs, st, hwOnly);
                    swHw.Stop();
                    LastHighwaysDrawMs = swHw.Elapsed.TotalMilliseconds;
                    var swApHw = System.Diagnostics.Stopwatch.StartNew();
                    _meshBuilder.ApplyTo(_highwayLayer.mesh);
                    swApHw.Stop();
                    LastApplyMeshMs += swApHw.Elapsed.TotalMilliseconds;
                }
                else
                {
                    HwCacheHits++;
                }
            }
            else
            {
                _highwayLayer.SetActive(false);
            }

            // ---- Layer 6: 轻量动态上层 (queue 3000: 城墙/商道/区域圆/玩家道路/灾损/寻路) ----
            _overlayDynLayer.SetActive(true);
            _meshBuilder = _overlayDynLayer.builder;
            _meshBuilder.Clear();
            _meshBuilder.SetLayerY(1.1f);
            if (isMed || sim.isEraEvolution)
            {
                if (isMed) DrawMedievalFarmlandLanes(roadAlpha);
                DrawMedievalTradeRoads(roadAlpha);
                DrawMedievalWall2D(roadAlpha);
            }
            if (pathTest.active) DrawPathTestOverlay();
            if (showZoneView && !isMed) DrawZoneViewCircles();
            DrawPlayerBuiltRoads();
            DrawReconstructionZones();
            DrawDisasterPreview();

            var swAp = System.Diagnostics.Stopwatch.StartNew();
            _meshBuilder.ApplyTo(_overlayDynLayer.mesh);
            swAp.Stop();
            LastApplyMeshMs += swAp.Elapsed.TotalMilliseconds;

            // 汇总全场景真实在渲染顶点与三角面数
            int totalV = _terrainFeatLayer.builder.VertexCount
                       + (_crossFieldLayer.visible ? _crossFieldLayer.builder.VertexCount : 0)
                       + _underlayDynLayer.builder.VertexCount
                       + (_highwayLayer.visible ? _highwayLayer.builder.VertexCount : 0)
                       + _overlayDynLayer.builder.VertexCount;
            int totalT = _terrainFeatLayer.builder.TriangleCount
                       + (_crossFieldLayer.visible ? _crossFieldLayer.builder.TriangleCount : 0)
                       + _underlayDynLayer.builder.TriangleCount
                       + (_highwayLayer.visible ? _highwayLayer.builder.TriangleCount : 0)
                       + _overlayDynLayer.builder.TriangleCount;
            int chunkCnt = 0;
            for (int bi = 0; bi < _roadBuckets.Length; bi++)
            {
                _roadBuckets[bi].CountGeometry(out int bv, out int bt);
                totalV += bv;
                totalT += bt;
                chunkCnt += _roadBuckets[bi].usedChunks;
            }
            LastMeshVerts = totalV;
            LastMeshTris = totalT;
            ActiveRoadChunks = chunkCnt;

            swAll.Stop();
            LastRebuildMs = swAll.Elapsed.TotalMilliseconds;
        }

        void UpdateBuiltRoadsChunks(ThemeStyle st, bool isMed, bool hwOnly, float roadAlpha, int zBand)
        {
            bool needFullRebuild = sim.builtCacheDirty ||
                                   sim.cacheEpoch != _rdLastEpoch ||
                                   styleKey != _rdLastStyle ||
                                   isMed != _rdLastIsMed ||
                                   hwOnly != _rdLastHwOnly ||
                                   viewStage != _rdLastViewStage ||
                                   zBand != _rdLastZoomBand;

            Color32 rMin = TensorCanvasMesh.WithAlpha(isMed ? st.medMinor : st.minor, roadAlpha);
            Color32 rArt = TensorCanvasMesh.WithAlpha(isMed ? st.medArterial : st.arterial, roadAlpha);
            Color32 rMaj = TensorCanvasMesh.WithAlpha(isMed ? st.medMajor : st.major, roadAlpha);
            Color32 rCas = TensorCanvasMesh.WithAlpha(isMed ? st.medCasing : st.casing, roadAlpha);

            bool drawMinor = !hwOnly && viewStage >= 3;
            bool drawArt = !hwOnly && viewStage >= 2;

            if (needFullRebuild)
            {
                _rdLastEpoch = sim.cacheEpoch;
                _rdLastStyle = styleKey;
                _rdLastIsMed = isMed;
                _rdLastHwOnly = hwOnly;
                _rdLastViewStage = viewStage;
                _rdLastZoomBand = zBand;
                _rdBuildZoom = Mathf.Max(0.01f, camZoom);

                for (int i = 0; i < _roadBuckets.Length; i++) _roadBuckets[i].ResetAll();

                float casExtra = 2.0f / _rdBuildZoom;
                float wMin = WidthForZoom(_rdBuildZoom, 1.0f, isMed ? 2.4f : 2.8f);
                float wArt = WidthForZoom(_rdBuildZoom, 1.6f, isMed ? 4.4f : 5.5f);
                float wMaj = WidthForZoom(_rdBuildZoom, 2.2f, isMed ? 6.8f : 8.4f);

                var roads = sim.timedRoads;
                for (int i = 0; i < roads.Count; i++)
                {
                    var r = roads[i];
                    if (r.pts == null || r.pts.Count < 2) continue;
                    int bBase;
                    float wCore;
                    Color32 cCore;
                    if (r.tier == "minor")
                    {
                        if (!drawMinor) continue;
                        bBase = 0; wCore = wMin; cCore = rMin;
                    }
                    else if (r.tier == "arterial")
                    {
                        if (!drawArt) continue;
                        bBase = 2; wCore = wArt; cCore = rArt;
                    }
                    else
                    {
                        bBase = 4; wCore = wMaj; cCore = rMaj;
                    }
                    float wCas = wCore + casExtra;
                    var bCas = _roadBuckets[bBase];
                    var bCor = _roadBuckets[bBase + 1];
                    var pts = r.pts;
                    for (int k = 0; k < pts.Count - 1; k++)
                    {
                        var a = pts[k]; var b = pts[k + 1];
                        if (a.birthT > 0.5f || b.birthT > 0.5f) continue;
                        bCas.AppendSegment(a.x, a.y, b.x, b.y, wCas, rCas);
                        bCor.AppendSegment(a.x, a.y, b.x, b.y, wCore, cCore);
                    }
                }

                var swUp = System.Diagnostics.Stopwatch.StartNew();
                for (int i = 0; i < _roadBuckets.Length; i++) _roadBuckets[i].FlushDirty();
                swUp.Stop();
                LastApplyMeshMs += swUp.Elapsed.TotalMilliseconds;

                sim.builtCacheDirty = false;
                sim.newlyBuiltSegs.Clear();
                BuiltCacheRebakes++;
                return;
            }

            if (sim.newlyBuiltSegs.Count == 0)
            {
                BuiltCacheHits++;
                return;
            }

            // 增量追加刚建成的少量路段（通常每帧仅 5~40 段，只上传活跃尾 Chunk！）
            float incCasExtra = 2.0f / _rdBuildZoom;
            float incWMin = WidthForZoom(_rdBuildZoom, 1.0f, isMed ? 2.4f : 2.8f);
            float incWArt = WidthForZoom(_rdBuildZoom, 1.6f, isMed ? 4.4f : 5.5f);
            float incWMaj = WidthForZoom(_rdBuildZoom, 2.2f, isMed ? 6.8f : 8.4f);

            var newly = sim.newlyBuiltSegs;
            for (int i = 0; i < newly.Count; i++)
            {
                var s = newly[i];
                if (s == null || s.state != "built") continue;
                int bBase;
                float wCore;
                Color32 cCore;
                if (s.tier == "minor")
                {
                    if (!drawMinor) continue;
                    bBase = 0; wCore = incWMin; cCore = rMin;
                }
                else if (s.tier == "arterial")
                {
                    if (!drawArt) continue;
                    bBase = 2; wCore = incWArt; cCore = rArt;
                }
                else
                {
                    bBase = 4; wCore = incWMaj; cCore = rMaj;
                }
                _roadBuckets[bBase].AppendSegment(s.a.x, s.a.y, s.b.x, s.b.y, wCore + incCasExtra, rCas);
                _roadBuckets[bBase + 1].AppendSegment(s.a.x, s.a.y, s.b.x, s.b.y, wCore, cCore);
            }
            newly.Clear();

            var swUpInc = System.Diagnostics.Stopwatch.StartNew();
            for (int i = 0; i < _roadBuckets.Length; i++) _roadBuckets[i].FlushDirty();
            swUpInc.Stop();
            LastApplyMeshMs += swUpInc.Elapsed.TotalMilliseconds;
            BuiltCacheIncDraws++;
        }

        void UpdateBayTerrainQuad(bool hasBay)
        {
            if (!hasBay)
            {
                if (_terrainQuadGo.activeSelf) _terrainQuadGo.SetActive(false);
                return;
            }
            var bf = field.terrain.bayField;
            if (bf.BakedTexture == null)
            {
                if (_terrainQuadGo.activeSelf) _terrainQuadGo.SetActive(false);
                return;
            }

            if (!_terrainQuadGo.activeSelf) _terrainQuadGo.SetActive(true);
            bool texChanged = _lastTexVersion != bf.TextureVersion;
            if (texChanged)
            {
                _lastTexVersion = bf.TextureVersion;
                _terrainMat.mainTexture = bf.BakedTexture;
            }
            // v9.12 仅当纹理版本或原点/尺寸改变时重建 Quad 顶点，彻底消灭每帧数组分配
            if (!texChanged &&
                Mathf.Abs(bf.originX - _lastQuadOx) < 0.01f &&
                Mathf.Abs(bf.originY - _lastQuadOy) < 0.01f &&
                Mathf.Abs(bf.halfM - _lastQuadHalfM) < 0.01f)
            {
                return;
            }
            _lastQuadOx = bf.originX;
            _lastQuadOy = bf.originY;
            _lastQuadHalfM = bf.halfM;

            float x0 = -bf.halfM - bf.originX;
            float x1 = bf.halfM - bf.originX;
            float yTop = -bf.halfM - bf.originY;
            float yBot = bf.halfM - bf.originY;
            float zTop = -yTop; // +halfM + originY
            float zBot = -yBot; // -halfM + originY

            _quadVerts[0] = new Vector3(x0, 0f, zBot);
            _quadVerts[1] = new Vector3(x1, 0f, zBot);
            _quadVerts[2] = new Vector3(x1, 0f, zTop);
            _quadVerts[3] = new Vector3(x0, 0f, zTop);

            _terrainQuadMesh.Clear();
            _terrainQuadMesh.SetVertices(_quadVerts);
            _terrainQuadMesh.SetUVs(0, QuadUVs);
            _terrainQuadMesh.SetTriangles(QuadTris, 0);
            _terrainQuadMesh.RecalculateBounds();
        }

        void DrawUrbanEnvelope(ThemeStyle st)
        {
            var b = sim.gen.bounds;
            float step = sim.isMedieval ? 48f : 160f;
            float halfWView = (ViewW * 0.6f) / camZoom;
            float halfHView = (ViewH * 0.6f) / camZoom;
            float minX = Mathf.Max(-b.halfW, camX - halfWView);
            float maxX = Mathf.Min(b.halfW, camX + halfWView);
            float minY = Mathf.Max(-b.halfH, camY - halfHView);
            float maxY = Mathf.Min(b.halfH, camY + halfHView);
            float sx0 = Mathf.Floor(minX / step) * step;
            float sy0 = Mathf.Floor(minY / step) * step;
            float pad = step * 0.50f;
            for (float wx = sx0; wx <= maxX; wx += step)
            {
                for (float wy = sy0; wy <= maxY; wy += step)
                {
                    if (field.UrbanDensity(wx, wy) >= 0.38f)
                        _meshBuilder.AddFillRect(wx - pad, wy - pad, wx + pad, wy + pad, st.urbanTint);
                }
            }
        }

        void DrawTerrainFeatures()
        {
            var features = field.terrain.features;
            for (int fi = 0; fi < features.Count; fi++)
            {
                var f = features[fi];
                if (f.poly == null || f.poly.Count < 3) continue;

                if (f.type == "crater")
                {
                    if (f.blastR > 0f)
                        _meshBuilder.AddFilledCircle(f.cx, f.cy, Mathf.Max(PxToWorld(12f), f.blastR), TensorCanvasMesh.Rgba(41, 37, 36, 0.14f), 28);
                    _meshBuilder.AddFilledPoly(f.poly, TensorCanvasMesh.Hex("#3b3733"));
                    _meshBuilder.AddStrokePoly(f.poly, true, WidthW(2.0f, 6.0f), TensorCanvasMesh.Hex("#78716c"));
                    if (f.innerPoly != null && f.innerPoly.Count >= 3)
                    {
                        _meshBuilder.AddFilledPoly(f.innerPoly, TensorCanvasMesh.Hex("#1e3a4c"));
                        _meshBuilder.AddStrokePoly(f.innerPoly, true, WidthW(1.0f, 2.0f), TensorCanvasMesh.Hex("#38bdf8"));
                    }
                }
                else if (f.type == "lake")
                {
                    _meshBuilder.AddFilledPoly(f.poly, TensorCanvasMesh.Hex("#38bdf8"));
                    _meshBuilder.AddStrokePoly(f.poly, true, WidthW(1.5f, 4f), TensorCanvasMesh.Hex("#0284c7"));
                }
                else if (f.type == "marsh" || f.type == "urban_lake" || f.type == "urban_hill")
                {
                    if (f.isPark && f.parkPoly != null)
                    {
                        _meshBuilder.AddFilledPoly(f.parkPoly, TensorCanvasMesh.Rgba(116, 198, 96, 0.86f));
                        _meshBuilder.AddStrokePoly(f.parkPoly, true, WidthW(1.4f, 5.5f), TensorCanvasMesh.Hex("#e7e1d1"), WidthW(3f, 10f), WidthW(2f, 6f));
                    }

                    if (f.type == "marsh")
                    {
                        _meshBuilder.AddFilledPoly(f.poly, TensorCanvasMesh.Hex(f.isPark ? "#67b97b" : "#739168"));
                        _meshBuilder.AddStrokePoly(f.poly, true, WidthW(1.1f, 3.0f), TensorCanvasMesh.Hex(f.isPark ? "#3c8c58" : "#536e4b"));
                        if (f.innerPools != null)
                        {
                            var pCol = f.isPark ? TensorCanvasMesh.Rgba(56, 189, 248, 0.78f) : TensorCanvasMesh.Rgba(72, 134, 146, 0.72f);
                            for (int p = 0; p < f.innerPools.Count; p++)
                            {
                                var pl = f.innerPools[p];
                                _meshBuilder.AddFilledEllipse(pl.x, pl.y, Mathf.Max(PxToWorld(2f), pl.r), Mathf.Max(PxToWorld(1.5f), pl.r * 0.72f), 0.3f, pCol, 12);
                            }
                        }
                    }
                    else if (f.type == "urban_lake")
                    {
                        _meshBuilder.AddFilledPoly(f.poly, TensorCanvasMesh.Hex(f.isPark ? "#5cc2ee" : "#6cb6d9"));
                        _meshBuilder.AddStrokePoly(f.poly, true, WidthW(1.3f, 3.5f), TensorCanvasMesh.Hex(f.isPark ? "#2989b8" : "#4a8eb0"));
                        if (f.innerPoly != null)
                            _meshBuilder.AddFilledPoly(f.innerPoly, f.isPark ? TensorCanvasMesh.Rgba(125, 211, 252, 0.38f) : TensorCanvasMesh.Rgba(147, 197, 253, 0.25f));
                    }
                    else if (f.type == "urban_hill")
                    {
                        _meshBuilder.AddFilledPoly(f.poly, TensorCanvasMesh.Hex(f.isPark ? "#65b357" : "#b7a872"));
                        _meshBuilder.AddStrokePoly(f.poly, true, WidthW(1.2f, 3.2f), TensorCanvasMesh.Hex(f.isPark ? "#3f8a39" : "#8f7d4e"));
                        if (f.innerPoly != null) _meshBuilder.AddFilledPoly(f.innerPoly, TensorCanvasMesh.Hex(f.isPark ? "#509c46" : "#a18f5c"));
                        if (f.peakPoly != null) _meshBuilder.AddFilledPoly(f.peakPoly, TensorCanvasMesh.Hex(f.isPark ? "#3e8438" : "#8c7849"));
                    }

                    if (f.trees != null && camZoom >= 0.08f)
                    {
                        for (int t = 0; t < f.trees.Count; t++)
                        {
                            if (!f.isPark && f.type == "urban_lake") continue;
                            var tr = f.trees[t];
                            float radW = Mathf.Max(PxToWorld(1.4f), tr.r * (f.isPark ? 1.15f : 0.85f));
                            Color32 tc = f.isPark
                                ? (tr.shade > 0.5f ? TensorCanvasMesh.Rgba(34, 122, 58, 0.82f) : TensorCanvasMesh.Rgba(52, 152, 74, 0.82f))
                                : TensorCanvasMesh.Rgba(74, 114, 62, 0.58f);
                            _meshBuilder.AddFilledCircle(tr.x, tr.y, radW, tc, 8);
                        }
                    }
                }
            }
        }

        void DrawCrossField(ThemeStyle st)
        {
            var bay = field.terrain?.bayField;
            bool hasBay = bay != null && bay.active;
            float step = hasBay ? 240f : (sim.isMedieval ? 95f : 260f);
            float lenW = step * (hasBay ? 0.38f : 0.34f);
            if (lenW * camZoom < 3f) return;

            var b = sim.gen.bounds;
            float minX = Mathf.Max(-b.halfW, camX - (ViewW * 0.55f) / camZoom);
            float maxX = Mathf.Min(b.halfW, camX + (ViewW * 0.55f) / camZoom);
            float minY = Mathf.Max(-b.halfH, camY - (ViewH * 0.55f) / camZoom);
            float maxY = Mathf.Min(b.halfH, camY + (ViewH * 0.55f) / camZoom);
            float lineW = PxToWorld(hasBay ? 1.35f : 1.1f);

            for (float wx = Mathf.Floor(minX / step) * step; wx <= maxX; wx += step)
            {
                for (float wy = Mathf.Floor(minY / step) * step; wy <= maxY; wy += step)
                {
                    if (hasBay && bay.IsRoadBlocked(wx, wy, 0f)) continue;
                    if (field.terrain != null && field.terrain.IsFeatureBlocked(wx, wy, 0f)) continue;
                    var t = field.Sample(wx, wy);
                    Vec2 mj = t.GetMajor(), mn = t.GetMinor();
                    Color32 colMaj = st.crossMajor;
                    Color32 colMin = st.crossMinor;

                    var fb = field.terrain != null ? field.terrain.SampleFeatureBoundaryTensor(wx, wy) : default;
                    if (fb.valid && fb.kind == "urban_green" && fb.weight >= 0.45f)
                    {
                        colMaj = TensorCanvasMesh.Rgba(16, 130, 82, 0.78f);
                        colMin = TensorCanvasMesh.Rgba(16, 130, 82, 0.30f);
                    }
                    else if (hasBay)
                    {
                        var tt = bay.SampleTerrainTensor(wx, wy);
                        if (tt.valid && tt.coastWeight >= 0.65f && tt.coastWeight >= tt.mtnWeight)
                        {
                            colMaj = TensorCanvasMesh.Rgba(12, 84, 172, 0.72f);
                            colMin = TensorCanvasMesh.Rgba(12, 84, 172, 0.28f);
                        }
                        else if (tt.valid && tt.mtnWeight >= 0.55f)
                        {
                            colMaj = TensorCanvasMesh.Rgba(180, 78, 12, 0.72f);
                            colMin = TensorCanvasMesh.Rgba(180, 78, 12, 0.28f);
                        }
                        else
                        {
                            colMaj = TensorCanvasMesh.Rgba(30, 64, 115, 0.42f);
                            colMin = TensorCanvasMesh.Rgba(71, 85, 105, 0.20f);
                        }
                    }

                    _meshBuilder.AddSegment(wx - mj.x * lenW, wy - mj.y * lenW, wx + mj.x * lenW, wy + mj.y * lenW, lineW, colMaj);
                    float mLen = lenW * 0.65f;
                    _meshBuilder.AddSegment(wx - mn.x * mLen, wy - mn.y * mLen, wx + mn.x * mLen, wy + mn.y * mLen, lineW, colMin);
                }
            }
        }

        void DrawPlayerZones()
        {
            var pp = field.playerPlan;
            if (pp == null) return;
            for (int i = 0; i < pp.zones.Count; i++)
            {
                var z = pp.zones[i];
                if (z.pts.Count < 2) continue;
                if (z.pts.Count >= 3)
                    _meshBuilder.AddFilledPoly(z.pts, TensorCanvasMesh.Rgba(245, 158, 11, 0.22f));
                _meshBuilder.AddStrokePoly(z.pts, z.pts.Count >= 3, PxToWorld(2.2f), TensorCanvasMesh.Hex("#d97706"), PxToWorld(7f), PxToWorld(5f));
            }
        }

        void DrawReplanRegionBox()
        {
            var box = sim.lastReplanBox;
            if (box == null) return;
            int age = sim.totalMonths - box.createdMonth;
            if (age > 4) return;
            float alpha = Mathf.Max(0.15f, 0.72f - age * 0.14f);
            _meshBuilder.AddFillRect(box.minX, box.minY, box.maxX, box.maxY, TensorCanvasMesh.Rgba(16, 185, 129, alpha * 0.12f));
            _meshBuilder.AddStrokeRect(box.minX, box.minY, box.maxX, box.maxY, PxToWorld(1.8f), TensorCanvasMesh.Rgba(16, 185, 129, alpha), PxToWorld(7f), PxToWorld(5f));
        }

        void DrawPlannedBlueprints(ThemeStyle st)
        {
            // v9.12 仅遍历轻量活跃待建列表 activePlannedSegments（~30~500 段，告别扫描 60,000 段历史数组！）
            var segs = sim.activePlannedSegments;
            if (segs.Count == 0) return;
            float wGlow = WidthW(3.2f, 5.4f);
            float wCore = WidthW(1.3f, 2.1f);
            float dash = PxToWorld(5f), gap = PxToWorld(4f);
            for (int i = 0; i < segs.Count; i++)
            {
                var s = segs[i];
                if (s.state != "planned") continue;
                if (viewStage == 1 && s.tier != "major") continue;
                if (viewStage == 2 && s.tier == "minor") continue;
                _meshBuilder.AddDashedSegment(s.a.x, s.a.y, s.b.x, s.b.y, wGlow, dash, gap, st.blueprintGlow);
                _meshBuilder.AddDashedSegment(s.a.x, s.a.y, s.b.x, s.b.y, wCore, dash, gap, st.blueprint);
            }
        }

        void DrawArchivedMedievalCore(ThemeStyle st, float alpha)
        {
            var arch = sim.medievalRoadsArchive;
            if (arch.Count == 0) return;

            var w = sim.medievalWall;
            if (w != null && w.verts.Count >= 3)
                _meshBuilder.AddFilledPoly(w.verts, TensorCanvasMesh.Rgba(217, 198, 162, 0.34f * alpha));

            for (int i = 0; i < sim.ringBoulevardRoads.Count; i++)
            {
                var rb = sim.ringBoulevardRoads[i];
                if (rb.pts.Count < 2) continue;
                _meshBuilder.AddPolyline(rb.pts, 0, rb.pts.Count - 1, WidthW(4.4f, 13.5f), TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#14532d"), alpha));
                _meshBuilder.AddPolyline(rb.pts, 0, rb.pts.Count - 1, WidthW(2.6f, 8.6f), TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#94a3b8"), alpha));
            }

            void DrawGroup(bool isUpgraded, string tier, float widthW, Color32 color, Color32 casing)
            {
                float casW = widthW + PxToWorld(1.8f);
                for (int i = 0; i < arch.Count; i++)
                {
                    var r = arch[i];
                    if (r.upgraded != isUpgraded || r.tier != tier || r.pts.Count < 2) continue;
                    _meshBuilder.AddPolyline(r.pts, 0, r.pts.Count - 1, casW, TensorCanvasMesh.WithAlpha(casing, alpha), false);
                }
                for (int i = 0; i < arch.Count; i++)
                {
                    var r = arch[i];
                    if (r.upgraded != isUpgraded || r.tier != tier || r.pts.Count < 2) continue;
                    _meshBuilder.AddPolyline(r.pts, 0, r.pts.Count - 1, widthW, TensorCanvasMesh.WithAlpha(color, alpha), false);
                }
            }

            if (viewStage >= 3) DrawGroup(false, "minor", WidthW(0.9f, 2.8f), TensorCanvasMesh.Hex("#efe6d0"), TensorCanvasMesh.Hex("#7c6a51"));
            if (viewStage >= 2) DrawGroup(false, "arterial", WidthW(1.4f, 4.6f), TensorCanvasMesh.Hex("#f2e8cf"), TensorCanvasMesh.Hex("#6b5a42"));
            DrawGroup(false, "major", WidthW(2.0f, 6.8f), TensorCanvasMesh.Hex("#f8efd6"), TensorCanvasMesh.Hex("#5a4a33"));

            DrawGroup(true, "arterial", WidthW(1.8f, 5.8f), st.arterial, st.casing);
            DrawGroup(true, "major", WidthW(2.0f, 6.4f), st.arterial, st.casing);

            float utrW = WidthW(1.8f, 6.2f);
            float utrCas = utrW + PxToWorld(1.8f);
            for (int i = 0; i < sim.upgradedTradeRoads.Count; i++)
            {
                var utr = sim.upgradedTradeRoads[i];
                if (utr.pts.Count < 2) continue;
                _meshBuilder.AddPolyline(utr.pts, 0, utr.pts.Count - 1, utrCas, TensorCanvasMesh.WithAlpha(st.casing, alpha), false);
                _meshBuilder.AddPolyline(utr.pts, 0, utr.pts.Count - 1, utrW, TensorCanvasMesh.WithAlpha(st.arterial, alpha), false);
            }
        }

        void DrawBuiltRoads(string tier, float widthW, Color32 color, Color32 casingColor)
        {
            var roads = sim.timedRoads;
            if (roads.Count == 0) return;
            float casW = widthW + PxToWorld(2.0f);

            // 先全绘描边，再全绘路面核心，交叉口 100% 干净无缝！
            for (int pass = 0; pass < 2; pass++)
            {
                float w = pass == 0 ? casW : widthW;
                Color32 col = pass == 0 ? casingColor : color;
                for (int i = 0; i < roads.Count; i++)
                {
                    var r = roads[i];
                    if (r.tier != tier || r.pts.Count < 2) continue;
                    for (int k = 0; k < r.pts.Count - 1; k++)
                    {
                        var a = r.pts[k]; var b = r.pts[k + 1];
                        if (a.birthT > 0.5f || b.birthT > 0.5f) continue;
                        _meshBuilder.AddSegment(a.x, a.y, b.x, b.y, w, col, false);
                    }
                }
            }
        }

        void DrawMedievalFarmlandLanes(float alpha)
        {
            for (int i = 0; i < sim.farmlandLanes.Count; i++)
            {
                var fl = sim.farmlandLanes[i];
                if (fl.pts.Count < 2 || sim.totalMonths < fl.plannedMonth) continue;
                int builtEnd = fl.state == "built" ? fl.pts.Count - 1 : Mathf.Max(0, fl.builtIdx);
                if (builtEnd >= 1)
                {
                    _meshBuilder.AddPolyline(fl.pts, 0, builtEnd, WidthW(1.8f, 3.8f), TensorCanvasMesh.Rgba(222, 212, 190, 0.78f * alpha), false);
                    _meshBuilder.AddPolyline(fl.pts, 0, builtEnd, WidthW(1.0f, 2.1f), TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#9e8d6f"), alpha), false);
                }
                if (showBlueprint && builtEnd < fl.pts.Count - 1)
                {
                    float dash = WidthW(4f, 9f), gap = WidthW(3f, 6f);
                    _meshBuilder.AddDashedPolyline(fl.pts, builtEnd, fl.pts.Count - 1, WidthW(3.2f, 7.5f), dash, gap, TensorCanvasMesh.Rgba(56, 189, 248, 0.28f * alpha));
                    _meshBuilder.AddDashedPolyline(fl.pts, builtEnd, fl.pts.Count - 1, WidthW(1.2f, 2.6f), dash, gap, TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#2563eb"), alpha));
                }
            }
        }

        void DrawMedievalTradeRoads(float alpha)
        {
            for (int i = 0; i < sim.tradeRoads.Count; i++)
            {
                var tr = sim.tradeRoads[i];
                if (tr.pts.Count < 2) continue;
                int builtEnd = tr.state == "built" ? tr.pts.Count - 1 : Mathf.Max(0, tr.builtIdx);
                if (builtEnd >= 1)
                {
                    _meshBuilder.AddPolyline(tr.pts, 0, builtEnd, WidthW(3.6f, 12.0f), TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#7d6e54"), alpha));
                    _meshBuilder.AddPolyline(tr.pts, 0, builtEnd, WidthW(2.2f, 8.2f), TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#ede3c8"), alpha));
                }
                if (showBlueprint && builtEnd < tr.pts.Count - 1)
                {
                    float dash = WidthW(6f, 14f), gap = WidthW(4f, 9f);
                    _meshBuilder.AddDashedPolyline(tr.pts, builtEnd, tr.pts.Count - 1, WidthW(5.5f, 14.0f), dash, gap, TensorCanvasMesh.Rgba(56, 189, 248, 0.34f * alpha));
                    _meshBuilder.AddDashedPolyline(tr.pts, builtEnd, tr.pts.Count - 1, WidthW(2.2f, 5.2f), dash, gap, TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#2563eb"), alpha));
                }
            }
        }

        void DrawMedievalWall2D(float alpha)
        {
            var w = sim.medievalWall;
            if (w == null || w.verts.Count < 3) return;
            var verts = w.verts;
            int builtSides = w.builtSides;
            var gateByEdge = new Dictionary<int, MedievalGate>();
            for (int i = 0; i < w.gates.Count; i++) gateByEdge[w.gates[i].edgeIdx] = w.gates[i];

            Color32 wallDark = TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#4a4238"), alpha);
            Color32 wallFill = TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#b5a894"), alpha);
            Color32 bastionBorder = TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex("#3f382f"), alpha);
            float wOut = WidthW(5.0f, 12.5f), wIn = WidthW(3.0f, 8.0f);

            void DrawWallSeg(Vec2 a, Vec2 b)
            {
                _meshBuilder.AddSegment(a.x, a.y, b.x, b.y, wOut, wallDark);
                _meshBuilder.AddSegment(a.x, a.y, b.x, b.y, wIn, wallFill);
            }
            void DrawBastion(float x, float y, float size, string hexCol)
            {
                float r = WidthW(4.5f, size);
                _meshBuilder.AddFillRect(x - r, y - r, x + r, y + r, TensorCanvasMesh.WithAlpha(TensorCanvasMesh.Hex(hexCol), alpha));
                _meshBuilder.AddStrokeRect(x - r, y - r, x + r, y + r, PxToWorld(1.4f), bastionBorder);
            }

            for (int i = 0; i < verts.Count; i++)
            {
                if (w.preservedSides != null && i < w.preservedSides.Length && !w.preservedSides[i]) continue;
                if (w.destroyedSides != null && i < w.destroyedSides.Length && w.destroyedSides[i]) continue;
                Vec2 a = verts[i], b = verts[(i + 1) % verts.Count];
                if (i >= builtSides)
                {
                    _meshBuilder.AddDashedSegment(a.x, a.y, b.x, b.y, WidthW(2.0f, 3.6f), PxToWorld(6f), PxToWorld(5f), TensorCanvasMesh.Rgba(110, 96, 78, 0.7f * alpha));
                    continue;
                }
                if (gateByEdge.TryGetValue(i, out var g))
                {
                    float halfG = g.gateWidth * 0.5f;
                    Vec2 g1 = new Vec2(g.x - g.tx * halfG, g.y - g.ty * halfG);
                    Vec2 g2 = new Vec2(g.x + g.tx * halfG, g.y + g.ty * halfG);
                    DrawWallSeg(a, g1);
                    DrawWallSeg(g2, b);
                    DrawBastion(g1.x, g1.y, 11f, "#9e4b33");
                    DrawBastion(g2.x, g2.y, 11f, "#9e4b33");
                }
                else DrawWallSeg(a, b);
                DrawBastion(a.x, a.y, 9f, "#8f523b");
            }
        }

        void DrawPlannedHighways(List<HighwayNetwork.PlannedHighwayCorridor> bps)
        {
            float dash = WidthW(8f, 20f), gap = WidthW(5f, 12f);
            float wGlow = WidthW(8.0f, 22f), wMid = WidthW(3.6f, 11f), wCen = WidthW(1.2f, 2.5f);
            for (int i = 0; i < bps.Count; i++)
            {
                var bp = bps[i];
                if (bp.pts == null || bp.pts.Count < 2) continue;
                _meshBuilder.AddDashedPolyline(bp.pts, 0, bp.pts.Count - 1, wGlow, dash, gap, TensorCanvasMesh.Rgba(56, 189, 248, 0.35f));
                _meshBuilder.AddDashedPolyline(bp.pts, 0, bp.pts.Count - 1, wMid, dash, gap, TensorCanvasMesh.Hex("#38bdf8"));
                _meshBuilder.AddDashedPolyline(bp.pts, 0, bp.pts.Count - 1, wCen, dash, gap, TensorCanvasMesh.Hex("#fef08a"));
            }
        }

        void DrawModernHighways(List<HighwayNetwork.HighwayEdge> hws, List<HighwayNetwork.HighwayNode> jcts, List<HighwayNetwork.ServiceIC> ics, ThemeStyle st, bool hwOnly)
        {
            string[] layers = { "tunnel", "surface", "elevated" };
            var seg = _hwSegScratch;
            for (int li = 0; li < layers.Length; li++)
            {
                string targetElev = layers[li];
                for (int hi = 0; hi < hws.Count; hi++)
                {
                    var pts = hws[hi].pts;
                    if (pts == null || pts.Count < 2) continue;
                    seg.Clear();
                    void Flush()
                    {
                        if (seg.Count < 2) { seg.Clear(); return; }
                        if (targetElev == "tunnel")
                        {
                            float dash = WidthW(4f, 13f), gap = WidthW(3f, 9f);
                            _meshBuilder.AddDashedPolyline(seg, 0, seg.Count - 1, WidthW(4.6f, 14.0f), dash, gap, TensorCanvasMesh.Rgba(69, 26, 3, 0.72f));
                            _meshBuilder.AddDashedPolyline(seg, 0, seg.Count - 1, WidthW(2.6f, 8.2f), dash, gap, TensorCanvasMesh.Rgba(217, 119, 6, 0.78f));
                            float pr = WidthW(2.4f, 7.5f);
                            _meshBuilder.AddFilledCircle(seg[0].x, seg[0].y, pr, TensorCanvasMesh.Hex("#451a03"), 10);
                            _meshBuilder.AddStrokeCircle(seg[0].x, seg[0].y, pr, PxToWorld(1.2f), TensorCanvasMesh.Hex("#fcd34d"), 10);
                            var lastP = seg[seg.Count - 1];
                            _meshBuilder.AddFilledCircle(lastP.x, lastP.y, pr, TensorCanvasMesh.Hex("#451a03"), 10);
                            _meshBuilder.AddStrokeCircle(lastP.x, lastP.y, pr, PxToWorld(1.2f), TensorCanvasMesh.Hex("#fcd34d"), 10);
                        }
                        else if (targetElev == "elevated")
                        {
                            float shX = WidthW(2.5f, 6f), shY = WidthW(3.0f, 7.5f);
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(6.2f, 18.5f), TensorCanvasMesh.Rgba(15, 23, 42, 0.34f), true, shX, shY);
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(6.0f, 17.5f), TensorCanvasMesh.Hex("#451a03"));
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(4.2f, 13.2f), TensorCanvasMesh.Hex("#fbbf24"));
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(1.0f, 2.2f), TensorCanvasMesh.Hex("#fef3c7"), false);
                        }
                        else
                        {
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(5.2f, 15.5f), st.highwayCasing);
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(3.6f, 11.6f), st.highway);
                            _meshBuilder.AddPolyline(seg, 0, seg.Count - 1, WidthW(0.9f, 1.9f), st.highwayMedian, false);
                        }
                        seg.Clear();
                    }

                    for (int i = 0; i < pts.Count; i++)
                    {
                        string ev = string.IsNullOrEmpty(pts[i].elev) ? "surface" : pts[i].elev;
                        if (ev == targetElev) seg.Add(pts[i]);
                        else if (seg.Count > 0) { seg.Add(pts[i]); Flush(); }
                    }
                    Flush();
                }
            }

            // Service IC 菱形匝道
            for (int i = 0; i < ics.Count; i++)
            {
                var ic = ics[i];
                float ca = Mathf.Cos(ic.hwAngle), sa = Mathf.Sin(ic.hwAngle);
                float pa = -sa, pb = ca;
                float halfL = WidthW(7f, 52f), halfW = WidthW(4f, 24f);
                _icDiamondScratch[0] = new Vec2(ic.x - ca * halfL, ic.y - sa * halfL);
                _icDiamondScratch[1] = new Vec2(ic.x + pa * halfW, ic.y + pb * halfW);
                _icDiamondScratch[2] = new Vec2(ic.x + ca * halfL, ic.y + sa * halfL);
                _icDiamondScratch[3] = new Vec2(ic.x - pa * halfW, ic.y - pb * halfW);
                _meshBuilder.AddStrokePoly(_icDiamondScratch, true, WidthW(2.2f, 5.2f), TensorCanvasMesh.Hex("#064e3b"));
                _meshBuilder.AddStrokePoly(_icDiamondScratch, true, WidthW(1.2f, 2.8f), TensorCanvasMesh.Hex("#34d399"));

                float rDot = WidthW(hwOnly ? 4.2f : 2.6f, hwOnly ? 14f : 9f);
                _meshBuilder.AddFilledCircle(ic.x, ic.y, rDot, TensorCanvasMesh.Hex("#10b981"), 12);
                _meshBuilder.AddStrokeCircle(ic.x, ic.y, rDot, PxToWorld(hwOnly ? 2.0f : 1.2f), TensorCanvasMesh.Hex("#ecfdf5"), 12);

                if (hwOnly)
                {
                    float ra = ic.roadAngle;
                    float fLen = WidthW(14f, 75f);
                    _meshBuilder.AddSegment(ic.x - Mathf.Cos(ra) * fLen, ic.y - Mathf.Sin(ra) * fLen,
                        ic.x + Mathf.Cos(ra) * fLen, ic.y + Mathf.Sin(ra) * fLen, PxToWorld(2.0f), TensorCanvasMesh.Hex("#34d399"));
                }
            }

            // JCT 枢纽立交与定向匝道
            for (int i = 0; i < jcts.Count; i++)
            {
                var jct = jcts[i];
                for (int rIdx = 0; rIdx < jct.ramps.Count; rIdx++)
                {
                    var ramp = jct.ramps[rIdx];
                    if (ramp.Count < 2) continue;
                    _meshBuilder.AddPolyline(ramp, 0, ramp.Count - 1, WidthW(3.2f, 9.2f), TensorCanvasMesh.Hex("#451a03"));
                    _meshBuilder.AddPolyline(ramp, 0, ramp.Count - 1, WidthW(1.9f, 5.6f), TensorCanvasMesh.Hex(jct.jctType == "4way" ? "#f97316" : "#f59e0b"));
                }
                float r = WidthW(4.5f, jct.jctType == "4way" ? 28f : 20f);
                _meshBuilder.AddFilledCircle(jct.x, jct.y, r, TensorCanvasMesh.Hex(jct.jctType == "4way" ? "#ea580c" : "#d97706"), 16);
                _meshBuilder.AddStrokeCircle(jct.x, jct.y, r, PxToWorld(1.6f), TensorCanvasMesh.Hex("#fffbeb"), 16);
            }
        }

        void DrawPathTestOverlay()
        {
            if (pathTest.result != null && pathTest.result.found && pathTest.result.segments.Count > 0)
            {
                var segs = pathTest.result.segments;
                float wGlow = WidthW(10f, 18f);
                float wWhite = WidthW(5.2f, 8.6f);
                float wCore = WidthW(3.2f, 5.4f);

                for (int i = 0; i < segs.Count; i++)
                    _meshBuilder.AddSegment(segs[i].a.x, segs[i].a.y, segs[i].b.x, segs[i].b.y, wGlow, TensorCanvasMesh.Rgba(16, 185, 129, 0.35f), true);
                for (int i = 0; i < segs.Count; i++)
                    _meshBuilder.AddSegment(segs[i].a.x, segs[i].a.y, segs[i].b.x, segs[i].b.y, wWhite, new Color32(255, 255, 255, 255), true);
                for (int i = 0; i < segs.Count; i++)
                    _meshBuilder.AddSegment(segs[i].a.x, segs[i].a.y, segs[i].b.x, segs[i].b.y, wCore, TierPathColor(segs[i].tier), true);

                if (pathTest.hasStart && pathTest.result.startNode != null &&
                    Vec2.Hypot(pathTest.start.x - pathTest.result.startNode.x, pathTest.start.y - pathTest.result.startNode.y) >= 12f)
                {
                    _meshBuilder.AddDashedSegment(pathTest.start.x, pathTest.start.y, pathTest.result.startNode.x, pathTest.result.startNode.y,
                        PxToWorld(2.6f), PxToWorld(6f), PxToWorld(5f), TensorCanvasMesh.Hex("#22c55e"));
                }
                if (pathTest.hasEnd && pathTest.result.endNode != null &&
                    Vec2.Hypot(pathTest.end.x - pathTest.result.endNode.x, pathTest.end.y - pathTest.result.endNode.y) >= 12f)
                {
                    _meshBuilder.AddDashedSegment(pathTest.end.x, pathTest.end.y, pathTest.result.endNode.x, pathTest.result.endNode.y,
                        PxToWorld(2.6f), PxToWorld(6f), PxToWorld(5f), TensorCanvasMesh.Hex("#ef4444"));
                }
            }
        }

        static Color32 TierPathColor(string tier)
        {
            switch (tier)
            {
                case "highway": return TensorCanvasMesh.Hex("#f59e0b");
                case "ramp": return TensorCanvasMesh.Hex("#fb923c");
                case "trade": return TensorCanvasMesh.Hex("#eab308");
                case "major": return TensorCanvasMesh.Hex("#10b981");
                case "arterial": return TensorCanvasMesh.Hex("#06b6d4");
                case "minor": return TensorCanvasMesh.Hex("#a855f7");
                default: return TensorCanvasMesh.Hex("#10b981");
            }
        }

        void DrawZoneViewCircles()
        {
            if (field.hubs.Count > 0)
            {
                var mh = field.hubs[0];
                float rOuter = WidthW(24f, 2550f);
                _meshBuilder.AddFilledCircle(mh.x, mh.y, rOuter, TensorCanvasMesh.Rgba(59, 130, 246, 0.065f), 48);
                _meshBuilder.AddStrokeCircle(mh.x, mh.y, rOuter, PxToWorld(1.8f), TensorCanvasMesh.Rgba(59, 130, 246, 0.45f), 48, PxToWorld(8f), PxToWorld(6f));
                float rInner = WidthW(16f, 1450f);
                _meshBuilder.AddFilledCircle(mh.x, mh.y, rInner, TensorCanvasMesh.Rgba(59, 130, 246, 0.08f), 40);
                _meshBuilder.AddStrokeCircle(mh.x, mh.y, rInner, PxToWorld(1.4f), TensorCanvasMesh.Rgba(96, 165, 250, 0.65f), 40, PxToWorld(5f), PxToWorld(4f));
            }
            for (int i = 0; i < sim.subcenters.Count; i++)
            {
                var sc = sim.subcenters[i];
                if (sc.level == 1)
                {
                    float rOut = WidthW(24f, 2750f);
                    _meshBuilder.AddFilledCircle(sc.x, sc.y, rOut, TensorCanvasMesh.Rgba(245, 158, 11, 0.07f), 48);
                    _meshBuilder.AddStrokeCircle(sc.x, sc.y, rOut, PxToWorld(1.8f), TensorCanvasMesh.Rgba(245, 158, 11, 0.55f), 48, PxToWorld(8f), PxToWorld(6f));
                    float rIn = WidthW(16f, 1600f);
                    _meshBuilder.AddFilledCircle(sc.x, sc.y, rIn, TensorCanvasMesh.Rgba(245, 158, 11, 0.10f), 40);
                    _meshBuilder.AddStrokeCircle(sc.x, sc.y, rIn, PxToWorld(1.5f), TensorCanvasMesh.Rgba(251, 191, 36, 0.78f), 40, PxToWorld(5f), PxToWorld(4f));
                }
                else
                {
                    if (sc.hasParent)
                    {
                        Color32 lCol = sc.parentId == "main"
                            ? TensorCanvasMesh.Rgba(96, 165, 250, 0.28f)
                            : TensorCanvasMesh.Rgba(251, 191, 36, 0.36f);
                        _meshBuilder.AddDashedSegment(sc.parentX, sc.parentY, sc.x, sc.y, PxToWorld(1.2f), PxToWorld(4f), PxToWorld(5f), lCol);
                    }
                    float r2 = WidthW(11f, 520f);
                    _meshBuilder.AddFilledCircle(sc.x, sc.y, r2, TensorCanvasMesh.Rgba(56, 189, 248, 0.12f), 28);
                    _meshBuilder.AddStrokeCircle(sc.x, sc.y, r2, PxToWorld(1.4f), TensorCanvasMesh.Rgba(56, 189, 248, 0.62f), 28, PxToWorld(4f), PxToWorld(4f));
                }
            }
        }

        void DrawPlayerBuiltRoads()
        {
            for (int i = 0; i < sim.playerRoads.Count; i++)
            {
                var r = sim.playerRoads[i];
                if (r.pts.Count < 2) continue;
                float wBase = r.tier == "minor" ? 3.2f : (r.tier == "arterial" ? 5.6f : 8.4f);
                float wW = WidthW(2.0f, wBase);
                _meshBuilder.AddPolyline(r.pts, 0, r.pts.Count - 1, wW + WidthW(2.2f, 3.2f), TensorCanvasMesh.Hex("#10b981"));
                _meshBuilder.AddPolyline(r.pts, 0, r.pts.Count - 1, wW, TensorCanvasMesh.Hex("#1e293b"));
                if (r.tier == "major")
                    _meshBuilder.AddPolyline(r.pts, 0, r.pts.Count - 1, WidthW(0.9f, 1.4f), TensorCanvasMesh.Hex("#a7f3d0"), false);
            }
            if (playerBuild.active && playerBuild.hasLineStart)
            {
                float r = PxToWorld(7f);
                _meshBuilder.AddFilledCircle(playerBuild.lineStart.x, playerBuild.lineStart.y, r, TensorCanvasMesh.Hex("#10b981"), 14);
                _meshBuilder.AddStrokeCircle(playerBuild.lineStart.x, playerBuild.lineStart.y, r, PxToWorld(2f), new Color32(255, 255, 255, 255), 14);
            }
        }

        void DrawReconstructionZones()
        {
            if (sim.recon == null) return;
            for (int i = 0; i < sim.recon.zones.Count; i++)
            {
                var zn = sim.recon.zones[i];
                bool isWait = zn.state == "waiting";
                Color32 strokeCol = zn.type == "nuke" ? TensorCanvasMesh.Hex("#f97316")
                    : (zn.type == "war" ? TensorCanvasMesh.Hex("#ef4444") : TensorCanvasMesh.Hex("#f59e0b"));
                Color32 fillCol = zn.type == "nuke" ? TensorCanvasMesh.Rgba(249, 115, 22, 0.10f)
                    : (zn.type == "war" ? TensorCanvasMesh.Rgba(239, 68, 68, 0.14f) : TensorCanvasMesh.Rgba(245, 158, 11, 0.12f));
                float dash = PxToWorld(isWait ? 6f : 3f), gap = PxToWorld(isWait ? 4f : 3f);
                if (zn.shape == "rect")
                {
                    _meshBuilder.AddFillRect(zn.minX, zn.minY, zn.maxX, zn.maxY, fillCol);
                    _meshBuilder.AddStrokeRect(zn.minX, zn.minY, zn.maxX, zn.maxY, PxToWorld(1.8f), strokeCol, dash, gap);
                }
                else
                {
                    float rad = Mathf.Max(PxToWorld(12f), zn.radius);
                    _meshBuilder.AddFilledCircle(zn.cx, zn.cy, rad, fillCol, 32);
                    _meshBuilder.AddStrokeCircle(zn.cx, zn.cy, rad, PxToWorld(1.8f), strokeCol, 32, dash, gap);
                }
            }
        }

        void DrawDisasterPreview()
        {
            if (!disasterMode.active || disasterMode.tool != "demolish") return;
            if (disasterMode.hasP1 && disasterMode.hasP2)
            {
                float minX = Mathf.Min(disasterMode.p1.x, disasterMode.p2.x);
                float maxX = Mathf.Max(disasterMode.p1.x, disasterMode.p2.x);
                float minY = Mathf.Min(disasterMode.p1.y, disasterMode.p2.y);
                float maxY = Mathf.Max(disasterMode.p1.y, disasterMode.p2.y);
                _meshBuilder.AddFillRect(minX, minY, maxX, maxY, TensorCanvasMesh.Rgba(239, 68, 68, 0.22f));
                _meshBuilder.AddStrokeRect(minX, minY, maxX, maxY, PxToWorld(2.2f), TensorCanvasMesh.Hex("#ef4444"), PxToWorld(6f), PxToWorld(4f));
            }
            else if (disasterMode.hasP1)
            {
                float r = PxToWorld(7f);
                _meshBuilder.AddFilledCircle(disasterMode.p1.x, disasterMode.p1.y, r, TensorCanvasMesh.Hex("#ef4444"), 14);
                _meshBuilder.AddStrokeCircle(disasterMode.p1.x, disasterMode.p1.y, r, PxToWorld(2f), new Color32(255, 255, 255, 255), 14);
            }
        }

        void BuildHighwayLabMesh()
        {
            var sa = hwLab.simAdapter;
            if (sa == null) return;
            var st = GetStyle();

            if (hwLab.showCostHeatmap)
            {
                var grid = hwLab.net.BuildCostGrid(sa, hwLab.net.hwParams);
                float half = grid.cellSize * 0.50f;
                for (int gy = 0; gy < grid.dim; gy++)
                {
                    for (int gx = 0; gx < grid.dim; gx++)
                    {
                        int idx = gy * grid.dim + gx;
                        Vec2 wp = grid.ToWorld(gx, gy);
                        Color32 col;
                        if (grid.blocked[idx] != 0) col = TensorCanvasMesh.Rgba(239, 68, 68, 0.36f);
                        else if (grid.hwMask[idx] != 0) col = TensorCanvasMesh.Rgba(16, 185, 129, 0.25f);
                        else
                        {
                            float norm = Mathf.Min(1f, (grid.cellCost[idx] - 1.0f) / 5.5f);
                            if (norm < 0.05f) continue;
                            col = TensorCanvasMesh.Rgba(245, 158, 11, 0.08f + norm * 0.32f);
                        }
                        _meshBuilder.AddFillRect(wp.x - half, wp.y - half, wp.x + half, wp.y + half, col);
                    }
                }
            }

            float refW = WidthW(1f, 2.2f);
            var refCol = TensorCanvasMesh.Rgba(148, 163, 184, 0.14f);
            for (int i = 0; i < sa.TimedRoads.Count; i++)
                _meshBuilder.AddPolyline(sa.TimedRoads[i].pts, 0, sa.TimedRoads[i].pts.Count - 1, refW, refCol, false);

            if (sa.MedievalWall != null && sa.MedievalWall.verts.Count >= 3)
            {
                _meshBuilder.AddFilledPoly(sa.MedievalWall.verts, TensorCanvasMesh.Rgba(217, 119, 6, 0.22f));
                _meshBuilder.AddStrokePoly(sa.MedievalWall.verts, true, PxToWorld(2f), TensorCanvasMesh.Hex("#f59e0b"));
            }

            for (int i = 0; i < sa.Subcenters.Count; i++)
            {
                var sc = sa.Subcenters[i];
                float r = WidthW(10f, 330f);
                _meshBuilder.AddFilledCircle(sc.x, sc.y, r, TensorCanvasMesh.Rgba(56, 189, 248, 0.18f), 28);
                _meshBuilder.AddStrokeCircle(sc.x, sc.y, r, PxToWorld(1.5f), TensorCanvasMesh.Hex("#38bdf8"), 28, PxToWorld(4f), PxToWorld(3f));
            }

            if (sa.plannedHighways.Count > 0) DrawPlannedHighways(sa.plannedHighways);
            if (sa.timedHighways.Count > 0) DrawModernHighways(sa.timedHighways, sa.timedInterchanges, sa.timedServiceICs, st, true);
        }

        // ==================== IMGUI 屏幕空间清晰铭牌与手柄 ====================
        void EnsureGuiStyles()
        {
            if (_guiReady) return;
            _guiReady = true;
            _whiteTex = Texture2D.whiteTexture;
            _badgeStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = Color.white },
            };
            _smallBadgeStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 10, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = Color.white },
            };
            _handleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 10, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = Color.white },
            };
        }

        void DrawPillBadge(float gx, float gy, string text, Color bg, Color border, Color textCol, GUIStyle style, float padX = 12f, float h = 19f)
        {
            if (gx < -140f || gx > Screen.width + 140f || gy < -40f || gy > Screen.height + 40f) return;
            Vector2 sz = style.CalcSize(new GUIContent(text));
            float w = sz.x + padX;
            Rect r = new Rect(gx - w * 0.5f, gy - h * 0.5f, w, h);
            GUI.color = bg;
            GUI.DrawTexture(r, _whiteTex);
            if (border.a > 0.01f)
            {
                GUI.color = border;
                GUI.DrawTexture(new Rect(r.x, r.y, r.width, 1.2f), _whiteTex);
                GUI.DrawTexture(new Rect(r.x, r.yMax - 1.2f, r.width, 1.2f), _whiteTex);
                GUI.DrawTexture(new Rect(r.x, r.y, 1.2f, r.height), _whiteTex);
                GUI.DrawTexture(new Rect(r.xMax - 1.2f, r.y, 1.2f, r.height), _whiteTex);
            }
            GUI.color = Color.white;
            style.normal.textColor = textCol;
            GUI.Label(r, text, style);
        }

        public void DrawWorldOverlayGUI()
        {
            EnsureGuiStyles();

            if (hwLab != null && hwLab.active && hwLab.simAdapter != null)
            {
                var sa = hwLab.simAdapter;
                DrawHwJctIcLabels(sa.timedInterchanges, sa.timedServiceICs, true);
                var p0 = WorldToGui(0f, 0f);
                DrawPillBadge(p0.x, p0.y, "古城禁穿区", new Color(0.47f, 0.21f, 0.06f, 0.92f), TensorCanvasMesh.Hex("#fbbf24"), Color.white, _badgeStyle);
                for (int i = 0; i < sa.Subcenters.Count; i++)
                {
                    var sc = sa.Subcenters[i];
                    var p = WorldToGui(sc.x, sc.y);
                    DrawPillBadge(p.x, p.y, sc.label + "(可拖)", new Color(0.05f, 0.29f, 0.43f, 0.92f), TensorCanvasMesh.Hex("#38bdf8"), Color.white, _badgeStyle);
                }
                for (int i = 1; i < field.hubs.Count; i++)
                {
                    var h = field.hubs[i];
                    var p = WorldToGui(h.x, h.y);
                    DrawPillBadge(p.x, p.y, h.label + "(可拖)", new Color(0.12f, 0.16f, 0.23f, 0.92f), TensorCanvasMesh.Hex("#94a3b8"), Color.white, _badgeStyle);
                }
                return;
            }

            // 1. 地形铭牌（核弹坑 / 城市公园）
            if (field?.terrain != null)
            {
                for (int i = 0; i < field.terrain.features.Count; i++)
                {
                    var f = field.terrain.features[i];
                    if (f.type == "crater")
                    {
                        var p = WorldToGui(f.cx, f.cy);
                        DrawPillBadge(p.x, p.y, "核弹坑(天堑)", new Color(0.12f, 0.12f, 0.12f, 0.80f), TensorCanvasMesh.Hex("#f97316"), TensorCanvasMesh.Hex("#fef08a"), _smallBadgeStyle, 10f, 17f);
                    }
                    else if (f.urbanGreen && f.isPark && camZoom >= 0.13f)
                    {
                        var p = WorldToGui(f.cx, f.cy);
                        DrawPillBadge(p.x, p.y, f.parkLabel, new Color(0.08f, 0.33f, 0.18f, 0.86f), new Color(0.53f, 0.94f, 0.67f, 0.85f), new Color(0.94f, 0.99f, 0.96f), _smallBadgeStyle, 10f, 16f);
                    }
                }
            }

            // 2. 高速 JCT / IC 标注
            if (!sim.isMedieval) DrawHwJctIcLabels(sim.timedInterchanges, sim.timedServiceICs, highwayFocusMode);

            // 3. 副中心 / 一级中心徽章
            for (int i = 0; i < sim.subcenters.Count; i++)
            {
                var sc = sim.subcenters[i];
                var p = WorldToGui(sc.x, sc.y);
                bool isL1 = sc.level == 1;
                DrawPillBadge(p.x, p.y, sc.label,
                    isL1 ? new Color(0.47f, 0.21f, 0.06f, 0.92f) : new Color(0.05f, 0.45f, 0.56f, 0.84f),
                    isL1 ? TensorCanvasMesh.Hex("#fbbf24") : Color.clear,
                    isL1 ? TensorCanvasMesh.Hex("#fef3c7") : TensorCanvasMesh.Hex("#f0f9ff"),
                    isL1 ? _badgeStyle : _smallBadgeStyle, isL1 ? 14f : 10f, isL1 ? 20f : 17f);
            }

            // 4. 城镇锚点徽章
            for (int i = 0; i < field.hubs.Count; i++)
            {
                var hb = field.hubs[i];
                if (string.IsNullOrEmpty(hb.label)) continue;
                var p = WorldToGui(hb.x, hb.y);
                DrawPillBadge(p.x, p.y, hb.label, new Color(0.06f, 0.09f, 0.16f, 0.78f), Color.clear, Color.white, _badgeStyle, 12f, 20f);
            }

            // 5. 灾后重建倒计时铭牌
            if (sim.recon != null)
            {
                for (int i = 0; i < sim.recon.zones.Count; i++)
                {
                    var zn = sim.recon.zones[i];
                    var p = WorldToGui(zn.cx, zn.cy - (zn.type == "nuke" ? zn.craterR + 45f : 0f));
                    string tag = zn.state == "waiting"
                        ? (zn.type == "nuke" ? $"核灾重建倒计时 {zn.cooldownWaves} 波"
                           : (zn.type == "war" ? $"战乱废墟 · 待重建 {zn.cooldownWaves} 波"
                              : $"已拆除 · 待重建 {zn.cooldownWaves} 波"))
                        : "灾后蓝图重建中...";
                    Color bCol = zn.type == "nuke" ? TensorCanvasMesh.Hex("#f97316")
                        : (zn.type == "war" ? TensorCanvasMesh.Hex("#ef4444") : TensorCanvasMesh.Hex("#f59e0b"));
                    DrawPillBadge(p.x, p.y, tag, new Color(0.06f, 0.09f, 0.16f, 0.88f), bCol, TensorCanvasMesh.Hex("#fef3c7"), _smallBadgeStyle, 12f, 18f);
                }
            }

            // 6. 寻路测试起终点标针
            if (pathTest.active)
            {
                if (pathTest.hasStart)
                {
                    var p = WorldToGui(pathTest.start.x, pathTest.start.y);
                    DrawPillBadge(p.x, p.y, "起", TensorCanvasMesh.Hex("#16a34a"), Color.white, Color.white, _badgeStyle, 12f, 24f);
                }
                if (pathTest.hasEnd)
                {
                    var p = WorldToGui(pathTest.end.x, pathTest.end.y);
                    DrawPillBadge(p.x, p.y, "终", TensorCanvasMesh.Hex("#dc2626"), Color.white, Color.white, _badgeStyle, 12f, 24f);
                }
            }

            // 7. 可拖拽张量场源手柄
            if (showHandles)
            {
                for (int i = 0; i < field.basisFields.Count; i++)
                {
                    var bf = field.basisFields[i];
                    var p = WorldToGui(bf.x, bf.y);
                    if (p.x < -30f || p.x > Screen.width + 30f || p.y < -30f || p.y > Screen.height + 30f) continue;
                    bool sel = bf.id == selectedFieldId;
                    float r = sel ? 12f : 9.5f;
                    Rect hr = new Rect(p.x - r, p.y - r, r * 2f, r * 2f);
                    GUI.color = bf.type == "radial" ? TensorCanvasMesh.Hex("#d97706") : TensorCanvasMesh.Hex("#2563eb");
                    GUI.DrawTexture(hr, _whiteTex);
                    GUI.color = sel ? TensorCanvasMesh.Hex("#fde047") : Color.white;
                    float bw = sel ? 2.2f : 1.6f;
                    GUI.DrawTexture(new Rect(hr.x, hr.y, hr.width, bw), _whiteTex);
                    GUI.DrawTexture(new Rect(hr.x, hr.yMax - bw, hr.width, bw), _whiteTex);
                    GUI.DrawTexture(new Rect(hr.x, hr.y, bw, hr.height), _whiteTex);
                    GUI.DrawTexture(new Rect(hr.xMax - bw, hr.y, bw, hr.height), _whiteTex);
                    GUI.color = Color.white;
                    GUI.Label(hr, bf.type == "radial" ? "辐" : "格", _handleStyle);
                }
            }
        }

        void DrawHwJctIcLabels(List<HighwayNetwork.HighwayNode> jcts, List<HighwayNetwork.ServiceIC> ics, bool hwOnly)
        {
            if (hwOnly)
            {
                for (int i = 0; i < ics.Count; i++)
                {
                    var ic = ics[i];
                    var p = WorldToGui(ic.x, ic.y);
                    DrawPillBadge(p.x, p.y - 16f, "上下口 " + ic.id.ToUpperInvariant(),
                        new Color(0.02f, 0.31f, 0.23f, 0.92f), TensorCanvasMesh.Hex("#34d399"), TensorCanvasMesh.Hex("#ecfdf5"), _smallBadgeStyle, 10f, 16f);
                }
            }
            if (hwOnly || camZoom >= 0.085f)
            {
                for (int i = 0; i < jcts.Count; i++)
                {
                    var jct = jcts[i];
                    var p = WorldToGui(jct.x, jct.y);
                    string lbl = jct.jctType == "4way" ? "4向" : (jct.jctType == "3way" ? "3向" : (jct.degree + "向"));
                    _smallBadgeStyle.normal.textColor = Color.white;
                    GUI.Label(new Rect(p.x - 18f, p.y - 9f, 36f, 18f), lbl, _smallBadgeStyle);
                }
            }
        }
    }
}
