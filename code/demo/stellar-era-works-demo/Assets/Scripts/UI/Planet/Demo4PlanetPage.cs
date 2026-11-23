using UnityEngine;

/// <summary>
/// Demo4 动态星球地形页（UI 层，场景入口 Page，纯 IMGUI）。
/// 职责：生成期间铺满全屏的加载页（转圈 + 阶段名 + 百分比进度条），生成完成后显示星球信息与操作提示；R 换种子重建。
/// 不做：不生成地形、不计算网格、不读写文件；进度只读 PlanetManager 交给主线程的快照。
/// 依赖：PlanetManager（IsBuilt / BuildProgress / BuildStage / RebuildAsync）与 PlanetCameraManager（ForceSnapApply / ClearZoomFocus / EyeAltitude）。
/// 线程：Update / OnGUI 均在主线程；进度来自后台线程写入的 Volatile 快照，Texture2D 只在主线程创建与销毁。
/// </summary>
public class Demo4PlanetPage : MonoBehaviour
{
    /// <summary>星球实体管理者（只读进度、重建入口），未在 Inspector 指定时 Awake 从场景查找；可为 null。</summary>
    public PlanetManager planet;
    /// <summary>相机管理器，仅用于换种子重建后立即对齐视角；可为 null。</summary>
    public PlanetCameraManager rig;

    /// <summary>标题 / 提示 / 阶段名 / 百分比 / 进度条文字五套样式；EnsureStyles 首次调用时创建，之后复用。</summary>
    GUIStyle _title, _tip, _stage, _percent, _percentBar;
    /// <summary>加载页旋转圆环贴图（64×64）；OnGUI 首次绘制时创建，OnDestroy 销毁。</summary>
    Texture2D _spinner;
    /// <summary>平滑后的显示进度（0~100，生成完成前最多 99）；由 Update 按 BuildProgress 追赶写入。</summary>
    float _shown;   // 平滑后的进度（0~100）
    /// <summary>转圈角度（度，每帧递减）；由 Update 写入，DrawLoading 旋转贴图时读取。</summary>
    float _spin;    // 转圈角度
    /// <summary>上一帧 IsBuilt；用于检测生成完成上升沿，触发地轴对齐的星球级初始视角。</summary>
    bool _wasBuilt;
    /// <summary>游戏时间（顶栏摘要）；倍速/暂停以底栏 GameRateOverlay 为准。</summary>
    GameTimeManager _gameTime;
    GameRateManager _gameRate;

    /// <summary>
    /// 懒加载 IMGUI 样式：只在首次调用（_title 为空）时创建，之后直接返回。
    /// </summary>
    /// <returns>void；副作用：写入五个样式字段。</returns>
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

    /// <summary>
    /// 每帧平滑进度与 R 换种子重建；Esc 由设置面板（PlanetSettingsOverlay）统一拦截，本页不再处理。
    /// </summary>
    /// <returns>void；副作用：写入 _shown / _spin；按 R 时修改 planet.seed 并触发 RebuildAsync。</returns>
    void Update()
    {
        if (planet == null) return;

        if (!planet.IsBuilt)
        {
            _wasBuilt = false;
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
        // 相机来自 Inspector 或场景查找：HUD 需要读取离地高度与倾角
        if (rig == null) rig = FindObjectOfType<PlanetCameraManager>();
        if (_gameTime == null) _gameTime = FindObjectOfType<GameTimeManager>();
        if (_gameRate == null) _gameRate = FindObjectOfType<GameRateManager>();

        // Demo4 每次生成（含 R 换种子）：历元归零 + View 复位 + 镜头对准地理经度0（N 日常只做最后一步）
        if (!_wasBuilt)
        {
            if (_gameTime != null) _gameTime.ResetToEpoch();
            var orient = FindObjectOfType<EarthOrientationManager>();
            if (orient != null) orient.AlignViewToCompassNorth();
            if (rig != null) rig.AlignNorthUp();
        }
        _wasBuilt = true;

        // 键 1～5 由 GameRateOverlay 统一处理，避免双处改倍速

        if (Input.GetKeyDown(KeyCode.R))
        {
            _shown = 0f;
            planet.seed = Random.Range(1, 999999);
            planet.RebuildAsync();
            if (rig != null) rig.ClearZoomFocus();
        }
    }

    /// <summary>
    /// 生成中绘制全屏加载页，生成完成后绘制标题、星球信息与操作提示。
    /// </summary>
    /// <returns>void；副作用：仅在本帧绘制 IMGUI，不修改游戏状态。</returns>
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
        string cam = rig != null
            ? $"镜头离地 {FormatAltitude(rig.EyeAltitude)} · 镜头俯角 {rig.EffectivePitchDeg:0.0}°"
            : "";
        GUI.Label(new Rect(24, 78, 760, 24), cam, _tip);
        int spd = _gameRate != null ? _gameRate.Speed : (_gameTime != null ? _gameTime.Speed : 1);
        bool paused = _gameRate != null && _gameRate.Paused;
        string timeHud = _gameTime != null
            ? $"时间 {_gameTime.CalendarText} · ×{spd}{(paused ? " 暂停" : "")}（底栏速率器 / 键1~5）· 日相 {_gameTime.SiderealDayPhase01:0.000}"
            : "";
        GUI.Label(new Rect(24, 102, 980, 24), timeHud, _tip);
        GUI.Label(new Rect(24, 126, 1100, 24),
            $"滚轮缩放 · 按住 {PlanetInputSettings.ZoomLockKeyName(PlanetInputSettings.ZoomLockKey)} 定点放大 · 右键拖转太阳系视角 · {PlanetInputSettings.KeyDisplayName(PlanetInputSettings.ObservePlanetSpinKey)} 观测自转 · {PlanetInputSettings.KeyDisplayName(PlanetInputSettings.AlignNorthKey)} 经度0 · R 换种子 · Esc 设置", _tip);
    }

    /// <summary>
    /// 把高度（米）格式化为易读文本：1000m 以上用 km 保留两位，100m 以上取整米，其余保留一位小数。
    /// </summary>
    /// <param name="meters">高度（米）。</param>
    /// <returns>带单位的显示字符串。</returns>
    static string FormatAltitude(float meters)
    {
        if (meters >= 1000f) return (meters / 1000f).ToString("0.00") + " km";
        if (meters >= 100f) return meters.ToString("0") + " m";
        return meters.ToString("0.0") + " m";
    }

    /// <summary>
    /// 加载页：整屏不透明底色盖住半成品星球，中间是转圈 + 阶段名 + 百分比进度条。
    /// </summary>
    /// <returns>void；副作用：绘制全屏 IMGUI，必要时懒加载转圈贴图 _spinner，不修改游戏状态。</returns>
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
        GUI.Label(new Rect(cx - 200f, by + bh + 16f, 400f, 20f), "Esc 打开设置", _percent);
    }

    /// <summary>
    /// 用纯色贴图填充一个矩形（IMGUI 没有内置的矩形填充 API）。
    /// </summary>
    /// <param name="r">目标矩形（屏幕像素）。</param>
    /// <param name="c">填充颜色（含 alpha）。</param>
    /// <returns>void；副作用：临时修改 GUI.color，绘制后恢复原值。</returns>
    static void DrawRect(Rect r, Color c)
    {
        Color old = GUI.color;
        GUI.color = c;
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = old;
    }

    /// <summary>
    /// 生成一张带渐隐尾巴的圆环贴图，旋转起来就是“转圈圈”。
    /// </summary>
    /// <returns>新建的 64×64 圆环 Texture2D；调用方负责销毁（本页在 OnDestroy 中销毁）。</returns>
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

    /// <summary>
    /// 销毁懒加载的转圈贴图，避免退出场景后泄漏。
    /// </summary>
    /// <returns>void；副作用：销毁 _spinner 纹理。</returns>
    void OnDestroy()
    {
        if (_spinner != null) Destroy(_spinner);
    }
}
