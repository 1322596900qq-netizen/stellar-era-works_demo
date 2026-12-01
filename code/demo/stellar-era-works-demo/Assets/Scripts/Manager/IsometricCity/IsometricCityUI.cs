using System;
using System.IO;
using UnityEngine;

/// <summary>
/// Demo7 顶部交互栏：城市切换按钮 + 构建进度条。
/// 职责：只做 UI 与切换调度；城市几何由 IsometricCityBuilder 生成，镜头由 IsometricCityCamera 复位。
/// 城市清单来自 StreamingAssets/IsometricCity/manifest.json（缺失时用内置列表兜底）。
/// </summary>
public class IsometricCityUI : MonoBehaviour
{
    /// <summary>城市构建器。</summary>
    public IsometricCityBuilder builder;
    /// <summary>相机（切换后复位视角）。</summary>
    public IsometricCityCamera cameraRig;

    CityEntry[] _cities;
    string _current;
    bool _busy;
    float _progress;
    string _message = "";

    void Start()
    {
        if (builder == null) builder = FindObjectOfType<IsometricCityBuilder>();
        if (cameraRig == null) cameraRig = FindObjectOfType<IsometricCityCamera>();
        _cities = IsometricCityCatalog.Load();
        if (builder != null)
        {
            builder.CityLoaded += OnCityLoaded;
            builder.CityBuildFailed += OnCityBuildFailed;
            string first = string.IsNullOrEmpty(builder.initialCity) ? _cities[0].id : builder.initialCity;
            SwitchTo(first);
        }
    }

    void OnDestroy()
    {
        if (builder != null)
        {
            builder.CityLoaded -= OnCityLoaded;
            builder.CityBuildFailed -= OnCityBuildFailed;
        }
    }

    /// <summary>切换城市：立即进入忙碌态，构建器按帧生成并回报进度。</summary>
    public void SwitchTo(string cityId)
    {
        if (builder == null || _busy) return;
        if (cityId == _current && builder.Data != null) return;
        _busy = true;
        _progress = 0f;
        _message = "加载 " + cityId;
        _current = cityId;
        builder.BuildCity(cityId, OnProgress);
    }

    void OnProgress(float p, string message)
    {
        _progress = p;
        _message = message;
    }

    void OnCityLoaded(IsometricCityData data)
    {
        _busy = false;
        _progress = 1f;
        _message = data != null ? data.title : "";
        // IsometricCityCamera 自身已订阅 CityLoaded；仅当相机未绑定同一个 builder 时兜底复位
        if (data != null && cameraRig != null && cameraRig.builder != builder)
            cameraRig.ApplyCityData(data);
    }

    void OnCityBuildFailed(string cityId, string error)
    {
        _busy = false;
        _progress = 0f;
        _current = builder != null ? builder.CurrentCity : "";
        _message = error;
    }

    void Update()
    {
        if (_busy || _cities == null) return;
        // 数字键 1..N 快速切换
        for (int i = 0; i < _cities.Length && i < 9; i++)
            if (Input.GetKeyDown(KeyCode.Alpha1 + i)) SwitchTo(_cities[i].id);
    }

    void OnGUI()
    {
        EnsureStyles();
        const float barH = 44f;
        // 顶部栏背景
        GUI.color = new Color(0.063f, 0.078f, 0.11f, 0.94f);
        GUI.DrawTexture(new Rect(0, 0, Screen.width, barH), Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(14, 12, 190, 22), "城市切换", _labelStyle);

        float x = 118f;
        for (int i = 0; i < _cities.Length; i++)
        {
            var c = _cities[i];
            bool active = c.id == _current;
            var prev = GUI.color;
            GUI.color = active ? new Color(0.42f, 0.68f, 0.96f) : new Color(0.9f, 0.92f, 0.97f);
            if (GUI.Button(new Rect(x, 8, 132f, 28f), c.title, active ? _buttonActiveStyle : _buttonStyle))
            {
                if (!_busy) SwitchTo(c.id);
            }
            GUI.color = prev;
            x += 138f;
        }

        // 进度条（忙碌时显示在栏下方）
        if (_busy)
        {
            float y = barH + 10f;
            var back = new Rect(14, y, Mathf.Min(560f, Screen.width - 40f), 22f);
            GUI.color = new Color(0.10f, 0.13f, 0.18f, 0.96f);
            GUI.DrawTexture(back, Texture2D.whiteTexture);
            GUI.color = new Color(0.42f, 0.68f, 0.96f);
            GUI.DrawTexture(new Rect(back.x, back.y, back.width * Mathf.Clamp01(_progress), back.height), Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(back.x + 8, back.y + 2, back.width - 16, 18),
                $"{Mathf.RoundToInt(_progress * 100f)}%  {_message}", _progressStyle);
        }
    }

    static GUIStyle _labelStyle, _buttonStyle, _buttonActiveStyle, _progressStyle;

    static void EnsureStyles()
    {
        if (_labelStyle != null) return;
        _labelStyle = new GUIStyle(GUI.skin.label) { fontSize = 14, alignment = TextAnchor.MiddleLeft };
        _labelStyle.normal.textColor = new Color(0.86f, 0.9f, 0.97f);
        _buttonStyle = new GUIStyle(GUI.skin.button) { fontSize = 13, alignment = TextAnchor.MiddleCenter };
        _buttonStyle.normal.textColor = new Color(0.11f, 0.13f, 0.17f);
        _buttonActiveStyle = new GUIStyle(GUI.skin.button) { fontSize = 13, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter };
        _buttonActiveStyle.normal.textColor = new Color(0.05f, 0.08f, 0.12f);
        _progressStyle = new GUIStyle(GUI.skin.label) { fontSize = 12, alignment = TextAnchor.MiddleLeft };
        _progressStyle.normal.textColor = new Color(0.94f, 0.96f, 1f);
    }
}

/// <summary>城市清单加载：读 StreamingAssets 的 manifest.json，失败时内置兜底。</summary>
public static class IsometricCityCatalog
{
    static CityEntry[] _cached;

    public static CityEntry[] Load()
    {
        if (_cached != null) return _cached;
        try
        {
            string p = Path.Combine(Application.streamingAssetsPath, "IsometricCity", "manifest.json");
            if (File.Exists(p))
            {
                var m = JsonUtility.FromJson<CityManifest>(File.ReadAllText(p));
                if (m != null && m.cities != null && m.cities.Length > 0)
                {
                    _cached = m.cities;
                    return _cached;
                }
            }
        }
        catch (Exception e)
        {
            Debug.LogWarning("[IsometricCity] manifest 读取失败：" + e.Message);
        }
        _cached = new[]
        {
            new CityEntry { id = "tel-aviv-yafo", title = "Tel Aviv-Yafo", widthM = 5200f, headingDeg = 340f },
            new CityEntry { id = "stuttgart", title = "Stuttgart", widthM = 3000f, headingDeg = 257f },
            new CityEntry { id = "zagreb", title = "Zagreb", widthM = 3000f, headingDeg = 330f },
            new CityEntry { id = "wieliczka", title = "Wieliczka", widthM = 2000f, headingDeg = 330f },
            new CityEntry { id = "krakow", title = "Kraków", widthM = 1600f, headingDeg = 330f },
        };
        return _cached;
    }
}
