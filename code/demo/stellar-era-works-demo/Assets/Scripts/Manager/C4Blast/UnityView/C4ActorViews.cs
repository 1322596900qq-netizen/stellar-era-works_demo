using System.Collections.Generic;
using C4Blast.Core;
using ExcavationV82.UnityView;
using UnityEngine;
using UnityEngine.Rendering;

namespace C4Blast.UnityView
{
    /// <summary>
    /// C4 demo 的演员与特效：爆破手（复用 Villager 已审核人物 + 程序化步态）、
    /// 挖掘机（复用 v8.2 ProceduralMiningVehicles 的 FBX 与关节）、C4 炸药包、爆炸特效。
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
            public GameObject Flash;
            public GameObject Ring;
            public float Age;
            public float Life;
            public bool Soft;
            public readonly List<Transform> Debris = new List<Transform>();
            public readonly List<Vector3> DebrisVel = new List<Vector3>();
        }

        readonly List<Explosion> _fx = new List<Explosion>();
        Material _flashMat, _ringMat, _debrisMat;

        public void Build(C4Simulation sim)
        {
            _sim = sim;
            _flashMat = C4ScaleView.Mat(new Color(1f, 0.62f, 0.18f), 0f, 0.15f);
            _flashMat.EnableKeyword("_EMISSION");
            _flashMat.SetColor("_EmissionColor", new Color(1f, 0.55f, 0.12f) * 2.2f);
            _ringMat = C4ScaleView.Mat(new Color(0.72f, 0.60f, 0.42f), 0f, 0.1f);
            _debrisMat = C4ScaleView.Mat(new Color(0.48f, 0.38f, 0.26f), 0f, 0.1f);

            BuildBomber();
            BuildExcavator();
            BuildC4();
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

            for (int i = _fx.Count - 1; i >= 0; i--)
            {
                var x = _fx[i];
                x.Age += dt;
                float p = Mathf.Clamp01(x.Age / x.Life);
                if (x.Flash != null)
                {
                    float s = Mathf.Lerp(1.5f, 9f, Mathf.Sqrt(p));
                    x.Flash.transform.localScale = Vector3.one * s;
                    float alpha = 1f - p;
                    var r = x.Flash.GetComponent<MeshRenderer>();
                    if (r != null)
                    {
                        var c = Color.Lerp(new Color(1f, 0.75f, 0.25f), new Color(0.35f, 0.18f, 0.08f), p);
                        r.sharedMaterial.color = new Color(c.r, c.g, c.b, alpha);
                    }
                }
                if (x.Ring != null)
                {
                    float s = Mathf.Lerp(3f, 22f, p);
                    x.Ring.transform.localScale = new Vector3(s, 0.08f, s);
                }
                for (int d = 0; d < x.Debris.Count; d++)
                {
                    var t = x.Debris[d];
                    if (t == null) continue;
                    var v = x.DebrisVel[d];
                    v.y -= 9.8f * dt;
                    t.position += v * dt;
                    t.Rotate(180f * dt, 90f * dt, 0f);
                }
                if (x.Age >= x.Life + 0.6f)
                {
                    Kill(x.Flash);
                    Kill(x.Ring);
                    for (int d = 0; d < x.Debris.Count; d++) Kill(x.Debris[d] != null ? x.Debris[d].gameObject : null);
                    _fx.RemoveAt(i);
                }
            }
        }

        void SpawnExplosion(C4BlastFx e)
        {
            var root = new Explosion { Age = 0f, Life = 0.55f, Soft = e.Soft };

            var flash = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            flash.name = "BlastFlash";
            Object.DestroyImmediate(flash.GetComponent<Collider>());
            flash.transform.position = e.Pos + Vector3.up * 1.2f;
            flash.transform.localScale = Vector3.one * (e.Soft ? 6f : 4f);
            flash.GetComponent<MeshRenderer>().sharedMaterial = new Material(_flashMat);
            root.Flash = flash;

            var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            ring.name = "BlastRing";
            Object.DestroyImmediate(ring.GetComponent<Collider>());
            ring.transform.position = e.Pos + Vector3.up * 0.25f;
            ring.transform.localScale = new Vector3(4f, 0.06f, 4f);
            ring.GetComponent<MeshRenderer>().sharedMaterial = _ringMat;
            root.Ring = ring;

            int n = e.Soft ? 16 : 10;
            for (int i = 0; i < n; i++)
            {
                var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
                cube.name = "Debris" + i;
                Object.DestroyImmediate(cube.GetComponent<Collider>());
                float ang = i * Mathf.PI * 2f / n;
                cube.transform.position = e.Pos + new Vector3(Mathf.Cos(ang) * 1.5f, 0.8f, Mathf.Sin(ang) * 1.5f);
                float s = Random.Range(0.35f, 0.85f);
                cube.transform.localScale = new Vector3(s, s * 0.8f, s);
                cube.transform.rotation = Random.rotation;
                cube.GetComponent<MeshRenderer>().sharedMaterial = _debrisMat;
                root.Debris.Add(cube.transform);
                float spd = e.Soft ? Random.Range(4f, 9f) : Random.Range(7f, 15f);
                root.DebrisVel.Add(new Vector3(Mathf.Cos(ang) * spd, Random.Range(6f, 13f), Mathf.Sin(ang) * spd));
            }
            _fx.Add(root);
        }

        static void Kill(GameObject go)
        {
            if (go == null) return;
            if (Application.isPlaying) Object.Destroy(go);
            else Object.DestroyImmediate(go);
        }
    }
}
