using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>800m × 800m 地形网格 + 程序化草地材质，高度严格取自 CityHeightField。</summary>
    public sealed class CityTerrainView : MonoBehaviour
    {
        public Mesh Mesh { get; private set; }

        public static CityTerrainView Create(Transform parent, int resolution = 200)
        {
            var go = new GameObject("CityTerrain");
            go.transform.SetParent(parent, false);
            var view = go.AddComponent<CityTerrainView>();
            view.Build(resolution);
            return view;
        }

        void Build(int res)
        {
            int n = Mathf.Clamp(res, 32, 256);
            var verts = new Vector3[(n + 1) * (n + 1)];
            var uvs = new Vector2[verts.Length];
            float size = CityConfig.WorldHalf * 2f;

            for (int z = 0; z <= n; z++)
            {
                for (int x = 0; x <= n; x++)
                {
                    float wx = -CityConfig.WorldHalf + size * x / n;
                    float wz = -CityConfig.WorldHalf + size * z / n;
                    int i = x + z * (n + 1);
                    verts[i] = new Vector3(wx, CityHeightField.Sample(wx, wz), wz);
                    uvs[i] = new Vector2(wx / 46f, wz / 46f);
                }
            }

            var tris = new int[n * n * 6];
            int t = 0;
            for (int z = 0; z < n; z++)
            {
                for (int x = 0; x < n; x++)
                {
                    int i0 = x + z * (n + 1);
                    int i1 = i0 + 1;
                    int i2 = i0 + (n + 1);
                    int i3 = i2 + 1;
                    tris[t++] = i0; tris[t++] = i2; tris[t++] = i1;
                    tris[t++] = i1; tris[t++] = i2; tris[t++] = i3;
                }
            }

            Mesh = new Mesh { name = "CityTerrainMesh" };
            Mesh.vertices = verts;
            Mesh.uv = uvs;
            Mesh.triangles = tris;
            Mesh.RecalculateNormals();
            Mesh.RecalculateBounds();

            gameObject.AddComponent<MeshFilter>().sharedMesh = Mesh;
            var mr = gameObject.AddComponent<MeshRenderer>();
            mr.sharedMaterial = CreateGroundMaterial();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = true;
        }

        /// <summary>程序化草地贴图：低频色斑 + 高频草点，避免大面积纯色。</summary>
        public static Material CreateGroundMaterial()
        {
            const int S = 256;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, true)
            {
                name = "CityGrassTex",
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Bilinear,
            };
            var rng = new System.Random(20261127);
            var px = new Color32[S * S];
            for (int y = 0; y < S; y++)
            {
                for (int x = 0; x < S; x++)
                {
                    float n1 = Mathf.PerlinNoise(x * 0.035f, y * 0.035f);
                    float n2 = Mathf.PerlinNoise(x * 0.18f + 31f, y * 0.18f + 17f);
                    float n3 = (float)rng.NextDouble();
                    float v = 0.78f + n1 * 0.3f + n2 * 0.12f + (n3 - 0.5f) * 0.06f;
                    Color c = Color.Lerp(new Color(0.34f, 0.46f, 0.22f), new Color(0.52f, 0.62f, 0.31f), Mathf.Clamp01(v));
                    px[x + y * S] = c;
                }
            }
            tex.SetPixels32(px);
            tex.Apply(true);

            var mat = new Material(Shader.Find("Standard")) { name = "CityGrassMat" };
            mat.mainTexture = tex;
            mat.SetFloat("_Glossiness", 0.06f);
            mat.SetFloat("_Metallic", 0f);
            mat.color = Color.white;
            return mat;
        }

        /// <summary>屏幕点 → 地面点。地形平缓，用 y=0 平面求交后再回填高程，误差可忽略。</summary>
        public static bool ScreenToGround(Camera cam, Vector2 screenPos, out Vector2 world)
        {
            world = Vector2.zero;
            if (cam == null) return false;
            Ray ray = cam.ScreenPointToRay(screenPos);
            Plane plane = new Plane(Vector3.up, Vector3.zero);
            if (!plane.Raycast(ray, out float enter)) return false;
            Vector3 p = ray.GetPoint(enter);
            world = new Vector2(p.x, p.z);
            world.x = Mathf.Clamp(world.x, -CityConfig.WorldHalf + 4f, CityConfig.WorldHalf - 4f);
            world.y = Mathf.Clamp(world.y, -CityConfig.WorldHalf + 4f, CityConfig.WorldHalf - 4f);
            return true;
        }
    }
}
