using UnityEngine;
using CityBuilder.UnityView;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>4000m × 4000m 平原地形：复用 CityTerrainView 程序化草地材质，对齐 Web 4KM 平原。</summary>
    public sealed class EvoTerrainView : MonoBehaviour
    {
        public Mesh Mesh { get; private set; }

        public static EvoTerrainView Create(Transform parent)
        {
            var go = new GameObject("EvoTerrain4Km");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<EvoTerrainView>();
            v.Build();
            return v;
        }

        void Build()
        {
            const int n = 64;
            float half = EvoConfig.WorldHalf;
            float size = EvoConfig.WorldM;
            var verts = new Vector3[(n + 1) * (n + 1)];
            var uvs = new Vector2[verts.Length];

            for (int z = 0; z <= n; z++)
            {
                for (int x = 0; x <= n; x++)
                {
                    float wx = -half + size * x / n;
                    float wz = -half + size * z / n;
                    int i = x + z * (n + 1);
                    verts[i] = new Vector3(wx, 0f, wz);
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

            Mesh = new Mesh { name = "EvoPlain4KmMesh" };
            Mesh.vertices = verts;
            Mesh.uv = uvs;
            Mesh.triangles = tris;
            Mesh.RecalculateNormals();
            Mesh.RecalculateBounds();

            gameObject.AddComponent<MeshFilter>().sharedMesh = Mesh;
            var mr = gameObject.AddComponent<MeshRenderer>();
            mr.sharedMaterial = CityTerrainView.CreateGroundMaterial();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = true;
        }

        public static bool ScreenToGround(Camera cam, Vector2 screenPos, out Vector2 world)
        {
            world = Vector2.zero;
            if (cam == null) return false;
            Ray ray = cam.ScreenPointToRay(screenPos);
            Plane plane = new Plane(Vector3.up, Vector3.zero);
            if (!plane.Raycast(ray, out float enter)) return false;
            Vector3 p = ray.GetPoint(enter);
            world = new Vector2(
                Mathf.Clamp(p.x, -EvoConfig.WorldHalf + 8f, EvoConfig.WorldHalf - 8f),
                Mathf.Clamp(p.z, -EvoConfig.WorldHalf + 8f, EvoConfig.WorldHalf - 8f));
            return true;
        }
    }
}
