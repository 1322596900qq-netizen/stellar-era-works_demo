// 建筑大类 · 两个展示 Demo 的共用底座：播放控制、相机自举、状态查询。
// 具体时间线与构件生成由子类（CabinBuildDirector / MedievalBuildDirector）实现。
using UnityEngine;

public abstract class BuildShowcaseBase : MonoBehaviour
{
    [Header("播放控制")]
    [Tooltip("时间倍率：0.25 = 慢放，3 = 快放")]
    public float speed = 1f;
    public bool paused;
    [Tooltip("相机缓慢自转，便于看出建筑体积")]
    public bool autoOrbit = true;
    public float autoOrbitSpeed = 0.7f;

    [Header("相机")]
    public ShowcaseOrbitCamera orbit;
    public Camera viewCamera;

    /// <summary>从场景开始累计的展示时间（秒，已按 speed 缩放）。</summary>
    public float Elapsed { get; protected set; }
    /// <summary>所有建筑是否已 100% 完工。</summary>
    public bool BuildComplete { get; protected set; }

    public abstract string Title { get; }
    public abstract string Subtitle { get; }
    /// <summary>0..100，用于页面进度条。</summary>
    public abstract float BuildProgress { get; }
    public abstract string StageLine { get; }
    public abstract string StatsLine { get; }
    public abstract int BuildingCount { get; }
    public abstract int VisitorCount { get; }
    public abstract bool BlueprintOn { get; }
    /// <summary>返回 null 表示没有第二种建造模式（页面不画模式按钮）。</summary>
    public virtual string ModeButtonLabel => null;

    protected virtual void Awake()
    {
        EnsureCamera();
    }

    protected virtual void Start() { }

    protected virtual void Update()
    {
        float dt = Time.deltaTime;
        if (!paused && dt > 0f) Step(dt * Mathf.Clamp(speed, 0.05f, 6f));

        // 右键拖拽时让位给用户操作，松手后继续自转
        if (autoOrbit && orbit != null && !Input.GetMouseButton(1))
            orbit.yaw += autoOrbitSpeed * dt;
    }

    /// <summary>场景里没有相机时自建一台，避免每个场景都要手工摆相机。</summary>
    public void EnsureCamera()
    {
        if (viewCamera == null) viewCamera = Camera.main;
        if (viewCamera == null)
        {
            var go = new GameObject("ShowcaseCamera") { tag = "MainCamera" };
            viewCamera = go.AddComponent<Camera>();
            go.AddComponent<AudioListener>();
            viewCamera.fieldOfView = 42f;
            viewCamera.nearClipPlane = 0.1f;
            viewCamera.farClipPlane = 900f;
            viewCamera.clearFlags = CameraClearFlags.SolidColor;
            viewCamera.backgroundColor = new Color(0.64f, 0.78f, 0.85f);
        }

        if (orbit == null) orbit = viewCamera.GetComponent<ShowcaseOrbitCamera>();
        if (orbit == null) orbit = viewCamera.gameObject.AddComponent<ShowcaseOrbitCamera>();
        orbit.minDistance = 3f;
        orbit.maxDistance = 320f;
        orbit.minPitch = 1f;
    }

    protected abstract void Step(float dt);

    /// <summary>从头再来（重建全部程序化物体）。</summary>
    public abstract void Replay();

    public abstract void ToggleBlueprint();

    /// <summary>跳到完工状态，供无人值守验收截图。</summary>
    public abstract void FastForward();

    public virtual void ToggleMode() { }
}
