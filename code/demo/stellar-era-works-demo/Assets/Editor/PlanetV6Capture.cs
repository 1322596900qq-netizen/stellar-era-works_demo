#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// v6.0 出图：Demo6（6km 直径四大陆）+ 数字孪生森林。
/// 1) 星球六视角（保留树木，真实渲染）；
/// 2) 森林资源层六视角（隐藏树木，看数据层森林分布是否与实景一致）；
/// 3) 每个树种的森林近景（自动挑「同种邻居最多」的代表树，保证覆盖 10 个树种）；
/// 4) 森林全景 / 林缘 / 河畔 / 荒漠四张生境图。
/// 批处理入口：<c>Tuanjie.exe -batchmode -quit -executeMethod PlanetV6Capture.CaptureAll</c>
/// </summary>
public static class PlanetV6Capture
{
    const string ScenePath = "Assets/Scenes/Demo6PlanetTerrain.unity";
    const int ImageSize = 1024;
    const float CameraDistanceFactor = 3.6f;
    const float CameraFov = 39.6f;
    const float CloseupFov = 34f;

    static Camera _cam;
    static RenderTexture _rt;
    static Light _sun;
    static AtmosphereManager _atmo;
    static PlanetManager _planet;
    static Material _captureLandMat;
    static string _outRoot;
    static GrassManager _grass;
    static System.Reflection.MethodInfo _grassApply;

    /// <summary>批处理入口：六视图 + 森林近景。</summary>
    public static void CaptureAll()
    {
        try
        {
            Capture();
            Debug.Log("[PlanetV6Capture] 全部出图完成。");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetV6Capture] 失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    /// <summary>批处理入口：只重建数据并打印树木统计，不出图（快速验证分布）。</summary>
    public static void StatsOnly()
    {
        try
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
            if (_planet == null) throw new Exception("Demo6 中找不到 PlanetManager");
            _planet.Rebuild();
            Debug.Log($"[V6Stats] radius={_planet.radius} trees={_planet.TreeCount} " +
                      $"forestField={( _planet.ForestField != null ? "ok" : "null")}");
            EditorApplication.Exit(0);
        }
        catch (Exception ex)
        {
            Debug.LogError("[PlanetV6Capture] 统计失败：" + ex);
            EditorApplication.Exit(1);
        }
    }

    static void Capture()
    {
        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        _planet = UnityEngine.Object.FindObjectOfType<PlanetManager>();
        _cam = Camera.main;
        _sun = GameObject.Find("Sun") != null ? GameObject.Find("Sun").GetComponent<Light>() : null;
        _atmo = UnityEngine.Object.FindObjectOfType<AtmosphereManager>();
        if (_planet == null) throw new Exception("Demo6 中找不到 PlanetManager");
        if (_cam == null) throw new Exception("Main Camera 未找到");
        if (!_planet.useFourContinentLayout) throw new Exception("Demo6 未开启 useFourContinentLayout");

        // 统一按 6km 直径出图：场景已是 3000，这里再兜一次底
        _planet.radius = 3000f;

        if (_planet.landMaterial != null)
        {
            _captureLandMat = new Material(_planet.landMaterial);
            _captureLandMat.SetFloat("_Radius", _planet.radius);
            _captureLandMat.SetFloat("_WaterLevel", _planet.waterLevel);
            _planet.landMaterial = _captureLandMat;
        }

        _planet.Rebuild();
        if (_atmo != null)
        {
            _atmo.body = _planet;
            _atmo.Build();
        }

        QualitySettings.shadows = ShadowQuality.All;
        float prevShadowDistance = QualitySettings.shadowDistance;
        QualitySettings.shadowDistance = _planet.radius * 3.2f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

        string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
        _outRoot = Path.Combine(repoRoot, "art", "探索", "星球森林v6.0");
        Directory.CreateDirectory(_outRoot);
        // 本次出图前清空旧 PNG，避免上一次的树种序号/机位与新版本混在一起
        foreach (string sub in new[] { "planet", "forest_mask", "forest_closeup", "habitat" })
        {
            string d = Path.Combine(_outRoot, sub);
            Directory.CreateDirectory(d);
            foreach (string old in Directory.GetFiles(d, "*.png")) File.Delete(old);
        }

        _cam.clearFlags = CameraClearFlags.SolidColor;
        _cam.backgroundColor = new Color(0.012f, 0.022f, 0.055f);
        _cam.fieldOfView = CameraFov;
        _cam.nearClipPlane = 0.3f;
        _cam.farClipPlane = 160000f;
        _cam.depthTextureMode |= DepthTextureMode.Depth;

        _rt = new RenderTexture(ImageSize, ImageSize, 24, RenderTextureFormat.ARGB32);
        _rt.antiAliasing = 4;
        _rt.Create();
        _cam.targetTexture = _rt;

        // ---- 1. 星球六视角 ----
        string planetDir = Path.Combine(_outRoot, "planet");
        Directory.CreateDirectory(planetDir);
        ShootSixViews(planetDir, 1f);

        // ---- 2. 森林资源层六视角（隐藏树木，验证数据层分布）----
        _planet.SetTreesVisible(false);
        Shader.SetGlobalFloat("_ResLayerOn", 1f);
        Shader.SetGlobalVector("_ResLayerMask", new Vector4(1f, 0f, 0f, 0f));
        string forestDir = Path.Combine(_outRoot, "forest_mask");
        Directory.CreateDirectory(forestDir);
        ShootSixViews(forestDir, 1f);
        Shader.SetGlobalFloat("_ResLayerOn", 0f);
        Shader.SetGlobalVector("_ResLayerMask", Vector4.zero);
        _planet.SetTreesVisible(true);

        // ---- 3. 树种近景 ----
        string closeDir = Path.Combine(_outRoot, "forest_closeup");
        Directory.CreateDirectory(closeDir);
        ShootSpeciesCloseups(closeDir);

        // ---- 4. 生境图 ----
        string habitatDir = Path.Combine(_outRoot, "habitat");
        Directory.CreateDirectory(habitatDir);
        ShootHabitatViews(habitatDir);

        // ---- 清理 ----
        QualitySettings.shadowDistance = prevShadowDistance;
        _cam.targetTexture = null;
        _rt.Release();
        UnityEngine.Object.DestroyImmediate(_rt);
        if (_captureLandMat != null) UnityEngine.Object.DestroyImmediate(_captureLandMat);
        AssetDatabase.Refresh();
    }

    /// <summary>按既有六视图约定（front/left/right/back/top/bottom）逐个渲染。</summary>
    /// <param name="dir">输出子目录，必须已存在。</param>
    /// <param name="sunStrength">太阳强度倍率（近景压一点避免过曝）。</param>
    static void ShootSixViews(string dir, float sunStrength)
    {
        float dist = _planet.radius * CameraDistanceFactor;
        var views = new[]
        {
            new ViewSpec("front", 0f, 0f),
            new ViewSpec("left", -90f, 0f),
            new ViewSpec("right", 90f, 0f),
            new ViewSpec("back", 180f, 0f),
            new ViewSpec("top", 0f, 90f),
            new ViewSpec("bottom", 0f, -90f),
        };
        foreach (var v in views)
        {
            float h = v.horizontalDeg * Mathf.Deg2Rad;
            float p = v.verticalDeg * Mathf.Deg2Rad;
            Vector3 viewDir = new Vector3(Mathf.Cos(p) * Mathf.Sin(h), Mathf.Sin(p), Mathf.Cos(p) * Mathf.Cos(h));
            Vector3 up = Mathf.Abs(viewDir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
            _cam.transform.position = viewDir * dist;
            _cam.transform.rotation = Quaternion.LookRotation(-viewDir, up);
            _cam.fieldOfView = CameraFov;
            AimSun(viewDir);
            Shoot(Path.Combine(dir, $"{v.name}_{Mathf.RoundToInt(v.horizontalDeg)}_{Mathf.RoundToInt(v.verticalDeg)}.png"), sunStrength);
        }
    }

    /// <summary>
    /// 每个树种出一张近景：以「同种邻居最多」的代表树为焦点，3/4 侧逆光，机位高度约 1.2 倍树高。
    /// </summary>
    /// <param name="dir">输出目录。</param>
    static void ShootSpeciesCloseups(string dir)
    {
        int n = _planet.TreeCount;
        if (n == 0) throw new Exception("树上没有树，先检查 BuildTreeSpecs");

        var pos = new Vector3[n];
        var dirs = new Vector3[n];
        var species = new TreeSpeciesId[n];
        var height = new float[n];
        for (int i = 0; i < n; i++)
        {
            pos[i] = _planet.TreeBaseWorldPosition(i);
            dirs[i] = _planet.TreeDirection(i);
            species[i] = _planet.TreeSpeciesAt(i);
            height[i] = _planet.TreeHeightAt(i);
        }

        // 代表树 = 「林缘树」：同种邻居 ≥3 且邻居几乎都在同一侧，
        // 这样机位可以站在林外朝林内拍——既看清单株形态，又能看到背后的林子。
        var bestIdx = new Dictionary<TreeSpeciesId, int>();
        var bestScore = new Dictionary<TreeSpeciesId, float>();
        var bestOut = new Dictionary<TreeSpeciesId, Vector3>();
        var bestNeighbors = new Dictionary<TreeSpeciesId, int>();
        const float neighborM = 50f;
        for (int i = 0; i < n; i++)
        {
            Vector3 a = pos[i];
            Vector3 sum = Vector3.zero;
            int score = 0;
            for (int j = 0; j < n; j++)
            {
                if (i == j || species[j] != species[i]) continue;
                Vector3 delta = pos[j] - a;
                if (delta.sqrMagnitude >= neighborM * neighborM) continue;
                sum += delta;
                score++;
            }
            if (score < 0) continue;
            Vector3 centroidOffset = sum / score;
            // 邻居团偏离自己越远 → 越靠林缘；用 oneSided ∈ [0,1]
            float oneSided = Mathf.Clamp01(centroidOffset.magnitude / (neighborM * 0.55f));
            float sc = Mathf.Min(score, 10) * 0.6f + oneSided * 6f;
            if (!bestScore.TryGetValue(species[i], out float cur) || sc > cur)
            {
                bestScore[species[i]] = sc;
                bestIdx[species[i]] = i;
                bestOut[species[i]] = oneSided > 0.02f ? -centroidOffset.normalized : Vector3.zero;
                bestNeighbors[species[i]] = score;
            }
        }

        var order = new List<TreeSpeciesId>((TreeSpeciesId[])Enum.GetValues(typeof(TreeSpeciesId)));
        order.Sort((x, y) => ((int)x).CompareTo((int)y));
        var manifest = new System.Text.StringBuilder();
        manifest.AppendLine("# 树种近景清单（v6.0）");
        manifest.AppendLine();
        manifest.AppendLine("| 序号 | 树种 | 学名 | 星球上株数 | 取景株高 | 50m 内同种邻居 |");
        manifest.AppendLine("|---|---|---|---|---|---|");

        int seq = 0;
        foreach (var sp in order)
        {
            if (!bestIdx.TryGetValue(sp, out int idx))
            {
                Debug.LogWarning($"[PlanetV6Capture] 星球上没有 {TreeSpeciesCatalog.Get(sp).DisplayNameZh}，跳过");
                continue;
            }
            seq++;
            var profile = TreeSpeciesCatalog.Get(sp);
            float h = height[idx];
            Vector3 p = pos[idx];
            Vector3 up = dirs[idx];
            Vector3 t1 = Vector3.Cross(up, Mathf.Abs(up.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 t2 = Vector3.Cross(up, t1).normalized;

            // 机位：站在「邻居团的另一侧」往林内拍；没有邻居就退回侧逆光 3/4 视角
            Vector3 outward = bestOut.TryGetValue(sp, out Vector3 outDir) && outDir.sqrMagnitude > 1e-4f
                ? Vector3.ProjectOnPlane(outDir, up).normalized
                : (t1 * 0.78f + t2 * 0.62f).normalized;
            Vector3 side = Vector3.Cross(up, outward).normalized;
            float dist = Mathf.Max(62f, h * 4.8f);
            Vector3 focus = p + up * (h * 0.42f);
            // 用球面机位（自动挑地面最低的一侧），避免附近山脊把机位顶到几百米高、树被推到天边
            float az = Mathf.Atan2(Vector3.Dot(outward, t2), Vector3.Dot(outward, t1)) * Mathf.Rad2Deg;
            Vector3 camPos = SurfaceCamera(p, dist, Mathf.Max(8f, h * 1.05f), az);
            for (int attempt = 0; attempt < 4; attempt++)
            {
                bool blocked = false;
                for (int j = 0; j < n; j++)
                {
                    if ((pos[j] - camPos).sqrMagnitude < 10f * 10f) { blocked = true; break; }
                }
                if (!blocked) break;
                dist *= 1.35f;
                camPos = SurfaceCamera(p, dist, Mathf.Max(8f, h * 1.05f), az);
            }

            _cam.fieldOfView = CloseupFov;
            _cam.transform.position = camPos;
            _cam.transform.rotation = Quaternion.LookRotation((focus - camPos).normalized, up);
            Vector3 camDir = (camPos - _planet.transform.position).normalized;
            AimSun(camDir);

            string file = Path.Combine(dir, $"tree_{seq:00}_{sp}_{profile.DisplayNameZh}.png");
            Shoot(file, 0.92f);

            manifest.AppendLine($"| {seq:00} | {profile.DisplayNameZh} | {profile.LatinName} | " +
                $"{CountSpecies(species, sp)} | {h:F1} m | {bestNeighbors[sp]} |");
        }
        File.WriteAllText(Path.Combine(dir, "README.md"), manifest.ToString());
        Debug.Log($"[PlanetV6Capture] 树种近景 {seq} 张 → {dir}");
    }

    static int CountSpecies(TreeSpeciesId[] species, TreeSpeciesId target)
    {
        int c = 0;
        for (int i = 0; i < species.Length; i++) if (species[i] == target) c++;
        return c;
    }

    /// <summary>把机位抬到地表以上，避免镜头钻进山体/草里。</summary>
    /// <param name="camPos">期望机位（世界坐标）。</param>
    /// <param name="clearance">离地净空（米）。</param>
    /// <returns>抬高后的机位。</returns>
    static Vector3 ClampAboveGround(Vector3 camPos, float clearance)
    {
        Vector3 center = _planet.transform.position;
        Vector3 d = (camPos - center).normalized;
        int vi = _planet.FindNearestVertex(d);
        float groundR = _planet.radius;
        if (vi >= 0 && _planet.Elevation != null && vi < _planet.Elevation.Length)
            groundR += Mathf.Max(0f, _planet.Elevation[vi]);
        float camR = Vector3.Distance(camPos, center);
        if (camR < groundR + clearance) camPos = center + d * (groundR + clearance);
        return camPos;
    }

    /// <summary>生境图：森林全景（高空俯视）、林缘、河畔柳林、荒漠疏林。</summary>
    /// <param name="dir">输出目录。</param>
    static void ShootHabitatViews(string dir)
    {
        int n = _planet.TreeCount;
        if (n == 0) return;

        // 森林全景：取「邻居最多」的那棵树所在林心，抬高约 300m 俯视
        var allPos = new Vector3[n];
        for (int i = 0; i < n; i++) allPos[i] = _planet.TreeBaseWorldPosition(i);
        int stride = Mathf.Max(1, n / 700);
        int best = 0, bestScore = -1;
        for (int i = 0; i < n; i += stride)
        {
            int score = 0;
            for (int j = 0; j < n; j += stride)
            {
                if (i == j) continue;
                if ((allPos[j] - allPos[i]).sqrMagnitude < 120f * 120f) score++;
            }
            if (score > bestScore) { bestScore = score; best = i; }
        }

        Vector3 p = allPos[best];
        Vector3 up = _planet.TreeDirection(best);

        // 高空俯视：沿球面退 260m、离地 300m 往下看，整片森林的心密缘疏一眼可见
        Vector3 highCam = SurfaceCamera(p, 260f, 300f, 35f);
        ShootAt(Path.Combine(dir, "forest_overview.png"), highCam, p, up, 42f);

        // 林缘平视：地表退 170m、离地 38m
        Vector3 edgeCam = SurfaceCamera(p, 170f, 38f, 120f);
        ShootAt(Path.Combine(dir, "forest_edge.png"), edgeCam, p + up * 14f, up, 38f);

    }

    static int FindNearestSpeciesToWater(TreeSpeciesId target)
    {
        // 用成林势里的「近水」近似：取离海岸最近的同种树（_shoreDist 在该点附近最小）
        int n = _planet.TreeCount;
        int best = -1;
        float bestShore = float.MaxValue;
        for (int i = 0; i < n; i++)
        {
            if (_planet.TreeSpeciesAt(i) != target) continue;
            Vector3 d = _planet.TreeDirection(i);
            int vi = _planet.FindNearestVertex(d);
            if (vi < 0) continue;
            float shore = _planet.ShoreDistance != null ? _planet.ShoreDistance[vi] : 999f;
            if (shore < bestShore) { bestShore = shore; best = i; }
        }
        return best;
    }

    /// <summary>
    /// 围绕目标点换一个不被地形顶起来的机位：逐个方位试 8 次，挑「需要抬升最小」的方向。
    /// 荒漠/河畔的目标树常贴着小山，直接按原方位落机会钻进山体，被 ClampAboveGround 顶到几百米高，
    /// 结果画面里树只剩一个点。
    /// </summary>
    /// <param name="focus">取景目标（世界坐标）。</param>
    /// <param name="camPos">期望机位。</param>
    /// <param name="clearance">离地净空（米）。</param>
    /// <returns>调整后的机位。</returns>
    static Vector3 PlaceCameraAround(Vector3 focus, Vector3 camPos, float clearance)
    {
        Vector3 center = _planet.transform.position;
        Vector3 axis = (focus - center).normalized;
        Vector3 best = camPos;
        float bestLift = float.MaxValue;
        for (int k = 0; k < 8; k++)
        {
            Vector3 candidate = camPos;
            if (k > 0)
            {
                int step = (k + 1) / 2;
                float ang = (k % 2 == 1 ? 1f : -1f) * step * 45f;
                candidate = center + Quaternion.AngleAxis(ang, axis) * (camPos - center);
            }
            Vector3 d = (candidate - center).normalized;
            int vi = _planet.FindNearestVertex(d);
            float groundR = _planet.radius + (vi >= 0 && _planet.Elevation != null ? Mathf.Max(0f, _planet.Elevation[vi]) : 0f);
            float camR = Vector3.Distance(candidate, center);
            float lift = Mathf.Max(0f, groundR + clearance - camR);
            if (lift < bestLift) { bestLift = lift; best = candidate; }
            if (lift <= 0.5f) break;
        }
        return best;
    }

    /// <summary>
    /// 沿球面走到目标点外 distanceM 处、再抬到离地 heightM 的机位（不受山体高低影响）。
    /// 比「在切平面里加减向量」可靠：山地/丘陵上不会把机位顶到几百米高。
    /// </summary>
    /// <param name="focus">取景目标（世界坐标）。</param>
    /// <param name="distanceM">沿地表的大圆距离（米）。</param>
    /// <param name="heightM">离地高度（米）。</param>
    /// <param name="azimuthDeg">绕目标的方位角（度）。</param>
    /// <returns>机位世界坐标。</returns>
    static Vector3 SurfaceCamera(Vector3 focus, float distanceM, float heightM, float azimuthDeg)
    {
        Vector3 center = _planet.transform.position;
        Vector3 d = (focus - center).normalized;
        Vector3 t1 = Vector3.Cross(d, Mathf.Abs(d.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(d, t1).normalized;
        float ang = distanceM / Mathf.Max(1f, _planet.radius);

        // 优先用指定方位；若该方位地面明显更高（会顶到机位、把树挤到天边），
        // 就在 8 个方位里挑地面最低的一侧落脚，保证「树在近处」这件事优先于构图方位。
        Vector3 bestDir = Vector3.zero;
        float bestGround = float.MaxValue;
        for (int k = 0; k < 8; k++)
        {
            float az = (azimuthDeg + k * 45f) * Mathf.Deg2Rad;
            Vector3 tangent = t1 * Mathf.Cos(az) + t2 * Mathf.Sin(az);
            Vector3 dir = (d * Mathf.Cos(ang) + tangent * Mathf.Sin(ang)).normalized;
            int vi = _planet.FindNearestVertex(dir);
            float ground = vi >= 0 && _planet.Elevation != null ? Mathf.Max(0f, _planet.Elevation[vi]) : 0f;
            if (ground < bestGround) { bestGround = ground; bestDir = dir; }
            if (k == 0 && ground <= 0f) break;
        }
        return center + bestDir * (_planet.radius + bestGround + heightM);
    }

    static void ShootAt(string file, Vector3 camPos, Vector3 focus, Vector3 upHint, float fov)
    {
        camPos = PlaceCameraAround(focus, camPos, 2.0f);
        camPos = ClampAboveGround(camPos, 2.0f);
        _cam.fieldOfView = fov;
        _cam.transform.position = camPos;
        Vector3 fwd = (focus - camPos).normalized;
        Vector3 up = Vector3.ProjectOnPlane(upHint, fwd).normalized;
        if (up.sqrMagnitude < 1e-4f) up = Vector3.up;
        _cam.transform.rotation = Quaternion.LookRotation(fwd, up);
        AimSun((camPos - _planet.transform.position).normalized);
        Debug.Log($"[V6Shot] {Path.GetFileName(file)} dist={Vector3.Distance(camPos, focus):F1} " +
                  $"camR={Vector3.Distance(camPos, _planet.transform.position):F0} " +
                  $"focusR={Vector3.Distance(focus, _planet.transform.position):F0} " +
                  $"dot={Vector3.Dot((focus - camPos).normalized, _cam.transform.forward):F3}");
        Shoot(file, 0.95f);
    }

    static void Shoot(string file, float sunStrength)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
        if (file.Contains("PineOil") || file.Contains("forest_edge"))
            Debug.Log($"[V6Sun] {Path.GetFileName(file)} sunFound={_sun != null} " +
                      $"globalSunDir={Shader.GetGlobalVector("_SunDir")}");
        _cam.Render();
        RenderTexture.active = _rt;
        var tex = new Texture2D(ImageSize, ImageSize, TextureFormat.RGB24, false, false);
        tex.ReadPixels(new Rect(0, 0, ImageSize, ImageSize), 0, 0);
        tex.Apply();
        File.WriteAllBytes(file, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        RenderTexture.active = null;
        Debug.Log("[PlanetV6Capture] saved " + file);
        _ = sunStrength;
    }

    static void AimSun(Vector3 dir)
    {
        AimSun(dir, 0.52f);
    }

    static void AimSun(Vector3 dir, float upAmount)
    {
        if (_grassApply == null)
            _grassApply = typeof(GrassManager).GetMethod("ApplyMaterialProperties",
                System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        if (_sun == null) return;
        Vector3 sunPos = (dir + _cam.transform.right * -0.55f + _cam.transform.up * upAmount).normalized;
        _sun.transform.rotation = Quaternion.LookRotation(-sunPos);
        // 树木/草地着色器读的是全局 _SunDir（运行时由 PseudoSunLightManager 每帧写），
        // 批处理出图没有 LateUpdate，必须在这里补写，否则树永远是「夜侧纯黑剪影」。
        // GrassManager 是 [ExecuteAlways] 且会把序列化的 sunDirection 写进全局量，
        // 批处理出图必须同步它的字段，否则树的昼夜 shading 仍按场景默认方向算（背面全黑）。
        if (_grass == null) _grass = UnityEngine.Object.FindObjectOfType<GrassManager>();
        if (_grass != null)
        {
            _grass.sunDirection = sunPos;
            _grass.sunColor = new Color(1f, 0.97f, 0.90f, 1f);
            _grass.ambientColor = new Color(0.34f, 0.37f, 0.34f, 1f);
            _grassApply?.Invoke(_grass, null);
        }
        Shader.SetGlobalVector("_SunDir", sunPos);
        Shader.SetGlobalVector("_SunColor", new Vector4(1f, 0.97f, 0.90f, 1f));
        // 树冠是云团状球面，太阳高时侧面 N·L≈0；环境光太低会渲染成纯黑剪影，这里给足天空散射
        Shader.SetGlobalVector("_Ambient", new Vector4(0.34f, 0.37f, 0.34f, 1f));
        Shader.SetGlobalFloat("_ShadeNdlLow", -0.08f);
        Shader.SetGlobalFloat("_ShadeNdlHigh", 0.20f);
        Shader.SetGlobalFloat("_NightAmbFloor", 0.06f);
    }

    struct ViewSpec
    {
        public string name;
        public float horizontalDeg;
        public float verticalDeg;
        public ViewSpec(string n, float h, float v) { name = n; horizontalDeg = h; verticalDeg = v; }
    }
}
#endif
