using System.Collections.Generic;
using C4Blast.Core;
using ExcavationV82.UnityView;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>
    /// C4 demo 的演员与特效：爆破手（复用 Villager 已审核人物 + 程序化步态）、
    /// 挖掘机（复用 v8.2 ProceduralMiningVehicles 的 FBX 与关节）、C4 炸药包、透明渐变爆炸与烟尘特效。
    /// </summary>
    public sealed class C4ActorViews : MonoBehaviour
    {
        C4Simulation _sim;

        Transform _bomber;
        VillagerGaitView _bomberGait;
        VehicleView _exc;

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
        Material _debrisMat;

        public void Build(C4Simulation sim)
        {
            _sim = sim;
            _debrisMat = C4ScaleView.Mat(new Color(0.46f, 0.37f, 0.27f), 0f, 0.1f);

            BuildBomber();
            BuildExcavator();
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
            if (m.HasProperty("_Surface")) m.SetFloat("_Surface", 1f); // Transparent in URP
            if (m.HasProperty("_Mode")) m.SetFloat("_Mode", 3f);       // Transparent in Built-in Standard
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
                ProceduralMiningVehicles.PlaceOnGround(_exc, _sim.ExcPos, _sim.ExcYaw,
                    (x, z) => _sim.Terrain.SampleDriveHeight(x, z));
                float boom = _sim.Exc == ExcState.Digging ? -0.55f : -0.35f;
                float stick = _sim.Exc == ExcState.Digging ? -0.85f : -0.55f;
                float bucket = _sim.Exc == ExcState.Dumping ? -1.15f : (_sim.Exc == ExcState.Digging ? -0.65f : -0.35f);
                ProceduralMiningVehicles.ApplyExcavatorJoints(_exc, _sim.TurretYaw, boom, stick, bucket, _sim.BucketFill01, 0f);
            }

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

        void SyncExplosions(float dt)
        {
            while (_sim.Fx.Count > 0)
            {
                var e = _sim.Fx[0];
                _sim.Fx.RemoveAt(0);
                SpawnExplosion(e);
            }

            // 20x 倍速下同步加快特效推进，防止多个爆炸球重叠滞留画面
            float fxScale = Mathf.Clamp(Mathf.Sqrt(Mathf.Max(1f, _sim.Speed)), 1f, 3.2f);
            float fxDt = dt * fxScale;

            for (int i = _fx.Count - 1; i >= 0; i--)
            {
                var x = _fx[i];
                x.Age += fxDt;
                float p = Mathf.Clamp01(x.Age / x.Life);

                // 1. 短促火球核心（前 45% 快速膨胀并淡出，不再长期挂着大黄球）
                if (x.CoreFlash != null)
                {
                    float fp = Mathf.Clamp01(p / 0.45f);
                    if (fp >= 1f)
                    {
                        x.CoreFlash.SetActive(false);
                    }
                    else
                    {
                        float s = Mathf.Lerp(0.8f, x.Soft ? 3.8f : 3.2f, Mathf.Sqrt(fp));
                        x.CoreFlash.transform.localScale = Vector3.one * s;
                        var c = Color.Lerp(new Color(1f, 0.82f, 0.35f, 0.85f), new Color(0.95f, 0.32f, 0.08f, 0f), fp);
                        SetMatColor(x.CoreMat, c);
                    }
                }

                // 2. 半透明烟尘团（自然上升扩散并淡出）
                for (int k = 0; k < x.Smokes.Count; k++)
                {
                    var st = x.Smokes[k];
                    if (st == null) continue;
                    st.position += x.SmokeVel[k] * fxDt;
                    x.SmokeVel[k] *= Mathf.Max(0f, 1f - 2.2f * fxDt);
                    float s = Mathf.Lerp(1.0f, x.Soft ? 4.2f : 3.4f, p);
                    st.localScale = Vector3.one * s;
                    float a = Mathf.Sin(p * Mathf.PI) * 0.42f * (1f - p * 0.5f);
                    Color baseCol = x.Soft ? new Color(0.68f, 0.56f, 0.40f, a) : new Color(0.45f, 0.45f, 0.47f, a);
                    SetMatColor(x.SmokeMats[k], baseCol);
                }

                // 3. 飞溅碎块（抛物线落地并随尾声缩小消失）
                for (int d = 0; d < x.Debris.Count; d++)
                {
                    var t = x.Debris[d];
                    if (t == null) continue;
                    var v = x.DebrisVel[d];
                    v.y -= 14.0f * fxDt;
                    x.DebrisVel[d] = v;
                    t.position += v * fxDt;
                    t.Rotate(240f * fxDt, 140f * fxDt, 0f);
                    if (p > 0.7f)
                        t.localScale *= Mathf.Max(0f, 1f - 4f * fxDt);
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
            var root = new Explosion { Age = 0f, Life = 0.65f, Soft = e.Soft };

            // 短促透明火球核心
            var flash = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            flash.name = "BlastFlash";
            Object.DestroyImmediate(flash.GetComponent<Collider>());
            flash.transform.position = e.Pos + Vector3.up * 0.9f;
            flash.transform.localScale = Vector3.one * 0.8f;
            var coreMat = CreateTransparentMat(new Color(1f, 0.82f, 0.35f, 0.85f), true);
            flash.GetComponent<MeshRenderer>().sharedMaterial = coreMat;
            root.CoreFlash = flash;
            root.CoreMat = coreMat;

            // 6 团半透明烟尘（替代原先 22 米实心土黄色大圆盘）
            int smokeCount = 6;
            for (int k = 0; k < smokeCount; k++)
            {
                var sm = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                sm.name = "BlastSmoke" + k;
                Object.DestroyImmediate(sm.GetComponent<Collider>());
                float ang = (k / (float)smokeCount) * Mathf.PI * 2f + Random.Range(-0.3f, 0.3f);
                sm.transform.position = e.Pos + new Vector3(Mathf.Cos(ang) * 0.9f, 0.8f + Random.Range(0f, 0.8f), Mathf.Sin(ang) * 0.9f);
                sm.transform.localScale = Vector3.one * 1.0f;
                var smMat = CreateTransparentMat(new Color(0.55f, 0.50f, 0.44f, 0.0f), false);
                sm.GetComponent<MeshRenderer>().sharedMaterial = smMat;
                root.Smokes.Add(sm.transform);
                root.SmokeMats.Add(smMat);
                root.SmokeVel.Add(new Vector3(Mathf.Cos(ang) * Random.Range(2.5f, 5.0f), Random.Range(3.2f, 6.2f), Mathf.Sin(ang) * Random.Range(2.5f, 5.0f)));
            }

            // 飞溅碎块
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
                cube.GetComponent<MeshRenderer>().sharedMaterial = _debrisMat;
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
