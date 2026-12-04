using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using BuildV7;

/// <summary>
/// Demo6 蓝图验收样块：在晨曦洲村落附近放置 v7.0 程序化木屋（已建成 + 未建/施工中蓝色蓝图）与落点。
/// 已建成屋随全局 `_BlueprintDesat` 去饱和；未建/施工中保持蓝色蓝图高亮。
/// 不做：不接入建造资源消耗、不驱动施工动画；仅供蓝图模式与网格验收可见。
/// </summary>
public class PlanetBlueprintDemoProps : MonoBehaviour
{
    static bool _hooked;
    PlanetManager _planet;
    GameObject _root;
    bool _built;
    readonly List<GameObject> _completed = new List<GameObject>();
    readonly List<GameObject> _ghosts = new List<GameObject>();
    readonly Dictionary<Material, Color> _baseColors = new Dictionary<Material, Color>();
    readonly Dictionary<Material, Texture> _baseMainTex = new Dictionary<Material, Texture>();
    readonly Dictionary<Material, Texture> _baseBump = new Dictionary<Material, Texture>();
    float _lastDesat = -1f;

    public Vector3 SettlementDir { get; private set; }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (!_hooked)
        {
            _hooked = true;
            SceneManager.sceneLoaded += (s, m) => TryBootstrap(s);
        }
        TryBootstrap(SceneManager.GetActiveScene());
    }

    static void TryBootstrap(Scene scene)
    {
        if (!scene.IsValid() || string.IsNullOrEmpty(scene.name)) return;
        if (scene.name.IndexOf("Demo6", System.StringComparison.OrdinalIgnoreCase) < 0) return;
        if (FindObjectOfType<PlanetBlueprintDemoProps>() != null) return;
        var go = new GameObject("PlanetBlueprintDemoProps");
        go.AddComponent<PlanetBlueprintDemoProps>();
    }

    void Update()
    {
        if (_built) return;
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_planet != null && _planet.IsBuilt) Build();
    }

    public void SetVisible(bool visible)
    {
        if (_root != null) _root.SetActive(visible);
    }

    public void Build()
    {
        if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
        if (_planet == null || !_planet.IsBuilt) return;
        if (_root != null)
        {
            if (Application.isPlaying) Destroy(_root);
            else DestroyImmediate(_root);
        }
        _completed.Clear();
        _ghosts.Clear();
        _baseColors.Clear();
        _baseMainTex.Clear();
        _baseBump.Clear();
        _lastDesat = -1f;

        _root = new GameObject("Demo6BlueprintProps");
        _root.transform.SetParent(_planet.transform, false);

        Vector3 center = FindSettlement();
        SettlementDir = center;
        Vector3 up = center.normalized;
        Vector3 east = Vector3.Cross(Vector3.up, up);
        if (east.sqrMagnitude < 1e-4f) east = Vector3.Cross(Vector3.right, up);
        east.Normalize();
        Vector3 north = Vector3.Cross(up, east).normalized;
        float R = _planet.radius;

        // 已建成：100% 完工，蓝图关 → 随全局去饱和
        PlaceHouse(center, east, north, R, 0f, 0f, 100f, false);
        PlaceHouse(center, east, north, R, 14f, 6f, 100f, false);
        PlaceHouse(center, east, north, R, -12f, 9f, 100f, false);
        PlaceHouse(center, east, north, R, 4f, -14f, 100f, false);

        // 未建 / 施工中：蓝色蓝图高亮（永不随去饱和变灰）
        PlaceHouse(center, east, north, R, 22f, 14f, 0f, true);
        PlaceHouse(center, east, north, R, -20f, 16f, 35f, true);
        PlaceHouse(center, east, north, R, 2f, 26f, 0f, true);
        PlaceHouse(center, east, north, R, 30f, -4f, 55f, true);

        _built = true;
        Debug.Log("[Blueprint] v7.0 houses placed near " + center.ToString("F3")
                  + " completed=" + _completed.Count + " ghost=" + _ghosts.Count);
    }

    /// <summary>蓝图模式：已建成 v7.0 木屋去饱和；未建/施工中保持蓝色。</summary>
    public void SetBlueprintDesaturation(float amount)
    {
        amount = Mathf.Clamp01(amount);
        if (Mathf.Abs(amount - _lastDesat) < 0.001f) return;
        _lastDesat = amount;

        for (int i = 0; i < _completed.Count; i++)
        {
            var go = _completed[i];
            if (go == null) continue;
            foreach (var rend in go.GetComponentsInChildren<Renderer>(true))
            {
                if (rend == null) continue;
                // 强制实例化，避免改到 BuildV7 调色板共享材质。
                var mats = rend.materials;
                bool changed = false;
                for (int m = 0; m < mats.Length; m++)
                {
                    var mat = mats[m];
                    if (mat == null) continue;
                    if (mat.name.IndexOf("Blueprint", System.StringComparison.OrdinalIgnoreCase) >= 0
                        || mat.name.IndexOf("Ghost", System.StringComparison.OrdinalIgnoreCase) >= 0
                        || mat.name.IndexOf("Grid", System.StringComparison.OrdinalIgnoreCase) >= 0)
                        continue;

                    if (!_baseColors.TryGetValue(mat, out Color baseCol))
                    {
                        baseCol = mat.HasProperty("_Color") ? mat.GetColor("_Color")
                                : (mat.HasProperty("_BaseColor") ? mat.GetColor("_BaseColor") : Color.white);
                        _baseColors[mat] = baseCol;
                        if (mat.HasProperty("_MainTex")) _baseMainTex[mat] = mat.GetTexture("_MainTex");
                        if (mat.HasProperty("_BumpMap")) _baseBump[mat] = mat.GetTexture("_BumpMap");
                    }

                    float lum = baseCol.r * 0.299f + baseCol.g * 0.587f + baseCol.b * 0.114f;
                    // 抬高灰白底，避免木纹贴图把“灰白”又染回棕色。
                    float g = Mathf.Lerp(lum, 0.78f, 0.55f);
                    Color c = Color.Lerp(baseCol, new Color(g, g, g * 1.02f, baseCol.a), amount);
                    if (mat.HasProperty("_Color")) mat.SetColor("_Color", c);
                    if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", c);

                    if (mat.HasProperty("_MainTex"))
                        mat.SetTexture("_MainTex", amount > 0.05f ? null : _baseMainTex[mat]);
                    if (mat.HasProperty("_BumpMap"))
                    {
                        mat.SetTexture("_BumpMap", amount > 0.05f ? null : _baseBump[mat]);
                        if (amount > 0.05f) mat.DisableKeyword("_NORMALMAP");
                        else if (_baseBump[mat] != null) mat.EnableKeyword("_NORMALMAP");
                    }
                    if (mat.HasProperty("_EmissionColor"))
                    {
                        if (amount > 0.05f) mat.SetColor("_EmissionColor", new Color(g, g, g) * 0.04f);
                    }
                    changed = true;
                }
                if (changed) rend.materials = mats;
            }
        }
    }

    Vector3 FindSettlement()
    {
        Vector3 best = DysonGridLayout.LatLonToDir(55f, 0f);
        float bestScore = float.MinValue;
        Vector3 sun = Vector3.up;
        foreach (var l in FindObjectsOfType<Light>())
            if (l.type == LightType.Directional && l.enabled) { sun = (-l.transform.forward).normalized; break; }

        for (int lat = 42; lat <= 70; lat += 4)
        {
            for (int lon = -24; lon <= 24; lon += 4)
            {
                Vector3 d = DysonGridLayout.LatLonToDir(lat, lon);
                var g = _planet.SampleGround(d);
                if (!g.valid || g.wet || g.grass < 0.35f) continue;
                if (NearestTreeMeters(d) < 14f) continue;
                float score = g.grass + Mathf.Max(0f, Vector3.Dot(d, sun)) * 0.65f;
                if (score > bestScore)
                {
                    bestScore = score;
                    best = d;
                }
            }
        }
        return best.normalized;
    }

    float NearestTreeMeters(Vector3 dir)
    {
        float best = float.MaxValue;
        int n = _planet.TreeCount;
        for (int i = 0; i < n; i++)
        {
            float cos = Mathf.Clamp(Vector3.Dot(dir, _planet.TreeDirection(i)), -1f, 1f);
            float m = Mathf.Acos(cos) * _planet.radius;
            if (m < best) best = m;
        }
        return best;
    }

    void PlaceHouse(Vector3 center, Vector3 east, Vector3 north, float R,
                    float eastM, float northM, float progress, bool ghost)
    {
        Vector3 dir = (center + east * (eastM / R) + north * (northM / R)).normalized;
        var g = _planet.SampleGround(dir);
        if (!g.valid || g.wet) return;

        var host = new GameObject(ghost ? "V7BlueprintHouse" : "V7BuiltHouse");
        host.transform.SetParent(_root.transform, false);
        host.transform.localPosition = dir * (R + g.elevation);
        Vector3 forward = Vector3.ProjectOnPlane(north, dir).normalized;
        if (forward.sqrMagnitude < 1e-4f) forward = Vector3.ProjectOnPlane(east, dir).normalized;
        host.transform.localRotation = Quaternion.LookRotation(forward, dir);

        var house = host.AddComponent<ProceduralWoodenHouse>();
        house.width = 4.6f;
        house.depth = 6.2f;
        house.wallHeight = 2.5f;
        house.roofHeight = 2.8f;
        house.Build();
        house.UpdateBuildState(progress, ghost);

        if (ghost) _ghosts.Add(host);
        else _completed.Add(host);
    }
}
