#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using SteamTrain.Core;
using SteamTrain.UnityView;

/// <summary>
/// 蒸汽火车 v2.1（港口 + 机场）批处理截图：
/// 进 PlayMode 让导演/列车真实运行若干秒，再切机位逐张渲染 1600×900 PNG。
/// 用法：Tuanjie.exe -batchmode -quit -executeMethod SteamTrainV21Capture.Run -projectPath &lt;proj&gt;
/// </summary>
[InitializeOnLoad]
public static class SteamTrainV21Capture
{
    const string ScenePath = "Assets/Scenes/SteamTrainDemo.unity";
    const string KeyArmed = "SteamTrainV21Capture_Armed";
    const string KeyOut = "SteamTrainV21Capture_Out";

    static SteamTrainV21Capture()
    {
        EditorApplication.playModeStateChanged -= OnPlayModeChanged;
        EditorApplication.playModeStateChanged += OnPlayModeChanged;
    }

    [MenuItem("Stellar Era/SteamTrain v2.1 港口机场截图")]
    public static void Run()
    {
        string outDir = ResolveOutDir();
        Directory.CreateDirectory(outDir);
        SessionState.SetBool(KeyArmed, true);
        SessionState.SetString(KeyOut, outDir);
        Debug.Log("[SteamTrainV21Capture] out=" + outDir);

        EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        EditorApplication.isPlaying = true;
    }

    static void OnPlayModeChanged(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        if (!SessionState.GetBool(KeyArmed, false)) return;
        SessionState.SetBool(KeyArmed, false);

        var go = new GameObject("__SteamTrainV21CaptureRunner");
        var runner = go.AddComponent<SteamTrainV21CaptureRunner>();
        runner.Init(SessionState.GetString(KeyOut, ResolveOutDir()), () =>
        {
            EditorApplication.delayCall += () =>
            {
                EditorApplication.isPlaying = false;
                EditorApplication.delayCall += () =>
                {
                    AssetDatabase.Refresh();
                    Debug.Log("[SteamTrainV21Capture] finished");
                    EditorApplication.Exit(0);
                };
            };
        });
    }

    static string ResolveOutDir()
    {
        string data = Application.dataPath;                        // .../code/demo/stellar-era-works-demo/Assets
        string proj = Path.GetFullPath(Path.Combine(data, ".."));
        string repo = Path.GetFullPath(Path.Combine(proj, "..", "..", ".."));
        string art = Path.Combine(repo, "art", "探索", "蒸汽火车v2.1");
        Directory.CreateDirectory(art);
        return art;
    }
}

/// <summary>PlayMode 内的截图执行器：先跑 6 秒仿真，再切机位出图。</summary>
public sealed class SteamTrainV21CaptureRunner : MonoBehaviour
{
    const int W = 1600, H = 900;

    string _outDir;
    Action _done;
    SteamTrainDirector _dir;
    Camera _cam;
    int _frame;
    int _shot;
    bool _finished;
    int _warmup = 260;

    struct Shot
    {
        public string Name;
        public Vector3 Pos;
        public Vector3 Look;
        public float Fov;
    }

    Shot[] _shots;

    public void Init(string outDir, Action done)
    {
        _outDir = outDir;
        _done = done;
    }

    void Start()
    {
        _dir = FindObjectOfType<SteamTrainDirector>();
        if (_dir == null) { Fail("no director"); return; }
        _cam = _dir.MainCam;
        _dir.CamCtrl.enabled = false;      // 关掉相机控制器，避免每帧覆盖机位（导演继续跑仿真）

        _shots = new[]
        {
            new Shot { Name = "01_overview", Pos = new Vector3(-118f, 238f, 320f), Look = new Vector3(0f, 0f, 20f), Fov = 44f },
            new Shot { Name = "02_port",     Pos = new Vector3(-104f, 62f, 258f), Look = new Vector3(0f, 5f, 186f), Fov = 46f },
            new Shot { Name = "03_port_close", Pos = new Vector3(58f, 24f, 214f), Look = new Vector3(28f, 6f, 196f), Fov = 48f },
            new Shot { Name = "04_airport",  Pos = new Vector3(132f, 58f, 46f), Look = new Vector3(34f, 4f, -28f), Fov = 46f },
            new Shot { Name = "05_airport_close", Pos = new Vector3(104f, 30f, -78f), Look = new Vector3(32f, 4f, -25f), Fov = 48f },
            new Shot { Name = "06_total_station", Pos = new Vector3(62f, 30f, 100f), Look = new Vector3(0f, 5f, 132f), Fov = 46f },
            new Shot { Name = "07_train_close", Pos = Vector3.zero, Look = Vector3.zero, Fov = 42f },
            new Shot { Name = "08_port_ship", Pos = new Vector3(-58f, 30f, 252f), Look = new Vector3(2f, 5f, 194f), Fov = 46f }
        };
    }

    void Fail(string why)
    {
        Debug.LogError("[SteamTrainV21Capture] " + why);
        _finished = true;
    }

    void Update()
    {
        if (_finished) return;

        // 先跑约 4 秒，让 7 列车散开、光轨与蒸汽都进入状态
        if (_warmup > 0)
        {
            _warmup--;
            return;
        }

        if (_shot >= _shots.Length)
        {
            _finished = true;
            _done?.Invoke();
            return;
        }

        var s = _shots[_shot];
        if (s.Name == "07_train_close")
        {
            var tr = PickTrain();
            if (tr != null)
            {
                Vector3 p = tr.CurrentPos;
                Vector3 t = tr.CurrentTan.sqrMagnitude > 0.01f ? tr.CurrentTan.normalized : Vector3.forward;
                Vector3 side = Vector3.Cross(Vector3.up, t).normalized;
                s.Pos = p - t * 16f + side * 13f + Vector3.up * 8f;
                s.Look = p + Vector3.up * 2f;
            }
        }

        _cam.transform.position = s.Pos;
        _cam.transform.LookAt(s.Look);
        _cam.fieldOfView = s.Fov;
        _cam.nearClipPlane = 0.8f;
        _cam.farClipPlane = 1600f;

        _frame++;
        if (_frame < 3) return;          // 等两帧让光照/阴影稳定

        Capture(s.Name);
        _frame = 0;
        _shot++;
    }

    SteamTrainInstance PickTrain()
    {
        if (_dir == null || _dir.TrainMgr == null) return null;
        SteamTrainInstance best = null;
        float bestD = float.MaxValue;
        foreach (var t in _dir.TrainMgr.Trains)
        {
            if (t == null || t.LocoGo == null) continue;
            // 优先挑跑到 S4 与港口之间的车
            float d = Mathf.Abs(t.CurrentPos.z - 150f);
            if (d < bestD) { bestD = d; best = t; }
        }
        return best;
    }

    void Capture(string name)
    {
        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        rt.Create();
        var prev = _cam.targetTexture;
        _cam.targetTexture = rt;
        _cam.Render();

        RenderTexture.active = rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply();
        RenderTexture.active = null;

        var bytes = tex.EncodeToPNG();
        File.WriteAllBytes(Path.Combine(_outDir, name + ".png"), bytes);

        _cam.targetTexture = prev;
        Destroy(tex);
        rt.Release();
        Destroy(rt);
        Debug.Log("[SteamTrainV21Capture] saved " + name);
    }
}
#endif
