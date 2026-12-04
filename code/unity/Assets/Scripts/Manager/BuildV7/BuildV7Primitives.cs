// BuildV7 · 程序化图元工厂（对应 JS 的 createTimberPole / createRopeKnot / createBarrel 等）
using UnityEngine;

namespace BuildV7
{
    public static class BuildV7Primitives
    {
        public static GameObject Empty(string name, Transform parent, Vector3 localPos)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            return go;
        }

        public static GameObject Box(string name, Transform parent, Vector3 pos, Vector3 size,
            Material mat, Quaternion? rot = null)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = rot ?? Quaternion.identity;
            go.transform.localScale = size;
            SetMat(go, mat);
            return go;
        }

        // 斜切顶边的木板棱柱：山墙木板顶边贴合屋顶斜线，避免锯齿状"栅栏"轮廓
        public static GameObject PlankPrism(string name, Transform parent, Vector3 pos,
            float width, float thickness, float yBottom, float yTopLeft, float yTopRight, Material mat)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;

            float hw = width * 0.5f, ht = thickness * 0.5f;
            float yb = yBottom;
            float yl = Mathf.Max(yTopLeft, yb + 0.02f);
            float yr = Mathf.Max(yTopRight, yb + 0.02f);

            // 0..3 前(-Z)：BL, BR, TR, TL；4..7 后(+Z)
            var v = new Vector3[8];
            v[0] = new Vector3(-hw, yb, -ht);
            v[1] = new Vector3(hw, yb, -ht);
            v[2] = new Vector3(hw, yr, -ht);
            v[3] = new Vector3(-hw, yl, -ht);
            v[4] = new Vector3(-hw, yb, ht);
            v[5] = new Vector3(hw, yb, ht);
            v[6] = new Vector3(hw, yr, ht);
            v[7] = new Vector3(-hw, yl, ht);

            int[] tris =
            {
                0, 1, 2, 0, 2, 3,     // 前
                5, 4, 7, 5, 7, 6,     // 后
                4, 0, 3, 4, 3, 7,     // 左
                1, 5, 6, 1, 6, 2,     // 右
                4, 5, 1, 4, 1, 0,     // 底
                3, 2, 6, 3, 6, 7      // 斜顶
            };

            float hmax = Mathf.Max(0.05f, (yl + yr) * 0.5f - yb);
            var uv = new Vector2[8];
            for (int i = 0; i < 4; i++)
            {
                uv[i] = new Vector2((v[i].x + hw) / width, (v[i].y - yb) / hmax);
                uv[i + 4] = uv[i];
            }

            var mesh = new Mesh { name = name };
            mesh.vertices = v;
            mesh.triangles = tris;
            mesh.uv = uv;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();

            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            mr.receiveShadows = true;
            return go;
        }

        // 两点建圆木杆：Unity Cylinder 默认高 2，因此 Y 缩放 = 长度 * 0.5
        public static GameObject TimberPole(string name, Transform parent, Vector3 p1, Vector3 p2,
            float radius, Material mat, int sides = 0)
        {
            var dir = p2 - p1;
            float len = dir.magnitude;
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            go.name = name;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = (p1 + p2) * 0.5f;
            go.transform.localRotation = Quaternion.FromToRotation(Vector3.up, dir.normalized);
            go.transform.localScale = new Vector3(radius * 2f, len * 0.5f, radius * 2f);
            SetMat(go, mat);
            return go;
        }

        public static GameObject RopeKnot(string name, Transform parent, Vector3 pos, float radius)
        {
            var g = Empty(name, parent, pos);
            var m = BuildV7Palette.Get("rope");
            var t1 = new GameObject("knotA");
            t1.transform.SetParent(g.transform, false);
            t1.transform.localRotation = Quaternion.Euler(0.45f * 180f, 0f, 0f);
            t1.AddComponent<MeshFilter>().sharedMesh = Torus(radius, radius * 0.34f, 12, 6);
            t1.AddComponent<MeshRenderer>().sharedMaterial = m;

            var t2 = new GameObject("knotB");
            t2.transform.SetParent(g.transform, false);
            t2.transform.localRotation = Quaternion.Euler(-0.35f * 180f, 0.4f * 180f, 0f);
            t2.AddComponent<MeshFilter>().sharedMesh = Torus(radius * 1.04f, radius * 0.30f, 12, 6);
            t2.AddComponent<MeshRenderer>().sharedMaterial = m;
            return g;
        }

        public static GameObject Barrel(string name, Transform parent, Vector3 pos)
        {
            var g = Empty(name, parent, pos);
            var body = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            body.name = "barrelBody";
            Object.DestroyImmediate(body.GetComponent<Collider>());
            body.transform.SetParent(g.transform, false);
            body.transform.localScale = new Vector3(0.6f, 0.37f, 0.6f);
            SetMat(body, BuildV7Palette.Get("plankLight"));

            for (int i = 0; i < 2; i++)
            {
                var hoop = new GameObject("hoop" + i);
                hoop.transform.SetParent(g.transform, false);
                hoop.transform.localPosition = new Vector3(0f, i == 0 ? -0.22f : 0.22f, 0f);
                hoop.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
                hoop.AddComponent<MeshFilter>().sharedMesh = Torus(0.315f, 0.024f, 14, 5);
                hoop.AddComponent<MeshRenderer>().sharedMaterial = BuildV7Palette.Get("iron");
            }
            return g;
        }

        public static void SetMat(GameObject go, Material mat)
        {
            var r = go.GetComponent<MeshRenderer>();
            if (r != null) r.sharedMaterial = mat;
        }

        public static void SetShadows(GameObject go, bool cast, bool receive = true)
        {
            foreach (var r in go.GetComponentsInChildren<MeshRenderer>(true))
            {
                r.shadowCastingMode = cast
                    ? UnityEngine.Rendering.ShadowCastingMode.On
                    : UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = receive;
            }
        }

        // ---- 圆锥网格（针叶树） ----
        static Mesh _cone;

        public static Mesh Cone()
        {
            if (_cone != null) return _cone;
            const int segs = 9;
            var mesh = new Mesh { name = "BuildV7Cone" };
            var verts = new Vector3[segs * 3];
            var tris = new int[segs * 6];
            // 底面圆心、顶面圆心(尖)、各边点
            verts[0] = new Vector3(0f, -0.5f, 0f);
            verts[1] = new Vector3(0f, 0.5f, 0f);
            for (int i = 0; i < segs; i++)
            {
                float a = (float)i / segs * Mathf.PI * 2f;
                verts[2 + i] = new Vector3(Mathf.Cos(a) * 0.5f, -0.5f, Mathf.Sin(a) * 0.5f);
            }
            int ti = 0;
            for (int i = 0; i < segs; i++)
            {
                int a = 2 + i;
                int b = 2 + (i + 1) % segs;
                // 侧面
                tris[ti++] = 1; tris[ti++] = b; tris[ti++] = a;
                // 底面
                tris[ti++] = 0; tris[ti++] = a; tris[ti++] = b;
            }
            mesh.vertices = verts;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            _cone = mesh;
            return mesh;
        }

        public static GameObject ConeObject(string name, Transform parent, Vector3 pos, float radius, float height, Material mat)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = new Vector3(radius * 2f, height, radius * 2f);
            go.AddComponent<MeshFilter>().sharedMesh = Cone();
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        // ---- 山墙三角封板（贴合屋顶斜角，封住阶梯木板与屋檐间的透光缝） ----
        // 三角形位于 XY 平面：底边左右两点在墙顶高度，顶点在屋脊高度；沿 z 有薄厚度。
        public static GameObject GableSeal(string name, Transform parent, float centerX, float zPos,
            float baseY, float peakY, float halfW, float thickness, Material mat)
        {
            float hL = baseY, hR = baseY, hPeak = peakY;
            // 6 顶点：前面 3 + 后面 3
            var v = new Vector3[]
            {
                new Vector3(-halfW, hL, -thickness * 0.5f),
                new Vector3( halfW, hR, -thickness * 0.5f),
                new Vector3(0f,     hPeak, -thickness * 0.5f),
                new Vector3(-halfW, hL,  thickness * 0.5f),
                new Vector3( halfW, hR,  thickness * 0.5f),
                new Vector3(0f,     hPeak,  thickness * 0.5f)
            };
            var tris = new int[]
            {
                0, 2, 1,  3, 4, 5,   // 前 / 后三角面
                0, 1, 4,  0, 4, 3,   // 底
                1, 2, 5,  1, 5, 4,   // 右斜边
                2, 0, 3,  2, 3, 5    // 左斜边
            };
            var mesh = new Mesh { name = name };
            mesh.vertices = v;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();

            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = new Vector3(centerX, 0f, zPos);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        // ---- 圆环网格（麻绳结 / 铁箍） ----
        static Mesh _torus;

        public static Mesh Torus(float radius, float tube, int segs, int sides)
        {
            if (_torus != null) return _torus;
            var mesh = new Mesh { name = "BuildV7Torus" };
            int vCount = (segs + 1) * (sides + 1);
            var verts = new Vector3[vCount];
            var normals = new Vector3[vCount];
            var uv = new Vector2[vCount];
            var tris = new int[segs * sides * 6];
            int vi = 0, ti = 0;
            for (int s = 0; s <= segs; s++)
            {
                float u = (float)s / segs * Mathf.PI * 2f;
                var center = new Vector3(Mathf.Cos(u) * radius, 0f, Mathf.Sin(u) * radius);
                var outward = new Vector3(Mathf.Cos(u), 0f, Mathf.Sin(u));
                for (int k = 0; k <= sides; k++)
                {
                    float v = (float)k / sides * Mathf.PI * 2f;
                    var n = outward * Mathf.Cos(v) + Vector3.up * Mathf.Sin(v);
                    verts[vi] = center + n * tube;
                    normals[vi] = n;
                    uv[vi] = new Vector2((float)s / segs, (float)k / sides);
                    vi++;
                }
            }
            for (int s = 0; s < segs; s++)
            {
                for (int k = 0; k < sides; k++)
                {
                    int a = s * (sides + 1) + k;
                    int b = a + sides + 1;
                    tris[ti++] = a; tris[ti++] = b; tris[ti++] = a + 1;
                    tris[ti++] = a + 1; tris[ti++] = b; tris[ti++] = b + 1;
                }
            }
            mesh.vertices = verts;
            mesh.normals = normals;
            mesh.uv = uv;
            mesh.triangles = tris;
            mesh.RecalculateBounds();
            _torus = mesh;
            return mesh;
        }
    }
}
