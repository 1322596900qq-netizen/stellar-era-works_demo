// Demo6 放置人验证截图（编辑模式确定性版）。
// 放弃 playmode：batchmode 下 playmode 主循环/日志缓冲不可控（连续三轮静默空等）。
// 本脚本全程同步执行，每步写文件探针（_demo6_probe.txt，绕开 Unity 日志缓冲）：
//   1. 打开 Demo6 场景 → 手动 pump PlanetManager.BuildRoutine（后台线程生成，主线程推进协程）
//   2. 放置 10 位村民（森林草地 5 + 裸地 5）
//   3. 把【游戏主相机】摆到村民近景 → Camera.Render() 两次（首帧触发草场构建，次帧出图）
//      —— 相机就是场景里的游戏主相机，渲染包含游戏全部光照/SkyDome/太阳/草/树
//   4. 两张 PNG 后退出
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Threading;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class Demo6VillagerEditCapture
{
    const string ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";
    static string OutDir = "C:/gitcode/stellar-era-works/art/20261124";
    static string Probe;

    static void P(string m)
    {
        File.AppendAllText(Probe, "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + m + "\n");
    }

    public static void Run()
    {
        string[] args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, "-demo6PlaceCapture");
        if (i >= 0 && i + 1 < args.Length) OutDir = args[i + 1];
        Directory.CreateDirectory(OutDir);
        Probe = Path.Combine(OutDir, "_demo6_probe.txt");
        File.WriteAllText(Probe, "");
        P("== start unity=" + Application.unityVersion);
        try { RunInner(); }
        catch (Exception e) { P("EXCEPTION: " + e); }
        P("== done");
        EditorApplication.Exit(0);
    }

    static void RunInner()
    {
        var scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        P("scene opened: " + scene.name);

        var planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        if (planet == null) { P("FAIL no PlanetManager"); return; }
        P("planet found isBuilt=" + planet.IsBuilt + " subdiv=" + planet.subdivisions);

        // 1. 生成（pump 私有协程：后台线程算数据，主线程每 MoveNext 推进一步）
        if (!planet.IsBuilt)
        {
            var mi = typeof(PlanetManager).GetMethod("BuildRoutine", BindingFlags.NonPublic | BindingFlags.Instance);
            if (mi == null) { P("FAIL BuildRoutine not found"); return; }
            var e = (IEnumerator)mi.Invoke(planet, null);
            long n = 0;
            var sw = System.Diagnostics.Stopwatch.StartNew();
            while (e.MoveNext())
            {
                n++;
                if ((n & 255) == 0) Thread.Sleep(1);     // 让出 CPU 给后台生成线程
                if ((n & 0xFFFF) == 0)
                    P("pump " + n + " stage=" + planet.BuildStage + " " + planet.BuildProgress + "% t=" + sw.Elapsed.TotalSeconds.ToString("F0") + "s");
                if (sw.Elapsed.TotalSeconds > 900) { P("FAIL build timeout"); return; }
            }
            P("planet built t=" + sw.Elapsed.TotalSeconds.ToString("F1") + "s pumps=" + n + " isBuilt=" + planet.IsBuilt);
        }
        P("trees=" + planet.TreeCount);
        if (!planet.IsBuilt) { P("FAIL planet not built"); return; }

        // 2. 放置组件（编辑模式手动挂；PlaceVillagerAt 内部懒取 planet）
        var placementGo = new GameObject("VillagerPlacementV61");
        var placement = placementGo.AddComponent<ChibiV61.VillagerPlacementV61>();
        placement.EnsureCharFill();          // 编辑模式不会走 Awake/LateUpdate，手动建补光
        P("placement added + char fill");

        Vector3 sunTo = SunToDir();
        P("sunToDir=" + sunTo.ToString("F3"));

        Vector3 treeDir;
        Vector3 grassDir = FindTreeSideGrass(planet, sunTo, out treeDir);
        P("tree dir=" + treeDir.ToString("F3") + " grass dir=" + grassDir.ToString("F3") +
          " grass=" + planet.SampleGround(grassDir).grass.ToString("F2") +
          " sunDot=" + Vector3.Dot(grassDir, sunTo).ToString("F2") +
          " treeDist=" + (Vector3.Angle(treeDir, grassDir) * Mathf.Deg2Rad * planet.radius).ToString("F1") + "m");
        PlaceCluster(planet, placement, grassDir, 5);
        P("forest+grass cluster placed: " + placement.PlacedCount);

        Vector3 bareDir = FindBareDir(planet, sunTo);
        var bgs = planet.SampleGround(bareDir);
        P("bare dir=" + bareDir.ToString("F3") + " grass=" + bgs.grass.ToString("F2") +
          " wet=" + bgs.wet + " sunDot=" + Vector3.Dot(bareDir, sunTo).ToString("F2"));
        PlaceCluster(planet, placement, bareDir, 5);
        P("all placed: " + placement.PlacedCount);

        // 3. 游戏主相机
        var camMgr = UnityEngine.Object.FindObjectOfType<PlanetCameraManager>();
        Camera cam = camMgr != null && camMgr.targetCamera != null ? camMgr.targetCamera : Camera.main;
        if (cam == null) { P("FAIL no game camera"); return; }
        if (camMgr != null) camMgr.enabled = false;
        P("game camera: " + cam.name + " fov=" + cam.fieldOfView + " far=" + cam.farClipPlane +
          " clearFlags=" + cam.clearFlags + " hdr=" + cam.allowHDR);

        HitTest(planet, cam);

        // 模拟运行时 PseudoSunLightManager 的真实光照状态（批处理是编辑模式，不会自动跑）：
        // 主太阳 0.85（配置默认值）+ Fill 0.32 保留 + Flat 环境 0.11 —— 与游戏里看到的一致。
        ApplyRuntimeLighting(sunTo);

        var groupA = new List<Transform>();
        var groupB = new List<Transform>();
        for (int k = 0; k < placement.PlacedCount; k++)
        {
            var go = placement.GetPlacedAt(k);
            if (go == null) continue;
            if (k < 5) groupA.Add(go.transform); else groupB.Add(go.transform);
        }

        Shot(planet, cam, groupA, sunTo, treeDir, "demo6放置-草地森林近景.png");
        Shot(planet, cam, groupB, sunTo, Vector3.zero, "demo6放置-裸地近景.png");
        SpaceShot(planet, cam, "demo6-太空视角-修复后.png");
    }

    // 太空视角自检：与六视图 front 同机位（半径×4、FOV36），用场景现有太阳方向，
    // 专门用来确认「白蒙蒙」是否消失（陆地饱和、海洋深蓝、无白色薄纱）。
    static void SpaceShot(PlanetManager planet, Camera cam, string fileName)
    {
        Vector3 viewDir = Vector3.forward;
        float dist = planet.radius * 4f;
        cam.transform.position = planet.transform.position + viewDir * dist;
        cam.transform.rotation = Quaternion.LookRotation(-viewDir, Vector3.up);
        cam.fieldOfView = 36f;
        cam.nearClipPlane = 1f;
        cam.farClipPlane = Mathf.Max(cam.farClipPlane, dist * 3f);

        var rt = new RenderTexture(1280, 720, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4;
        rt.Create();
        var oldTarget = cam.targetTexture;
        cam.targetTexture = rt;
        cam.Render();
        Thread.Sleep(200);
        cam.Render();

        RenderTexture.active = rt;
        var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        string path = Path.Combine(OutDir, fileName);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        cam.targetTexture = oldTarget;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
        P("wrote " + path + " (space view)");
    }

    // 落点自检：屏幕点 → 射线高程迭代 → 反投影回屏幕，误差应为 ~0px（验证「人物在鼠标正下方」）
    static void HitTest(PlanetManager planet, Camera cam)
    {
        var p = UnityEngine.Object.FindObjectOfType<ChibiV61.VillagerPlacementV61>();
        if (p == null) { P("hittest: no placement"); return; }
        var sp = new Vector2(Screen.width * 0.5f, Screen.height * 0.5f);
        if (!p.TryGetGroundDirFromScreen(sp, out Vector3 d)) { P("hittest: NO HIT"); return; }
        var g = planet.SampleGround(d);
        Vector3 world = planet.transform.TransformPoint(d * (planet.radius + g.elevation));
        Vector3 back = cam.WorldToScreenPoint(world);
        P("hittest screen=" + sp.ToString("F0") + " back=" + back.ToString("F0") +
          " err=" + Vector2.Distance(sp, back).ToString("F2") + "px elev=" + g.elevation.ToString("F1") +
          "m grass=" + g.grass.ToString("F2"));
    }

    // 运行时 PseudoSun 的等价实现（数值取 CelestialLightingConfig 默认）：
    // 主太阳 Sun 0.85 近白、Fill 保持 0.32、环境 Flat 0.11、树/草/水读的全局量同步。
    // 目的：编辑模式截图 = 游戏内实际画面，避免「截图好看、进游戏发白」。
    static void ApplyRuntimeLighting(Vector3 sunTo)
    {
        Light sun = null;
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.gameObject.name == "Sun") sun = l;
        if (sun != null)
        {
            sun.intensity = 0.85f;
            sun.color = new Color(1f, 0.97f, 0.90f, 1f);
            sun.shadows = LightShadows.Soft;
        }
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(0.33f, 0.36f, 0.40f, 1f);
        RenderSettings.ambientIntensity = 1f;

        Shader.SetGlobalVector("_SunDir", sunTo);
        Shader.SetGlobalColor("_SunColor", new Color(1f, 0.97f, 0.90f, 1f));
        Shader.SetGlobalColor("_Ambient", new Color(0.33f, 0.36f, 0.40f, 1f));
        var grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        if (grass != null)
        {
            grass.sunDirection = sunTo;
            grass.sunColor = new Color(1f, 0.97f, 0.90f, 1f);
            grass.ambientColor = new Color(0.33f, 0.36f, 0.40f, 1f);
        }
        P("runtime lighting applied: sun=0.85 ambient=0.33 flat");
    }

    // 指向太阳的方向（场景方向光 -forward）
    static Vector3 SunToDir()
    {
        foreach (var l in UnityEngine.Object.FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.enabled)
                return (-l.transform.forward).normalized;
        P("WARN no directional light");
        return Vector3.up;
    }

    // 机位：侧光 60° 看人物（人物正面受光 + 明暗层次 + 背景受光），距离 3.2m、高于人物 1.15m。
    // 首帧触发草场构建，次帧出图。
    static void Shot(PlanetManager planet, Camera cam, List<Transform> villagers, Vector3 sunTo, Vector3 backdropDir, string fileName)
    {
        if (villagers.Count == 0) { P("FAIL no villagers for " + fileName); return; }
        var target = villagers[villagers.Count / 2];
        Vector3 up = target.up;

        // 相机方向：有树 → 沿"树→人"方向继续退 3.2m（视线穿过人看到背后的树）；
        //           无树 → 侧光 60° 方位退 3.2m（人物正面受光）
        float arcDeg = 9.0f / planet.radius * Mathf.Rad2Deg;
        Vector3 camDir;
        if (backdropDir != Vector3.zero)
        {
            Vector3 away = up - backdropDir;                       // 从树指向人（近似切向）
            away = (away - Vector3.Dot(away, up) * up).normalized;  // 去径向分量
            camDir = (up + away * (9.0f / planet.radius)).normalized;
        }
        else
        {
            // 太阳方向的切向分量 → 与它成 ±60° 的切向 → 相机沿该切向退 7m
            Vector3 sunTang = sunTo - Vector3.Dot(sunTo, up) * up;
            if (sunTang.sqrMagnitude < 1e-4f) sunTang = Vector3.Cross(up, Vector3.right);
            sunTang.Normalize();
            Vector3 camA = Quaternion.AngleAxis(60f, up) * sunTang;
            Vector3 camB = Quaternion.AngleAxis(-60f, up) * sunTang;
            Vector3 camTang = Vector3.Dot(camA, sunTo) >= Vector3.Dot(camB, sunTo) ? camA : camB;
            camDir = (up + camTang * (9.0f / planet.radius)).normalized;
        }

        var gs = planet.SampleGround(camDir);
        float camElev = (gs.valid ? gs.elevation : 0f) + 1.6f;
        cam.transform.position = planet.transform.TransformPoint(camDir * (planet.radius + camElev));
        cam.transform.rotation = Quaternion.LookRotation(
            target.position + up * 1.25f - cam.transform.position, up);
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = Mathf.Max(cam.farClipPlane, 1000f);
        cam.fieldOfView = 40f;

        // 角色补光朝向同步到相机（运行时由 LateUpdate 做；编辑模式这里手动一次）
        var charFill = GameObject.Find("VillagerFillLight");
        if (charFill != null) charFill.transform.rotation = cam.transform.rotation;

        // 诊断：目标村民的子对象与材质
        var sb = new System.Text.StringBuilder();
        foreach (var r in target.GetComponentsInChildren<Renderer>(true))
        {
            sb.Append(r.name).Append("{");
            foreach (var mm in r.sharedMaterials) sb.Append(mm != null ? mm.name : "null").Append(",");
            sb.Append("} ");
        }
        foreach (Transform child in target) sb.Append("child=").Append(child.name).Append(" ");
        P(fileName + " targetParts: " + sb.ToString());

        // 让该组村民面向相机（模型正面 +Z，取反后视觉正面朝镜头）
        foreach (var v in villagers)
        {
            Vector3 vUp = v.up;
            Vector3 fwd = cam.transform.position - v.position;
            fwd -= Vector3.Dot(fwd, vUp) * vUp;                  // 去掉径向分量，只留切向
            if (fwd.sqrMagnitude > 1e-4f)
                v.rotation = Quaternion.LookRotation(fwd.normalized, vUp);   // +Z 为视觉正面，朝相机
        }
        P(fileName + ": camPos=" + cam.transform.position.ToString("F1") + " target=" + target.name +
          " elev=" + camElev.ToString("F2") + " backdrop=" + (backdropDir == Vector3.zero ? "none(侧光)" : "tree"));

        var rt = new RenderTexture(1280, 720, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4;
        rt.Create();
        var oldTarget = cam.targetTexture;
        cam.targetTexture = rt;

        cam.Render();                       // 第一帧：GrassManager 在 OnPreRender 里启动草场构建
        Thread.Sleep(1200);                 // 等后台草场 patch 完成（编辑模式无帧循环，手动等）
        cam.Render();                       // 第二帧：消费已完成的草场数据，出最终画面

        RenderTexture.active = rt;
        var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        string path = Path.Combine(OutDir, fileName);
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        cam.targetTexture = oldTarget;
        rt.Release();
        UnityEngine.Object.DestroyImmediate(rt);
        P("wrote " + path);
    }

    // 找"树旁 3m 的向阳草地"：遍历向阳面的树，取树旁 3m 处 grass>0.5 的点。
    // 返回人物方向；treeDir 输出该树方向（用于相机-人-树共线构图）。
    static Vector3 FindTreeSideGrass(PlanetManager planet, Vector3 sunTo, out Vector3 treeDir)
    {
        int n = planet.TreeCount;
        treeDir = Vector3.up;
        if (n <= 0) { P("WARN no trees"); return Vector3.up; }
        int step = Mathf.Max(1, n / 600);
        var rng = new System.Random(20261124);
        float sideDeg = 8.0f / planet.radius * Mathf.Rad2Deg;     // 树旁 8m（树在背景中景）
        for (int i = 0; i < n; i += step)
        {
            Vector3 td = planet.TreeDirection(i);
            if (Vector3.Dot(td, sunTo) < 0.55f) continue;          // 树在向阳面
            var ta = Vector3.Cross(td, Vector3.right);
            if (ta.sqrMagnitude < 0.01f) ta = Vector3.Cross(td, Vector3.up);
            ta.Normalize();
            // 树旁 3m 的 4 个方位试草地（草遮罩最高的那个方位）
            Vector3 bestP = Vector3.zero; float bestG = -1f;
            for (int k = 0; k < 4; k++)
            {
                Vector3 pd = (Quaternion.AngleAxis(sideDeg, Quaternion.AngleAxis(k * 90f, td) * ta) * td).normalized;
                if (Vector3.Dot(pd, sunTo) < 0.5f) continue;
                var gs = planet.SampleGround(pd);
                if (gs.valid && !gs.wet && gs.grass > bestG) { bestG = gs.grass; bestP = pd; }
            }
            if (bestG > 0.5f) { treeDir = td; return bestP; }
        }
        P("WARN no tree+grass combo, fallback to random grass");
        // 兜底：随机向阳草地
        for (int i = 0; i < 600; i++)
        {
            float z = (float)rng.NextDouble() * 2f - 1f;
            float a = (float)rng.NextDouble() * Mathf.PI * 2f;
            float r = Mathf.Sqrt(1f - z * z);
            Vector3 d = new Vector3(r * Mathf.Cos(a), r * Mathf.Sin(a), z).normalized;
            if (Vector3.Dot(d, sunTo) < 0.55f) continue;
            var gs = planet.SampleGround(d);
            if (gs.valid && !gs.wet && gs.grass > 0.6f) return d;
        }
        return Vector3.up;
    }

    // 在中心方向锥内微调到草地遮罩最高处
    static Vector3 RefineForGrass(PlanetManager planet, Vector3 center, Vector3 sunTo, float coneDeg)
    {
        Vector3 best = center;
        float bestGrass = -1f;
        var ta = Vector3.Cross(center, Vector3.right);
        if (ta.sqrMagnitude < 0.01f) ta = Vector3.Cross(center, Vector3.up);
        ta.Normalize();
        var tb = Vector3.Cross(center, ta).normalized;
        var rng = new System.Random(20261124);
        for (int i = 0; i < 32; i++)
        {
            float a = (float)rng.NextDouble() * Mathf.PI * 2f;
            float r = (float)rng.NextDouble() * coneDeg;
            Vector3 d = (Quaternion.AngleAxis(r * Mathf.Cos(a), ta)
                       * Quaternion.AngleAxis(r * Mathf.Sin(a), tb) * center).normalized;
            if (Vector3.Dot(d, sunTo) < 0.55f) continue;
            var gs = planet.SampleGround(d);
            if (gs.valid && !gs.wet && gs.grass > bestGrass) { bestGrass = gs.grass; best = d; }
        }
        P("grass refine: best=" + bestGrass.ToString("F2"));
        return best;
    }

    // 裸地：三级降级挑选，避免「找不到就回退北极冰盖」。
    //   P1 内陆裸岩坡地：无草 + 离岸≥60m + 高程≥8m + 邻域无草
    //   P2 内陆裸地    ：无草 + 离岸≥25m
    //   P3 任意无草旱地：grass≤0.05，取高程最高者
    static Vector3 FindBareDir(PlanetManager planet, Vector3 sunTo)
    {
        var rng = new System.Random(777);
        Vector3[] dirs = new Vector3[2000];
        var gss = new PlanetManager.GroundSample[2000];
        for (int i = 0; i < dirs.Length; i++)
        {
            float z = (float)rng.NextDouble() * 2f - 1f;
            float a = (float)rng.NextDouble() * Mathf.PI * 2f;
            float r = Mathf.Sqrt(1f - z * z);
            dirs[i] = new Vector3(r * Mathf.Cos(a), r * Mathf.Sin(a), z).normalized;
            gss[i] = planet.SampleGround(dirs[i]);
        }

        Vector3 bestDir = Vector3.up;
        float bestScore = -1f;
        int n1 = 0, n2 = 0, n3 = 0;
        for (int i = 0; i < dirs.Length; i++)
        {
            Vector3 d = dirs[i];
            var gs = gss[i];
            if (Vector3.Dot(d, sunTo) < 0.55f) continue;
            if (!gs.valid || gs.wet) continue;
            if (gs.grass > 0.05f) continue;
            if (gs.shoreDist < 25f) continue;
            n3++;
            bool inland = gs.shoreDist >= 60f && gs.elevation >= 8f;
            if (!inland && gs.shoreDist < 25f) continue;
            if (inland) n1++; else n2++;

            var ta = Vector3.Cross(d, Vector3.right);
            if (ta.sqrMagnitude < 0.01f) ta = Vector3.Cross(d, Vector3.up);
            ta.Normalize();
            var tb = Vector3.Cross(d, ta).normalized;
            float arc = 15f / planet.radius * Mathf.Rad2Deg;
            bool clean = true;
            float emin = float.MaxValue, emax = float.MinValue;
            for (int k = 0; k < 8; k++)
            {
                Vector3 dn = (Quaternion.AngleAxis(arc * Mathf.Sin(k * 0.7854f), ta)
                            * Quaternion.AngleAxis(arc * Mathf.Cos(k * 0.7854f), tb) * d).normalized;
                var n2s = planet.SampleGround(dn);
                if (n2s.valid && (n2s.wet || n2s.grass > 0.05f)) { clean = false; break; }
                if (n2s.valid) { emin = Mathf.Min(emin, n2s.elevation); emax = Mathf.Max(emax, n2s.elevation); }
            }
            if (!clean) continue;
            float relief = (emax > emin) ? emax - emin : 0f;
            // P1 权重最高，P2 次之；同类里高程+起伏越大越像裸岩
            float score = (inland ? 1000f : 0f) + gs.elevation + relief * 2f;
            if (score > bestScore) { bestScore = score; bestDir = d; }
        }

        if (bestScore < 0f)
        {
            // P3：放宽到任意旱地，取高程最高
            float bestElev = float.MinValue;
            for (int i = 0; i < dirs.Length; i++)
            {
                var gs = gss[i];
                if (Vector3.Dot(dirs[i], sunTo) < 0.45f) continue;
                if (!gs.valid || gs.wet || gs.grass > 0.05f) continue;
                if (gs.elevation > bestElev) { bestElev = gs.elevation; bestDir = dirs[i]; }
            }
            if (bestElev > float.MinValue)
            {
                P("bare P3 elev=" + bestElev.ToString("F1") + "m (P1=" + n1 + " P2=" + n2 + " P3=" + n3 + ")");
                return bestDir;
            }
            P("WARN no bare ground found (P1=" + n1 + " P2=" + n2 + " P3=" + n3 + ")");
            return Vector3.up;
        }
        var bg = planet.SampleGround(bestDir);
        P("bare pick elev=" + bg.elevation.ToString("F1") + "m shore=" + bg.shoreDist.ToString("F0") +
          "m grass=" + bg.grass.ToString("F2") + " (P1=" + n1 + " P2=" + n2 + ")");
        return bestDir;
    }

    // 聚集放置：主方向 + 切向 ±0.8m 环状偏移
    static void PlaceCluster(PlanetManager planet, ChibiV61.VillagerPlacementV61 placement, Vector3 centerDir, int count)
    {
        var ta = Vector3.Cross(centerDir, Vector3.right);
        if (ta.sqrMagnitude < 0.01f) ta = Vector3.Cross(centerDir, Vector3.up);
        ta.Normalize();
        var tb = Vector3.Cross(centerDir, ta).normalized;
        float arc = 1.8f / planet.radius * Mathf.Rad2Deg;
        for (int i = 0; i < count; i++)
        {
            Vector3 d;
            if (i == 0) d = centerDir;
            else
            {
                float a = i * Mathf.PI * 2f / Mathf.Max(1, count - 1);
                d = (Quaternion.AngleAxis(Mathf.Sin(a) * arc, ta)
                   * Quaternion.AngleAxis(Mathf.Cos(a) * arc, tb) * centerDir).normalized;
            }
            var go = placement.PlaceVillagerAt(d);
            if (go == null) P("WARN place failed at " + d.ToString("F3") + " (water?)");
        }
    }
}
