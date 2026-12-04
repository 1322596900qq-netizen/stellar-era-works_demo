using System;
using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

/// <summary>
/// v3.12 PlayMode / 玩家包实机六视图。禁用镜头控制器，自建捕获相机 + 对准伪太阳。
/// 玩家包：-sixViewCapture [可选输出目录]
/// 注意：Build 默认首场景是 MainMenu，会自动切到 Demo4PlanetTerrain。
/// </summary>
public class Demo4SixViewCaptureRunner : MonoBehaviour
{
    const string Demo4SceneName = "Demo4PlanetTerrain";

    string _outDir;
    Action _onDone;
    bool _started;
    static bool _booted;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void BootFromCommandLine()
    {
        if (_booted) return;
        string[] args = Environment.GetCommandLineArgs();
        int idx = Array.FindIndex(args, a => string.Equals(a, "-sixViewCapture", StringComparison.OrdinalIgnoreCase));
        if (idx < 0) return;
        _booted = true;
        string outDir = (idx + 1 < args.Length && !args[idx + 1].StartsWith("-"))
            ? args[idx + 1]
            : Path.Combine(Application.dataPath, "..", "..", "..", "..", "..", "..", "art", "探索", "数字孪生v3.12");
        outDir = Path.GetFullPath(outDir);
        var go = new GameObject("__Demo4SixViewCaptureRunner");
        DontDestroyOnLoad(go);
        go.AddComponent<Demo4SixViewCaptureRunner>().Init(outDir, () =>
        {
            Debug.Log("[Demo4SixViewCaptureRunner] player capture done, quitting");
            Application.Quit();
        });
    }

    public void Init(string outDir, Action onDone)
    {
        _outDir = outDir;
        _onDone = onDone;
        DontDestroyOnLoad(gameObject);
        StartCoroutine(Run());
    }

    IEnumerator Run()
    {
        if (_started) yield break;
        _started = true;

        // Build 首场景是 MainMenu：显式切到 Demo4
        if (FindObjectOfType<PlanetManager>() == null)
        {
            Debug.Log("[Demo4SixViewCaptureRunner] loading " + Demo4SceneName);
            var op = SceneManager.LoadSceneAsync(Demo4SceneName, LoadSceneMode.Single);
            if (op == null)
            {
                Debug.LogError("[Demo4SixViewCaptureRunner] cannot load scene " + Demo4SceneName);
                Finish();
                yield break;
            }
            while (!op.isDone) yield return null;
            yield return null;
            yield return null;
        }

        PlanetManager planet = null;
        float wait = 0f;
        while (planet == null && wait < 60f)
        {
            planet = FindObjectOfType<PlanetManager>();
            wait += Time.unscaledDeltaTime;
            yield return null;
        }
        if (planet == null)
        {
            Debug.LogError("[Demo4SixViewCaptureRunner] PlanetManager missing after load");
            Finish();
            yield break;
        }

        wait = 0f;
        while (!planet.IsBuilt && wait < 180f)
        {
            wait += Time.unscaledDeltaTime;
            yield return null;
        }
        if (!planet.IsBuilt)
        {
            Debug.LogError("[Demo4SixViewCaptureRunner] planet build timeout");
            Finish();
            yield break;
        }

        for (int i = 0; i < 90; i++) yield return null;
        yield return new WaitForSecondsRealtime(2.5f);

        HideHud();
        DisableCameraControllers();

        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowDistance = planet.radius * 3.5f;
        QualitySettings.shadowCascades = 4;
        QualitySettings.shadowResolution = ShadowResolution.VeryHigh;

        var trees = planet.transform.Find("Trees");
        if (trees != null)
        {
            var mr = trees.GetComponent<MeshRenderer>();
            if (mr != null)
            {
                mr.shadowCastingMode = ShadowCastingMode.On;
                mr.receiveShadows = true;
            }
        }

        Directory.CreateDirectory(_outDir);
        Debug.Log($"[Demo4SixViewCaptureRunner] trees={planet.TreeCount} out={_outDir}");

        var capGo = new GameObject("__CaptureCam");
        var cam = capGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.Skybox;
        cam.backgroundColor = new Color(0.01f, 0.02f, 0.05f);
        cam.fieldOfView = 39.6f;
        cam.nearClipPlane = 0.5f;
        cam.farClipPlane = 160000f;
        cam.depthTextureMode = DepthTextureMode.Depth;
        cam.allowHDR = true;
        cam.allowMSAA = true;
        if (Camera.main != null)
        {
            cam.clearFlags = Camera.main.clearFlags;
            // 拷贝天空/大气相关：优先用主相机背景
        }

        var rt = new RenderTexture(1280, 1280, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4;
        rt.Create();
        cam.targetTexture = rt;

        float dist = planet.radius * 3.6f;
        var body = planet.transform;
        var sun = FindObjectOfType<PseudoSunLightManager>();
        var sunLight = sun != null ? sun.GetComponent<Light>() : FindObjectOfType<Light>();

        var views = new[]
        {
            ("front", 0f, 0f),
            ("left", -90f, 0f),
            ("right", 90f, 0f),
            ("back", 180f, 0f),
            ("top", 0f, 90f),
            ("bottom", 0f, -90f),
        };

        foreach (var v in views)
        {
            float h = v.Item2 * Mathf.Deg2Rad;
            float p = v.Item3 * Mathf.Deg2Rad;
            Vector3 localDir = new Vector3(Mathf.Cos(p) * Mathf.Sin(h), Mathf.Sin(p), Mathf.Cos(p) * Mathf.Cos(h));
            Vector3 localUp = Mathf.Abs(localDir.y) > 0.98f ? new Vector3(0f, 0f, 1f) : new Vector3(0f, 1f, 0f);
            Vector3 worldDir = body.TransformDirection(localDir).normalized;
            Vector3 worldUp = body.TransformDirection(localUp).normalized;
            cam.transform.position = body.position + worldDir * dist;
            cam.transform.rotation = Quaternion.LookRotation(-worldDir, worldUp);
            cam.fieldOfView = 39.6f;
            AimSun(sun, sunLight, cam, worldDir);
            yield return null;
            yield return null;
            yield return null;
            cam.Render();
            SaveRt(rt, Path.Combine(_outDir, $"unity_view_{v.Item1}_{Mathf.RoundToInt(v.Item2)}_{Mathf.RoundToInt(v.Item3)}.png"));
            yield return null;
        }

        yield return ShootCloseup(cam, rt, planet, sun, sunLight, TreeBiomeMask.Mountain, "closeup_forest.png", 220f, 28f, 50f);
        yield return ShootCloseup(cam, rt, planet, sun, sunLight, TreeBiomeMask.Plain, "closeup_plain.png", 180f, 26f, 52f);
        yield return ShootCloseup(cam, rt, planet, sun, sunLight, TreeBiomeMask.Riparian, "closeup_riparian.png", 160f, 24f, 52f);

        cam.targetTexture = null;
        rt.Release();
        Destroy(rt);
        Destroy(capGo);

        Debug.Log("[Demo4SixViewCaptureRunner] done");
        Finish();
    }

    IEnumerator ShootCloseup(Camera cam, RenderTexture rt, PlanetManager planet, PseudoSunLightManager sun, Light sunLight,
        TreeBiomeMask habitat, string file, float height, float tiltDeg, float fov)
    {
        int idx = FindHabitat(planet, habitat);
        if (idx < 0)
        {
            Debug.LogWarning("[Demo4SixViewCaptureRunner] no tree for " + habitat);
            yield break;
        }

        Vector3 localDir = planet.TreeDirection(idx);
        Vector3 n = planet.transform.TransformDirection(localDir).normalized;
        float elev = 0f;
        try { elev = planet.SampleElevation(localDir); } catch { elev = 2f; }
        Vector3 surface = planet.transform.position + n * (planet.radius + Mathf.Max(elev, 1f));

        Vector3 t = Vector3.Cross(cam.transform.up, n);
        if (t.sqrMagnitude < 1e-6f) t = Vector3.Cross(Vector3.up, n);
        if (t.sqrMagnitude < 1e-6f) t = Vector3.right;
        t.Normalize();
        float tilt = tiltDeg * Mathf.Deg2Rad;
        cam.transform.position = surface + n * height + t * (height * Mathf.Tan(tilt));
        Vector3 look = (surface - n * 2f - cam.transform.position).normalized;
        cam.transform.rotation = Quaternion.LookRotation(look, n);
        cam.fieldOfView = fov;
        AimSun(sun, sunLight, cam, n);
        Debug.Log($"[Demo4SixViewCaptureRunner] closeup {habitat} species={planet.TreeSpeciesAt(idx)}");
        yield return null;
        yield return null;
        yield return null;
        cam.Render();
        SaveRt(rt, Path.Combine(_outDir, file));
    }

    static void AimSun(PseudoSunLightManager sunMgr, Light sunLight, Camera cam, Vector3 focusDir)
    {
        if (sunMgr != null)
        {
            // 让伪太阳按「镜头左上方」给光，保证六视图都有受光面
            Vector3 sunDir = (focusDir + cam.transform.right * -0.55f + cam.transform.up * 0.72f).normalized;
            sunMgr.Apply(sunDir);
        }
        else if (sunLight != null)
        {
            Vector3 sunPos = (focusDir + cam.transform.right * -0.55f + cam.transform.up * 0.72f).normalized;
            sunLight.transform.rotation = Quaternion.LookRotation(-sunPos);
        }
    }

    static int FindHabitat(PlanetManager planet, TreeBiomeMask habitat)
    {
        // 抽样估邻居密度，避免 O(n²) 卡死
        int best = -1;
        int bestNeighbors = -1;
        float bestLat = 99f;
        int n = planet.TreeCount;
        int step = Mathf.Max(1, n / 800);
        for (int i = 0; i < n; i += step)
        {
            if (planet.TreeHabitatAt(i) != habitat) continue;
            Vector3 d = planet.TreeDirection(i);
            float lat = Mathf.Abs(Mathf.Asin(Mathf.Clamp(d.y, -1f, 1f)) * Mathf.Rad2Deg);
            int neighbors = 0;
            for (int j = 0; j < n; j += step * 2)
            {
                if (i == j) continue;
                if (planet.TreeHabitatAt(j) != habitat) continue;
                float ang = Vector3.Angle(d, planet.TreeDirection(j));
                float arc = ang * Mathf.Deg2Rad * planet.radius;
                if (arc < 45f) neighbors++;
                if (neighbors > 8) break;
            }
            if (neighbors > bestNeighbors || (neighbors == bestNeighbors && lat < bestLat))
            {
                bestNeighbors = neighbors;
                bestLat = lat;
                best = i;
            }
        }
        return best;
    }

    static void SaveRt(RenderTexture rt, string path)
    {
        RenderTexture.active = rt;
        var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
        tex.Apply();
        RenderTexture.active = null;
        File.WriteAllBytes(path, tex.EncodeToPNG());
        Destroy(tex);
        Debug.Log("[Demo4SixViewCaptureRunner] wrote " + path);
    }

    void Finish()
    {
        _onDone?.Invoke();
        Destroy(gameObject);
    }

    static void HideHud()
    {
        foreach (var p in FindObjectsOfType<MonoBehaviour>())
        {
            string n = p.GetType().Name;
            if (n == "Demo4PlanetPage" || n.EndsWith("Overlay"))
                p.enabled = false;
        }
    }

    static void DisableCameraControllers()
    {
        foreach (var p in FindObjectsOfType<MonoBehaviour>())
        {
            string n = p.GetType().Name;
            if (n.Contains("PlanetCamera") || n.Contains("CameraInput") || n.Contains("EarthOrientation"))
                p.enabled = false;
        }
    }
}
