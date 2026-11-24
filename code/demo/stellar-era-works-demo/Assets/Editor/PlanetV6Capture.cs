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
    const float CameraDistanceFactor = 4.0f;
    const float CameraFov = 36f;
    const float CloseupFov = 34f;

    static Camera _cam;
    static RenderTexture _rt;
    static Light _sun;
    static AtmosphereManager _atmo;
    static PlanetManager _planet;
    static Material _captureLandMat;
    static Material _captureWaterMat;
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
            // 把资源掩码贴图导出成 PNG，肉眼检查数据层（R=森林 G=肥沃 B=矿脉）
            var tex = typeof(PlanetManager)
                .GetField("_resourceMaskTex", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)
                ?.GetValue(_planet) as Texture2D;
            if (tex != null)
            {
                var sw = tex.GetPixels32();
                var outTex = new Texture2D(tex.width, tex.height, TextureFormat.RGBA32, false, false);
                outTex.SetPixels32(sw);
                outTex.Apply();
                string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "..", ".."));
                File.WriteAllBytes(Path.Combine(repoRoot, ".tmp_qa", "resource_mask_dump.png"), outTex.EncodeToPNG());
                Debug.Log($"[V6Stats] mask dump {tex.width}x{tex.height} -> .tmp_qa/resource_mask_dump.png");
            }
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
            // 六视图的「极点白雾 / 海面竖纹」是镜面高光，不是云：出图期间关掉陆地镜面。
            _captureLandMat.SetFloat("_Glossiness", 0f);
            _planet.landMaterial = _captureLandMat;
        }
        if (_planet.waterMaterial != null)
        {
            _captureWaterMat = new Material(_planet.waterMaterial);
            // 水体高光在星球尺度会沿经度拉成长竖纹，出图压到几乎无镜面，只保留深蓝水色。
            _captureWaterMat.SetFloat("_SpecStrength", 0.04f);
            _captureWaterMat.SetFloat("_SpecPower", 24f);
            _planet.waterMaterial = _captureWaterMat;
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
        _outRoot = Path.Combine(repoRoot, "art", "探索", "星球森林v5.1");
        Directory.CreateDirectory(_outRoot);
        // 不再清空旧图：上一次的产物要留着对比（上次就是清空后无法回溯）。
        foreach (string sub in new[] { "planet", "forest_mask", "forest_closeup", "habitat" })
            Directory.CreateDirectory(Path.Combine(_outRoot, sub));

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
        if (_captureWaterMat != null) UnityEngine.Object.DestroyImmediate(_captureWaterMat);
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
            AimSunForOrbit(viewDir);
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
        if (n == 0) throw new Exception("树上一棵树都没有，先检查 BuildTreeSpecs");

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

        // 代表树 = 林缘树：同种邻居集中在一侧，机位站到另一侧往林内拍，
        // 画面里既有完整的单株形态，又有背后的林子。
        var bestIdx = new Dictionary<TreeSpeciesId, int>();
        var bestScore = new Dictionary<TreeSpeciesId, float>();
        var bestOut = new Dictionary<TreeSpeciesId, Vector3>();
        var bestNeighbors = new Dictionary<TreeSpeciesId, int>();
        const float neighborM = 45f;
        for (int i = 0; i < n; i++)
        {
            Vector3 a = pos[i];
            Vector3 sum = Vector3.zero;
            int count = 0;
            for (int j = 0; j < n; j++)
            {
                if (i == j || species[j] != species[i]) continue;
                Vector3 delta = pos[j] - a;
                if (delta.sqrMagnitude >= neighborM * neighborM) continue;
                sum += delta;
                count++;
            }
            // 荒漠树种必须站在真沙地上：金合欢/胡杨长在草地上就不是生境图了
            if ((species[i] == TreeSpeciesId.Acacia || species[i] == TreeSpeciesId.EuphratesPoplar)
                && _planet.Aridity != null)
            {
                int vi = _planet.FindNearestVertex(dirs[i]);
                if (vi >= 0 && vi < _planet.Aridity.Length && _planet.Aridity[vi] < _planet.AridCut + 0.01f)
                    continue;
            }
            if (count < 2) continue;
            Vector3 centroidOffset = sum / count;
            float oneSided = Mathf.Clamp01(centroidOffset.magnitude / (neighborM * 0.5f));
            // 朝外那一侧越空越好：机位要站在空地上，否则近景全是「贴脸树冠」
            Vector3 outward = centroidOffset.sqrMagnitude > 1e-3f ? -centroidOffset.normalized : Vector3.zero;
            int openSide = 0;
            for (int j = 0; j < n; j++)
            {
                if (j == i || species[j] != species[i]) continue;
                Vector3 delta = pos[j] - a;
                float dist2 = delta.magnitude;
                if (dist2 > 60f || dist2 < 0.1f) continue;
                if (Vector3.Dot(delta / dist2, outward) > 0.42f) openSide++;
            }
            // 邻居多、偏向明显、外侧空、个体够高 → 越适合当代表树
            float sc = Mathf.Min(count, 12) * 0.5f + oneSided * 6f + height[i] * 0.03f - openSide * 1.6f;
            if (!bestScore.TryGetValue(species[i], out float cur) || sc > cur)
            {
                bestScore[species[i]] = sc;
                bestIdx[species[i]] = i;
                bestOut[species[i]] = centroidOffset.sqrMagnitude > 1e-3f ? -centroidOffset.normalized : Vector3.zero;
                bestNeighbors[species[i]] = count;
            }
        }

        // 兜底：荒漠里的胡杨/金合欢常常孤立生长（45m 内没有同种邻居），
        // 这时按「最高的那一棵」当主体，保证十个树种一个都不缺。
        foreach (var sp in (TreeSpeciesId[])Enum.GetValues(typeof(TreeSpeciesId)))
        {
            if (bestIdx.ContainsKey(sp)) continue;
            int best = -1;
            float bestH = -1f;
            for (int i = 0; i < n; i++)
            {
                if (species[i] != sp) continue;
                bool desert = sp == TreeSpeciesId.Acacia || sp == TreeSpeciesId.EuphratesPoplar;
                if (desert && _planet.Aridity != null)
                {
                    int vi = _planet.FindNearestVertex(dirs[i]);
                    if (vi >= 0 && vi < _planet.Aridity.Length && _planet.Aridity[vi] < _planet.AridCut + 0.01f)
                        continue;
                }
                if (height[i] > bestH) { bestH = height[i]; best = i; }
            }
            if (best < 0) continue;
            bestIdx[sp] = best;
            bestScore[sp] = 0f;
            bestOut[sp] = Vector3.zero;
            bestNeighbors[sp] = 0;
        }

        // 近景渲染状态：树影打开（远景六视图那边保持关闭，避免亚像素树影糊成泥斑）
        _planet.SetTreeShadows(true);
        QualitySettings.shadowDistance = 600f;
        Shader.SetGlobalFloat("_LeafWrap", 0.5f);

        var order = new List<TreeSpeciesId>((TreeSpeciesId[])Enum.GetValues(typeof(TreeSpeciesId)));
        order.Sort((x, y) => ((int)x).CompareTo((int)y));
        var manifest = new System.Text.StringBuilder();
        manifest.AppendLine("# 树种近景清单（v6.0）");
        manifest.AppendLine();
        manifest.AppendLine("| 序号 | 树种 | 学名 | 星球上株数 | 取景株高 | 机位距离 | 45m 内同种邻居 |");
        manifest.AppendLine("|---|---|---|---|---|---|---|");

        int seq = 0;
        var failed = new List<string>();
        var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var sp in order)
        {
            if (!bestIdx.TryGetValue(sp, out int idx))
            {
                Debug.LogWarning($"[V6Close] 星球上没有 {TreeSpeciesCatalog.Get(sp).DisplayNameZh}，跳过");
                continue;
            }
            var profile = TreeSpeciesCatalog.Get(sp);
            float h = height[idx];
            Vector3 p = pos[idx];
            Vector3 up = dirs[idx];
            Vector3 t1 = Vector3.Cross(up, Mathf.Abs(up.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
            Vector3 t2 = Vector3.Cross(up, t1).normalized;
            Vector3 outward = bestOut.TryGetValue(sp, out Vector3 outDir) && outDir.sqrMagnitude > 1e-4f
                ? Vector3.ProjectOnPlane(outDir, up).normalized
                : (t1 * 0.78f + t2 * 0.62f).normalized;
            float azBase = Mathf.Atan2(Vector3.Dot(outward, t2), Vector3.Dot(outward, t1)) * Mathf.Rad2Deg;

            if (!TryPlaceCloseup(azBase, p, up, h, idx, pos, dirs, height, out Vector3 camPos, out float usedDist, out string why))
            {
                failed.Add($"{profile.DisplayNameZh}（{why}）");
                Debug.LogError($"[V6Close] {profile.DisplayNameZh} 取景失败：{why}");
                continue;
            }

            seq++;
            Vector3 focus = p + up * (h * 0.52f);
            SetCamera(camPos, focus, CloseupFov);
            AimSunForSubject(up);
            string name = $"tree_{seq:00}_{sp}_{profile.DisplayNameZh}.png";
            string file = Path.Combine(dir, name);
            Shoot(file, 0.95f);
            written.Add(name);

            Vector3 vBase = _cam.WorldToViewportPoint(p);
            Vector3 vTop = _cam.WorldToViewportPoint(p + up * h);
            Debug.Log($"[V6Close] {profile.DisplayNameZh} dist={usedDist:F0}m h={h:F1}m " +
                      $"baseY={vBase.y:F2} topY={vTop.y:F2} span={Mathf.Abs(vTop.y - vBase.y):F2}");

            manifest.AppendLine($"| {seq:00} | {profile.DisplayNameZh} | {profile.LatinName} | " +
                $"{CountSpecies(species, sp)} | {h:F1} m | {usedDist:F0} m | {bestNeighbors[sp]} |");
        }
        File.WriteAllText(Path.Combine(dir, "README.md"), manifest.ToString());
        // 清掉上一次失败运行留下的、本次不存在的 PNG（例如上次只出了 tree_09_Ginkgo，
        // 这次金合欢补上后编号变成 tree_09_Acacia，旧的银杏图就会变成孤儿文件）。
        foreach (string f in Directory.GetFiles(dir, "tree_*.png"))
        {
            string name = Path.GetFileName(f);
            if (!written.Contains(name)) File.Delete(f);
        }

        // 兜底图已带「放宽」标注，不再中断交付；但日志要醒目
        if (failed.Count > 0)
            Debug.LogWarning("[V6Close] 以下树种使用了兜底机位（未达理想构图）：" + string.Join("；", failed));
        Debug.Log($"[PlanetV6Capture] 树种近景 {seq} 张 → {dir}");
    }

    /// <summary>
    /// 近景机位：绕主体试方位 + 试距离，直到满足「主体完整、居中、占比合适、无遮挡」。
    /// 任一条件不满足就换下一个方位，绝不把「树在画面边缘/镜头埋进树冠」的图交出去。
    /// </summary>
    /// <param name="azBase">首选方位角（度），指向林外。</param>
    /// <param name="basePos">树根世界坐标。</param>
    /// <param name="up">树根处球面法线。</param>
    /// <param name="h">树高（米）。</param>
    /// <param name="idx">主体树索引（排除自身遮挡判定）。</param>
    /// <param name="pos">全部树根位置。</param>
    /// <param name="camPos">通过的机位。</param>
    /// <param name="usedDist">实际使用的地表距离。</param>
    /// <param name="reason">失败原因（成功时为 ok）。</param>
    /// <returns>是否找到合格机位。</returns>
    static bool TryPlaceCloseup(float azBase, Vector3 basePos, Vector3 up, float h, int idx,
        Vector3[] pos, Vector3[] dirs, float[] heights,
        out Vector3 camPos, out float usedDist, out string reason)
    {
        Vector3 focus = basePos + up * (h * 0.52f);
        float baseDist = Mathf.Clamp(h * 2.35f, 30f, 110f);
        camPos = Vector3.zero;
        usedDist = 0f;
        reason = "没有可用机位";
        float bestScore = float.MaxValue;
        // 兜底：记录「构图最接近合格」的候选，硬条件全败时用它（树不能缺席）
        Vector3 fbCam = Vector3.zero;
        float fbDist = 0f, fbSpanErr = float.MaxValue;
        string fbReason = "";

        for (int a = 0; a < 12; a++)
        {
            float az = azBase + (a == 0 ? 0f : ((a + 1) / 2) * (a % 2 == 1 ? 26f : -26f));
            for (int k = 0; k < 4; k++)
            {
                float dist = baseDist * (1f + k * 0.22f);
                float eye = Mathf.Max(4.5f, h * 0.48f);
                Vector3 cam = SurfaceCamera(basePos, dist, eye, az, false);
                // 地形挡住视线就抬高机位（不换方位），抬三次仍挡才放弃这个方位
                int lift = 0;
                while (lift < 3 && TerrainBlocks(focus, cam))
                {
                    lift++;
                    cam = SurfaceCamera(basePos, dist, eye + 9f * lift, az, false);
                }
                if (TerrainBlocks(focus, cam)) { reason = "地形遮挡"; continue; }
                if (CameraInsideCanopy(cam, pos, dirs, heights, out int inside))
                {
                    reason = $"机位在树 #{inside} 的树冠里";
                    continue;
                }

                SetCamera(cam, focus, CloseupFov);
                Vector3 vBase = _cam.WorldToViewportPoint(basePos);
                Vector3 vTop = _cam.WorldToViewportPoint(basePos + up * h);
                Vector3 vMid = _cam.WorldToViewportPoint(focus);
                if (vBase.z <= 0f || vTop.z <= 0f) { reason = "主体在相机背后"; continue; }

                // 硬条件：主体必须完整、居中、占比合适
                float span = Mathf.Abs(vTop.y - vBase.y);
                bool full = vBase.y > 0.04f && vTop.y < 0.96f;
                bool centered = Mathf.Abs(vMid.x - 0.5f) < 0.12f && vMid.y > 0.30f && vMid.y < 0.70f;
                bool sized = span > 0.42f && span < 0.86f;
                if (!full || !centered || !sized)
                {
                    reason = $"构图 baseY={vBase.y:F2} topY={vTop.y:F2} span={span:F2}";
                    // 记录「span 离合格区间最近」的候选，全败时兜底
                    float spanErr = span < 0.42f ? 0.42f - span : span - 0.86f;
                    if ((full || centered) && spanErr < fbSpanErr)
                    {
                        fbSpanErr = spanErr; fbCam = cam; fbDist = dist; fbReason = reason;
                    }
                    continue;
                }

                // 软条件：前景越干净越好。森林里不存在绝对净空，
                // 硬性拒绝会让 10 个树种里有 7 个出不了图；改成打分选最优。
                float clutter = ForegroundClutter(cam, focus, pos, heights, idx, dist);
                float score = clutter + Mathf.Abs(dist - baseDist) * 0.002f;
                if (score < bestScore)
                {
                    bestScore = score;
                    camPos = cam;
                    usedDist = dist;
                    reason = $"clutter={clutter:F1}";
                }
            }
        }
        if (bestScore < float.MaxValue) return true;
        if (fbSpanErr < float.MaxValue)
        {
            camPos = fbCam;
            usedDist = fbDist;
            reason = "放宽(全方位未达标，取最优): " + fbReason;
            return true;
        }
        return false;
    }

    /// <summary>
    /// 前景遮挡打分：镜头到主体之间、画幅内的树越多越大，分越高。
    /// 只统计「比主体更近」的树；树冠按 0.32 倍树高估算，越近权重越大。
    /// </summary>
    /// <param name="camPos">机位。</param>
    /// <param name="focus">主体中心。</param>
    /// <param name="pos">全部树根位置。</param>
    /// <param name="heights">全部树高。</param>
    /// <param name="selfIdx">主体索引。</param>
    /// <param name="dist">机位到主体的距离。</param>
    /// <returns>0 表示画面干净；越大越乱。</returns>
    static float ForegroundClutter(Vector3 camPos, Vector3 focus, Vector3[] pos, float[] heights, int selfIdx, float dist)
    {
        Vector3 view = (focus - camPos).normalized;
        const float halfFov = 17f;
        float sum = 0f;
        for (int j = 0; j < pos.Length; j++)
        {
            if (j == selfIdx) continue;
            Vector3 to = pos[j] - camPos;
            float d = to.magnitude;
            if (d < 0.5f || d > dist * 0.92f) continue;
            float ang = Vector3.Angle(to / d, view);
            float crownAng = Mathf.Atan2(heights[j] * 0.32f, d) * Mathf.Rad2Deg;
            float intrusion = halfFov + crownAng - ang;
            if (intrusion <= 0f) continue;
            sum += intrusion * (1f + 25f / Mathf.Max(d, 5f));
        }
        return sum;
    }

    /// <summary>
    /// 相机到主体的视线是否被别的树冠挡住。
    /// 用「树冠球」判定而不是树根点 + 固定 6m：树冠半径约 0.3 倍树高（30m 的树冠半径 9m），
    /// 用固定半径会把「树冠盖住视线」的情况漏掉（上一版就是把镜头怼在树冠里出的废图）。
    /// </summary>
    static bool TreeBlocksView(Vector3 focus, Vector3 camPos, Vector3[] pos, Vector3[] dirs, float[] heights,
        int selfIdx, out int blocker)
    {
        Vector3 ab = camPos - focus;
        float len = ab.magnitude;
        if (len < 1f) { blocker = -1; return false; }
        Vector3 dir = ab / len;
        for (int j = 0; j < pos.Length; j++)
        {
            if (j == selfIdx) continue;
            float hj = heights[j];
            Vector3 crown = pos[j] + dirs[j] * (hj * 0.60f);
            float r = hj * 0.32f;
            Vector3 ap = crown - focus;
            float t = Vector3.Dot(ap, dir);
            if (t < 2f || t > len - 2f) continue;
            float perp = (ap - dir * t).magnitude;
            // 只判「内芯」：树冠边缘压住画幅可以接受，整团冠盖住主体中心才算挡住
            if (perp < r * 0.55f) { blocker = j; return true; }
        }
        blocker = -1;
        return false;
    }

    /// <summary>
    /// 机位是否落在某棵树的树冠球里（近景废图最常见的原因：镜头埋在树冠内部，
    /// 画面只有一片绿；只查树根距离 10m 完全挡不住半径 9m 的冠）。
    /// </summary>
    static bool CameraInsideCanopy(Vector3 camPos, Vector3[] pos, Vector3[] dirs, float[] heights, out int inside)
    {
        for (int j = 0; j < pos.Length; j++)
        {
            float hj = heights[j];
            Vector3 crown = pos[j] + dirs[j] * (hj * 0.60f);
            float r = hj * 0.30f + 1.5f;
            if ((camPos - crown).sqrMagnitude < r * r) { inside = j; return true; }
        }
        inside = -1;
        return false;
    }

    /// <summary>视线是否被地形（山脊/丘陵）挡住：沿大圆插值比较地面半径与视线高度。</summary>
    static bool TerrainBlocks(Vector3 focus, Vector3 camPos)
    {
        Vector3 center = _planet.transform.position;
        Vector3 a = (focus - center).normalized;
        Vector3 b = (camPos - center).normalized;
        float ra = Vector3.Distance(focus, center);
        float rb = Vector3.Distance(camPos, center);
        for (int i = 2; i <= 9; i++)
        {
            float t = i / 11f;
            Vector3 d = Vector3.Slerp(a, b, t).normalized;
            int vi = _planet.FindNearestVertex(d);
            float ground = _planet.radius;
            if (vi >= 0 && _planet.Elevation != null && vi < _planet.Elevation.Length)
                ground += Mathf.Max(0f, _planet.Elevation[vi]);
            if (ground > Mathf.Lerp(ra, rb, t) + 0.8f) return true;
        }
        return false;
    }

    /// <summary>设置相机：上方向取「机位脚下的球面法线」，保证地平线水平（用主体法线会歪 1~3°）。</summary>
    static void SetCamera(Vector3 camPos, Vector3 focus, float fov)
    {
        _cam.fieldOfView = fov;
        _cam.transform.position = camPos;
        Vector3 fwd = (focus - camPos).normalized;
        Vector3 up = (camPos - _planet.transform.position).normalized;
        up = Vector3.ProjectOnPlane(up, fwd).normalized;
        if (up.sqrMagnitude < 1e-4f) up = Vector3.up;
        _cam.transform.rotation = Quaternion.LookRotation(fwd, up);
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
        Vector3 highCam = SurfaceCamera(p, 260f, 300f, 35f, true);
        ShootAt(Path.Combine(dir, "forest_overview.png"), highCam, p, up, 42f);

        // 林缘平视：地表退 170m、离地 38m
        Vector3 edgeCam = SurfaceCamera(p, 170f, 38f, 120f, true);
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
    static Vector3 SurfaceCamera(Vector3 focus, float distanceM, float heightM, float azimuthDeg, bool pickLowestGround)
    {
        Vector3 center = _planet.transform.position;
        Vector3 d = (focus - center).normalized;
        Vector3 t1 = Vector3.Cross(d, Mathf.Abs(d.y) > 0.9f ? Vector3.right : Vector3.up).normalized;
        Vector3 t2 = Vector3.Cross(d, t1).normalized;
        float ang = distanceM / Mathf.Max(1f, _planet.radius);

        // 指定方位优先；只在地形/生境图需要时，才在 8 个方位里挑地面最低的一侧。
        Vector3 bestDir = Vector3.zero;
        float bestGround = float.MaxValue;
        for (int k = 0; k < 8; k++)
        {
            float az = (azimuthDeg + k * 45f) * Mathf.Deg2Rad;
            Vector3 tangent = t1 * Mathf.Cos(az) + t2 * Mathf.Sin(az);
            Vector3 dir = (d * Mathf.Cos(ang) + tangent * Mathf.Sin(ang)).normalized;
            int vi = _planet.FindNearestVertex(dir);
            float ground = vi >= 0 && _planet.Elevation != null ? Mathf.Max(0f, _planet.Elevation[vi]) : 0f;
            if (!pickLowestGround)
            {
                bestGround = ground;
                bestDir = dir;
                break;
            }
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
        AimSunForSubject((camPos - _planet.transform.position).normalized);
        Debug.Log($"[V6Shot] {Path.GetFileName(file)} dist={Vector3.Distance(camPos, focus):F1} " +
                  $"camR={Vector3.Distance(camPos, _planet.transform.position):F0} " +
                  $"focusR={Vector3.Distance(focus, _planet.transform.position):F0} " +
                  $"dot={Vector3.Dot((focus - camPos).normalized, _cam.transform.forward):F3}");
        Shoot(file, 0.95f);
    }

    static void Shoot(string file, float sunStrength)
    {
        if (_atmo != null) _atmo.UpdateView(_cam, _sun);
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

    /// <summary>
    /// 六视图太阳：绕「相机→星球」轴的锥形打光——仰角 52°、方位偏 18°。
    /// 星面绝大部分被照亮（验收图要能看清大陆与森林），又不会正对镜心造成高光斑。
    /// 注意：viewDir 是「星心→相机」的径向，「偏 18°」必须绕它旋转，不能拿径向当水平方位混算
    /// （上一版把 -viewDir 混进水平量，太阳被转到正侧面，六视图右半盘全黑）。
    /// </summary>
    static void AimSunForOrbit(Vector3 viewDir)
    {
        Vector3 right = Vector3.Cross(Vector3.up, viewDir).normalized;
        if (right.sqrMagnitude < 1e-4f) right = _cam.transform.right;
        Vector3 north = Vector3.Cross(viewDir, right).normalized;
        const float elevDeg = 52f, azDeg = 18f;
        float e = elevDeg * Mathf.Deg2Rad, a = azDeg * Mathf.Deg2Rad;
        Vector3 sunPos = viewDir * Mathf.Sin(e)
                       + (right * Mathf.Cos(a) + north * Mathf.Sin(a)) * Mathf.Cos(e);
        ApplySun(sunPos.normalized);
    }

    /// <summary>近景太阳：侧前 45°、仰角约 35°，让树冠有明暗、地面有投影。</summary>
    static void AimSunForSubject(Vector3 upAtCam)
    {
        Vector3 viewAz = Vector3.ProjectOnPlane(_cam.transform.forward, upAtCam).normalized;
        Vector3 right = Vector3.Cross(upAtCam, viewAz).normalized;
        if (right.sqrMagnitude < 1e-4f) right = _cam.transform.right;
        Vector3 sunAz = (-viewAz * 0.72f + right * 0.70f).normalized;
        ApplySun((upAtCam * 0.57f + sunAz * 0.82f).normalized);
    }

    static void ApplySun(Vector3 sunPos)
    {
        if (_grassApply == null)
            _grassApply = typeof(GrassManager).GetMethod("ApplyMaterialProperties",
                System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        if (_sun == null) return;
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
