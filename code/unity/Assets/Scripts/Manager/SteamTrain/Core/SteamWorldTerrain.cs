using System.Collections.Generic;
using UnityEngine;

namespace SteamTrain.Core
{
    /// <summary>
    /// 程序化世界地形（1:1 复现 js/terrain.js 的山脉、平原、镜湖/新月湖、4座车站平地及低多边形树石）。
    /// 使用 256×256 sRGB 烘焙贴图 + Unity Standard 哑光材质，确保 Built-in 管线下 100% 颜色真值与实时阴影。
    /// </summary>
    public sealed class SteamWorldTerrain : MonoBehaviour
    {
        struct LakeDef { public float X, Z, Rx, Rz, Depth; }
        struct MountainDef { public float X, Z, R, H; }

        static readonly LakeDef[] Lakes =
        {
            new LakeDef { X = -64f, Z = -22f, Rx = 32f, Rz = 26f, Depth = 4.2f }, // 镜湖
            new LakeDef { X =  66f, Z =  42f, Rx = 28f, Rz = 24f, Depth = 3.9f }  // 新月湖
        };

        static readonly MountainDef[] Mountains =
        {
            new MountainDef { X = -72f,  Z = -188f, R = 72f, H = 36f },
            new MountainDef { X =  18f,  Z = -198f, R = 76f, H = 42f },
            new MountainDef { X = 108f,  Z = -182f, R = 70f, H = 35f },
            new MountainDef { X = -186f, Z = -120f, R = 68f, H = 30f },
            new MountainDef { X =  190f, Z = -102f, R = 66f, H = 32f },
            new MountainDef { X = -188f, Z =  136f, R = 64f, H = 25f },
            new MountainDef { X =  188f, Z =  132f, R = 66f, H = 28f },
            new MountainDef { X =   58f, Z =  -54f, R = 26f, H = 11.5f }
        };

        public MeshCollider TerrainCollider { get; private set; }
        Transform _waterTr;

        public static SteamWorldTerrain Create(Transform parent)
        {
            var go = new GameObject("SteamWorldTerrain");
            go.transform.SetParent(parent, false);
            var t = go.AddComponent<SteamWorldTerrain>();
            t.Build();
            return t;
        }

        static float Hash2(float ix, float iz)
        {
            float n = Mathf.Sin(ix * 127.1f + iz * 311.7f) * 43758.5453123f;
            return n - Mathf.Floor(n);
        }

        static float SmoothNoise(float x, float z)
        {
            float ix = Mathf.Floor(x);
            float iz = Mathf.Floor(z);
            float fx = x - ix;
            float fz = z - iz;
            float ux = fx * fx * (3f - 2f * fx);
            float uz = fz * fz * (3f - 2f * fz);
            float a = Hash2(ix, iz);
            float b = Hash2(ix + 1f, iz);
            float c = Hash2(ix, iz + 1f);
            float d = Hash2(ix + 1f, iz + 1f);
            return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
        }

        static float Fbm(float x, float z, int octaves)
        {
            float val = 0f, amp = 0.5f, freq = 1f;
            for (int i = 0; i < octaves; i++)
            {
                val += amp * SmoothNoise(x * freq, z * freq);
                freq *= 2.04f;
                amp *= 0.5f;
            }
            return val;
        }

        static float Smoothstep(float e0, float e1, float x)
        {
            float t = Mathf.Clamp01((x - e0) / (e1 - e0));
            return t * t * (3f - 2f * t);
        }

        public float GetHeight(float x, float z)
        {
            float n1 = Fbm((x + 300f) * 0.012f, (z + 300f) * 0.012f, 3);
            float h = 1.85f + n1 * 1.55f;

            for (int i = 0; i < Mountains.Length; i++)
            {
                var m = Mountains[i];
                float dist = Mathf.Sqrt((x - m.X) * (x - m.X) + (z - m.Z) * (z - m.Z));
                if (dist < m.R)
                {
                    float t = 1f - dist / m.R;
                    float ridge = 0.72f + 0.45f * Fbm((x + 100f) * 0.035f, (z + 100f) * 0.035f, 3);
                    h += Mathf.Pow(t, 1.85f) * m.H * ridge;
                }
            }

            for (int i = 0; i < Lakes.Length; i++)
            {
                var lk = Lakes[i];
                float nx = (x - lk.X) / lk.Rx;
                float nz = (z - lk.Z) / lk.Rz;
                float warp = (Fbm(x * 0.04f, z * 0.04f, 2) - 0.5f) * 0.24f;
                float d = Mathf.Sqrt(nx * nx + nz * nz) + warp;
                if (d < 1.35f)
                {
                    float blend = 1f - Smoothstep(0.55f, 1.35f, d);
                    float lakeBed = SteamTrainConfig.WaterLevel - lk.Depth * (1f - Mathf.Min(1f, d * 0.85f));
                    h = Mathf.Lerp(h, lakeBed, blend);
                }
            }

            for (int i = 0; i < SteamTrainConfig.Stations.Length; i++)
            {
                var st = SteamTrainConfig.Stations[i];
                float dist = Mathf.Sqrt((x - st.X) * (x - st.X) + (z - st.Z) * (z - st.Z));
                float flatR = st.TrackCount >= 6 ? 44f : 36f;
                float fadeR = flatR + 22f;
                if (dist < fadeR)
                {
                    float blend = 1f - Smoothstep(flatR, fadeR, dist);
                    h = Mathf.Lerp(h, SteamTrainConfig.StationPadHeight, blend);
                }
            }

            // 5. 南部货运港口平坦码头坪 (x: -74..74, z: 156..196) 与南部深水海域 (z > 196)
            if (z > 152f)
            {
                if (Mathf.Abs(x) < 86f && z <= 197f)
                {
                    float bx = 1f - Smoothstep(74f, 86f, Mathf.Abs(x));
                    float bz = Smoothstep(152f, 160f, z);
                    h = Mathf.Lerp(h, SteamTrainConfig.StationPadHeight, bx * bz);
                }
                if (z > 195f)
                {
                    float seaBlend = Smoothstep(195f, 203f, z);
                    h = Mathf.Lerp(h, -5.2f, seaBlend);
                }
            }

            // 6. 中央东侧货运机场平坦跑道与停机坪区 (x: -24..92, z: -50..6)
            if (x > -34f && x < 102f && z > -58f && z < 14f)
            {
                float abx = (1f - Smoothstep(-24f, -34f, x)) * (1f - Smoothstep(92f, 102f, x));
                float abz = (1f - Smoothstep(-50f, -58f, z)) * (1f - Smoothstep(6f, 14f, z));
                h = Mathf.Lerp(h, SteamTrainConfig.StationPadHeight, abx * abz);
            }

            return h;
        }

        public bool IsWater(float x, float z) => GetHeight(x, z) <= SteamTrainConfig.WaterLevel + 0.28f;

        Color EvalBiomeColor(float x, float z, float y)
        {
            Color c;
            if (y < SteamTrainConfig.WaterLevel - 0.2f)
                c = SteamTrainConfig.WaterBed;
            else if (y < SteamTrainConfig.WaterLevel + 0.95f)
                c = Color.Lerp(SteamTrainConfig.SandShore, SteamTrainConfig.GrassPlain, Smoothstep(SteamTrainConfig.WaterLevel, SteamTrainConfig.WaterLevel + 0.95f, y));
            else if (y < 7.5f)
                c = Color.Lerp(SteamTrainConfig.GrassPlain, SteamTrainConfig.GrassHigh, Smoothstep(2.2f, 7.5f, y));
            else if (y < 21.0f)
                c = Color.Lerp(SteamTrainConfig.GrassHigh, SteamTrainConfig.RockSlope, Smoothstep(7.5f, 16.5f, y));
            else
                c = Color.Lerp(SteamTrainConfig.RockSlope, SteamTrainConfig.MountainSnow, Smoothstep(21.0f, 29.0f, y));

            float jitter = (Hash2(Mathf.Round(x * 0.5f), Mathf.Round(z * 0.5f)) - 0.5f) * 0.03f;
            c.r = Mathf.Clamp01(c.r + jitter);
            c.g = Mathf.Clamp01(c.g + jitter);
            c.b = Mathf.Clamp01(c.b + jitter);
            return c;
        }

        void Build()
        {
            int segs = SteamTrainConfig.TerrainSegments;
            float size = SteamTrainConfig.WorldSize;
            float half = size * 0.5f;

            var verts = new Vector3[(segs + 1) * (segs + 1)];
            var uvs = new Vector2[verts.Length];
            var tris = new int[segs * segs * 6];

            for (int iz = 0; iz <= segs; iz++)
            {
                float vz = (float)iz / segs;
                float wz = -half + vz * size;
                for (int ix = 0; ix <= segs; ix++)
                {
                    float vx = (float)ix / segs;
                    float wx = -half + vx * size;
                    int idx = ix + iz * (segs + 1);
                    verts[idx] = new Vector3(wx, GetHeight(wx, wz), wz);
                    uvs[idx] = new Vector2(vx, vz);
                }
            }

            int ti = 0;
            for (int iz = 0; iz < segs; iz++)
            {
                for (int ix = 0; ix < segs; ix++)
                {
                    int i0 = ix + iz * (segs + 1);
                    int i1 = i0 + 1;
                    int i2 = i0 + (segs + 1);
                    int i3 = i2 + 1;
                    tris[ti++] = i0; tris[ti++] = i2; tris[ti++] = i1;
                    tris[ti++] = i1; tris[ti++] = i2; tris[ti++] = i3;
                }
            }

            var mesh = new Mesh { name = "SteamWorldTerrainMesh", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.vertices = verts;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();

            // 烘焙 256×256 sRGB 地形真值贴图（Standard 材质下 100% 真值 + 实时软阴影）
            const int texRes = 256;
            var tex = new Texture2D(texRes, texRes, TextureFormat.RGBA32, true, false);
            tex.wrapMode = TextureWrapMode.Clamp;
            var pixels = new Color[texRes * texRes];
            for (int pz = 0; pz < texRes; pz++)
            {
                float wz = -half + ((pz + 0.5f) / texRes) * size;
                for (int px = 0; px < texRes; px++)
                {
                    float wx = -half + ((px + 0.5f) / texRes) * size;
                    pixels[px + pz * texRes] = EvalBiomeColor(wx, wz, GetHeight(wx, wz));
                }
            }
            tex.SetPixels(pixels);
            tex.Apply();

            var mat = SteamTrainConfig.CreateMatteMaterial(Color.white, 0.12f, 0.02f);
            mat.mainTexture = tex;

            gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = gameObject.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.receiveShadows = true;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;

            TerrainCollider = gameObject.AddComponent<MeshCollider>();
            TerrainCollider.sharedMesh = mesh;

            // 湖泊水面
            var waterGo = GameObject.CreatePrimitive(PrimitiveType.Quad);
            waterGo.name = "LakeWaterSurface";
            waterGo.transform.SetParent(transform, false);
            waterGo.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
            waterGo.transform.localScale = new Vector3(size * 3.2f, size * 3.2f, 1f);
            waterGo.transform.position = new Vector3(0f, SteamTrainConfig.WaterLevel, 0f);
            Destroy(waterGo.GetComponent<Collider>());

            var wMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.WaterSurface, 0.65f, 0.08f);
            // 启用半透明渲染
            wMat.SetFloat("_Mode", 3f);
            wMat.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
            wMat.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            wMat.SetInt("_ZWrite", 0);
            wMat.DisableKeyword("_ALPHATEST_ON");
            wMat.EnableKeyword("_ALPHABLEND_ON");
            wMat.DisableKeyword("_ALPHAPREMULTIPLY_ON");
            wMat.renderQueue = 3000;
            Color wc = SteamTrainConfig.WaterSurface; wc.a = 0.84f;
            wMat.color = wc;
            waterGo.GetComponent<MeshRenderer>().sharedMaterial = wMat;
            _waterTr = waterGo.transform;

            // 深海垫底（让地图边缘之外一直延伸到天际线，避免"世界是一块浮空的方形地板"）
            var deepGo = GameObject.CreatePrimitive(PrimitiveType.Quad);
            deepGo.name = "DeepSeaFloor";
            deepGo.transform.SetParent(transform, false);
            deepGo.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
            deepGo.transform.localScale = new Vector3(size * 3.4f, size * 3.4f, 1f);
            deepGo.transform.position = new Vector3(0f, -1.6f, 0f);
            Destroy(deepGo.GetComponent<Collider>());
            var deepMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Hex("#3b7fa0"), 0.4f, 0.05f);
            var dmr = deepGo.GetComponent<MeshRenderer>();
            dmr.sharedMaterial = deepMat;
            dmr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            dmr.receiveShadows = false;

            BuildDecor();
        }

        void BuildDecor()
        {
            var decorRoot = new GameObject("WorldDecor").transform;
            decorRoot.SetParent(transform, false);

            var trunkMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Hex("#7c5c40"), 0.12f);
            var crownMat = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.Hex("#628f58"), 0.15f);
            var rockMat  = SteamTrainConfig.CreateMatteMaterial(SteamTrainConfig.RockSlope, 0.10f);

            Mesh coneMesh = BuildConeMesh(1.75f, 4.4f, 7);
            float size = SteamTrainConfig.WorldSize;

            for (int i = 0; i < 360; i++)
            {
                float rx = (Hash2(i * 1.7f, 13.3f) - 0.5f) * (size - 34f);
                float rz = (Hash2(29.1f, i * 2.3f) - 0.5f) * (size - 34f);
                float y = GetHeight(rx, rz);
                if (y < SteamTrainConfig.WaterLevel + 1.1f || y > 18.5f) continue;

                bool tooClose = false;
                for (int s = 0; s < SteamTrainConfig.Stations.Length; s++)
                {
                    var st = SteamTrainConfig.Stations[s];
                    if (Vector2.Distance(new Vector2(rx, rz), new Vector2(st.X, st.Z)) < 48f) { tooClose = true; break; }
                }
                if (Mathf.Abs(rx) < 22f && rz > -120f && rz < 130f) tooClose = true;
                if (tooClose) continue;

                float sc = 0.75f + Hash2(i, 9f) * 0.7f;
                if (y > 9.5f && Hash2(i, 77f) > 0.4f)
                {
                    var rock = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    rock.name = "Rock";
                    rock.transform.SetParent(decorRoot, false);
                    rock.transform.position = new Vector3(rx, y + 0.35f, rz);
                    rock.transform.localScale = new Vector3(sc * 2.2f, sc * 1.3f, sc * 1.9f);
                    Destroy(rock.GetComponent<Collider>());
                    rock.GetComponent<MeshRenderer>().sharedMaterial = rockMat;
                }
                else
                {
                    var tree = new GameObject("PineTree");
                    tree.transform.SetParent(decorRoot, false);
                    tree.transform.position = new Vector3(rx, y - 0.15f, rz);
                    tree.transform.rotation = Quaternion.Euler(0f, Hash2(i, 3f) * 360f, 0f);
                    tree.transform.localScale = Vector3.one * sc;

                    var trunk = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    trunk.transform.SetParent(tree.transform, false);
                    trunk.transform.localPosition = new Vector3(0f, 0.9f, 0f);
                    trunk.transform.localScale = new Vector3(0.55f, 0.9f, 0.55f);
                    Destroy(trunk.GetComponent<Collider>());
                    trunk.GetComponent<MeshRenderer>().sharedMaterial = trunkMat;

                    var crown = new GameObject("Crown");
                    crown.transform.SetParent(tree.transform, false);
                    crown.transform.localPosition = new Vector3(0f, 1.5f, 0f);
                    crown.AddComponent<MeshFilter>().sharedMesh = coneMesh;
                    var cmr = crown.AddComponent<MeshRenderer>();
                    cmr.sharedMaterial = crownMat;
                    cmr.castShadows = true;
                }
            }
        }

        static Mesh BuildConeMesh(float radius, float height, int sides)
        {
            var verts = new List<Vector3>();
            var tris = new List<int>();
            verts.Add(new Vector3(0f, height, 0f)); // tip = 0
            verts.Add(new Vector3(0f, 0f, 0f));      // bottom center = 1
            for (int i = 0; i < sides; i++)
            {
                float a = (i / (float)sides) * Mathf.PI * 2f;
                verts.Add(new Vector3(Mathf.Cos(a) * radius, 0f, Mathf.Sin(a) * radius));
            }
            for (int i = 0; i < sides; i++)
            {
                int cur = 2 + i;
                int next = 2 + (i + 1) % sides;
                tris.Add(0); tris.Add(next); tris.Add(cur);
                tris.Add(1); tris.Add(cur); tris.Add(next);
            }
            var m = new Mesh { name = "PineCone" };
            m.SetVertices(verts);
            m.SetTriangles(tris, 0);
            m.RecalculateNormals();
            return m;
        }

        public void Tick(float elapsed)
        {
            if (_waterTr != null)
            {
                Vector3 p = _waterTr.position;
                p.y = SteamTrainConfig.WaterLevel + Mathf.Sin(elapsed * 1.2f) * 0.04f;
                _waterTr.position = p;
            }
        }
    }
}
