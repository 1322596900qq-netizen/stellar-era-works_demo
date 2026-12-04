using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Stellar.TownCharacters
{
    public enum ShowMode { Single = 0, Lineup = 1, Town = 2 }

    /// <summary>5 关节姿态（弧度），字段含义与网页 animator.js 一致。</summary>
    public struct TownPose
    {
        public float legL, legR, armL, armR, armZ_L, armZ_R, headX, headY, bob, rootPitch;

        public static TownPose Idle(float t)
        {
            float b = Mathf.Sin(t * 2.4f);
            return new TownPose
            {
                bob = b * 0.015f,
                headY = Mathf.Sin(t * 0.85f) * 0.24f,
                headX = Mathf.Sin(t * 1.2f) * 0.05f,
                armL = Mathf.Sin(t * 2.4f) * 0.05f, armZ_L = -0.06f - b * 0.02f,
                armR = -Mathf.Sin(t * 2.4f) * 0.05f, armZ_R = 0.06f + b * 0.02f
            };
        }

        public static TownPose Walk(float t)
        {
            float w = t * 5.4f, s = Mathf.Sin(w);
            return new TownPose
            {
                bob = Mathf.Abs(s) * 0.045f, rootPitch = 0.03f,
                headY = -s * 0.05f, headX = Mathf.Sin(w * 2f) * 0.04f,
                armL = s * 0.76f, armZ_L = -0.05f,
                armR = -s * 0.76f, armZ_R = 0.05f,
                legL = -s * 0.68f, legR = s * 0.68f
            };
        }

        public static TownPose Run(float t)
        {
            float w = t * 9.2f, s = Mathf.Sin(w);
            return new TownPose
            {
                bob = Mathf.Abs(s) * 0.09f, rootPitch = 0.14f,
                headY = -s * 0.07f, headX = -0.08f,
                armL = s * 1.15f, armZ_L = -0.10f,
                armR = -s * 1.15f, armZ_R = 0.10f,
                legL = -s * 1.02f, legR = s * 1.02f
            };
        }

        public static TownPose Work(float t)
        {
            float st = Mathf.Sin(t * 6.8f);
            return new TownPose
            {
                bob = Mathf.Max(0, st) * 0.025f, rootPitch = 0.08f + Mathf.Max(0, -st) * 0.07f,
                headY = 0.08f, headX = 0.14f,
                armL = -0.45f - st * 0.15f, armZ_L = -0.12f,
                armR = -1.35f + st * 0.95f, armZ_R = 0.08f,
                legL = -0.18f, legR = 0.18f
            };
        }

        public static TownPose Wave(float t)
        {
            float wv = Mathf.Sin(t * 7.5f);
            return new TownPose
            {
                bob = Mathf.Sin(t * 3.2f) * 0.02f,
                headY = -0.08f + Mathf.Sin(t * 2f) * 0.09f, headX = -0.05f,
                armL = 0.08f, armZ_L = -0.08f,
                armR = -2.60f, armZ_R = 0.30f + wv * 0.28f
            };
        }

        public static TownPose Cheer(float t)
        {
            float hop = Mathf.Abs(Mathf.Sin(t * 6f));
            return new TownPose
            {
                bob = hop * 0.16f, rootPitch = -0.03f,
                headX = -0.14f,
                armL = -2.65f + Mathf.Sin(t * 12f) * 0.18f, armZ_L = -0.28f,
                armR = -2.65f - Mathf.Sin(t * 12f) * 0.18f, armZ_R = 0.28f,
                legL = -hop * 0.25f, legR = hop * 0.25f
            };
        }
    }

    /// <summary>单人/陈列用的实体角色（真阴影、可被相机聚焦）。</summary>
    public class TownActor
    {
        public static readonly string[] Keys = { "legL", "legR", "armL", "armR", "torso", "head" };

        public GameObject Root;
        public Transform[] Joints = new Transform[6];
        public Vector3[] Pivots = new Vector3[6];

        public static TownActor Create(Transform parent, string name, List<BlockPartMesh> parts, Material mat, bool castShadow)
        {
            var actor = new TownActor();
            actor.Root = new GameObject(name);
            actor.Root.transform.SetParent(parent, false);

            for (int i = 0; i < Keys.Length; i++)
            {
                var go = new GameObject(Keys[i]);
                go.transform.SetParent(actor.Root.transform, false);
                var mf = go.AddComponent<MeshFilter>();
                var mr = go.AddComponent<MeshRenderer>();
                mf.sharedMesh = null;
                mr.sharedMaterial = mat;
                mr.shadowCastingMode = castShadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
                mr.receiveShadows = true;
                actor.Joints[i] = go.transform;
            }
            actor.Apply(parts);
            return actor;
        }

        public void Apply(List<BlockPartMesh> parts)
        {
            for (int i = 0; i < parts.Count && i < Joints.Length; i++)
            {
                Pivots[i] = parts[i].pivot;
                Joints[i].GetComponent<MeshFilter>().sharedMesh = parts[i].mesh;
                Joints[i].localPosition = parts[i].pivot;
            }
        }

        public void Pose(TownPose p, float yaw, float scale, Vector3 worldPos)
        {
            Root.transform.position = worldPos + Vector3.up * p.bob;
            Root.transform.rotation = Quaternion.Euler(p.rootPitch * Mathf.Rad2Deg, yaw * Mathf.Rad2Deg, 0f);
            Root.transform.localScale = Vector3.one * scale;

            Joints[0].localRotation = Quaternion.Euler(p.legL * Mathf.Rad2Deg, 0, 0);
            Joints[1].localRotation = Quaternion.Euler(p.legR * Mathf.Rad2Deg, 0, 0);
            Joints[2].localRotation = Quaternion.Euler(p.armL * Mathf.Rad2Deg, 0, p.armZ_L * Mathf.Rad2Deg);
            Joints[3].localRotation = Quaternion.Euler(p.armR * Mathf.Rad2Deg, 0, p.armZ_R * Mathf.Rad2Deg);
            Joints[4].localRotation = Quaternion.identity;
            Joints[5].localRotation = Quaternion.Euler(p.headX * Mathf.Rad2Deg, p.headY * Mathf.Rad2Deg, 0);
        }
    }

    /// <summary>阵列 / 城镇人群：每套职业 6 个 Mesh，用 DrawMeshInstanced 批量画。</summary>
    public class TownCrowd
    {
        public static readonly string[] Keys = { "legL", "legR", "armL", "armR", "torso", "head" };

        struct Person
        {
            public int role;
            public Vector3 pos;
            public float yaw;
            public float phase;
            public float speed;
            public float scale;
        }

        public Material CharMat;
        Material _blobMat;
        Mesh _blobMesh;

        readonly List<Person> _people = new List<Person>();
        BlockPartMesh[][] _parts;          // [role][6]
        Matrix4x4[][] _mats;               // [role][6] 每套职业预分配
        int[] _roleCount;

        public int Count { get { return _people.Count; } }
        public float Radius { get; private set; }
        public float TrisPerPerson { get; private set; }

        public int TotalTris
        {
            get
            {
                int sum = 0;
                for (int i = 0; i < _people.Count; i++)
                    sum += Mathf.RoundToInt(TrisPerPerson);
                return sum;
            }
        }

        public void BuildAssets(bool chibi, bool cuteFace)
        {
            var roles = TownRoleCatalog.All;
            _parts = new BlockPartMesh[roles.Count][];
            _mats = new Matrix4x4[roles.Count][];
            _roleCount = new int[roles.Count];

            int tri = 0;
            for (int r = 0; r < roles.Count; r++)
            {
                var list = BlockCharacterBuilder.Build(roles[r], chibi, cuteFace);
                _parts[r] = list.ToArray();
                _mats[r] = new Matrix4x4[6];
                if (r == 0)
                {
                    for (int p = 0; p < list.Count; p++) tri += list[p].mesh.triangles.Length / 3;
                }
            }
            TrisPerPerson = tri;

            if (_blobMesh == null)
            {
                _blobMesh = new Mesh { name = "BlobShadow" };
                _blobMesh.vertices = new[]
                {
                    new Vector3(-0.5f, 0, -0.5f), new Vector3(0.5f, 0, -0.5f),
                    new Vector3(0.5f, 0, 0.5f), new Vector3(-0.5f, 0, 0.5f)
                };
                _blobMesh.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) };
                _blobMesh.triangles = new[] { 0, 2, 1, 0, 3, 2 };
                _blobMesh.RecalculateNormals();
            }
            if (_blobMat == null)
            {
                var sh = Shader.Find("Stellar/BlobShadow");
                if (sh != null) _blobMat = new Material(sh) { enableInstancing = true };
            }
        }

        public List<BlockPartMesh> PartsOf(int roleIndex)
        {
            if (_parts == null || _parts.Length == 0) return null;
            return new List<BlockPartMesh>(_parts[Mathf.Clamp(roleIndex, 0, _parts.Length - 1)]);
        }

        public void Layout(int count, ShowMode mode, int focusRole, float plazaRadius)
        {
            _people.Clear();
            if (count <= 0) count = 1;
            int roleTotal = _parts != null ? _parts.Length : 1;

            if (mode == ShowMode.Lineup)
            {
                int n = Mathf.Min(count, roleTotal);
                int cols = Mathf.CeilToInt(Mathf.Sqrt(n * 1.4f));
                int rows = Mathf.CeilToInt(n / (float)cols);
                for (int k = 0; k < n; k++)
                {
                    int r = Mathf.FloorToInt(k / (float)cols);
                    int c = k % cols;
                    _people.Add(new Person
                    {
                        role = k,
                        pos = new Vector3((c - (cols - 1) * 0.5f) * 1.62f, 0, (r - (rows - 1) * 0.5f) * 1.72f),
                        yaw = 0f,
                        phase = (k * 0.45f) % 6.28f,
                        speed = 1f,
                        scale = 1f
                    });
                }
                Radius = 0;
                return;
            }

            // 城镇漫游：人越多广场越大，最多铺满石板
            Radius = Mathf.Clamp(0.82f * Mathf.Sqrt(count), 6f, plazaRadius * 0.98f);
            var rnd = new System.Random(20261203);
            for (int k = 0; k < count; k++)
            {
                float ang = (float)(rnd.NextDouble() * Mathf.PI * 2);
                float rad = 0.8f + Mathf.Sqrt((float)rnd.NextDouble()) * (Radius - 1.0f);
                _people.Add(new Person
                {
                    role = focusRole >= 0 && count <= 60 ? k % roleTotal : k % roleTotal,
                    pos = new Vector3(Mathf.Cos(ang) * rad, 0, Mathf.Sin(ang) * rad),
                    yaw = (float)(rnd.NextDouble() * Mathf.PI * 2),
                    phase = (float)(rnd.NextDouble() * Mathf.PI * 2),
                    speed = 0.65f + (float)rnd.NextDouble() * 0.75f,
                    scale = 0.94f + (float)rnd.NextDouble() * 0.12f
                });
            }
        }

        public void Tick(float dt, ShowMode mode, bool freeze)
        {
            if (mode != ShowMode.Town || freeze) return;
            for (int i = 0; i < _people.Count; i++)
            {
                var p = _people[i];
                float turn = Mathf.Sin((p.phase + Time.time) * 0.6f) * 0.55f * dt * p.speed;
                p.yaw += turn;

                Vector3 dir = new Vector3(Mathf.Sin(p.yaw), 0, Mathf.Cos(p.yaw));
                p.pos += dir * (p.speed * 0.85f * dt);

                float dist = new Vector2(p.pos.x, p.pos.z).magnitude;
                if (dist > Radius)
                {
                    // 顶到广场边缘就回头
                    Vector3 inward = new Vector3(-p.pos.x, 0, -p.pos.z).normalized;
                    float want = Mathf.Atan2(inward.x, inward.z);
                    p.yaw = Mathf.LerpAngle(p.yaw * Mathf.Rad2Deg, want * Mathf.Rad2Deg, 3f * dt) * Mathf.Deg2Rad;
                    p.pos = new Vector3(p.pos.x, 0, p.pos.z).normalized * Radius;
                    p.pos.y = 0;
                }
                p.phase += dt * p.speed * 1.4f;
                _people[i] = p;
            }
        }

        Matrix4x4[][][] _partBuf;   // [role][part][person] 预分配，避免每帧 GC
        Matrix4x4[] _blobBuf;

        void EnsureBuffers(int count)
        {
            if (_partBuf == null || _partBuf.Length != _parts.Length)
            {
                _partBuf = new Matrix4x4[_parts.Length][][];
                for (int r = 0; r < _parts.Length; r++)
                {
                    _partBuf[r] = new Matrix4x4[6][];
                    for (int p = 0; p < 6; p++) _partBuf[r][p] = new Matrix4x4[count];
                }
            }
            for (int r = 0; r < _parts.Length; r++)
            {
                for (int p = 0; p < 6; p++)
                    if (_partBuf[r][p].Length < count) _partBuf[r][p] = new Matrix4x4[count];
            }
            if (_blobBuf == null || _blobBuf.Length < count) _blobBuf = new Matrix4x4[count];
        }

        public Camera TargetCamera;

        public void Draw(ShowMode mode, int singlePoseIndex)
        {
            if (_parts == null || CharMat == null || _people.Count == 0) return;
            EnsureBuffers(_people.Count);

            float t = Time.time;
            for (int r = 0; r < _roleCount.Length; r++) _roleCount[r] = 0;
            for (int i = 0; i < _people.Count; i++)
            {
                int r = Mathf.Clamp(_people[i].role, 0, _parts.Length - 1);
                _roleCount[r]++;
            }

            int[] cursor = new int[_roleCount.Length];
            for (int i = 0; i < _people.Count; i++)
            {
                var p = _people[i];
                int r = Mathf.Clamp(p.role, 0, _parts.Length - 1);
                int w = cursor[r]++;

                TownPose pose = mode == ShowMode.Town
                    ? TownPose.Walk(t + p.phase)
                    : PoseFor(singlePoseIndex, t + p.phase);

                Matrix4x4 root = Matrix4x4.TRS(p.pos + Vector3.up * pose.bob,
                    Quaternion.Euler(pose.rootPitch * Mathf.Rad2Deg, p.yaw * Mathf.Rad2Deg, 0f),
                    Vector3.one * p.scale);

                for (int pi = 0; pi < 6; pi++)
                {
                    var part = _parts[r][pi];
                    float rx = 0, ry = 0, rz = 0;
                    switch (part.key)
                    {
                        case "legL": rx = pose.legL; break;
                        case "legR": rx = pose.legR; break;
                        case "armL": rx = pose.armL; rz = pose.armZ_L; break;
                        case "armR": rx = pose.armR; rz = pose.armZ_R; break;
                        case "head": rx = pose.headX; ry = pose.headY; break;
                    }
                    _partBuf[r][pi][w] = root * Matrix4x4.TRS(part.pivot,
                        Quaternion.Euler(rx * Mathf.Rad2Deg, ry * Mathf.Rad2Deg, rz * Mathf.Rad2Deg), Vector3.one);
                }

                _blobBuf[i] = Matrix4x4.TRS(new Vector3(p.pos.x, 0.035f, p.pos.z),
                    Quaternion.Euler(0, p.yaw * Mathf.Rad2Deg, 0),
                    new Vector3(p.scale * 1.05f, 1f, p.scale * 1.05f));
            }

            for (int r = 0; r < _parts.Length; r++)
            {
                int n = _roleCount[r];
                if (n == 0) continue;
                for (int pi = 0; pi < 6; pi++)
                    Graphics.DrawMeshInstanced(_parts[r][pi].mesh, 0, CharMat, _partBuf[r][pi], n,
                        null, ShadowCastingMode.Off, true, 0, TargetCamera);
            }

            if (_blobMat != null && _blobMesh != null && mode != ShowMode.Single)
                Graphics.DrawMeshInstanced(_blobMesh, 0, _blobMat, _blobBuf, _people.Count,
                    null, ShadowCastingMode.Off, false, 0, TargetCamera);
        }

        static TownPose PoseFor(int index, float t)
        {
            switch (index)
            {
                case 1: return TownPose.Walk(t);
                case 2: return TownPose.Run(t);
                case 3: return TownPose.Work(t);
                case 4: return TownPose.Wave(t);
                case 5: return TownPose.Cheer(t);
                default: return TownPose.Idle(t);
            }
        }
    }
}
