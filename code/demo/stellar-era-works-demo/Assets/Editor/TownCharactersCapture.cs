#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Stellar.TownCharacters;

/// <summary>
/// 城镇方块人 v3.0 批处理截图：进 PlayMode 跑几十帧，再逐机位渲染 1600×900 PNG。
/// 用法：Tuanjie.exe -batchmode -executeMethod TownCharactersCapture.Run -projectPath <proj>
/// </summary>
[InitializeOnLoad]
public static class TownCharactersCapture
{
    const string KeyArmed = "TownCharactersCapture_Armed";
    const string KeyOut = "TownCharactersCapture_Out";

    static TownCharactersCapture()
    {
        EditorApplication.playModeStateChanged -= OnPlayModeChanged;
        EditorApplication.playModeStateChanged += OnPlayModeChanged;
    }

    [MenuItem("Stellar Era/城镇人物 v3.0 截图")]
    public static void Run()
    {
        string outDir = ResolveOutDir();
        Directory.CreateDirectory(outDir);
        SessionState.SetBool(KeyArmed, true);
        SessionState.SetString(KeyOut, outDir);
        Debug.Log("[TownCharactersCapture] out=" + outDir);

        EditorSceneManager.OpenScene(SetupTownCharactersDemo.ScenePath, OpenSceneMode.Single);
        EditorApplication.isPlaying = true;
    }

    static void OnPlayModeChanged(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        if (!SessionState.GetBool(KeyArmed, false)) return;
        SessionState.SetBool(KeyArmed, false);

        var go = new GameObject("__TownCharactersCaptureRunner");
        var runner = go.AddComponent<TownCharactersCaptureRunner>();
        runner.Init(SessionState.GetString(KeyOut, ResolveOutDir()), () =>
        {
            EditorApplication.delayCall += () =>
            {
                EditorApplication.isPlaying = false;
                EditorApplication.delayCall += () =>
                {
                    AssetDatabase.Refresh();
                    Debug.Log("[TownCharactersCapture] finished");
                    EditorApplication.Exit(0);
                };
            };
        });
    }

    static string ResolveOutDir()
    {
        string data = Application.dataPath;
        string proj = Path.GetFullPath(Path.Combine(data, ".."));
        string repo = Path.GetFullPath(Path.Combine(proj, "..", "..", ".."));
        return Path.Combine(repo, "art", "探索", "城镇人物v3.0");
    }
}

public sealed class TownCharactersCaptureRunner : MonoBehaviour
{
    const int W = 1600, H = 900;

    string _outDir;
    Action _done;
    TownCharactersDirector _dir;
    int _frame;
    int _shot;
    bool _finished;

    struct Shot
    {
        public string Name;
        public int Mode;
        public int Role;
        public int Pose;
        public int Crowd;
        public Vector3 Pos;
        public Vector3 Look;
        public float Fov;
        public bool Override;
    }

    Shot[] _shots;

    public void Init(string outDir, Action done)
    {
        _outDir = outDir;
        _done = done;
    }

    void Start()
    {
        _dir = FindObjectOfType<TownCharactersDirector>();
        if (_dir == null) { Debug.LogError("[TownCharactersCapture] no director"); _done(); return; }
        _dir.CaptureMode = true;

        var cam = _dir.MainCam;
        if (cam != null)
        {
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.86f, 0.90f, 0.88f, 1f);
        }

        _shots = new[]
        {
            new Shot { Name = "01_single_gatherer", Mode = 0, Role = 0, Pose = 0, Crowd = 1,
                       Pos = new Vector3(2.05f, 1.95f, 3.15f), Look = new Vector3(0f, 0.95f, 0f), Fov = 38f, Override = true },
            new Shot { Name = "02_single_astronaut", Mode = 0, Role = 41, Pose = 4, Crowd = 1,
                       Pos = new Vector3(2.05f, 1.95f, 3.15f), Look = new Vector3(0f, 0.95f, 0f), Fov = 38f, Override = true },
            new Shot { Name = "03_lineup_53", Mode = 1, Role = 0, Pose = 0, Crowd = 53,
                       Pos = new Vector3(0f, 12.6f, 17.8f), Look = new Vector3(0f, 0.9f, 0f), Fov = 40f, Override = true },
            new Shot { Name = "04_town_300", Mode = 2, Role = 0, Pose = 1, Crowd = 300,
                       Pos = new Vector3(0f, 27f, 45f), Look = new Vector3(0f, 1f, 0f), Fov = 40f, Override = true },
            new Shot { Name = "05_town_2500", Mode = 2, Role = 0, Pose = 1, Crowd = 2500,
                       Pos = new Vector3(0f, 42f, 64f), Look = new Vector3(0f, 1f, 0f), Fov = 40f, Override = true },
            new Shot { Name = "06_town_5000", Mode = 2, Role = 0, Pose = 1, Crowd = 5000,
                       Pos = new Vector3(0f, 55f, 82f), Look = new Vector3(0f, 1f, 0f), Fov = 40f, Override = true },
            new Shot { Name = "07_single_medieval", Mode = 0, Role = 1, Pose = 1, Crowd = 1,
                       Pos = new Vector3(2.05f, 1.95f, 3.15f), Look = new Vector3(0f, 0.95f, 0f), Fov = 38f, Override = true }
        };
    }

    RenderTexture _rt;
    int _phase;
    int _wait;

    void Update()
    {
        if (_finished) return;
        _frame++;
        if (_frame < 40) return;

        if (_shot >= _shots.Length)
        {
            _finished = true;
            Debug.Log("[TownCharactersCapture] done, " + _shots.Length + " png");
            _done();
            return;
        }

        if (_phase == 0)
        {
            Apply(_shots[_shot]);
            _wait = 0;
            _phase = 1;
            return;
        }

        // 等两帧，让 LateUpdate 用新状态把实例化人群画进相机
        _wait++;
        if (_wait < 3) return;

        Capture(_shots[_shot].Name);
        Debug.Log("[TownCharactersCapture] saved " + _shots[_shot].Name);
        _shot++;
        _phase = 0;
    }

    void Apply(Shot s)
    {
        _dir.SetMode(s.Mode);
        if (s.Mode == 0) _dir.SetRole(s.Role);
        _dir.SetPose(s.Pose);
        if (s.Mode == 2) _dir.SetCrowd(s.Crowd);
        _dir.UseCamOverride = s.Override;
        _dir.CamOverridePos = s.Pos;
        _dir.CamOverrideLook = s.Look;
        _dir.CamOverrideFov = s.Fov;
    }

    void Capture(string name)
    {
        var cam = _dir.MainCam;
        if (_rt == null) _rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32);
        var prev = cam.targetTexture;
        cam.targetTexture = _rt;
        _dir.ForceDraw();
        cam.Render();

        var activePrev = RenderTexture.active;
        RenderTexture.active = _rt;
        var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        tex.Apply();
        RenderTexture.active = activePrev;

        cam.targetTexture = prev;
        File.WriteAllBytes(Path.Combine(_outDir, name + ".png"), tex.EncodeToPNG());
        Destroy(tex);
    }
}
#endif
