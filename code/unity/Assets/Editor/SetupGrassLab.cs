using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// v2.5 草地实验室场景：一块与星球地表同色的平地 + 纯 GPU 程序化草地
/// + 一个 40×40×12m、45° 坡的挖掘坑与旁边的土堆（挖掘后不长草）。
/// 菜单：Stellar Era/Setup Grass Lab Scene
/// 批处理：-executeMethod SetupGrassLab.RunBatch
/// </summary>
public static class SetupGrassLab
{
    const string ScenePath = "Assets/Scenes/GrassLab.unity";
    const string MaterialDir = "Assets/Materials";
    const string GroundMatPath = "Assets/Materials/GrassLabGround.mat";
    const string GrassMatPath = "Assets/Materials/GrassBlade.mat";
    const string DirtMatPath = "Assets/Materials/GrassLabDirt.mat";

    // 平地尺寸与挖掘坑位置（坑放在远处角落，避免干扰草原机位）
    const float GroundSize = 12000f;
    const float PitX = 3500f;
    const float PitZ = 3500f;
    const float PitHalfTop = 32f;     // 40×40 坑底 + 45° 坡 → 地面开口 64×64
    const float PitHalfBottom = 20f;
    const float PitDepth = 12f;
    const float MoundX = 3500f;
    const float MoundZ = 3458f;
    const float MoundHalf = 8f;
    const float MoundHeight = 6f;

    [MenuItem("Stellar Era/Setup Grass Lab Scene")]
    public static void Run() { Setup(false); }

    public static void RunBatch() { Setup(true); }

    static void Setup(bool exitWhenDone)
    {
        try
        {
            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory(MaterialDir);

            var grassShader = Shader.Find("LittlePlanet/GrassBlade");
            if (grassShader == null) throw new System.Exception("shader not found: LittlePlanet/GrassBlade");
            var groundShader = Shader.Find("LittlePlanet/GrassLabGround");
            if (groundShader == null) throw new System.Exception("shader not found: LittlePlanet/GrassLabGround");

            var groundMat = AssetDatabase.LoadAssetAtPath<Material>(GroundMatPath);
            if (groundMat == null)
            {
                groundMat = new Material(groundShader);
                AssetDatabase.CreateAsset(groundMat, GroundMatPath);
            }
            groundMat.shader = groundShader;
            // 与 PlanetManager.GrassLight 完全一致，便于判断草叶是否“长在地里”
            groundMat.SetColor("_Color", new Color(0.55f, 0.86f, 0.32f, 1f));
            groundMat.SetFloat("_LightScale", 0.70f);
            groundMat.SetFloat("_AmbientBoost", 0.35f);
            EditorUtility.SetDirty(groundMat);

            // 泥土层：挖开的坑壁与坑底、以及挖出来的土堆
            var dirtMat = AssetDatabase.LoadAssetAtPath<Material>(DirtMatPath);
            if (dirtMat == null)
            {
                dirtMat = new Material(groundShader);
                AssetDatabase.CreateAsset(dirtMat, DirtMatPath);
            }
            dirtMat.shader = groundShader;
            dirtMat.SetColor("_Color", new Color(0.58f, 0.42f, 0.27f, 1f));
            dirtMat.SetFloat("_LightScale", 1.00f);
            dirtMat.SetFloat("_AmbientBoost", 0.60f);
            EditorUtility.SetDirty(dirtMat);

            // 草材质必须有资源引用，否则独立播放器会剔除 GrassBlade 着色器
            var grassMat = AssetDatabase.LoadAssetAtPath<Material>(GrassMatPath);
            if (grassMat == null)
            {
                grassMat = new Material(grassShader);
                AssetDatabase.CreateAsset(grassMat, GrassMatPath);
            }
            grassMat.shader = grassShader;
            EditorUtility.SetDirty(grassMat);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            foreach (var l in Object.FindObjectsOfType<Light>())
                Object.DestroyImmediate(l.gameObject);

            // ---- 地面：8km × 8km，中间留出 64×64 的坑口 ----
            var ground = new GameObject("GrassGround");
            var mf = ground.AddComponent<MeshFilter>();
            var mr = ground.AddComponent<MeshRenderer>();
            mf.sharedMesh = BuildGroundWithHole(GroundSize, PitX, PitZ, PitHalfTop);
            mr.sharedMaterial = groundMat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;

            // ---- 挖掘坑（坑壁 + 坑底）与土堆：泥土材质 ----
            var digGo = new GameObject("DigDemo");
            var dmf = digGo.AddComponent<MeshFilter>();
            var dmr = digGo.AddComponent<MeshRenderer>();
            dmf.sharedMesh = BuildPitAndMound();
            dmr.sharedMaterial = dirtMat;
            dmr.shadowCastingMode = ShadowCastingMode.Off;
            dmr.receiveShadows = false;

            // ---- 光照：与 Demo4 一致的暖白阳光 ----
            var sunGo = new GameObject("Sun");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.98f, 0.90f);
            sun.intensity = 0.85f;
            sun.shadows = LightShadows.None;
            Vector3 sunDir = new Vector3(0.35f, 0.82f, 0.45f).normalized;
            sunGo.transform.rotation = Quaternion.LookRotation(-sunDir);

            var fillGo = new GameObject("Fill");
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = new Color(0.72f, 0.86f, 1f);
            fill.intensity = 0.22f;
            fill.shadows = LightShadows.None;
            fillGo.transform.rotation = Quaternion.LookRotation(new Vector3(0.55f, -0.18f, 0.62f));

            // ---- 相机：1.7m 人眼高度 ----
            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                cam = go.AddComponent<Camera>();
                go.tag = "MainCamera";
                go.AddComponent<AudioListener>();
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.62f, 0.80f, 0.95f);
            cam.fieldOfView = 60f;
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 6000f;
            cam.transform.position = new Vector3(0f, 1.7f, -8f);
            cam.transform.rotation = Quaternion.LookRotation(new Vector3(0f, -0.12f, 1f).normalized, Vector3.up);

            // ---- 草地 ----
            var grassGo = new GameObject("GrassManager");
            var grass = grassGo.AddComponent<GrassManager>();
            grass.followTarget = cam.transform;
            grass.densityScale = 1.0f;
            grass.sunDirection = sunDir;
            grass.grassMaterial = grassMat;
            // 坑口 64×64 与土堆都不长草
            grass.noGrassRects = new Vector4[]
            {
                new Vector4(PitX, PitZ, PitHalfTop, PitHalfTop),
                new Vector4(MoundX, MoundZ, MoundHalf + 0.4f, MoundHalf + 0.4f),
                Vector4.zero,
                Vector4.zero,
            };

            // 独立播放器性能测试入口（编辑器内不运行）
            var benchGo = new GameObject("GrassBenchmarkTool");
            var bench = benchGo.AddComponent<GrassBenchmarkTool>();
            bench.grass = grass;
            bench.cam = cam;

            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.36f, 0.40f, 0.36f);
            RenderSettings.fog = false;
            RenderSettings.skybox = null;

            QualitySettings.shadows = ShadowQuality.Disable;
            QualitySettings.antiAliasing = 4;

            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.SaveAssets();
            Debug.Log("[GrassLab] scene ready: " + ScenePath);
            if (exitWhenDone) EditorApplication.Exit(0);
        }
        catch (System.Exception ex)
        {
            Debug.LogError("[GrassLab] EXCEPTION " + ex);
            if (exitWhenDone) EditorApplication.Exit(1);
        }
    }

    /// <summary>8km 平地，中间挖出一个 64×64 的方孔（四块矩形拼成）。</summary>
    static Mesh BuildGroundWithHole(float size, float cx, float cz, float half)
    {
        var verts = new List<Vector3>();
        var norms = new List<Vector3>();
        var tris = new List<int>();
        float h = size * 0.5f;

        // 西、东、南、北四条带
        AddQuad(verts, norms, tris,
            new Vector3(-h, 0f, -h), new Vector3(cx - half, 0f, -h),
            new Vector3(cx - half, 0f, h), new Vector3(-h, 0f, h));
        AddQuad(verts, norms, tris,
            new Vector3(cx + half, 0f, -h), new Vector3(h, 0f, -h),
            new Vector3(h, 0f, h), new Vector3(cx + half, 0f, h));
        AddQuad(verts, norms, tris,
            new Vector3(cx - half, 0f, -h), new Vector3(cx + half, 0f, -h),
            new Vector3(cx + half, 0f, cz - half), new Vector3(cx - half, 0f, cz - half));
        AddQuad(verts, norms, tris,
            new Vector3(cx - half, 0f, cz + half), new Vector3(cx + half, 0f, cz + half),
            new Vector3(cx + half, 0f, h), new Vector3(cx - half, 0f, h));

        var mesh = new Mesh { name = "GrassLabGroundWithHole" };
        mesh.SetVertices(verts);
        mesh.SetNormals(norms);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateBounds();
        return mesh;
    }

    /// <summary>
    /// 挖掘坑：40×40m 坑底、深 12m、四周 45° 斜壁（地面开口 64×64）。
    /// 土堆：矩形底面 + 前后两个矩形斜坡 + 两端三角形（被挖出来的土）。
    /// </summary>
    static Mesh BuildPitAndMound()
    {
        var verts = new List<Vector3>();
        var norms = new List<Vector3>();
        var tris = new List<int>();

        float t = PitHalfTop;
        float b = PitHalfBottom;
        float d = PitDepth;
        float y0 = 0f;
        float y1 = -d;

        // ---- 四周斜壁 ----
        AddQuad(verts, norms, tris,
            new Vector3(PitX + t, y0, PitZ - t), new Vector3(PitX + t, y0, PitZ + t),
            new Vector3(PitX + b, y1, PitZ + b), new Vector3(PitX + b, y1, PitZ - b));
        AddQuad(verts, norms, tris,
            new Vector3(PitX - t, y0, PitZ + t), new Vector3(PitX - t, y0, PitZ - t),
            new Vector3(PitX - b, y1, PitZ - b), new Vector3(PitX - b, y1, PitZ + b));
        AddQuad(verts, norms, tris,
            new Vector3(PitX - t, y0, PitZ + t), new Vector3(PitX + t, y0, PitZ + t),
            new Vector3(PitX + b, y1, PitZ + b), new Vector3(PitX - b, y1, PitZ + b));
        AddQuad(verts, norms, tris,
            new Vector3(PitX + t, y0, PitZ - t), new Vector3(PitX - t, y0, PitZ - t),
            new Vector3(PitX - b, y1, PitZ - b), new Vector3(PitX + b, y1, PitZ - b));

        // ---- 坑底 ----
        AddQuad(verts, norms, tris,
            new Vector3(PitX - b, y1, PitZ - b), new Vector3(PitX + b, y1, PitZ - b),
            new Vector3(PitX + b, y1, PitZ + b), new Vector3(PitX - b, y1, PitZ + b));

        // ---- 土堆：矩形底面，沿 X 方向的屋脊，前后矩形坡 + 两端三角 ----
        float mx = MoundX, mz = MoundZ, mh = MoundHalf, mtop = MoundHeight;
        // 前坡（+Z）与后坡（-Z）
        AddQuad(verts, norms, tris,
            new Vector3(mx - mh, 0f, mz + mh), new Vector3(mx + mh, 0f, mz + mh),
            new Vector3(mx + mh, mtop, mz), new Vector3(mx - mh, mtop, mz));
        AddQuad(verts, norms, tris,
            new Vector3(mx + mh, 0f, mz - mh), new Vector3(mx - mh, 0f, mz - mh),
            new Vector3(mx - mh, mtop, mz), new Vector3(mx + mh, mtop, mz));
        // 两端三角形
        AddTri(verts, norms, tris,
            new Vector3(mx + mh, 0f, mz - mh), new Vector3(mx + mh, 0f, mz + mh), new Vector3(mx + mh, mtop, mz));
        AddTri(verts, norms, tris,
            new Vector3(mx - mh, 0f, mz + mh), new Vector3(mx - mh, 0f, mz - mh), new Vector3(mx - mh, mtop, mz));

        var mesh = new Mesh { name = "DigPitAndMound" };
        mesh.SetVertices(verts);
        mesh.SetNormals(norms);
        mesh.SetTriangles(tris, 0);
        mesh.RecalculateBounds();
        return mesh;
    }

    static void AddQuad(List<Vector3> verts, List<Vector3> norms, List<int> tris,
                        Vector3 a, Vector3 b, Vector3 c, Vector3 dd)
    {
        Vector3 n = Vector3.Cross(b - a, dd - a).normalized;
        // 坑壁/坑底的可见面朝上，法线朝下的自动翻面
        if (n.y < 0f)
        {
            var tmp = b; b = dd; dd = tmp;
            n = -n;
        }
        int i = verts.Count;
        verts.Add(a); verts.Add(b); verts.Add(c); verts.Add(dd);
        norms.Add(n); norms.Add(n); norms.Add(n); norms.Add(n);
        tris.Add(i); tris.Add(i + 1); tris.Add(i + 2);
        tris.Add(i); tris.Add(i + 2); tris.Add(i + 3);
    }

    static void AddTri(List<Vector3> verts, List<Vector3> norms, List<int> tris,
                       Vector3 a, Vector3 b, Vector3 c)
    {
        Vector3 n = Vector3.Cross(b - a, c - a).normalized;
        int i = verts.Count;
        verts.Add(a); verts.Add(b); verts.Add(c);
        norms.Add(n); norms.Add(n); norms.Add(n);
        tris.Add(i); tris.Add(i + 1); tris.Add(i + 2);
    }
}
