using System.Collections.Generic;
using C4Blast.Core;
using ExcavationV82.UnityView;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>
    /// C4 demo 的演员与特效：爆破手、挖掘机、重型运输直升机（优先加载 Blender 导出的 FBX，缺失时自动启用同款白橙程序化模型）、
    /// 吊索与 48m³ 吊运料斗、C4 炸药包、透明渐变爆炸与烟尘特效。
    /// </summary>
    public sealed class C4ActorViews : MonoBehaviour
    {
        C4Simulation _sim;

        Transform _bomber;
        VillagerGaitView _bomberGait;
        VehicleView _exc;

        // 直升机视图
        Transform _heliRoot;
        Transform _heliMainRotor;
        Transform _heliTailRotor;
        Transform _heliCable;
        Transform _heliBucket;
        Transform _heliBucketPile;
        MeshRenderer _heliBucketPileRenderer;

        GameObject _c4Prop;
        Transform _c4Led;

        sealed class Explosion
        {
            public GameObject CoreFlash;
            public Material CoreMat;
            public float Age;
            public float Life;
            public bool Soft;
            public readonly List<Transform> Smokes = new List<Transform>();
            public readonly List<Material> SmokeMats = new List<Material>();
            public readonly List<Vector3> SmokeVel = new List<Vector3>();
            public readonly List<Transform> Debris = new List<Transform>();
            public readonly List<Vector3> DebrisVel = new List<Vector3>();
        }

        readonly List<Explosion> _fx = new List<Explosion>();
        Material _debrisRockMat, _debrisSoilMat;
        float _rotorDeg;

        public void Build(C4Simulation sim)
        {
            _sim = sim;
            _debrisRockMat = C4ScaleView.Mat(new Color(0.56f, 0.58f, 0.61f), 0f, 0.12f);
            _debrisSoilMat = C4ScaleView.Mat(new Color(0.54f, 0.40f, 0.25f), 0f, 0.10f);

            BuildBomber();
            BuildExcavator();
            BuildHelicopter();
            BuildC4();
        }

        static Material CreateTransparentMat(Color color, bool additive)
        {
            Shader sh = Shader.Find("Universal Render Pipeline/Unlit");
            if (sh == null) sh = Shader.Find("Sprites/Default");
            if (sh == null) sh = Shader.Find("Standard");
            var m = new Material(sh);
            m.color = color;
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", color);
            if (m.HasProperty("_Surface")) m.SetFloat("_Surface", 1f);
            if (m.HasProperty("_Mode")) m.SetFloat("_Mode", 3f);
            m.SetInt("_SrcBlend", (int)BlendMode.SrcAlpha);
            m.SetInt("_DstBlend", (int)(additive ? BlendMode.One : BlendMode.OneMinusSrcAlpha));
            m.SetInt("_ZWrite", 0);
            m.DisableKeyword("_ALPHATEST_ON");
            m.EnableKeyword("_ALPHABLEND_ON");
            m.DisableKeyword("_ALPHAPREMULTIPLY_ON");
            m.renderQueue = (int)RenderQueue.Transparent;
            return m;
        }

        static void SetMatColor(Material m, Color c)
        {
            if (m == null) return;
            m.color = c;
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
        }

        void BuildBomber()
        {
            var go = VillagerRoster.Spawn(2, transform, Vector3.zero, 0f, out float h, out int tri);
            if (go == null)
            {
                go = new GameObject("BomberFallback");
                var body = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                body.transform.SetParent(go.transform, false);
                body.transform.localPosition = new Vector3(0f, 0.88f, 0f);
                body.transform.localScale = new Vector3(0.45f, 0.88f, 0.45f);
                Object.DestroyImmediate(body.GetComponent<Collider>());
                body.GetComponent<MeshRenderer>().sharedMaterial = C4ScaleView.Mat(new Color(0.85f, 0.55f, 0.18f), 0f, 0.3f);
            }
            _bomber = go.transform;
            _bomberGait = go.GetComponent<VillagerGaitView>();
            if (_bomberGait == null) _bomberGait = go.AddComponent<VillagerGaitView>();
            _bomberGait.Rebind();
        }

        void BuildExcavator()
        {
            _exc = ProceduralMiningVehicles.SpawnFbx(transform, "Excavator_Heavy_LOD0");
            if (_exc == null) _exc = ProceduralMiningVehicles.CreateExcavator(transform);
        }

        void BuildHelicopter()
        {
            var root = new GameObject("HeavyHelicopter");
            root.transform.SetParent(transform, false);
            _heliRoot = root.transform;

            // 优先加载 Blender 脚本导出的 FBX：Assets/Resources/MiningVehicles/Helicopter_Heavy_LOD0.fbx
            var prefab = Resources.Load<GameObject>("MiningVehicles/Helicopter_Heavy_LOD0");
            if (prefab != null)
            {
                var inst = Object.Instantiate(prefab, _heliRoot, false);
                inst.name = "Heli_FBX";
                _heliMainRotor = FindDeep(inst.transform, "MainRotor");
                _heliTailRotor = FindDeep(inst.transform, "TailRotor");
            }
            else
            {
                // 尚未运行 Blender 导出 FBX 时的同款白橙重型运输直升机程序化模型
                BuildProceduralHelicopter(_heliRoot);
            }

            // 机腹吊索
            var cable = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            cable.name = "HeliCable";
            Object.DestroyImmediate(cable.GetComponent<Collider>());
            cable.transform.SetParent(transform, false);
            cable.GetComponent<MeshRenderer>().sharedMaterial = C4ScaleView.Mat(new Color(0.18f, 0.20f, 0.22f), 0.5f, 0.4f);
            cable.SetActive(false);
            _heliCable = cable.transform;

            // 巨卡级 48m³ 吊运料斗
            var bucket = new GameObject("HeliCargoBucket");
            bucket.transform.SetParent(transform, false);
            var steel = C4ScaleView.Mat(new Color(0.28f, 0.32f, 0.36f), 0.3f, 0.5f);
            var orange = C4ScaleView.Mat(new Color(0.95f, 0.44f, 0.14f), 0.1f, 0.4f);
            MakePart(bucket.transform, PrimitiveType.Cube, "Floor", new Vector3(0f, 0f, 0f), new Vector3(3.4f, 0.22f, 3.4f), steel);
            MakePart(bucket.transform, PrimitiveType.Cube, "W1", new Vector3(0f, 0.75f, 1.65f), new Vector3(3.4f, 1.5f, 0.18f), orange);
            MakePart(bucket.transform, PrimitiveType.Cube, "W2", new Vector3(0f, 0.75f, -1.65f), new Vector3(3.4f, 1.5f, 0.18f), orange);
            MakePart(bucket.transform, PrimitiveType.Cube, "W3", new Vector3(1.65f, 0.75f, 0f), new Vector3(0.18f, 1.5f, 3.4f), steel);
            MakePart(bucket.transform, PrimitiveType.Cube, "W4", new Vector3(-1.65f, 0.75f, 0f), new Vector3(0.18f, 1.5f, 3.4f), steel);

            var pile = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            pile.name = "BucketCargo";
            Object.DestroyImmediate(pile.GetComponent<Collider>());
            pile.transform.SetParent(bucket.transform, false);
            pile.transform.localPosition = new Vector3(0f, 0.45f, 0f);
            pile.transform.localScale = new Vector3(2.9f, 0.9f, 2.9f);
            _heliBucketPileRenderer = pile.GetComponent<MeshRenderer>();
            _heliBucketPileRenderer.sharedMaterial = _debrisRockMat;
            _heliBucketPile = pile.transform;
            bucket.SetActive(false);
            _heliBucket = bucket.transform;
        }

        void BuildProceduralHelicopter(Transform parent)
        {
            var white = C4ScaleView.Mat(new Color(0.95f, 0.96f, 0.97f), 0.1f, 0.55f);
            var orange = C4ScaleView.Mat(new Color(0.96f, 0.43f, 0.14f), 0.1f, 0.45f);
            var glass = C4ScaleView.Mat(new Color(0.22f, 0.30f, 0.36f), 0.25f, 0.85f);
            var metal = C4ScaleView.Mat(new Color(0.55f, 0.58f, 0.62f), 0.65f, 0.6f);
            var blade = C4ScaleView.Mat(new Color(0.24f, 0.25f, 0.27f), 0.3f, 0.4f);

            // 主机身 + 流线机头 + 橙色警示条纹
            MakePart(parent, PrimitiveType.Cube, "Fuselage", new Vector3(0f, 1.85f, 0.2f), new Vector3(2.4f, 2.1f, 5.2f), white);
            MakePart(parent, PrimitiveType.Sphere, "Nose", new Vector3(0f, 1.72f, 2.95f), new Vector3(2.3f, 1.9f, 2.8f), white);
            MakePart(parent, PrimitiveType.Sphere, "CockpitGlass", new Vector3(0f, 2.12f, 2.65f), new Vector3(2.15f, 1.35f, 2.6f), glass);
            MakePart(parent, PrimitiveType.Cube, "EngineDeck", new Vector3(0f, 3.10f, -0.35f), new Vector3(1.55f, 0.85f, 3.1f), white);
            MakePart(parent, PrimitiveType.Cube, "StripeL", new Vector3(-1.22f, 1.48f, 0.3f), new Vector3(0.06f, 0.24f, 4.8f), orange);
            MakePart(parent, PrimitiveType.Cube, "StripeR", new Vector3(1.22f, 1.48f, 0.3f), new Vector3(0.06f, 0.24f, 4.8f), orange);

            // 尾梁 + 垂尾 + 水平尾翼
            MakePart(parent, PrimitiveType.Cylinder, "TailBoom", new Vector3(0f, 2.25f, -4.6f), new Vector3(0.75f, 3.2f, 0.75f), white)
                .transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            MakePart(parent, PrimitiveType.Cube, "VertFin", new Vector3(0f, 3.15f, -7.5f), new Vector3(0.20f, 2.4f, 1.35f), white);
            MakePart(parent, PrimitiveType.Cube, "HorizStab", new Vector3(0f, 2.25f, -6.7f), new Vector3(2.6f, 0.14f, 0.85f), orange);

            // 双金属滑撬起落架
            for (int sx = -1; sx <= 1; sx += 2)
            {
                MakePart(parent, PrimitiveType.Cylinder, "Skid" + sx, new Vector3(sx * 1.35f, 0.22f, 0.6f), new Vector3(0.14f, 3.1f, 0.14f), metal)
                    .transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
                MakePart(parent, PrimitiveType.Cylinder, "StrutF" + sx, new Vector3(sx * 1.15f, 0.85f, 1.6f), new Vector3(0.11f, 0.85f, 0.11f), metal)
                    .transform.localRotation = Quaternion.Euler(0f, 0f, sx * -18f);
                MakePart(parent, PrimitiveType.Cylinder, "StrutB" + sx, new Vector3(sx * 1.15f, 0.85f, -0.8f), new Vector3(0.11f, 0.85f, 0.11f), metal)
                    .transform.localRotation = Quaternion.Euler(0f, 0f, sx * -18f);
            }

            // 主旋翼（4叶）
            MakePart(parent, PrimitiveType.Cylinder, "Mast", new Vector3(0f, 3.85f, 0.4f), new Vector3(0.42f, 0.55f, 0.42f), metal);
            var mr = new GameObject("MainRotor").transform;
            mr.SetParent(parent, false);
            mr.localPosition = new Vector3(0f, 4.35f, 0.4f);
            MakePart(mr, PrimitiveType.Sphere, "Hub", Vector3.zero, Vector3.one * 0.62f, metal);
            for (int b = 0; b < 4; b++)
            {
                var piv = new GameObject("Blade_" + b).transform;
                piv.SetParent(mr, false);
                piv.localRotation = Quaternion.Euler(0f, b * 90f, 0f);
                MakePart(piv, PrimitiveType.Cube, "Body", new Vector3(0f, 0f, 3.2f), new Vector3(0.32f, 0.06f, 6.0f), blade);
                MakePart(piv, PrimitiveType.Cube, "Tip", new Vector3(0f, 0f, 6.35f), new Vector3(0.32f, 0.06f, 0.45f), orange);
            }
            _heliMainRotor = mr;

            // 尾桨（4叶）
            var tr = new GameObject("TailRotor").transform;
            tr.SetParent(parent, false);
            tr.localPosition = new Vector3(-0.28f, 3.35f, -7.75f);
            for (int b = 0; b < 4; b++)
            {
                var piv = new GameObject("TBlade_" + b).transform;
                piv.SetParent(tr, false);
                piv.localRotation = Quaternion.Euler(b * 90f, 0f, 0f);
                MakePart(piv, PrimitiveType.Cube, "TB", new Vector3(0f, 0.65f, 0f), new Vector3(0.05f, 1.25f, 0.16f), blade);
            }
            _heliTailRotor = tr;
        }

        static GameObject MakePart(Transform parent, PrimitiveType type, string name, Vector3 pos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = name;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        static Transform FindDeep(Transform root, string name)
        {
            if (root.name == name) return root;
            for (int i = 0; i < root.childCount; i++)
            {
                var f = FindDeep(root.GetChild(i), name);
                if (f != null) return f;
            }
            return null;
        }

        void BuildC4()
        {
            _c4Prop = new GameObject("C4Charge");
            _c4Prop.transform.SetParent(transform, false);
            var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
            body.name = "ChargeBody";
            body.transform.SetParent(_c4Prop.transform, false);
            body.transform.localScale = new Vector3(0.5f, 0.22f, 0.34f);
            Object.DestroyImmediate(body.GetComponent<Collider>());
            body.GetComponent<MeshRenderer>().sharedMaterial = C4ScaleView.Mat(new Color(0.32f, 0.30f, 0.22f), 0f, 0.25f);

            var led = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            led.name = "ChargeLed";
            led.transform.SetParent(_c4Prop.transform, false);
            led.transform.localPosition = new Vector3(0.18f, 0.16f, 0f);
            led.transform.localScale = Vector3.one * 0.16f;
            Object.DestroyImmediate(led.GetComponent<Collider>());
            var ledMat = C4ScaleView.Mat(new Color(1f, 0.18f, 0.12f), 0f, 0.6f);
            ledMat.EnableKeyword("_EMISSION");
            ledMat.SetColor("_EmissionColor", new Color(1f, 0.12f, 0.06f) * 3f);
            led.GetComponent<MeshRenderer>().sharedMaterial = ledMat;
            _c4Led = led.transform;
            _c4Prop.SetActive(false);
        }

        public void Sync(float dt)
        {
            if (_bomber != null)
            {
                _bomber.position = _sim.BomberPos;
                _bomber.rotation = Quaternion.Euler(0f, _sim.BomberYaw * Mathf.Rad2Deg, 0f);
            }

            if (_exc != null)
            {
                if (_sim.Exc == ExcState.Airlifted)
                {
                    _exc.Root.position = _sim.ExcPos;
                    _exc.Root.rotation = Quaternion.Euler(0f, _sim.ExcYaw * Mathf.Rad2Deg, 0f);
                }
                else
                {
                    ProceduralMiningVehicles.PlaceOnGround(_exc, _sim.ExcPos, _sim.ExcYaw,
                        (x, z) => _sim.Terrain.SampleDriveHeight(x, z));
                }
                bool digging = _sim.Exc == ExcState.Digging || _sim.Exc == ExcState.PitDigging;
                float boom = digging ? -0.55f : -0.35f;
                float stick = digging ? -0.85f : -0.55f;
                float bucket = _sim.Exc == ExcState.Dumping ? -1.15f : (digging ? -0.65f : -0.35f);
                ProceduralMiningVehicles.ApplyExcavatorJoints(_exc, _sim.TurretYaw, boom, stick, bucket, _sim.BucketFill01, 0f);
            }

            SyncHelicopter(dt);

            if (_c4Prop != null)
            {
                bool show = _sim.C4Armed;
                if (_c4Prop.activeSelf != show) _c4Prop.SetActive(show);
                if (show)
                {
                    _c4Prop.transform.position = _sim.C4Pos + Vector3.up * 0.14f;
                    float blink = 0.5f + 0.5f * Mathf.Sin(Time.time * (8f + 22f * _sim.Countdown01));
                    _c4Led.localScale = Vector3.one * (0.10f + 0.12f * blink);
                }
            }

            SyncExplosions(dt);
        }

        void SyncHelicopter(float dt)
        {
            if (_heliRoot == null) return;
            _heliRoot.position = _sim.HeliPos;
            _heliRoot.rotation = Quaternion.Euler(_sim.HeliPitch * Mathf.Rad2Deg, _sim.HeliYaw * Mathf.Rad2Deg, 0f);

            float spinSpeed = _sim.Heli == HeliState.Idle ? 180f : 1150f;
            _rotorDeg = (_rotorDeg + spinSpeed * dt) % 360f;
            if (_heliMainRotor != null) _heliMainRotor.localRotation = Quaternion.Euler(0f, _rotorDeg, 0f);
            if (_heliTailRotor != null) _heliTailRotor.localRotation = Quaternion.Euler(_rotorDeg * 1.6f, 0f, 0f);

            bool showBucket = _sim.HeliHasCargoBucket;
            bool carryExc = _sim.HeliCarryingExc;
            if (_heliBucket != null)
            {
                _heliBucket.gameObject.SetActive(showBucket);
                if (showBucket)
                {
                    _heliBucket.position = _sim.HeliBucketPos;
                    _heliBucket.rotation = Quaternion.Euler(0f, _sim.HeliYaw * Mathf.Rad2Deg, 0f);
                    if (_heliBucketPile != null)
                    {
                        float f = _sim.HeliCargoFill01;
                        _heliBucketPile.gameObject.SetActive(f > 0.02f);
                        _heliBucketPile.localScale = new Vector3(2.9f, Mathf.Lerp(0.15f, 1.35f, f), 2.9f);
                        if (_heliBucketPileRenderer != null)
                            _heliBucketPileRenderer.sharedMaterial = C4Config.IsRockScene(_sim.Scene) ? _debrisRockMat : _debrisSoilMat;
                    }
                }
            }

            if (_heliCable != null)
            {
                bool showCable = showBucket || carryExc;
                _heliCable.gameObject.SetActive(showCable);
                if (showCable)
                {
                    Vector3 top = _sim.HeliPos + Vector3.up * 0.6f;
                    Vector3 bot = carryExc ? (_sim.ExcPos + Vector3.up * 2.2f) : (_sim.HeliBucketPos + Vector3.up * 1.2f);
                    Vector3 mid = (top + bot) * 0.5f;
                    float len = Mathf.Max(0.2f, Vector3.Distance(top, bot));
                    _heliCable.position = mid;
                    _heliCable.localScale = new Vector3(0.09f, len * 0.5f, 0.09f);
                    _heliCable.up = (top - bot).normalized;
                }
            }
        }

        void SyncExplosions(float dt)
        {
            while (_sim.Fx.Count > 0)
            {
                var e = _sim.Fx[0];
                _sim.Fx.RemoveAt(0);
                SpawnExplosion(e);
            }

            float fxScale = Mathf.Clamp(Mathf.Sqrt(Mathf.Max(1f, _sim.Speed)), 1f, 3.2f);
            float fxDt = dt * fxScale;

            for (int i = _fx.Count - 1; i >= 0; i--)
            {
                var x = _fx[i];
                x.Age += fxDt;
                float p = Mathf.Clamp01(x.Age / x.Life);

                if (x.CoreFlash != null)
                {
                    float fp = Mathf.Clamp01(p / 0.45f);
                    if (fp >= 1f) x.CoreFlash.SetActive(false);
                    else
                    {
                        float s = Mathf.Lerp(0.8f, x.Soft ? 3.8f : 3.2f, Mathf.Sqrt(fp));
                        x.CoreFlash.transform.localScale = Vector3.one * s;
                        var c = Color.Lerp(new Color(1f, 0.82f, 0.35f, 0.85f), new Color(0.95f, 0.32f, 0.08f, 0f), fp);
                        SetMatColor(x.CoreMat, c);
                    }
                }

                for (int k = 0; k < x.Smokes.Count; k++)
                {
                    var st = x.Smokes[k];
                    if (st == null) continue;
                    st.position += x.SmokeVel[k] * fxDt;
                    x.SmokeVel[k] *= Mathf.Max(0f, 1f - 2.2f * fxDt);
                    float s = Mathf.Lerp(1.0f, x.Soft ? 4.2f : 3.4f, p);
                    st.localScale = Vector3.one * s;
                    float a = Mathf.Sin(p * Mathf.PI) * 0.42f * (1f - p * 0.5f);
                    Color baseCol = x.Soft ? new Color(0.68f, 0.56f, 0.40f, a) : new Color(0.52f, 0.54f, 0.58f, a);
                    SetMatColor(x.SmokeMats[k], baseCol);
                }

                for (int d = 0; d < x.Debris.Count; d++)
                {
                    var t = x.Debris[d];
                    if (t == null) continue;
                    var v = x.DebrisVel[d];
                    v.y -= 14.0f * fxDt;
                    x.DebrisVel[d] = v;
                    t.position += v * fxDt;
                    t.Rotate(240f * fxDt, 140f * fxDt, 0f);
                    if (p > 0.7f) t.localScale *= Mathf.Max(0f, 1f - 4f * fxDt);
                }

                if (x.Age >= x.Life)
                {
                    Kill(x.CoreFlash);
                    KillObj(x.CoreMat);
                    for (int k = 0; k < x.Smokes.Count; k++)
                    {
                        Kill(x.Smokes[k] != null ? x.Smokes[k].gameObject : null);
                        KillObj(x.SmokeMats[k]);
                    }
                    for (int d = 0; d < x.Debris.Count; d++)
                        Kill(x.Debris[d] != null ? x.Debris[d].gameObject : null);
                    _fx.RemoveAt(i);
                }
            }
        }

        void SpawnExplosion(C4BlastFx e)
        {
            bool isRock = C4Config.IsRockScene(_sim.Scene);
            var root = new Explosion { Age = 0f, Life = 0.65f, Soft = e.Soft };

            var flash = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            flash.name = "BlastFlash";
            Object.DestroyImmediate(flash.GetComponent<Collider>());
            flash.transform.position = e.Pos + Vector3.up * 0.9f;
            flash.transform.localScale = Vector3.one * 0.8f;
            var coreMat = CreateTransparentMat(new Color(1f, 0.82f, 0.35f, 0.85f), true);
            flash.GetComponent<MeshRenderer>().sharedMaterial = coreMat;
            root.CoreFlash = flash;
            root.CoreMat = coreMat;

            for (int k = 0; k < 6; k++)
            {
                var sm = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                sm.name = "BlastSmoke" + k;
                Object.DestroyImmediate(sm.GetComponent<Collider>());
                float ang = (k / 6f) * Mathf.PI * 2f + Random.Range(-0.3f, 0.3f);
                sm.transform.position = e.Pos + new Vector3(Mathf.Cos(ang) * 0.9f, 0.8f + Random.Range(0f, 0.8f), Mathf.Sin(ang) * 0.9f);
                var smMat = CreateTransparentMat(new Color(0.55f, 0.55f, 0.58f, 0f), false);
                sm.GetComponent<MeshRenderer>().sharedMaterial = smMat;
                root.Smokes.Add(sm.transform);
                root.SmokeMats.Add(smMat);
                root.SmokeVel.Add(new Vector3(Mathf.Cos(ang) * Random.Range(2.5f, 5f), Random.Range(3.2f, 6.2f), Mathf.Sin(ang) * Random.Range(2.5f, 5f)));
            }

            var dMat = isRock ? _debrisRockMat : _debrisSoilMat;
            int n = e.Soft ? 14 : 10;
            for (int i = 0; i < n; i++)
            {
                var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
                cube.name = "Debris" + i;
                Object.DestroyImmediate(cube.GetComponent<Collider>());
                float ang = i * Mathf.PI * 2f / n + Random.Range(-0.2f, 0.2f);
                cube.transform.position = e.Pos + new Vector3(Mathf.Cos(ang) * 1.0f, 0.8f, Mathf.Sin(ang) * 1.0f);
                float s = Random.Range(0.28f, 0.65f);
                cube.transform.localScale = new Vector3(s, s * 0.75f, s);
                cube.transform.rotation = Random.rotation;
                cube.GetComponent<MeshRenderer>().sharedMaterial = dMat;
                root.Debris.Add(cube.transform);
                float spd = e.Soft ? Random.Range(4f, 8f) : Random.Range(6f, 12f);
                root.DebrisVel.Add(new Vector3(Mathf.Cos(ang) * spd, Random.Range(6f, 12f), Mathf.Sin(ang) * spd));
            }
            _fx.Add(root);
        }

        static void Kill(GameObject go)
        {
            if (go == null) return;
            if (Application.isPlaying) Object.Destroy(go);
            else Object.DestroyImmediate(go);
        }

        static void KillObj(Object obj)
        {
            if (obj == null) return;
            if (Application.isPlaying) Object.Destroy(obj);
            else Object.DestroyImmediate(obj);
        }
    }
}
