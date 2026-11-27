using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// 人物展示（静态陈列）导演：把十位村民等距排成一行，各站一个小圆台上，
/// 顶上一个名称锚点供页面投影标签。全场只有一个脚本负责生成与清理，
/// 与 TreeShowcaseDirector 的 Gallery 模式同一套套路。
/// </summary>
public class VillagerShowcaseDirector : MonoBehaviour
{
    /// <summary>一位陈列对象的标签数据。</summary>
    public struct GalleryEntry
    {
        public string title;    // 农夫
        public string code;     // M01
        public Vector3 tip;     // 头顶上方 0.28m
        public float heightM;
    }

    /// <summary>轨道相机；未赋值时自动找场景里的。</summary>
    public ShowcaseOrbitCamera orbit;
    /// <summary>用于标签投影的相机。</summary>
    public Camera viewCamera;
    /// <summary>圆台材质；为空则用默认材质。</summary>
    public Material plinthMaterial;

    [Header("陈列布局")]
    [Tooltip("相邻两人的间距（米）")]
    public float spacing = 1.75f;
    [Tooltip("圆台半径（米）")]
    public float plinthRadius = 0.42f;

    [Header("自动环绕")]
    public bool autoOrbit;
    public float autoOrbitSpeed = 8f;

    readonly List<GalleryEntry> _entries = new List<GalleryEntry>();
    readonly List<GameObject> _objects = new List<GameObject>();   // 仅人物 host
    readonly List<GameObject> _props = new List<GameObject>();     // 圆台等布景

    public IReadOnlyList<GalleryEntry> GalleryEntries => _entries;
    public int VillagerCount => _objects.Count;
    public int TotalTriangles { get; private set; }
    public float AverageHeight { get; private set; }

    /// <summary>机位预设：正面 / 斜侧（3/4 视角）/ 背面。</summary>
    public enum ViewPreset { Front = 0, Side = 1, Back = 2 }

    void Awake()
    {
        BuildGallery();
    }

    void Update()
    {
        if (autoOrbit && orbit != null) orbit.yaw += autoOrbitSpeed * Time.deltaTime;
    }

    /// <summary>重建整排陈列（幂等，重复调用会先清空）。</summary>
    public void BuildGallery()
    {
        Clear();
        int n = VillagerRoster.Count;
        float startX = -(n - 1) * spacing * 0.5f;
        float heightSum = 0f;
        int triSum = 0;

        for (int i = 0; i < n; i++)
        {
            float x = startX + i * spacing;
            var pos = new Vector3(x, 0f, 0f);

            BuildPlinth(pos);

            // yaw = 180 让人物面朝 -Z，也就是默认机位（相机在 -Z 侧）看到的正面
            GameObject host = VillagerRoster.Spawn(i, transform, pos, 180f,
                out float height, out int tris);
            if (host == null) continue;

            _objects.Add(host);
            heightSum += height;
            triSum += tris;

            VillagerRoster.Entry info = VillagerRoster.All[i];
            _entries.Add(new GalleryEntry
            {
                title = info.title,
                code = info.id,
                tip = pos + Vector3.up * (height + 0.28f),
                heightM = height,
            });
        }

        TotalTriangles = triSum;
        AverageHeight = _objects.Count > 0 ? heightSum / _objects.Count : 0f;
        Frame(ViewPreset.Front);
    }

    void BuildPlinth(Vector3 pos)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        go.name = "Plinth";
        go.transform.SetParent(transform, false);
        // Cylinder 默认高 2m：压到 2.4cm，顶面正好落在 y=0
        const float halfHeight = 0.012f;
        go.transform.localScale = new Vector3(plinthRadius * 2f, halfHeight, plinthRadius * 2f);
        go.transform.localPosition = new Vector3(pos.x, -halfHeight, pos.z);

        Collider col = go.GetComponent<Collider>();
        if (col != null) Destroy(col);

        var mr = go.GetComponent<MeshRenderer>();
        mr.sharedMaterial = plinthMaterial;
        mr.shadowCastingMode = ShadowCastingMode.Off;

        _props.Add(go);
    }

    /// <summary>
    /// 切机位预设。yaw=0 时相机在 -Z 侧，正对人物正面；
    /// 侧面取 32°（3/4 视角）——排成一列的人从正侧面看会叠成一个人，斜侧才能看出纵深错落。
    /// </summary>
    public void Frame(ViewPreset preset)
    {
        if (orbit == null) return;
        float yaw = preset == ViewPreset.Front ? 0f : (preset == ViewPreset.Side ? 32f : 180f);
        // 斜侧时近端人物会放大，需比正面退得更远才能把两端的人装进画面
        float dist = preset == ViewPreset.Front ? 14.2f : 16.2f;
        float pitch = preset == ViewPreset.Back ? 6f : 5f;
        orbit.Frame(new Vector3(0f, 1.10f, 0f), dist, yaw, pitch);
    }

    /// <summary>整排人头数量相关的相机取景（切回陈列时用）。</summary>
    public void FrameAll()
    {
        if (orbit == null) return;
        orbit.Frame(new Vector3(0f, 1.10f, 0f), 14.2f, orbit.yaw, 5f);
    }

    void Clear()
    {
        for (int i = 0; i < _objects.Count; i++)
            if (_objects[i] != null) Destroy(_objects[i]);
        for (int i = 0; i < _props.Count; i++)
            if (_props[i] != null) Destroy(_props[i]);
        _objects.Clear();
        _props.Clear();
        _entries.Clear();
    }

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (action == "front") Frame(ViewPreset.Front);
        else if (action == "side") Frame(ViewPreset.Side);
        else if (action == "back") Frame(ViewPreset.Back);
        else if (action == "gallery") BuildGallery();
    }
}
