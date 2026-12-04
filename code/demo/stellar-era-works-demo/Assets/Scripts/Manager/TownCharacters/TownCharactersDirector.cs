using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Stellar.TownCharacters
{
    /// <summary>
    /// 星纪工厂 · 城镇方块人 demo（Unity 版，与网页 v3.0 同一套美术 / 53 职业 / 三模式）：
    /// 单人预览、53 阵列、城镇千人漫游。全部程序化生成，场景里只需要这一个脚本。
    /// </summary>
    [DisallowMultipleComponent]
    public class TownCharactersDirector : MonoBehaviour
    {
        public static readonly string[] PoseNames = { "待机", "行走", "奔跑", "劳作", "挥手", "欢呼" };

        [Header("相机")]
        public Camera MainCam;
        public float CamYaw = 0.06f;
        public float CamPitch = 1.28f;
        public float CamDist = 4.6f;
        public Vector3 CamTarget = new Vector3(0, 1.0f, 0);

        [Header("状态")]
        public ShowMode Mode = ShowMode.Single;
        public int RoleIndex = 0;
        public int PoseIndex = 0;
        public int CrowdCount = 300;
        public bool Chibi = false;
        public bool CuteFace = false;

        [Header("截图")]
        public bool CaptureMode = false;
        public bool UseCamOverride = false;
        public Vector3 CamOverridePos;
        public Vector3 CamOverrideLook;
        public float CamOverrideFov = 40f;

        [Header("布景")]
        public float PlazaRadius = 25.5f;
        public bool BuildScenery = true;

        public bool AutoRotate = true;
        public float AutoRotateSpeed = 0.55f;

        TownCrowd _crowd = new TownCrowd();
        TownActor _single;
        Material _charMat;
        readonly List<GameObject> _scenery = new List<GameObject>();
        readonly List<GameObject> _props = new List<GameObject>();
        float _fps = 60f;

        public int RoleCount { get { return TownRoleCatalog.Count; } }
        public int TotalTris
        {
            get
            {
                if (Mode == ShowMode.Single) return Mathf.RoundToInt(_crowd.TrisPerPerson);
                return Mathf.RoundToInt(_crowd.TrisPerPerson * Mathf.Max(1, _crowd.Count));
            }
        }
        public int DrawCalls { get; private set; }

        void Awake()
        {
            if (MainCam == null) MainCam = Camera.main;

            _charMat = new Material(Shader.Find("Stellar/BlockVillager")) { enableInstancing = true };
            _crowd.CharMat = _charMat;
            _crowd.TargetCamera = MainCam;

            BuildEnvironment();
            _crowd.BuildAssets(Chibi, CuteFace);
            Rebuild();
        }

        void Update()
        {
            _fps = Mathf.Lerp(_fps, 1f / Mathf.Max(1e-4f, Time.unscaledDeltaTime), 0.1f);
            if (!CaptureMode) HandleInput();
        }

        void LateUpdate()
        {
            ApplyCamera();
            if (Mode == ShowMode.Town) _crowd.Tick(Time.deltaTime, Mode, false);

            if (Mode == ShowMode.Single && _single != null)
            {
                if (AutoRotate) _rotAngle += Time.deltaTime * 0.42f;
                _single.Pose(PoseOf(PoseIndex, Time.time), _rotAngle, 1f, Vector3.zero);
            }
            else if (Mode != ShowMode.Single)
            {
                _crowd.Draw(Mode, PoseIndex);
            }
        }

        /// <summary>手动渲染前补一次实例化绘制（批处理截图时用，否则队列会在上一帧末尾被清掉）。</summary>
        public void ForceDraw()
        {
            if (Mode != ShowMode.Single) _crowd.Draw(Mode, PoseIndex);
            else if (_single != null) _single.Pose(PoseOf(PoseIndex, Time.time), _rotAngle, 1f, Vector3.zero);
        }

        static TownPose PoseOf(int idx, float t)
        {
            switch (idx)
            {
                case 1: return TownPose.Walk(t);
                case 2: return TownPose.Run(t);
                case 3: return TownPose.Work(t);
                case 4: return TownPose.Wave(t);
                case 5: return TownPose.Cheer(t);
                default: return TownPose.Idle(t);
            }
        }

        float _rotAngle;

        void OnGUI()
        {
            if (CaptureMode) return;
            var style = new GUIStyle(GUI.skin.button) { fontSize = 13 };
            var label = new GUIStyle(GUI.skin.label) { fontSize = 13 };

            int dc = Mode == ShowMode.Single ? 6 : 6 * Mathf.Min(RoleCount, Mode == ShowMode.Lineup ? RoleCount : RoleCount) + 1;
            DrawCalls = dc;

            GUI.Box(new Rect(14, 12, 430, 76), GUIContent.none);
            GUI.Label(new Rect(26, 18, 420, 22),
                "星纪工厂 · 城镇方块人 v3.0（Unity）", new GUIStyle(label) { fontSize = 15, fontStyle = FontStyle.Bold });
            GUI.Label(new Rect(26, 42, 420, 20),
                "模式 " + ModeName() + " · 角色 #" + (RoleIndex + 1) + " " + CurrentRoleName() +
                " · 三角面 " + TotalTris.ToString("N0") + " · DC≈" + dc + " · " + _fps.ToString("F0") + " FPS", label);

            float w = 168f;
            if (GUI.Button(new Rect(14, Screen.height - 44, w, 32), "模式：" + ModeName(), style)) CycleMode();
            if (GUI.Button(new Rect(14 + w + 8, Screen.height - 44, w, 32), "角色：" + CurrentRoleName(), style)) NextRole();
            if (GUI.Button(new Rect(14 + (w + 8) * 2, Screen.height - 44, w, 32), "动作：" + PoseNames[PoseIndex], style)) PoseIndex = (PoseIndex + 1) % PoseNames.Length;
            if (GUI.Button(new Rect(14 + (w + 8) * 3, Screen.height - 44, w, 32), "体型：" + (Chibi ? "Q版" : "自然版(MC)"), style)) ToggleBody();
            if (GUI.Button(new Rect(14 + (w + 8) * 4, Screen.height - 44, w, 32), "人数：" + CrowdCountText(), style)) CycleCrowd();
        }

        string CrowdCountText()
        {
            return Mode == ShowMode.Town ? CrowdCount + "人" : (Mode == ShowMode.Lineup ? "53" : "1");
        }

        string ModeName()
        {
            return Mode == ShowMode.Single ? "单人预览" : Mode == ShowMode.Lineup ? "阵列预览" : "城镇自由移动";
        }

        string CurrentRoleName()
        {
            var r = TownRoleCatalog.Get(RoleIndex);
            return r != null ? r.name : "-";
        }

        public void CycleMode()
        {
            SetMode((int)((int)Mode + 1) % 3);
        }

        public void NextRole()
        {
            SetRole((RoleIndex + 1) % RoleCount);
        }

        public void ToggleBody()
        {
            Chibi = !Chibi;
            _crowd.BuildAssets(Chibi, CuteFace);
            Rebuild();
        }

        public void CycleCrowd()
        {
            int[] steps = { 53, 300, 1000, 2500, 5000 };
            int i = System.Array.IndexOf(steps, CrowdCount);
            SetCrowd(steps[(i + 1) % steps.Length]);
        }

        void HandleInput()
        {
            if (Input.GetMouseButton(0))
            {
                CamYaw -= Input.GetAxis("Mouse X") * 4.2f;
                CamPitch = Mathf.Clamp(CamPitch - Input.GetAxis("Mouse Y") * 3.2f, 0.18f, 1.52f);
            }
            if (Input.GetMouseButton(1) || Input.GetMouseButton(2))
            {
                float k = CamDist * 0.0016f;
                CamTarget += new Vector3(-Input.GetAxis("Mouse X") * k, 0, -Input.GetAxis("Mouse Y") * k * 1.4f);
            }
            float scroll = Input.GetAxis("Mouse ScrollWheel");
            if (Mathf.Abs(scroll) > 0.0001f)
                CamDist = Mathf.Clamp(CamDist * Mathf.Exp(-scroll * 1.2f), 1.6f, 90f);
        }

        public void SetMode(int m)
        {
            Mode = (ShowMode)Mathf.Clamp(m, 0, 2);
            Rebuild();
        }

        public void SetRole(int index)
        {
            RoleIndex = Mathf.Clamp(index, 0, RoleCount - 1);
            if (Mode == ShowMode.Single) BuildSingle();
        }

        public void SetPose(int p)
        {
            PoseIndex = Mathf.Clamp(p, 0, PoseNames.Length - 1);
        }

        public void SetCrowd(int n)
        {
            CrowdCount = Mathf.Max(1, n);
            if (Mode == ShowMode.Town) { _crowd.Layout(CrowdCount, Mode, RoleIndex, PlazaRadius); }
        }

        public void SetStyle(bool chibi, bool cuteFace)
        {
            Chibi = chibi;
            CuteFace = cuteFace;
            _crowd.BuildAssets(chibi, cuteFace);
            Rebuild();
        }

        void Rebuild()
        {
            if (_single != null)
            {
                Destroy(_single.Root);
                _single = null;
            }

            if (Mode == ShowMode.Single)
            {
                DestroyCrowdObjects();
                BuildSingle();
                CamTarget = new Vector3(0, 1.0f, 0);
                CamDist = 4.6f;
                CamPitch = 1.28f;
                CamYaw = 0.36f;
            }
            else if (Mode == ShowMode.Lineup)
            {
                DestroyCrowdObjects();
                _crowd.Layout(RoleCount, ShowMode.Lineup, RoleIndex, PlazaRadius);
                CamTarget = new Vector3(0, 0.95f, 0);
                CamDist = 17.5f;
                CamPitch = 1.04f;
                CamYaw = 0.24f;
            }
            else
            {
                DestroyCrowdObjects();
                _crowd.Layout(CrowdCount, ShowMode.Town, RoleIndex, PlazaRadius);
                CamTarget = new Vector3(0, 1.1f, 0);
                CamDist = Mathf.Clamp(26f + Mathf.Sqrt(CrowdCount) * 0.55f, 30f, 82f);
                CamPitch = 0.96f;
                CamYaw = 0.62f;
            }
        }

        void DestroyCrowdObjects()
        {
            // 阵列 / 城镇用实例化绘制，没有常驻 GameObject
        }

        void BuildSingle()
        {
            if (_single != null) { Destroy(_single.Root); _single = null; }
            var role = TownRoleCatalog.Get(RoleIndex);
            if (role == null) return;
            var parts = BlockCharacterBuilder.Build(role, Chibi, CuteFace);
            _single = TownActor.Create(transform, "SingleActor", parts, _charMat, true);
            _single.Pose(TownPose.Idle(Time.time), _rotAngle, 1f, Vector3.zero);
        }

        void ApplyCamera()
        {
            if (MainCam == null) return;

            if (UseCamOverride)
            {
                MainCam.transform.position = CamOverridePos;
                MainCam.transform.rotation = Quaternion.LookRotation((CamOverrideLook - CamOverridePos).normalized, Vector3.up);
                MainCam.fieldOfView = CamOverrideFov;
                return;
            }

            float sp = Mathf.Sin(CamPitch), cp = Mathf.Cos(CamPitch);
            Vector3 offset = new Vector3(Mathf.Sin(CamYaw) * sp, cp, Mathf.Cos(CamYaw) * sp) * CamDist;
            MainCam.transform.position = CamTarget + offset;
            MainCam.transform.rotation = Quaternion.LookRotation((CamTarget - MainCam.transform.position).normalized, Vector3.up);
            MainCam.fieldOfView = 40f;
        }

        /* ------------------------------------------------------------------ 场景 */

        void BuildEnvironment()
        {
            if (!BuildScenery) return;

            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = TownRoleCatalog.Hex("#d6e4dc");
            RenderSettings.fogStartDistance = 66f;
            RenderSettings.fogEndDistance = 300f;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = TownRoleCatalog.Hex("#dff0ff") * 0.84f;
            RenderSettings.ambientEquatorColor = TownRoleCatalog.Hex("#b9c6ad") * 0.78f;
            RenderSettings.ambientGroundColor = TownRoleCatalog.Hex("#63704b") * 0.78f;

            var skyShader = Shader.Find("Stellar/SkyGradient");
            var sky = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            sky.name = "Sky";
            sky.transform.SetParent(transform, false);
            sky.transform.localScale = Vector3.one * 300f;
            Destroy(sky.GetComponent<Collider>());
            var skMr = sky.GetComponent<MeshRenderer>();
            skMr.sharedMaterial = new Material(skyShader) { renderQueue = 1000 };
            skMr.shadowCastingMode = ShadowCastingMode.Off;
            skMr.receiveShadows = false;
            _scenery.Add(sky);

            var sunGo = new GameObject("Sun");
            sunGo.transform.SetParent(transform, false);
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = TownRoleCatalog.Hex("#fff1d6");
            sun.intensity = 1.02f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.72f;
            sun.shadowBias = 0.035f;
            sunGo.transform.rotation = Quaternion.Euler(48f, -128f, 0f);

            var fillGo = new GameObject("Fill");
            fillGo.transform.SetParent(transform, false);
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = TownRoleCatalog.Hex("#bdd6ff");
            fill.intensity = 0.28f;
            fill.shadows = LightShadows.None;
            fillGo.transform.rotation = Quaternion.Euler(-18f, 60f, 0f);

            _scenery.Add(sunGo);
            _scenery.Add(fillGo);

            // 草地
            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.SetParent(transform, false);
            ground.transform.localScale = new Vector3(42f, 1f, 42f);
            Destroy(ground.GetComponent<Collider>());
            var gm = new Material(Shader.Find("Standard"));
            gm.mainTexture = MakeGrassTexture();
            gm.mainTextureScale = new Vector2(90, 90);
            gm.SetFloat("_Glossiness", 0.02f);
            ground.GetComponent<MeshRenderer>().sharedMaterial = gm;
            _scenery.Add(ground);

            // 石板广场
            var plaza = new GameObject("Plaza");
            plaza.transform.SetParent(transform, false);
            var pMf = plaza.AddComponent<MeshFilter>();
            var pMr = plaza.AddComponent<MeshRenderer>();
            pMf.sharedMesh = MakeDisc(PlazaRadius, 96);
            var pm = new Material(Shader.Find("Standard"));
            pm.mainTexture = MakeStoneTexture();
            pm.mainTextureScale = Vector2.one;
            pm.SetFloat("_Glossiness", 0.04f);
            pMr.sharedMaterial = pm;
            pMr.shadowCastingMode = ShadowCastingMode.Off;
            _scenery.Add(plaza);

            // 石缘
            var curb = new GameObject("Curb");
            curb.transform.SetParent(transform, false);
            var cMf = curb.AddComponent<MeshFilter>();
            var cMr = curb.AddComponent<MeshRenderer>();
            cMf.sharedMesh = MakeRing(PlazaRadius, PlazaRadius + 0.34f, 0.14f, 96);
            var cm = new Material(Shader.Find("Standard"));
            cm.color = TownRoleCatalog.Hex("#9d988c");
            cm.SetFloat("_Glossiness", 0.05f);
            cMr.sharedMaterial = cm;
            cMr.shadowCastingMode = ShadowCastingMode.Off;
            _scenery.Add(curb);

            BuildHouses();
            BuildTrees();
            BuildHills();
        }

        void BuildHouses()
        {
            var mb = new BlockMeshBuilder();
            var mats = new List<Matrix4x4>();
            var rnd = new System.Random(778899);
            Color[] wallCols = { TownRoleCatalog.Hex("#bda98a"), TownRoleCatalog.Hex("#b6a181"), TownRoleCatalog.Hex("#c4b092"), TownRoleCatalog.Hex("#b09d80") };
            Color[] roofCols = { TownRoleCatalog.Hex("#8a5b45"), TownRoleCatalog.Hex("#7d4f3c"), TownRoleCatalog.Hex("#94654c") };

            for (int i = 0; i < 9; i++)
            {
                float ang = i / 9f * Mathf.PI * 2f + 0.24f;
                float rad = 31f + (float)rnd.NextDouble() * 5f;
                float hx = Mathf.Cos(ang) * rad, hz = Mathf.Sin(ang) * rad;
                float w = 5f + (float)rnd.NextDouble() * 2.4f;
                float d = 4.2f + (float)rnd.NextDouble() * 1.8f;
                float hh = 3.2f + (float)rnd.NextDouble() * 1.2f;
                float rot = -ang + Mathf.PI * 0.5f;

                Color wallCol = wallCols[i % wallCols.Length];
                PushBox(mb, w, hh, d, new Vector3(hx, hh * 0.5f, hz), rot, wallCol);

                // 双坡屋顶：两块斜坡 + 两端山墙三角，避免"屋顶飘在墙上方"
                float pitch = 0.66f;
                float rise = (d * 0.5f) * Mathf.Tan(pitch);
                float hw = w * 0.5f + 0.45f, hd = d * 0.5f + 0.45f;
                float hwWall = w * 0.5f, hdWall = d * 0.5f;
                Color roof = roofCols[i % roofCols.Length];
                Quaternion q = Quaternion.Euler(0, rot * Mathf.Rad2Deg, 0);
                Vector3 baseC = new Vector3(hx, hh, hz);

                // 前坡 / 后坡
                mb.Quad(baseC + q * new Vector3(-hw, 0, hd), baseC + q * new Vector3(hw, 0, hd),
                        baseC + q * new Vector3(hw, rise, 0), baseC + q * new Vector3(-hw, rise, 0), roof);
                mb.Quad(baseC + q * new Vector3(hw, 0, -hd), baseC + q * new Vector3(-hw, 0, -hd),
                        baseC + q * new Vector3(-hw, rise, 0), baseC + q * new Vector3(hw, rise, 0), roof, 0.92f);

                // 山墙三角（墙色）
                mb.Tri(baseC + q * new Vector3(-hwWall, 0, -hdWall), baseC + q * new Vector3(-hwWall, 0, hdWall),
                       baseC + q * new Vector3(-hwWall, rise, 0), wallCol, 0.97f);
                mb.Tri(baseC + q * new Vector3(hwWall, 0, hdWall), baseC + q * new Vector3(hwWall, 0, -hdWall),
                       baseC + q * new Vector3(hwWall, rise, 0), wallCol, 0.93f);

                // 屋脊压条
                PushBox(mb, w + 1f, 0.18f, 0.42f, new Vector3(hx, hh + rise + 0.06f, hz), rot, roof);
            }

            var go = new GameObject("Houses");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mb.ToMesh("Houses");
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = _charMat;
            _scenery.Add(go);
        }

        void BuildTrees()
        {
            var mb = new BlockMeshBuilder();
            var rnd = new System.Random(12345);
            Color trunk = TownRoleCatalog.Hex("#7a5a3a");
            Color[] leaf = { TownRoleCatalog.Hex("#4f7a37"), TownRoleCatalog.Hex("#5d8a3f"), TownRoleCatalog.Hex("#456b30") };

            for (int i = 0; i < 26; i++)
            {
                float ang = i / 26f * Mathf.PI * 2f + 0.09f;
                float rad = 29f + (float)rnd.NextDouble() * 18f;
                float x = Mathf.Cos(ang) * rad, z = Mathf.Sin(ang) * rad;
                float th = 2.2f + (float)rnd.NextDouble() * 1.2f;
                var c = leaf[i % leaf.Length];
                PushBox(mb, 0.55f, th, 0.55f, new Vector3(x, th * 0.5f, z), 0, trunk);
                PushBox(mb, 2.4f, 1.5f, 2.4f, new Vector3(x, th + 0.55f, z), 0, c);
                PushBox(mb, 1.7f, 1.3f, 1.7f, new Vector3(x, th + 1.7f, z), 0, c, 1.06f);
            }

            var go = new GameObject("Trees");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mb.ToMesh("Trees");
            go.AddComponent<MeshRenderer>().sharedMaterial = _charMat;
            _scenery.Add(go);
        }

        void BuildHills()
        {
            var mb = new BlockMeshBuilder();
            var rnd = new System.Random(5566);
            for (int i = 0; i < 22; i++)
            {
                float ang = i / 22f * Mathf.PI * 2f + 0.13f;
                float rad = 104f + (float)rnd.NextDouble() * 46f;
                float x = Mathf.Cos(ang) * rad, z = Mathf.Sin(ang) * rad;
                float w = 22f + (float)rnd.NextDouble() * 26f;
                float h = 7f + (float)rnd.NextDouble() * 9f;
                PushBox(mb, w, h, w * 0.8f, new Vector3(x, h * 0.5f - 0.4f, z), ang,
                    TownRoleCatalog.Hex(i % 2 == 0 ? "#6f8f52" : "#5f7f47"), 0.98f);
            }
            var go = new GameObject("Hills");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mb.ToMesh("Hills");
            go.AddComponent<MeshRenderer>().sharedMaterial = _charMat;
            _scenery.Add(go);
        }

        static void PushBox(BlockMeshBuilder mb, float w, float h, float d, Vector3 pos, float rotY, Color col, float shade = 1f)
        {
            mb.BoxRot(w, h, d, pos, Quaternion.Euler(0, rotY * Mathf.Rad2Deg, 0), col, shade);
        }

        static void PushRotBox(BlockMeshBuilder mb, float w, float h, float d, Vector3 pos, float rotY, float rotX, Color col)
        {
            mb.BoxRot(w, h, d, pos, Quaternion.Euler(0, rotY * Mathf.Rad2Deg, 0) * Quaternion.Euler(rotX * Mathf.Rad2Deg, 0, 0), col);
        }

        static Mesh MakeDisc(float radius, int segments)
        {
            var verts = new List<Vector3>();
            var uvs = new List<Vector2>();
            var tris = new List<int>();
            verts.Add(Vector3.zero);
            uvs.Add(new Vector2(0.5f, 0.5f));
            for (int i = 0; i <= segments; i++)
            {
                float a = i / (float)segments * Mathf.PI * 2f;
                float x = Mathf.Cos(a) * radius, z = Mathf.Sin(a) * radius;
                verts.Add(new Vector3(x, 0.02f, z));
                uvs.Add(new Vector2(x / 2.4f, z / 2.4f));
            }
            for (int i = 1; i <= segments; i++)
            {
                tris.Add(0); tris.Add(i + 1); tris.Add(i);
            }
            var m = new Mesh { name = "PlazaDisc" };
            m.SetVertices(verts); m.SetUVs(0, uvs); m.SetTriangles(tris, 0);
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        static Mesh MakeRing(float inner, float outer, float height, int segments)
        {
            var verts = new List<Vector3>();
            var tris = new List<int>();
            for (int i = 0; i <= segments; i++)
            {
                float a = i / (float)segments * Mathf.PI * 2f;
                float c = Mathf.Cos(a), s = Mathf.Sin(a);
                verts.Add(new Vector3(c * inner, height, s * inner));
                verts.Add(new Vector3(c * outer, height, s * outer));
            }
            for (int i = 0; i < segments; i++)
            {
                int b = i * 2;
                tris.Add(b); tris.Add(b + 1); tris.Add(b + 3);
                tris.Add(b); tris.Add(b + 3); tris.Add(b + 2);
            }
            var m = new Mesh { name = "CurbRing" };
            m.SetVertices(verts); m.SetTriangles(tris, 0);
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        static Texture2D MakeGrassTexture()
        {
            const int S = 64, cell = 4;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true);
            tex.wrapMode = TextureWrapMode.Repeat;
            tex.filterMode = FilterMode.Point;
            var rnd = new System.Random(20260501);
            Color[] baseCols =
            {
                TownRoleCatalog.Hex("#5d7f3c"), TownRoleCatalog.Hex("#7ba253"), TownRoleCatalog.Hex("#87ab5c"),
                TownRoleCatalog.Hex("#6a8c46"), TownRoleCatalog.Hex("#71964b")
            };
            var px = new Color[S * S];
            for (int y = 0; y < S; y += cell)
            {
                for (int x = 0; x < S; x += cell)
                {
                    double n = rnd.NextDouble();
                    Color c = n < 0.16 ? baseCols[0] : n < 0.30 ? baseCols[1] : n < 0.38 ? baseCols[2] : n < 0.44 ? baseCols[3] : TownRoleCatalog.Hex("#71964b");
                    for (int dy = 0; dy < cell; dy++)
                        for (int dx = 0; dx < cell; dx++)
                            px[(y + dy) * S + (x + dx)] = c;
                }
            }
            tex.SetPixels(px);
            tex.Apply();
            return tex;
        }

        static Texture2D MakeStoneTexture()
        {
            const int S = 64, cell = 8;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true);
            tex.wrapMode = TextureWrapMode.Repeat;
            tex.filterMode = FilterMode.Point;
            var rnd = new System.Random(77112233);
            var px = new Color[S * S];
            for (int y = 0; y < S; y += cell)
            {
                for (int x = 0; x < S; x += cell)
                {
                    float v = (126 + rnd.Next(34)) / 255f;
                    Color c = new Color(v, v - 0.016f, v - 0.055f, 1f);
                    for (int dy = 0; dy < cell; dy++)
                    {
                        for (int dx = 0; dx < cell; dx++)
                        {
                            bool gap = dx == 0 || dy == 0;
                            px[(y + dy) * S + (x + dx)] = gap ? new Color(0.376f, 0.361f, 0.329f) : c;
                        }
                    }
                }
            }
            tex.SetPixels(px);
            tex.Apply();
            return tex;
        }
    }
}
