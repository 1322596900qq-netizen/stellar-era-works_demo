using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo4 动态星球地形 HUD：生成时铺满全屏的加载页（百分比进度条 + 转圈），生成后显示星球信息。
/// </summary>
public class PlanetTerrainHud : MonoBehaviour
{
    public ProceduralPlanet planet;
    public PlanetCameraRig rig;

    GUIStyle _title, _tip, _stage, _percent, _percentBar;
    Texture2D _spinner;
    float _shown;   // 平滑后的进度（0~100）
    float _spin;    // 转圈角度

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label) { fontSize = 20, fontStyle = FontStyle.Bold };
        _title.normal.textColor = new Color(0.85f, 0.95f, 1f);
        _tip = new GUIStyle(GUI.skin.label) { fontSize = 13 };
        _tip.normal.textColor = new Color(0.75f, 0.85f, 0.92f);

        _stage = new GUIStyle(GUI.skin.label) { fontSize = 26, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter };
        _stage.normal.textColor = new Color(0.86f, 0.94f, 1f);
        _percent = new GUIStyle(GUI.skin.label) { fontSize = 14, alignment = TextAnchor.MiddleCenter };
        _percent.normal.textColor = new Color(0.6f, 0.72f, 0.82f);
        _percentBar = new GUIStyle(GUI.skin.label) { fontSize = 11, alignment = TextAnchor.MiddleCenter };
        _percentBar.normal.textColor = new Color(1f, 1f, 1f, 0.9f);
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape) && Application.CanStreamedLevelBeLoaded("MainMenu"))
        {
            SceneManager.LoadScene("MainMenu");
            return;
        }
        if (planet == null) return;

        if (!planet.IsBuilt)
        {
            // 进度由后台线程按阶段推进：这里平滑追赶，阶段内再缓慢蠕动，避免进度条看起来停死
            float dt = Time.unscaledDeltaTime;
            float target = planet.BuildProgress;
            if (_shown < target) _shown = Mathf.Min(target, _shown + dt * 55f);
            else _shown = Mathf.Min(target + 1.5f, _shown + dt * 0.8f);
            _shown = Mathf.Min(99f, _shown);
            _spin -= dt * 260f;
            return;
        }

        _shown = 100f;
        if (Input.GetKeyDown(KeyCode.R))
        {
            _shown = 0f;
            planet.seed = Random.Range(1, 999999);
            planet.RebuildAsync();
            if (rig != null) rig.ForceSnapApply();
        }
    }

    void OnGUI()
    {
        EnsureStyles();
        if (planet != null && !planet.IsBuilt)
        {
            DrawLoading();
            return;
        }

        GUI.Label(new Rect(24, 18, 520, 32), "Demo4 · 动态星球地形（程序化 · 可编辑高度场）", _title);
        string info = planet != null
            ? $"种子 {planet.seed} · 半径 {planet.radius:0}m · 顶点 {planet.Directions.Length:N0} · 水面 {planet.waterFraction:P0}"
            : "";
        GUI.Label(new Rect(24, 54, 760, 24), info, _tip);
        GUI.Label(new Rect(24, 78, 900, 24),
            "滚轮缩放 · 右键/中键环视 · R 换种子重新生成 · Esc 返回主菜单", _tip);
    }

    /// <summary>加载页：整屏不透明底色盖住半成品星球，中间是转圈 + 阶段名 + 百分比进度条。</summary>
    void DrawLoading()
    {
        float w = Screen.width;
        float h = Screen.height;
        float cx = w * 0.5f;
        float cy = h * 0.5f;

        DrawRect(new Rect(0, 0, w, h), new Color(0.018f, 0.026f, 0.045f, 1f));

        if (_spinner == null) _spinner = BuildSpinnerTexture();
        const float spinSize = 46f;
        float spinY = cy - 96f;
        GUIUtility.RotateAroundPivot(_spin, new Vector2(cx, spinY));
        GUI.DrawTexture(new Rect(cx - spinSize * 0.5f, spinY - spinSize * 0.5f, spinSize, spinSize), _spinner);
        GUI.matrix = Matrix4x4.identity;

        GUI.Label(new Rect(cx - 300f, cy - 44f, 600f, 38f), "正在生成星球…", _stage);
        GUI.Label(new Rect(cx - 300f, cy - 4f, 600f, 22f), planet.BuildStage, _percent);

        float bw = Mathf.Min(520f, w * 0.46f);
        const float bh = 16f;
        float bx = cx - bw * 0.5f;
        float by = cy + 34f;
        DrawRect(new Rect(bx, by, bw, bh), new Color(1f, 1f, 1f, 0.09f));
        DrawRect(new Rect(bx, by, bw * Mathf.Clamp01(_shown / 100f), bh), new Color(0.32f, 0.76f, 0.92f, 0.92f));
        GUI.Label(new Rect(bx, by, bw, bh), Mathf.RoundToInt(_shown) + "%", _percentBar);
        GUI.Label(new Rect(cx - 200f, by + bh + 16f, 400f, 20f), "Esc 返回主菜单", _percent);
    }

    static void DrawRect(Rect r, Color c)
    {
        Color old = GUI.color;
        GUI.color = c;
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = old;
    }

    /// <summary>生成一张带渐隐尾巴的圆环贴图，旋转起来就是“转圈圈”。</summary>
    static Texture2D BuildSpinnerTexture()
    {
        const int S = 64;
        const float radius = 23f;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
        var px = new Color32[S * S];
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                float dx = x + 0.5f - S * 0.5f;
                float dy = y + 0.5f - S * 0.5f;
                float r = Mathf.Sqrt(dx * dx + dy * dy);
                float ring = Mathf.Clamp01(1f - Mathf.Abs(r - radius) / 3.2f);
                float deg = Mathf.Repeat(Mathf.Atan2(dy, dx) * Mathf.Rad2Deg + 30f, 360f);
                float arc = deg < 150f ? Mathf.Pow(1f - deg / 150f, 1.6f) : 0f;
                px[y * S + x] = new Color32(120, 220, 245, (byte)(ring * arc * 255f));
            }
        }
        tex.SetPixels32(px);
        tex.Apply();
        return tex;
    }

    void OnDestroy()
    {
        if (_spinner != null) Destroy(_spinner);
    }
}
